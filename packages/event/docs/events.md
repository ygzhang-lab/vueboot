# 事件核心与派发语义

← [VueBoot](../../../README.md) · [Event 使用指南（README）](../README.md) · [Event 接口参考（API）](./API.md)

本文说明 **类型安全事件总线** `@vueboot/event` 的核心 `EventManager` 的事件表、注册 / 派发 / 卸载语义、`once`、错误上报、类型约束与已知边界。
Vue 侧用法见 [lifecycle.md](./lifecycle.md)，隔离与 SSR 见 [isolation.md](./isolation.md)。

## 事件表与类型

```ts
import { createEventManager } from "@vueboot/event";

export interface AppEvents {
  "user:update": [{ id: number; name: string }];
  "list:refresh": [];
  notice: [message: string, level?: "info" | "error"];
}

const manager = createEventManager<AppEvents>();
```

- 事件表的值必须是**参数元组**（如 `[{ id: number }]` 或 `[]`）；泛型上同样允许 `type` 字面量，`interface` 不要求索引签名。
- 事件名类型是 `EventKey = string | symbol`；数字字面量不作为类型支持，请用字符串或 `Symbol`。
- 默认事件表 `EventMap = Record<EventKey, any[]>`，即未传泛型时接受任意 `string` / `symbol` 事件名。
- 内部辅助类型 `EventArgs<T, K> = T[K] & any[]` 让没有索引签名的 `interface` 事件表也能被 rest 参数推导；该类型不从入口导出。
- 运行时事件名走 `Map`，任意 key（包括空字符串、`null`、对象）都不会抛错；TypeScript 类型仅约束编译期。

## 注册与卸载

### `on(event, handler)`

- 按 handler 引用去重（`Set` 语义）：同一函数在同一事件上重复 `on` 只保留一份。
- 返回卸载函数，只移除本次注册，幂等；不反查同一 handler 的 `once` 包装。
- handler 非函数时不注册，返回幂等空卸载函数。

### `once(event, handler)`

- 触发前先移除自身再执行 handler：handler 抛错也不会残留。
- 未触发时可以用原始 handler 通过 `off(event, originalHandler)` 卸载（内部用 `Symbol` 标记原始 handler 反查）。
- `once` 返回的卸载函数只卸载对应的那一个包装，复用 `on` 的 O(1) 定向删除。
- 同一原始 handler 多次 `once()` 会注册多份包装，每次触发都执行（与 `on` 的去重语义不同）。

### `off(event, handler?)`

- 不传 handler（`undefined`）：卸载该事件全部监听器。
- 传 handler：移除直接注册的，以及原始 handler 匹配的 once 包装。
- 传 `null` / 非函数：忽略，不清空、不误删。
- 内部直接遍历 `Set` 边删，不分配快照数组。

### `clear(event?)` 与调试方法

- `clear()` 不传参数清空全部监听器；`clear(event)` 只清空指定事件。用于 App 销毁 / SSR 请求结束兜底。
- `listenerCount(event)` 返回当前事件的监听器数量；`hasListeners(event)` 等价于 `listenerCount(event) > 0`。

## 派发语义

`emit(event, ...args)` 是同步派发：

- `emit` 返回即派发结束；handler 返回的 Promise 不会被 `await`，其 reject 也不会进 `onError`。
- 每个 handler 单独 `try/catch`，单个 handler 抛错不影响后续 handler。
- 派发使用**注册时刻的快照**（`Array.from(set)`）：派发期间新增的监听下次生效；派发期间 `off` / `clear` 的监听器本次仍可能执行。
- 嵌套 `emit` 会立即执行内层派发。
- 快照只在当前 `emit` 内使用，不复用缓冲，避免滞留上一轮 handler 引用。
- 事件的 payload 按契约原样透传（包括 `undefined`、`NaN`、`Infinity` 与对象引用），不做运行时类型校验。
- 事件名可以是 `string` 或 `symbol`；同名 `symbol` 与字符串互不影响，`Symbol("demo")` 只与同一个 Symbol 引用相等。

```ts
const order: string[] = [];
manager.on("outer", () => {
  order.push("outer:before");
  manager.emit("inner");
  order.push("outer:after");
});
manager.on("inner", () => order.push("inner"));
manager.emit("outer");
// ["outer:before", "inner", "outer:after"]
```

## 错误隔离与上报链

单个 handler 抛错时按固定优先级上报：

```text
自定义 onError（若提供）
  └─ 抛错 → logger.error（若配置）
              └─ 抛错 → console.error
未提供 onError：
  logger.error（若配置）
    └─ 抛错 → console.error
```

