# @vueboot/event API 参考

← [VueBoot](../../../README.md) · [Event 使用指南（README）](../README.md) · [CHANGELOG](./CHANGELOG.md)

本文件是接口参考（选项、签名、返回值、执行顺序、错误形状、边界条件），用户用法与快速开始看 [README](../README.md)。按主题拆分的深入说明见：

- [设计说明](./design.md)（核心设计、约束、依赖、适用与不适用场景）
- [事件核心与派发语义](./events.md)（事件表、注册 / 派发 / 卸载、once、错误隔离与上报链、边界）
- [Vue 集成与生命周期](./lifecycle.md)（EventPlugin、useEvent、EffectScope、KeepAlive / bfcache、eventBus 门面、`$event`）
- [多 App 与 SSR 隔离](./isolation.md)（活跃 manager、isolate、每请求实例、typed manager、core 子路径）

本包是 **Vue 3 类型安全事件总线**；主入口 `@vueboot/event` 依赖 `vue`（peer `^3.2.0`），子路径 `@vueboot/event/core` 零第三方依赖。协作者约束看 [AGENTS.md](../AGENTS.md)。

## 版本约定

`0.3.0` 是本包第一个公开版本；更早的版本号（初始发布 / 预发布线）在 npm 上已标记为弃用，不再作为可用版本出现。

本文件中的接口都自 `0.3.0` 起提供，表格的「版本」列即引入版本；
`0.5.0` 补齐公开入口入参兜底，`0.6.1` 增加异常安全的形状守卫、`setLogger` 缺失兜底与 JSDoc 补全，并明确 `once` 重复注册、`undefined` 事件名哨兵等边界语义。当前版本为 `1.1.2`（随 `fixed` 组同步版本，本包无功能变更）；`1.1.1` 与 `1.1.0`（预防性兜底加固，不新增公开接口、不改函数签名）及 `1.0.0` 均已发布（文档、测试与入参兜底整理，开发期告警文案统一英文，见 [CHANGELOG](./CHANGELOG.md)）。

## 入口与导出

主入口 `@vueboot/event` 对应 `src/index.ts`。`package.json` 入口元数据：`exports` 暴露 `.` 与 `./core`（两者均同时提供 `types` / `import` / `default`）以及 `./package.json`；`main` 指向 `./dist/index.js`；`files` 仅发布 `dist/`、`docs/`、`README.md`。

| 导出                    | 种类        | 说明                                                     | 版本  |
| ----------------------- | ----------- | -------------------------------------------------------- | ----- |
| `EventPlugin`           | 值          | Vue 插件对象，`app.use(EventPlugin, options?)` 安装      | 0.3.0 |
| `createEventManager`    | 值          | 创建 `EventManager` 的工厂函数                           | 0.3.0 |
| `EventManager`          | 值（class） | 事件管理器核心，零运行时依赖                             | 0.3.0 |
| `eventBus`              | 值          | 门面对象，每次调用实时转发到活跃 manager                 | 0.3.0 |
| `useEvent`              | 值          | 组件内注册监听，随 EffectScope 自动清理                  | 0.3.0 |
| `useEventOnce`          | 值          | 同 `useEvent`，只触发一次                                | 0.3.0 |
| `useEventManager`       | 值          | 组件内取出当前 manager（inject 优先）                    | 0.3.0 |
| `setActiveEventManager` | 值          | 手动设置模块级活跃 manager                               | 0.3.0 |
| `getActiveEventManager` | 值          | 读取活跃 manager，未设置时懒初始化                       | 0.3.0 |
| `EVENT_MANAGER_KEY`     | 值          | `InjectionKey<EventManager<any>>`，provide / inject 的键 | 0.3.0 |
| `EventPluginOptions`    | 类型        | `EventPlugin` 安装选项（`manager` / `isolate` / `logger`） | 0.3.0 |
| `EventManagerOptions`   | 类型        | 构造选项                                                 | 0.3.0 |
| `EventLogger`           | 类型        | `{ error(message: string, data?: unknown): void }`       | 0.3.0 |
| `EventHandler`          | 类型        | `(...args: any[]) => void`                               | 0.3.0 |
| `EventKey`              | 类型        | `string \| symbol`                                       | 0.3.0 |
| `EventMap`              | 类型        | `Record<EventKey, any[]>`，默认事件表                    | 0.3.0 |

