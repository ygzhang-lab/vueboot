# @vueboot/helper — 通用工具函数（设计说明）

← [VueBoot](../../../README.md) · [@vueboot/helper 使用指南（README）](../README.md) · [接口参考（API）](./API.md)

本文说明 `@vueboot/helper` 的设计取舍、内部约束、依赖边界，以及适用于 / 不适用于哪些项目。完整签名、参数、返回值与边界条件见 [API](./API.md)；按业务场景组织的落地示例见 [README](../README.md)。

## 定位

`@vueboot/helper` 是 VueBoot 的零依赖通用工具包，把业务项目反复重写的判断、转换、格式化、随机与组合逻辑收敛成一组具名导出的纯函数：

```text
@vueboot/helper（src/index.ts，唯一入口）
  ├─ 断言（src/assert.ts）
  │    assertString / assertNumber / assertInteger / assertScope / assertRangeNumber / assertPrecision
  │    assertArray / assertRecord / assertRecordArray
  │    assertToString / assertToNumber / assertToInteger / assertToScope
  │    assertToRangeNumber / assertToPrecision / assertToArray / assertToRecord / assertToRecordArray
  │    （断言 + 返回，1.0.0 新增）
  ├─ 验证（src/validation.ts + src/object.ts 的 isPlainObject）
  │    isEmpty / isNumeric / isHex / isPlainObject
  │    isEmail / isHttpUrl / isChinaMobile / isChinaIdCard / isChinaUSCC
  ├─ 字符串（src/string.ts）
  │    capitalize / camelCase / pascalCase / kebabCase / snakeCase
  │    cutString / cleanString / stripHtml / maskSensitive
  ├─ 数字（src/number.ts）
  │    rangeClamp / toRound / toFloor / toCeil / inRange / toFixed
  │    toInteger / parseInteger
  ├─ 格式化（src/format.ts）
  │    formatMoney / formatMoneyUpper / formatBytes / formatKW
  ├─ 随机（src/random.ts）
  │    randomString / randomInteger / randomIntegerWith / randomFloatWith
  ├─ 对象（src/object.ts）
  │    deepClone / deepMerge
  ├─ 函数（src/function.ts）
  │    debounce / throttle
  ├─ 转换（src/convert.ts）
  │    toBool
  ├─ 文件（src/file.ts）
  │    fileExtToMime
  └─ 颜色（src/color.ts）
       parseColor / isValidColor / colorToRgb / colorToHex / rgbToHex
       rgbToOklch / oklchToRgb / adjustLightness / adjustSaturation
       adjustRed / adjustGreen / adjustBlue / getLightness / invertColor
       getContrastRatio / getDeltaE
```

包只有一个入口 `@vueboot/helper`，不提供 `./string` 之类的子路径；全部导出经 `src/index.ts` 的 `export *` 汇总，按名称导入即可按函数 tree-shake。

## 核心设计取舍

### 纯函数优先与可预期兜底

除 `debounce` / `throttle`（返回闭包持有计时器状态）与随机函数（同一输入不保证同一输出）外，全部函数都是纯函数：同一输入永远同一输出，模块求值无副作用、没有模块级可变状态。

入参兜底遵循统一原则：

- **能兜底就兜底**：字符串函数对非字符串返回 `""`，数字转换与取整对非法值返回 `0`，验证函数返回 `false`，颜色工具走 `fallback`（默认黑色 / `#000000` / `null`）；
- **该抛错才抛错**：断言函数按契约抛 `TypeError` / `RangeError`；精度、区间、随机边界等编程错误抛带 `[helper]` 前缀的 `TypeError` / `RangeError`；
- **不透出原生异常**：`null` / `undefined` / `Symbol` / 已撤销 Proxy / 抛错 getter 等形状异常按各函数文档化的兜底值处理，不得因读取属性或类型转换向外抛出意外 `TypeError`；
- **不压缩信息**：`NaN` / `±Infinity` 在取整 / 数值解析类函数中视为「无法参与计算」并返回 `0` 或兜底字符串；`rangeClamp` 对 `NaN` 传播 `NaN`、`inRange` 返回 `false`、`toFixed` 转成字符串；区间 / 精度 / 随机边界等编程错误按文档抛错。需要区分「输入非法」与「结果为零」时先用 `isNumeric` 判断。

### 错误消息与错误形状

全部错误消息以 `[helper]` 开头，不定义业务错误类型、不做本地化、不包含业务标识：