- 默认日志文案格式为 `[EventManager] Listener error for "<事件名>":`，第二个参数是原始错误对象。事件名是 `symbol` 时输出 `Symbol(描述)`，`toString` 抛错时输出 `<unstringifiable>`；自 `1.1.0` 起，日志中的事件名会转义双引号、反斜杠、换行 / 制表 / 其他控制字符（含 ESC）与 `%`（转义为 `%%`），普通事件名文案保持不变，避免日志注入与 `console` 格式化串替换。
- `onError` 自身抛错时，落回日志链，文案格式为 `[EventManager] onError callback failed for "<事件名>":`。
- 事件名格式化由 `describeEvent` 完成：`symbol` 输出 `Symbol(描述)`，普通值经 `String()` 转换，`toString` 抛错时输出 `<unstringifiable>`。
- 整个兜底链路（日志格式化 / logger / `console.error`）任何一环抛错都不会冒泡到 `emit`，也不会打断剩余 handler。
- 生产构建可能删除 `console.*`，错误上报应显式接入 `logger` 或 `onError`。

```ts
import { createEventManager } from "@vueboot/event";

const manager = createEventManager({
  onError: (error, event) => report(error, { event: String(event) }), // report 为业务上报函数
  logger: { error: (message, data) => report(data, { message }) },
});

manager.setLogger(undefined); // 恢复默认 console.error 行为
```

`EventManagerOptions` 的值校验：

- 构造选项为 `null` / `undefined` / 非对象 / 数组 / 字符串 / 数字 / 读取抛错的 Proxy 时，整体按默认选项处理；
- `onError` 非函数时忽略，回落到 `logger` → `console.error`；
- `logger` 缺少 `error` 方法（含 `null`、数组、`error` 非函数、读取 `error` 抛错的 Proxy）时忽略；
- `setLogger(logger)`：`undefined` 恢复默认；非法值保持当前 logger 不变，不覆盖已有配置。

## 公开方法与解构

构造函数在实例上绑定了全部公开方法（`on` / `once` / `off` / `emit` / `clear` / `listenerCount` / `hasListeners` / `setLogger`），因此可以安全解构或作为回调传递：

```ts
const { emit, on } = createEventManager();
const off = on("ready", () => console.log("ready"));
emit("ready"); // 不会丢失 this
off();
```

## 原型安全

事件名存储在 `Map` 中，不写入普通对象属性，因此 `__proto__`、`constructor`、`toString`、`hasOwnProperty`、`valueOf` 等名称可以正常注册、派发、卸载，不会污染或命中原型链。

## 性能约定

- `once` 自移除直接 `set.delete(wrapped)`，不经过 `off` 的全表反查；
- `once` 返回的卸载函数复用 `on` 的卸载函数，不经过 `off`；
- `off(event, handler)` 直接遍历 `Set` 边删；
- `emit` 每轮以 `Array.from(set)` 新建快照。

以上行为是性能契约的一部分，批量 once 派发与批量 EffectScope 卸载保持 O(n)，不要改回复用快照数组或经由 `off` 反查的实现。

## 已知边界

以下语义自 `0.3.0` 起即存在（其中 `undefined` 事件名哨兵、`once` 重复注册等自 `0.6.1` 起在文档与测试中明确固定），修改需要变更公共签名或破坏现有行为，留待后续 minor 版本处理：

- **`undefined` 事件名的哨兵歧义**：`clear()` 与 `clear(undefined)` 都清空全部监听器，因此 `clear` 无法只清空 `undefined` 事件名；`off(event, undefined)` 等同于清空指定事件（`event` 为 `undefined` 时只删除键为 `undefined` 的监听器，并非清空全部）；传具体 handler 的 `off(undefined, handler)` 仍可定向卸载。`undefined` 不在 `EventKey` 类型内，仅作为运行时 `Map` key 被接受。
- **`off` 不能只删直接注册**：`off(event, handler)` 会同时移除直接 `on` 的注册与原始 handler 匹配的 `once` 包装；要只移除直接注册，请使用 `on` 返回的卸载函数。
- **`off(event, null)` 不视为清空**：只有省略 handler 或显式传 `undefined` 才是清空语义，`null` / 非函数被忽略。自 `1.1.0` 起，`off` 读取 Proxy / 抛错 getter 函数的原始 handler 标记时按不匹配处理，不会中断其他监听卸载。
- **事件名不做运行时类型校验**：任意运行时 key 都由 `Map` 接受，文档仅约定使用 `string` / `symbol`。
- **带可选参数的元组事件存在 handler 类型限制**：事件表包含可选参数元组（如 `notice: [message: string, level?: "info" | "error"]`）时，`on` / `once` / `useEvent` 直接声明 `(message, level) => void` 两个参数会因 `EventArgs<T, K> = T[K] & any[]` 丢失可选性而报 TS 类型错误；当前请用 rest 参数解构 `(...args) => { const [message, level] = args; ... }`，或把参数改为必填（留待后续 minor 调整类型签名）。