安装插件后，组件实例上还会注入全局属性 `$event`（类型见 `ComponentCustomProperties`），模板与选项式 API 中可直接使用。

子路径 `@vueboot/event/core` 对应 `src/core.ts`，只导出 `EventManager`、`createEventManager` 与上表中的五个核心类型（`EventManagerOptions` / `EventLogger` / `EventHandler` / `EventKey` / `EventMap`，不含 `EventPluginOptions`）。该子路径自 `0.3.0` 起提供。

该入口的边界：

- 不 import `vue`，产物 `dist/core.js` 中不会出现 `from "vue"`；
- 不含 `EventPlugin`、`useEvent`、`useEventOnce`、`useEventManager`、`eventBus`、`setActiveEventManager`、`getActiveEventManager`、`EVENT_MANAGER_KEY`；
- 适用于 Node 脚本、Worker、纯逻辑层等不需要 Vue 的场景。

## EventManager

```ts
class EventManager<T extends object = EventMap> {
  constructor(options?: EventManagerOptions);
}
```

自 `0.3.0` 起提供。

构造函数在实例上绑定了全部公开方法（`on` / `once` / `off` / `emit` / `clear` / `listenerCount` / `hasListeners` / `setLogger`），因此可以安全解构或作为回调传递：

```ts
const { emit, on } = createEventManager();
emit("ready"); // 不会丢失 this
```

### EventManagerOptions

| 选项      | 类型                                        | 默认 | 说明                                                               | 版本  |
| --------- | ------------------------------------------- | ---- | ------------------------------------------------------------------ | ----- |
| `onError` | `(error: unknown, event: EventKey) => void` | 无   | handler 抛错时的回调，优先级高于 `logger`                          | 0.3.0 |
| `logger`  | `EventLogger`                               | 无   | 任何带 `error(message, data)` 的对象；未配置时使用 `console.error` | 0.3.0 |

错误上报优先级为 `onError` → `logger.error` → `console.error`：仅在当前环节未配置或抛错时进入下一环，任一环抛错都不会冒泡到 `emit`。

### createEventManager

```ts
function createEventManager<T extends object = EventMap>(
  options?: EventManagerOptions,
): EventManager<T>;
```

自 `0.3.0` 起提供。

`T` 是事件表：key 为事件名，value 为 handler 参数元组。不传时等价于 `new EventManager()`。

### 公开方法

| 方法            | 签名                                                                                        | 返回         | 说明                                                             | 版本  |
| --------------- | ------------------------------------------------------------------------------------------- | ------------ | ---------------------------------------------------------------- | ----- |
| `on`            | `on<K extends keyof T & EventKey>(event: K, handler: (...args: EventArgs<T, K>) => void)`   | `() => void` | 注册监听；返回函数只卸载本次注册，可重复调用                     | 0.3.0 |
| `once`          | `once<K extends keyof T & EventKey>(event: K, handler: (...args: EventArgs<T, K>) => void)` | `() => void` | 一次性监听；返回函数卸载对应的包装                               | 0.3.0 |
| `off`           | `off<K extends keyof T & EventKey>(event: K, handler?: (...args: EventArgs<T, K>) => void)` | `void`       | 不传 handler 清空该事件；传 handler 移除直接注册与对应 once 包装 | 0.3.0 |
| `emit`          | `emit<K extends keyof T & EventKey>(event: K, ...args: EventArgs<T, K>)`                    | `void`       | 同步派发，支持多参数                                             | 0.3.0 |
| `clear`         | `clear(event?: EventKey)`                                                                   | `void`       | 不传参数清空全部监听器                                           | 0.3.0 |
| `listenerCount` | `listenerCount(event: EventKey)`                                                            | `number`     | 当前事件的监听器数量                                             | 0.3.0 |
| `hasListeners`  | `hasListeners(event: EventKey)`                                                             | `boolean`    | 是否有监听器（等价 `listenerCount > 0`）                         | 0.3.0 |
| `setLogger`     | `setLogger(logger?: EventLogger)`                                                           | `void`       | 运行时替换日志实例；传 `undefined` 恢复 `console.error`          | 0.3.0 |