- 断言选项 `{ from, message, allowEmpty }`：`from` 拼进消息定位调用路径，`message` 只替换正文（二者均为字符串时先 `trim`，空白视同未传），`allowEmpty` 仅接受布尔值（非布尔按 `true`）；
- `TypeError` 表示类型不符，`RangeError` 表示长度 / 范围 / 精度不符；
- `options` 非对象、已撤销 Proxy 或抛错 getter 时忽略读取失败的字段，必须保留 `[helper]` 前缀与已读取的有效字段。

### 断言与类型收窄

`assertString` / `assertNumber` / `assertArray` / `assertRecord` / `assertRecordArray` 声明为 `asserts val is T`，调用后 TypeScript 收窄类型。泛型 `T` 只影响类型层，运行时只校验文档描述的结构（字符串 / 数字 / 数组 / 普通对象），**不校验泛型字段**。

`assertRecordArray` 的 `allowEmpty` 只约束数组本身，不下传到元素；元素错误用 `from[index]` 定位，`message` 同时作用于数组级与元素级错误。

自 `1.0.0` 新增 9 个 `assertTo*` 包装函数：内部复用同源断言，失败时错误类型、消息与选项处理完全一致；成功后返回断言目标类型的数据（非数值断言返回原值 / 原引用；数值断言在 `coerce: true` 时返回转换后的数字）。其中 `assertScope` / `assertToScope` 断言 `val` 属于 `scope` 允许值数组（元素为有限数字或字符串）：严格模式按原始类型与值匹配；`coerce: true` 时有限 JSON 数字字符串归一化为数字比较，非 JSON 字符串保持字符串，溢出字符串抛 `RangeError`；`assertToScope` 严格模式返回原值，`coerce: true` 时返回归一化值。其中 `assertToRangeNumber(value, min, max, options?)` 是「校验值在闭区间内并返回」语义：先校验区间合法与 `value` 为有限数字，再校验 `min <= value <= max`（非有限抛 `RangeError must be a finite number`，越界抛 `RangeError value must be between min and max`），不是 `assertRangeNumber` 的返回包装。

数值断言自 `1.0.0` 起收紧为有限数字 / 有限整数：`assertNumber` / `assertToNumber` 拒绝 `NaN` / `±Infinity`；`assertInteger` / `assertToInteger` 还要求 `Number.isInteger` 为 `true`（非数字 `TypeError must be an integer`，非整数 / 非有限 `RangeError`；不要求安全整数范围）；`assertRangeNumber` / `assertToRangeNumber` 的边界也必须是有限数字（`rangeClamp` / `inRange` 复用 `assertRangeNumber`）。`NumberAssertOptions.coerce` 默认 `false`（严格模式，字符串抛 `TypeError`），仅布尔 `true` 生效，且只接受严格 JSON 数字文法（`"18"` / `"3.14"` / `"-1e3"` / `"1e3"` 等；拒绝 `0x10` / `0b101` / `Infinity` / `NaN` / `1_000` / `+1` / `.5` / `5.` / 空串与前后空白），转换结果仍须有限（`"1e999"` 抛 `RangeError`）。`assertNumber` / `assertInteger` 在 `coerce: true` 时返回 `void` 且不收窄变量类型，需要转换后的数字使用 `assertToNumber` / `assertToInteger` 等包装函数。

### 数值与精度

- **安全整数快速路径**：`toRound` / `toFloor` / `toCeil` 对安全整数输入直接返回，避免乘精度因子后超过 `2^53` 丢低位；
- **溢出钳制**：其余结果超出安全整数范围时按方向返回 `Number.MAX_SAFE_INTEGER` / `Number.MIN_SAFE_INTEGER`，`-0` 归一为 `0`；
- **统一精度契约**：`precision` 必须是 `0..100` 的整数，非数字抛 `TypeError`，越界 / 小数抛 `RangeError`；`toRound` / `toFloor` / `toCeil` / `toInteger` / `parseInteger` 共用同一套安全整数钳制逻辑；
- **展示格式化不钳制**：`formatBytes` / `formatKW` 面向展示，超大数值不得被安全整数范围截断，因此在模块内按精度向上 / 向下舍入，不复用 `toCeil` / `toFloor`；
- **浮点现实**：遵循 IEEE-754 与 `Number.prototype.toFixed`，`toRound(1.005, 2) === 1`、`toFixed(1e21, 2) === "1e+21"` 属于既定行为。

### 字符串与脱敏边界

