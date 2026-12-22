# @vueboot/helper — 对象、函数、转换与文件专题

← [VueBoot](../../../README.md) · [@vueboot/helper 使用指南（README）](../README.md) · [接口参考（API）](./API.md#对象函数)

本文讲 `src/object.ts`（`isPlainObject` / `deepClone` / `deepMerge`）、`src/function.ts`（`debounce` / `throttle`）、`src/convert.ts`（`toBool`）与 `src/file.ts`（`fileExtToMime`）；完整签名与示例见 [API](./API.md#对象函数)。

## `isPlainObject`：普通对象判定

`isPlainObject` 判断是否为「纯数据对象」：

- **为 `true`**：`{}`、`new Object()`、`Object.create(null)`、`Object.create(Object.prototype)`、跨 realm（iframe / vm / Worker）普通对象、带自定义 `Symbol.toStringTag` 的普通对象；
- **为 `false`**：数组、类实例、`Date`、`Map` / `Set` / `WeakMap` / `WeakSet`、`RegExp`、`Error`、`Promise`、包装对象（`new String/Number/Boolean`）、`arguments`、`Object.create({})`、函数、原始值、已撤销 Proxy。

判断顺序：排除原始值与 `null` → 原型为 `null` → 排除 `arguments`（同 realm 与跨 realm）→ 原型为当前 realm 的 `Object.prototype` → 原型自有 `constructor` 源码与原生 `Object` 一致（覆盖跨 realm 普通对象）。

> 安全边界（`1.1.0` 警示）：第 5 步依赖原型上可写的 `constructor` 源码启发式，`class Evil {}; Evil.prototype.constructor = Object` 或 `Object.create({ constructor: Object })` 可被误判为 `true`。`isPlainObject` 是**结构性启发式，不是安全信任边界**；需要严格判定或防伪造时请在业务层结合 `Object.getPrototypeOf` 白名单、字段校验或可信 schema。

> 通过 `Object.setPrototypeOf` 伪造原型的极端对象无法内省，按非纯对象处理。

## `deepClone`

```ts
import { deepClone } from "@vueboot/helper";

const source = { nested: { count: 1 }, list: [1, 2] };
const copy = deepClone(source); // 与源无共享引用

const circular: Record<string, unknown> = {};
circular.self = circular;
deepClone(circular).self; // 指向拷贝后的对象本身
```

支持与边界：

- 原始值与函数按引用原样返回（不克隆函数体）；
- 支持普通对象、数组、`Date`、`RegExp`（含 `lastIndex`）、`Map`、`Set`、包装对象、`Object.create(null)`；
- 支持 `TypedArray`、`ArrayBuffer` / `SharedArrayBuffer`、`DataView`：克隆底层 buffer，共享同一 buffer 的多个视图在拷贝后仍共享；`DataView` 按标签识别，跨 realm 实例也会保留 `byteOffset` / `byteLength` 重建为当前 realm 实例（`1.0.0`）；
- 用 `WeakMap` 记录已拷贝引用，支持循环引用；跨 realm 的 `Date` / `RegExp` / `Map` / `Set` 按 `Object.prototype.toString` 标签识别并克隆；
- 保留原型链（`Object.create(getPrototypeOf(value))`），class 实例拷贝后仍 `instanceof` 原类；只复制自有属性，不复制私有字段与内部槽；
- `WeakMap` / `WeakSet` / `WeakRef` / `Promise` / `FinalizationRegistry` 按引用返回，不生成不可用的伪实例；
- 稀疏数组保留原 `length`（如 `new Array(5)`）；
- 遍历自有键（含 Symbol 键），数组跳过 `length`；属性通过 `Object.defineProperty` 统一复制为可写、可枚举、可配置的数据属性，不保留原描述符与访问器；自有 `__proto__` 键复制为数据属性，**不改写**拷贝后的原型链（`1.0.0` 修复）；
- 已撤销 Proxy、抛错 getter 等无法内省的极端值按引用返回，不抛错；
- 自定义 TypedArray 子类无法按标准签名重建时按引用返回；缺少 `slice` 的伪造 buffer 同样按引用返回。

## `deepMerge`

```ts
import { deepMerge } from "@vueboot/helper";

deepMerge({ a: 1, nested: { x: 1 } }, { nested: { y: 2 } });
// { a: 1, nested: { x: 1, y: 2 } }
deepMerge({ list: [1, 2] }, { list: [3] }).list; // [3]
```

行为与边界：

- 返回新对象，不修改任何入参；没有参数时返回 `{}`；
- `deepClone` 自 `1.1.0` 起改为显式任务栈迭代实现，数千层嵌套不再因递归触发调用栈溢出而静默返回原对象；`deepMerge` 经 `deepClone` 复制非合并值时同样受益；
- 后传入的属性覆盖先传入的；只有**两侧都是普通对象**时才递归合并，数组、`Date`、`Map`、`Set` 等值整体覆盖并深拷贝；
- `null` / 顶层非普通对象（数组、`Date` 等）入参被忽略；
- 跳过 `__proto__` 键，防止原型污染；双侧循环引用不会栈溢出；
- **当前边界（测试固化）**：source 的枚举过程中某个 getter 抛错时，该 source 中**已处理的前序键会保留在结果里**，抛错键及后续键被跳过；持久化行为以当前实现为准，不当作事务回滚；
- `ownKeys` 列出但 `hasOwnProperty` 为假的键会被跳过。

## `debounce` 与 `throttle`

```ts
import { debounce, throttle } from "@vueboot/helper";

const onInput = debounce((value: string) => save(value), 300);
const onScroll = throttle(() => updateLayout(), 100);
```

`debounce(fn, delay = 150)`：

- 最后一次调用后延迟 `delay` 毫秒执行；期间再次调用会重新计时；
- `delay` 非有限值（`NaN` / `±Infinity`）回退默认值 `150`，负数按 `0` 处理；
- 返回值保留调用时的 `this` 与参数；`fn` 不是函数时在创建阶段抛 `TypeError`；
- 没有 `cancel` / `flush` API。

`throttle(fn, delay = 500)`：

- 首次调用立即执行；周期内的后续调用被推迟到周期末尾（`start + delay`），只执行最后一次（参数与 `this` 取最后一次调用）；
- 到达周期末尾立即执行时会先清除 pending 尾调用，不会用旧参数重复执行；
- `delay` 非有限值回退 `500`，负数按 `0`；`fn` 非函数在创建阶段抛 `TypeError`；
- 没有 `cancel` API。

实现注意：

- 两个函数返回的闭包持有计时器状态，但模块求值本身无副作用；
- 防抖 / 节流没有返回值透传，异步函数的结果被忽略（`(...args) => void`）；
- 组件卸载时需要提前取消的请求，请在业务层封装或改用 `@vueboot/http` 的取消能力。

## `toBool`

```ts
import { toBool } from "@vueboot/helper";

toBool("yes"); // true
toBool("0"); // false
toBool(" "); // true —— 未命中配置列表（含仅空白字符串）
toBool("1", ["1"], ["1"]); // false —— falseStrings 优先于 trueStrings
```

默认列表：`trueStrings = ["true", "1", "t", "on", "yes", "y"]`、`falseStrings = ["false", "0", "f", "off", "no", "n"]`。

行为与边界：

- 布尔值原样返回；
- falsy 原始值 `null` / `undefined` / `""` / `0` / `-0` / `NaN` / `0n` → `false`；其它非零数字 → `true`；函数、Symbol → `true`；
- 字符串先 `trim` 再转小写：命中 `falseStrings` → `false`，命中 `trueStrings` → `true`；都未命中（包括仅空白字符串）→ `true`；
- `falseStrings` 优先于 `trueStrings`；自定义列表项同样按 `trim` + 小写比较（`["NO"]` 与 `"no"` 等价）；
- 有 `valueOf` 的对象（含 `Date`）按返回值递归转换（`new Date(0)` → `false`）；`valueOf` 访问或调用抛错时按普通对象返回 `true`；普通对象、数组 → `true`；
- `valueOf` 返回 `null` / `undefined` 等原始值时继续递归（`null` → `false`，`1.0.0` 修复此前返回 `true` 的边界）；返回非 `null` 对象或自身时不递归，直接 `true`；
- `trueStrings` / `falseStrings` 非数组或为已撤销 Proxy 时回退默认列表；数组代理在读取 / 调用 `some` 时抛错会按未命中处理（`1.0.0` 补充数组代理安全）；`value` 为已撤销 Proxy 时返回 `true`，不抛错。

## `fileExtToMime`

```ts
import { fileExtToMime } from "@vueboot/helper";

fileExtToMime("jpg"); // "image/jpeg"
fileExtToMime(".PNG"); // "image/png"
fileExtToMime("unknown"); // ""
```

- 扩展名先 `trim`、转小写、去掉一个前导点；
- 只查映射表自有键（`hasOwnProperty`），`constructor` / `toString` / `__proto__` 等原型属性不会被误返回；
- 未收录或非字符串输入返回 `""`；不读取文件内容，仅按扩展名查表；
- 当前覆盖：图片 `jpg` / `jpeg` / `png` / `gif` / `webp` / `bmp` / `svg` / `ico` / `avif` / `tif` / `tiff`；文本 `txt` / `csv` / `html` / `htm` / `json` / `xml` / `md`；文档 `pdf` / `doc` / `docx` / `xls` / `xlsx` / `ppt` / `pptx`；音视频 `mp3` / `wav` / `ogg` / `m4a` / `aac` / `mp4` / `webm` / `mov` / `avi` / `mkv` / `flv`；压缩包 `zip` / `rar` / `7z` / `gz` / `tar`；字体 `ttf` / `otf` / `woff` / `woff2`；其它 `wasm` / `apk` / `epub`。

## 落地推荐与适配边界

- 状态快照、表单草稿、接口数据隔离用 `deepClone`；含有函数 / `WeakMap` / `Promise` 的结构注意它们按引用保留；
- 合并多来源配置对象用 `deepMerge`；需要追加数组合并语义时在业务层显式处理；
- 输入框搜索、窗口尺寸监听等高频事件用 `debounce` / `throttle`；对返回值有要求时自行包一层；
- 环境变量、查询参数解析布尔值用 `toBool`，并按需自定义 true / false 字符串列表；
- `fileExtToMime` 可配合上传组件判断类型，但不替代服务端文件校验。