`EventArgs<T, K> = T[K] & any[]` 是内部辅助类型，不从入口导出，仅用于让 `interface` 声明的事件表也能被 rest 参数推导。

## EventPlugin

`app.use(EventPlugin, options?)`，选项 `EventPluginOptions`：

| 选项      | 类型                | 默认         | 说明                                                              | 版本  |
| --------- | ------------------- | ------------ | ----------------------------------------------------------------- | ----- |
| `manager` | `EventManager<any>` | 活跃 manager | 显式指定实例；不传 / 传 `null` 时使用（或懒初始化 / 重建）模块级活跃 manager；非 `null` 的非法值（含数组、读取属性抛错）回退活跃 manager 并告警（0.5.0 起） | 0.3.0 |
| `isolate` | `boolean`           | `false`      | 严格 `true` 生效：传入 `manager` 时只 provide、不修改活跃指针；未传 `manager` 时仍通过 `getActiveEventManager()` 复用（可能懒初始化 / 重建）活跃实例，唯一可见效果是抑制非浏览器环境的 SSR 提示（0.5.0 起仅严格 `true` 生效）。自 `1.1.0` 起，`isolate: true` 且未传独立 `manager` 时开发期告警提示未隔离 | 0.3.0 / 1.1.0 |
| `logger`  | `EventLogger`       | 无           | 安装时调用 `manager.setLogger(logger)`，替换 `console.error` 兜底；manager 缺少 `setLogger` 或读取抛错时忽略该选项并告警（0.6.1 起）；`logger` 自身非法时由 `setLogger` 静默忽略 | 0.3.0 |

> 类型签名说明：`manager` 在类型上为 `EventManager<any>`（不接受 `null`），`logger` 为 `EventLogger`；运行时对 `null` / 非法值的兜底见「入参兜底」，类型签名放宽留待后续 minor 版本。

安装顺序（与 `src/index.ts` 一致）：

0. 校验 `app` 形状（`provide` 为函数、`config.globalProperties` 为对象）；非法则告警并跳过安装；
1. 读取 options（`null` / 非对象 / 数组 / 读取抛错 → 按空选项）；`manager` 未传 / 传 `null` → 当前活跃实例；非 `null` 的非法 manager（含数组、读取属性抛错）→ 告警并回退当前活跃实例；
2. `logger` 非 `null` / `undefined` 且 manager 具备函数类型 `setLogger` 才调用（`setLogger` 自身抛错不中断安装）；缺少 `setLogger` 或读取抛错时告警并忽略该选项；
3. 非浏览器环境且未开 `isolate` → dev 警告（“非浏览器”自 `1.1.0` 起在安装时按需判断 `typeof window !== 'undefined'`，读取抛错按非浏览器处理）；`isolate: true` 但未传独立 `manager` 时同样 dev 警告；
4. `app._instance` 存在（已 mount）→ dev 警告（`_instance` 读取抛错按未挂载处理）；
5. `app.provide(EVENT_MANAGER_KEY, manager)`（`provide` 抛错时告警并跳过安装，不切换活跃指针）；
6. 挂 `app.config.globalProperties.$event = normalizeEventManager(manager)`（赋值抛错，如冻结 `globalProperties`，只告警不抛出）；
7. 未开 `isolate` → `setActiveEventManager(manager)`。

必须在 `app.mount()` 之前安装：mount 之后再 `app.use` 只会在开发环境告警，已创建组件的监听可能注册在旧实例上，事件静默丢失。警告本身不改变运行时行为。

## useEvent / useEventOnce / useEventManager