- 命名转换只处理 ASCII 字母数字，中文等非 ASCII 字符按分隔符丢弃；
- `cutString` 按 Unicode 码点计长，避免切出半个代理对；
- `stripHtml` 为纯正则实现，不依赖 `DOMParser`，不解码 HTML 实体；
- `maskSensitive` 先移除空白字符、`-`、`(`、`)`，按「手机号 → 邮箱 → 身份证 → 固定电话 → 车牌号 → 姓名」顺序识别；手机号 / 证件 / 固定电话 / 车牌 / 姓名按长度推导星号数并保持长度不变；邮箱用固定 `***` 掩码（`local` ≤ 3 位时保留首字符），不保证长度不变，且域名过短时会继续走后续规则。

### 对象与原型安全

- `isPlainObject` 基于原型与跨 realm 的 `constructor` 源码判断，排除 `arguments` 与所有非纯对象；`Object.create(null)` 视为普通对象；
- `deepClone` 支持循环引用、跨 realm 内置对象、`TypedArray` / `ArrayBuffer` / `SharedArrayBuffer` / `DataView`、共享 buffer 视图、稀疏数组与原型链；属性统一通过 `Object.defineProperty` 复制为可写、可枚举、可配置的数据属性（自有 `__proto__` 键不会触发原型 setter）；无法内省的宿主对象按引用返回；
- `deepMerge` 只递归合并两侧普通对象，数组与其它值整体覆盖并深拷贝；跳过 `__proto__` 防止原型污染；无法枚举的入参被忽略；source 枚举中 getter 抛错时保留已合并的前序键（不回滚，当前边界）。

### 随机源与安全性

随机函数统一走内部 `createRandomSource`：优先 `globalThis.crypto.getRandomValues`，使用拒绝采样消除取模偏差（区间超过 `2^32` 时组合两个 uint32 得到 53 位随机值）；运行环境不提供 Web Crypto 时退回 `Math.random`，该路径**不是密码学安全**的。随机函数每次调用相互独立，允许返回相同结果，不做去重。

### 颜色工具

零依赖实现 HEX 与 `rgb()` / `rgba()` 解析、sRGB ↔ OKLab ↔ OKLCH 转换、亮度 / 饱和度 / 通道调整、WCAG 2.x 对比度与 CIEDE2000 色差：