```ts
function useEvent<
  T extends object = EventMap,
  K extends keyof T & EventKey = keyof T & EventKey,
>(
  event: K,
  handler: (...args: T[K] & any[]) => void,
  manager?: EventManager<T>,
): () => void;

function useEventOnce<
  T extends object = EventMap,
  K extends keyof T & EventKey = keyof T & EventKey,
>(
  event: K,
  handler: (...args: T[K] & any[]) => void,
  manager?: EventManager<T>,
): () => void;

function useEventManager(): EventManager<any>;
```

自 `0.3.0` 起提供。

- 返回值是卸载函数，支持手动提前 `off()`；重复调用无害。自 `1.1.0` 起，若自定义 `manager.on` / `manager.once` 返回非函数，回落为幂等空函数并输出 dev 警告（避免 EffectScope 停止时清理阶段抛 `TypeError` 中断后续 cleanup）。
- 第三个参数是 manager，显式指定后不再走 inject / 活跃实例，适合测试或局部覆盖；传入类型化 manager 时 handler 参数随之推导。运行时 `undefined` / `null` 走默认路径（`null` 不在当前类型签名内，需断言）；非 `null` 且形状非法时回退活跃实例并输出 dev 警告。
- `useEventManager()` 优先 `inject(EVENT_MANAGER_KEY)`：组件内未 provide 时回退到活跃 manager 并输出 dev 警告；provide 了但值非法（缺少 `on` / `once` / `off` / `emit`）时同样回退并输出另一条 dev 警告；组件外调用直接返回活跃 manager，不告警。
- 必须在 setup 同步阶段（或 `effectScope` 内）调用。没有当前 EffectScope 时退化为手动模式并输出 dev 警告，不会自动清理。
- 非法 handler（非函数）检查在解析 manager / 检查 EffectScope 之前完成：不注册、不输出 manager / scope 告警，直接返回幂等空卸载函数。

## eventBus 门面

```ts
const eventBus: {
  on(event: EventKey, handler: (...args: any[]) => void): () => void;
  once(event: EventKey, handler: (...args: any[]) => void): () => void;
  off(event: EventKey, handler?: (...args: any[]) => void): void;
  emit(event: EventKey, ...args: any[]): void;
  clear(event?: EventKey): void;
  listenerCount(event: EventKey): number;
  hasListeners(event: EventKey): boolean;
};
```

自 `0.3.0` 起提供。

- 每个方法每次调用都实时读取活跃 manager，`setActiveEventManager()` 切换后立即生效，不存在模块绑定快照问题。
- 门面不带泛型，事件名与参数是宽类型；需要类型推导时直接持有 manager。
- 活跃 manager 未设置时，`getActiveEventManager()` 会懒创建一个，因此未安装插件调用门面也不会报错。
- 门面没有 `setLogger`，替换日志请操作 manager 实例。

## 类型约束

```ts
type EventKey = string | symbol;
type EventMap = Record<EventKey, any[]>;
type EventHandler = (...args: any[]) => void;
interface EventLogger {
  error(message: string, data?: unknown): void;
}
```

- 事件表既可以是 `interface`，也可以是 `type` 字面量，值必须是参数元组；`interface` 不要求索引签名。
- 带可选参数的元组事件（如 `notice: [message: string, level?: "info" | "error"]`）当前建议在 handler 中用 rest 参数解构，直接声明 `(message, level)` 两个参数会因 `EventArgs<T, K>` 的可选/必填类型不兼容报错（已知类型限制，见「边界条件（已知限制）」）。
- 事件名不支持数字字面量，请用 `string` / `symbol`。
- `EventManager<any>` 会丢失事件名与参数的推导；需要类型时用 `createEventManager<AppEvents>()`，并把 typed manager 作为 `useEvent` 第三个参数或 `EventPluginOptions.manager` 传入。

## 行为约定

以下语义是稳定契约，升级前请确认仍然成立。

### 同步派发与派发快照

- `emit` 按监听器注册顺序同步执行全部监听器，返回即派发结束。
- handler 返回的 Promise 不会被 `await`，其 reject 也不会进 `onError`；异步错误请自行 `try/catch`。
- 派发使用注册时刻的快照：派发期间新增的监听器下次生效，派发期间 `off` 的监听器本次仍可能执行。
- 嵌套 `emit` 会立即执行内层派发。

### once

- `once` 在触发前先移除自身再执行 handler，因此 handler 抛错也不会残留。
- 未触发时可以用原始 handler 通过 `off(event, originalHandler)` 卸载（内部用 `Symbol` 标记原始 handler 反查）。
- `once` 返回的卸载函数只卸载对应的那一个包装。
- 同一 handler 多次 `once()` 会注册多份包装，每次触发都会执行；这与 `on` 的 Set 去重语义不同。

### 监听器去重与卸载边界

- `on` 按 handler 引用去重（`Set` 语义）：同一函数在同一事件上重复注册只保留一份；`off(event, handler)` 一次移除该 handler 的全部注册。
- `useEvent` / `useEventOnce` 每次调用都注册独立包装，不做去重：多个组件或 composable 复用同一个 handler 互不影响。
- 代价：`manager.off(event, 原 handler)` 卸不掉 `useEvent` 注册的监听，必须使用它返回的 `off()`。
- `on` 返回值只移除本次注册，不反查同一 handler 的 once 包装；按 handler 移除全部注册（含 once 包装）用 `off(event, handler)`。

### 错误隔离

- 单个 handler 抛错不会中断后续 handler。
- 上报优先级：`onError` → `logger.error` → `console.error`；未配置 `onError` 时直接走 `logger.error` → `console.error`。
- 默认日志文案为 `[EventManager] Listener error for "<事件名>":`，第二个参数为原始错误对象；事件名是 `symbol` 时输出 `Symbol(描述)`，`toString` 抛错时输出 `<unstringifiable>`。自 `1.1.0` 起，日志中的事件名会做转义：普通事件名（如 `demo`）保持原样，双引号、反斜杠、换行 / 制表 / 其他 C0 控制字符（含 ESC）分别转义为 `\"`、`\\`、`\n` / `\t` / `\uXXXX`，`%` 转义为 `%%`，防止事件名来自外部输入时造成日志注入或 `console` 格式化串替换。
- 错误对象按原引用透传给 `onError` / `logger.error` / `console.error`，本包不做脱敏或序列化；敏感信息请在上报回调或 `logger` 实现中自行处理。
- `onError` 自身抛错时退回 `logger.error`（文案 `[EventManager] onError callback failed for "<事件名>":`），仍失败则 `console.error`；整个兜底链路（含事件名格式化）包在 `try` 中，任何环节抛错都不会冒泡到 `emit`。
- 生产构建可能删除 `console.*`，错误上报应显式接入 `logger` 或 `onError`。

### 入参兜底

自 `0.5.0` 起，公开入口对非法入参做静默兜底，不因类型错误中断调用：