- 只支持 HEX（3/4/6/8 位）与 `rgb()` / `rgba()`，不支持命名色、`hsl()`、`transparent`、`color()`；
- alpha 一律忽略；输出 HEX 的调整 / 格式化函数统一输出 6 位小写 HEX，`colorToRgb` / `oklchToRgb` 等返回 `RGB` 对象（已知边界：`oklchToRgb` 合法输入返回 0-1 通道，非法输入 fallback 返回 0-255 通道，见 [API](./API.md#入参兜底与当前边界)）；
- 亮度 / 饱和度在 OKLCH 中调整，超 sRGB 色域时按 CSS Color 4 local MINDE（ΔEOK ≤ 0.02）保持 L / H 收缩 C，避免逐通道硬钳制；
- `getLightness` 返回 OKLab L × 100，不是 WCAG 相对亮度；对比度合规请用 `getContrastRatio`。

## 约束与不变量

1. **零依赖**：不 import Vue、axios、Node 内置模块、其他 `@vueboot/*` 包、业务代码或 `@/` 别名。
2. **ESM only**：不产出 CJS，构建目标 ES2020；`package.json` 声明 `"sideEffects": false`，`tsup.config.ts` 开启 `treeshake: true`。
3. **DOM / SSR 安全**：不访问 `window` / `document` / `navigator` / `localStorage` / `Blob`；仅依赖运行时内置的 `URL`、定时器与 `globalThis.crypto`（调用时读取，模块求值阶段不访问）。
4. **包边界**：不引入应用层代码、业务错误类型、日志、store 或接口语义；不与其他包互相 import。
5. **无求值副作用**：模块顶层只允许正则、权重数组、字符集与 MIME 映射等不可变常量；不得有全局注册、缓存或 `console` 输出。
6. **纯函数例外**：仅 `debounce` / `throttle` 闭包计时器状态与随机函数的非确定性；不新增其它有状态函数。
7. **公共 API 变化必须同步文档**：`API.md`（接口与边界）、`README.md`（用户用法）、`AGENTS.md`（内部不变量）、`docs/*.md`（专题细节）与 `CHANGELOG.md`。

## 依赖

| 依赖 | 声明方式 | 说明 |
| --- | --- | --- |
| 第三方运行时库 | 无 | 只用标准 JS 语言能力（`URL`、定时器、`Math`、`Reflect` 等） |
| `vue` / `axios` | 无 | 不依赖框架，可用于 Node / SSR / 任意现代打包器 |
| 构建工具 | `tsup`（仓库根 devDependencies） | 输出 `dist/index.js` 与 `dist/index.d.ts`，单文件 ESM，目标 ES2020 |
| 测试 | `vitest`（仓库根 devDependencies） | node 环境，无 jsdom；假定时器用 `vi.useFakeTimers()` |

## 适用于 / 不适用于

**适用**：

- Vue 3 项目表单前后的数据校验、请求参数断言与错误定位；
- API 字段展示前的格式化（金额、大写人民币、字节数、K / W、文本截断、HTML 清理、脱敏）；
- 数字区间限制、精度舍入、整数解析与安全转换；
- 随机验证码 / 标识、区间随机数 / 浮点数、防抖节流、深拷贝与配置深合并；
- 颜色解析、主题色调整、对比度合规与色差评估；
- Node / SSR / 工具脚本等需要零依赖、无 DOM、无副作用纯函数的场景。

**不适用或需要额外考虑**：

- 本地化文案、表单框架校验规则表、错误提示话术：属于业务层或表单库；
- 请求封装、缓存、日志、状态管理、Vue 组件 / composable：分别由 `@vueboot/http`、`@vueboot/composables` 或业务层承担；
- 精确十进制 / 货币计算：本包的数字函数基于 IEEE-754 `number`，金额等精度敏感场景建议用整数分单位或专门的十进制库；
- 密码学安全要求高的令牌 / 密钥：Web Crypto 不可用时随机函数退回 `Math.random`，且本包不是密码学库；请使用专门的密码学库；
- 完整 CSS 颜色解析（命名色、`hsl()`、`color()`、alpha 保留）：需要 alpha 或其它格式时请在应用层先转换；
- 通用唯一标识（UUID）：可组合 `randomString`，但需业务层自行校验 / 去重与评估安全强度；
- 跨 realm / 宿主对象深拷贝：`deepClone` 覆盖常见内置类型（含跨 realm `DataView`），但 `WeakMap` / `WeakSet` / `Promise` 等按引用返回，私有字段与内部槽不复制。

## 文档地图

| 文档 | 面向 | 内容 |
| --- | --- | --- |
| [README](../README.md) | 使用者 | 介绍、安装、Vue 3 业务场景使用、QA、API 链接、覆盖率与速查 |
| [断言与验证](./validation.md) | 使用者 / 协作者 | 断言选项与错误形状、空值口径、格式校验规则与边界 |
| [字符串处理](./string.md) | 使用者 / 协作者 | ASCII 分词命名转换、截断、清理、去 HTML、敏感信息脱敏 |
| [数字与格式化](./number-format.md) | 使用者 / 协作者 | 区间、精度舍入、整数解析、金额 / 大写人民币 / 字节 / K·W |
| [随机工具](./random.md) | 使用者 / 协作者 | 随机字符串与随机数、拒绝采样、Web Crypto 回退与安全边界 |
| [对象、函数、转换与文件](./object-function.md) | 使用者 / 协作者 | `isPlainObject`、`deepClone`、`deepMerge`、`debounce` / `throttle`、`toBool`、`fileExtToMime` |
| [颜色工具](./color.md) | 使用者 / 协作者 | HEX / rgb 解析、OKLCH 转换与调整、色域映射、对比度与色差 |
| [API.md](./API.md) | 使用者 | 完整签名、参数、返回值、执行规则、入参兜底、错误形状、边界条件与版本标注 |
| [AGENTS.md](../AGENTS.md) | 协作者 | 内部契约、文件职责、易错点、测试方式与发布检查 |
| [CHANGELOG.md](./CHANGELOG.md) | 使用者 / 协作者 | 版本变更记录 |
## 安全边界补充（1.1.0）

- **stripHtml 线性扫描**：单遍 `indexOf` 定位注释 / script / style / 标签闭合，保持既有移除与未闭合保留语义，避免 O(n²) 正则回溯；它仍是展示清理工具，不是 XSS sanitizer（不要交 `v-html` / `innerHTML`）。
- **随机函数**：无 Web Crypto 时仍静默退回 `Math.random`（既有 1.x 契约），仅保证一般标识 / 验证码串用途；`randomString` 无内置长度上限，调用方须校验长度上限；`randomFloatWith` 极大区间溢出时返回未缩放随机值。
- **deepClone 迭代实现**：显式任务栈处理数千层嵌套与循环引用，避免栈溢出后静默按引用返回；`isPlainObject` 是结构性启发式，不是安全信任边界。
- **断言与颜色兜底**：Proxy 数组 `length` 读取统一校验非负安全整数并抛文档化 `TypeError`；颜色转换输出非有限时走 fallback。