- `createEventManager(options)`：`options` 为 `null` / `undefined` / 非对象 / 数组 / 基础类型 / 读取抛错的 Proxy 按空选项处理；`onError` / `logger` 类型不符（含 `logger.error` 非函数、读取抛错）回落默认上报链路；自 `1.1.0` 起只读取自有属性（`Object.prototype` 上继承的 `onError` / `logger` 不生效）。
- `setLogger(logger)`：`undefined` 恢复默认；非法值（含 `null`、数组、缺少 `error` 方法、读取 `error` 抛错的 Proxy）保持原配置，不覆盖已有 logger。
- `on` / `once` / `off`：handler 非函数时不注册（`on` / `once` 返回幂等空卸载函数，`off` 忽略），不会在派发时反复触发错误上报。`off(event, null)` 不视为清空。自 `1.1.0` 起 `off` 读取 `once` 包装的原始 handler 标记时包 `try/catch`，Proxy 函数抛错按不匹配处理，不中断其他监听卸载。
- `useEvent` / `useEventOnce`：非法 handler 不注册；`manager` 为 `null` / `undefined` 用默认，非法对象回退活跃 manager 并告警。
- `useEventManager`：`inject` 返回非法 manager 时回退活跃实例；`setActiveEventManager` 忽略非法值（含数组与读取抛错的 Proxy）；`getActiveEventManager` 在活跃指针被污染（形状残缺）时自动重建默认实例。自 `1.1.0` 起，只实现 `on` / `once` / `off` / `emit` 的自定义 manager 在门面、`useEventManager`、`EventPlugin` 的 `$event` 与 `getActiveEventManager` 消费点补齐 `clear`（空操作）/ `listenerCount`（`0`）/ `hasListeners`（`false`），并在缺失时输出一次 dev 告警（`isEventManagerLike` 本身不收紧，兼容既有自定义适配器）。
- `EventPlugin.install`：`options` 为 `null` / 非对象 / 数组 / 读取抛错按空对象处理；自 `1.1.0` 起只读取自有属性（继承的 `manager` / `logger` / `isolate` 不生效）；非 app 形态（含数组、读取属性抛错）跳过安装并告警；非 `null` 的非法 `manager` 回退活跃实例并告警；manager 无 `setLogger` 时忽略 `logger`；`setLogger` 自身抛错不中断安装；`isolate` 仅严格 `true` 生效；`app.provide` 抛错时告警并跳过安装、不切换活跃指针；`globalProperties.$event` 赋值抛错（如冻结对象）时告警但不抛出。
- `EventPlugin` 的 `logger` 选项在 manager 具备 `setLogger` 时原样交给 `setLogger`：非法 `logger`（如缺少 `error` 方法、`error` 非函数、读取抛错）由 `setLogger` 静默忽略，保持 manager 当前配置且不告警；`logger` 为 `null` / `undefined` 时不调用 `setLogger`、不告警。
- 自 `0.6.1` 起，`EventPlugin` 的 `manager` 具备 `on` / `once` / `off` / `emit` 但缺少
  `setLogger`（或读取 `setLogger` 抛错）时，忽略 `logger` 选项并输出 dev 告警
  （生产构建静默），不抛原生 `TypeError`。
- 自 `0.6.1` 起，形状守卫（`isEventManagerLike` / `isEventLogger` / `isAppLike`）与 options 读取对 Proxy / 抛错 getter 异常安全：读取抛错按非法值处理，静默兜底。
- `warnDev` 对非字符串消息（`symbol` / `toString` 抛错对象）、`console.warn` 缺失或抛错、`process.env` 读取抛错均安全兜底；`console` 不存在或 `console.warn` 非函数时静默跳过输出。
- 事件名仍允许任意运行时 key（`Map` 语义，包括空字符串、`undefined` 等）；`emit` 的 payload 按契约原样透传（含 `NaN` / `Infinity` / `undefined`），不做类型校验。
- 类型签名说明：`EventManager` 构造选项、`createEventManager`、`setLogger`、`EventPluginOptions` 与 `useEvent` / `useEventOnce` 的 `manager` 参数在运行时接受 `null` / 非法值并按上述规则兜底，但当前 TypeScript 签名尚未全部放宽为 `| null`（如 `manager?: EventManager<T>`、`setLogger(logger?: EventLogger)`）；调用方传 `null` 需类型断言，签名放宽留待后续 minor 版本。

### 边界条件（已知限制）

以下语义自 `0.3.0` 起即存在（其中 `undefined` 事件名哨兵、`once` 重复注册等自 `0.6.1` 起在文档与测试中明确固定），需要修改公共签名或破坏性行为，留待后续 minor 版本处理。

- **`undefined` 事件名的哨兵歧义**：`clear()` 与 `clear(undefined)` 都清空全部，因此无法用 `clear` 只清空 `undefined` 事件名的监听器；`off(event, undefined)` 等同于清空该事件（当 `event` 为 `undefined` 时只删除键为 `undefined` 的监听器，并非清空全部）；传具体 handler 的 `off(undefined, handler)` 仍可定向卸载。`undefined` 不在 `EventKey` 类型内，仅作为运行时 `Map` key 被接受。
- **`off` 不能只删直接注册**：`off(event, handler)` 会同时移除直接 `on` 的注册与原始 handler 匹配的 `once` 包装；要只移除直接注册，请使用 `on` 返回的卸载函数。
- **`off(event, null)` 忽略**：只有省略 handler 或显式传 `undefined` 才是清空语义；`null` / 非函数既不匹配 handler 也不清空事件。
- **`once` 重复注册不去重**：同一原始 handler 多次 `once()` 会注册多份包装，每次触发都执行；`off(event, 原始 handler)` 可一次全部移除。`on` 则按引用去重（`Set` 语义）。
- **`on` 返回的卸载函数不反查 once**：`on` 返回的 `off()` 只移除本次注册，不连带同一 handler 的 once 包装；要按 handler 移除全部注册请用 `off(event, handler)`。
- **事件名不做运行时类型检查**：`Map` 接受任意 key；`emit` 的 payload（含 `NaN` / `Infinity` / `undefined`）原样透传。
- **`useEvent` 注册必须用返回值卸载**：`useEvent` / `useEventOnce` 每次注册独立包装，`manager.off(event, 原 handler)` 无法卸载，需调用返回的卸载函数。
- **`onActivated` / 异步回调中调用 `useEvent` 退化为手动模式**：没有当前 EffectScope，输出 dev 警告且不会随组件卸载自动清理。
- **带可选参数的元组事件存在 handler 类型限制**：事件表包含可选参数元组（如 `notice: [message: string, level?: "info" | "error"]`）时，`on` / `once` / `useEvent` 直接声明 `(message, level) => void` 两个参数会因 `EventArgs<T, K> = T[K] & any[]` 丢失可选性而报 TS 类型错误；当前请用 rest 参数解构 `(...args) => { const [message, level] = args; ... }`，或把参数改为必填（留待后续 minor 调整类型签名）。

### EffectScope 与生命周期

- `useEvent` / `useEventOnce` 在当前 EffectScope 内注册时通过 `onScopeDispose` 自动 `off`；组件卸载会停止其 scope。
- `<KeepAlive>` 缓存期间组件未卸载，监听保留（deactivated 不触发清理）。
- 页面切后台 / bfcache（微信 H5 返回、iOS 侧滑返回）同样不触发清理；需要按可见性暂停时在 `onDeactivated` / `pagehide` 中手动 `off()` 并重新注册。
- scope 之外调用（`setTimeout`、`await` 之后）退化为手动模式，只在开发环境告警。

### 原型安全与浏览器基线

- 事件名存储在 `Map` 中，`__proto__`、`constructor` 等名称可正常工作，不会被原型链污染。
- 自 `1.1.0` 起仅在 `EventPlugin.install` 时按需用 `typeof window !== 'undefined'` 探测浏览器环境（读取抛错按非浏览器处理），其余运行时不访问 DOM / `window`，只用 `Map` / `Set` / `Symbol` / `Array.from`；PC 浏览器、移动端 H5、微信内置浏览器行为一致。
- 构建目标 ES2020，兼容范围由使用方的 Vite / 构建配置决定。
- dev 提示只在非生产构建输出，同一条文案只打印一次，且不改变运行时行为。

### 开发期警告

`warnDev` 输出前缀为 `[@vueboot/event] `，仅在 `isProductionEnv()` 判定为非生产构建时调用 `console.warn`；同一条完整文案只输出一次（模块级去重表），且不改变运行时行为。`process.env` 读取抛错按非生产处理；非字符串消息（`symbol` / `toString` 抛错对象）转换失败时静默返回；`console` 不存在、`console.warn` 非函数或抛错时静默跳过或吞掉异常。

| 文案关键词 | 触发条件 |
| --- | --- |
| `EventPlugin install failed` / `invalid app argument` | `EventPlugin.install` 收到非 app 形状（`null` / 非对象 / 数组 / 缺 `provide` 或 `config.globalProperties` / 属性读取抛错），跳过安装 |
| `Invalid manager option` | 插件 `manager` 选项非 `null` / `undefined` 且缺少 `on` / `once` / `off` / `emit`，回退活跃实例 |
| `missing the setLogger method` | 插件 `logger` 选项非 `null` / `undefined`，但 manager 无函数类型 `setLogger` 或读取抛错，忽略 `logger` |
| `Non-browser environment detected` / `SSR / multi-app` | 安装时检测不到 `window` 且 `isolate` 非严格 `true` |
| `without a dedicated manager` | `isolate: true` 但未传独立 `manager`（仍复用共享活跃实例，不构成隔离） |
| `missing clear / listenerCount / hasListeners` | 自定义 manager 只实现 4 个核心方法，已补齐辅助方法默认实现 |
| `invalid unsubscribe value` | 自定义 manager 的 `on` / `once` 返回非函数，已回落为空卸载函数 |
| `app.provide` / `$event` | 安装时 `provide` 或 `globalProperties.$event` 写入失败（已兜底，不抛出） |
| `installed after app.mount()` | `EventPlugin.install` 时 `app._instance` 存在（读取抛错按未挂载处理，不告警） |
| `was not provided` | 组件内 `useEventManager()` 注入不到 `EVENT_MANAGER_KEY` |
| `Invalid EventManager provide value` | 组件内 `useEventManager()` 注入到真值但形状非法的值 |
| `outside an EffectScope` | 合法 handler 的 `useEvent` / `useEventOnce` 在没有当前 EffectScope 时调用 |
| `Invalid manager argument` | `useEvent` / `useEventOnce` 显式传入非 `null` / `undefined` 的非法 manager，回退活跃实例 |

> 注入结果为假值（未 provide 时的 `null`，或直接 provide 的 `undefined` / `0` / `""` 等）只触发「`was not provided`」；显式传 `manager: null` / `undefined` 不触发「`Invalid manager argument`」。

## 活跃 manager 与隔离

- `getActiveEventManager()`：读取模块级活跃 manager，未设置或活跃指针被污染（形状残缺）时创建默认实例。
- `setActiveEventManager(manager)`：手动设置活跃 manager（测试、多 App 主实例）；非法值静默忽略。
- `EventPlugin` 安装时默认把 `manager` 同步为活跃实例，因此组件注入与 `eventBus` 门面共用同一个 manager。
- `{ manager, isolate: true }` 只 `provide`、不修改活跃指针：组件内 `useEvent` 拿到隔离实例，门面仍指向原实例，此时不要使用 `eventBus`。
- **仅 `isolate: true` 不构成隔离**：未传 `manager`（或 `manager` 非法回退）时，插件仍通过 `getActiveEventManager()` 取共享活跃实例，所有请求 / App 共用同一个实例；`isolate: true` 的唯一效果是抑制 SSR 提示（自 `1.1.0` 起开发期会告警）。SSR / 多 App 必须为每个请求 / App 传入独立的 `createEventManager()`。
- 多 App（微前端）场景：每个 app 传独立 `manager` 并开 `isolate`，避免后安装的 app 覆盖全局指针。
- SSR：每个请求 `createSSRApp` + `createEventManager()` + `isolate: true`，组件内只用 `useEvent` / `inject`。活跃 manager 是模块级变量，并发请求会互相覆盖，SSR 下禁止使用 `eventBus` 门面。
- 依赖去重（`1.1.0` 文档警示）：`EVENT_MANAGER_KEY` 是模块求值时的 `Symbol(...)`，若运行时存在多份 `@vueboot/event` 副本，各副本的 key 与活跃实例互不可见，`inject` 失败会静默回退到本副本实例导致监听挂错管理器；请确保依赖树只装一份（如检查 `pnpm why @vueboot/event`），跨副本 `Symbol.for` 方案留待 `2.0.0` 评估。
- **隔离不是安全边界（`1.1.0` 文档警示）**：`EVENT_MANAGER_KEY` / `setActiveEventManager` 公开导出，`emit` 无来源认证，同源 JS 可 `inject` / `provide` 获取或替换 manager。隔离用于多 App / SSR 正确性，不是权限或信任边界；需要认证事件来源请在业务层使用不可伪造的凭据或私有闭包校验。
