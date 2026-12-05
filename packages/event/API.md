# @vueboot/event API 参考

> ← [VueBoot](../../README.md) · [Event 使用指南（README）](./README.md)
>
> 本文件是接口参考，用户用法看 README；协作者约束看 AGENTS.md。

## 版本约定

`0.3.0` 是本包第一个公开版本；更早的版本号（初始发布 / 预发布线）在 npm 上已标记为弃用，不再作为可用版本出现。

本文件中的接口都自 `0.3.0` 起提供，表格的「版本」列即引入版本；
`0.5.0` 补齐入参兜底，`0.6.1` 增加异常安全的形状守卫与 `setLogger` 缺失兜底。

## 入口与导出

主入口 `@vueboot/event` 对应 `src/index.ts`。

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

子路径 `@vueboot/event/core` 对应 `src/core.ts`，只导出 `EventManager`、`createEventManager` 与上表的五个类型（`EventManagerOptions` / `EventLogger` / `EventHandler` / `EventKey` / `EventMap`）。该子路径自 `0.3.0` 起提供。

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

错误上报链路固定为 `onError` → `logger.error` → `console.error`，任一环抛错都继续向下回落，不会冒泡到 `emit`。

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
| `manager` | `EventManager<any>` | 活跃 manager | 显式指定实例；不传时使用（或懒初始化）模块级活跃 manager          | 0.3.0 |
| `isolate` | `boolean`           | `false`      | `true`：只 provide，不修改活跃指针，并抑制非浏览器环境的 SSR 提示；不传 `manager` 时也影响该提示 | 0.3.0 |
| `logger`  | `EventLogger`       | 无           | 安装时调用 `manager.setLogger(logger)`，替换 `console.error` 兜底 | 0.3.0 |

安装顺序（与 `src/index.ts` 一致）：

0. 校验 `app` 形状；非法则告警并跳过安装；
1. 读取 options（`null` / 非对象 / 读取抛错 → 按空选项）；`manager` 未传或非法 → 当前活跃实例；
2. 有 `logger` 且 manager 具备 `setLogger` 才调用；缺少 `setLogger` 时告警并忽略该选项；
3. 非浏览器环境且未开 `isolate` → dev 警告；
4. `app._instance` 存在（已 mount）→ dev 警告；
5. 未开 `isolate` → `setActiveEventManager(manager)`；
6. `app.provide(EVENT_MANAGER_KEY, manager)`，并挂 `app.config.globalProperties.$event`。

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

- 返回值是卸载函数，支持手动提前 `off()`；重复调用无害。
- 第三个参数是 manager，显式指定后不再走 inject / 活跃实例，适合测试或局部覆盖；传入类型化 manager 时 handler 参数随之推导。
- `useEventManager()` 优先 `inject(EVENT_MANAGER_KEY)`，组件内未 provide 时回退到活跃 manager 并输出 dev 警告。
- 必须在 setup 同步阶段（或 `effectScope` 内）调用。没有当前 EffectScope 时退化为手动模式并输出 dev 警告，不会自动清理。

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
- 事件名不支持数字字面量，请用 `string` / `symbol`。
- `EventManager<any>` 会丢失事件名与参数的推导；需要类型时用 `createEventManager<AppEvents>()`，并把 typed manager 作为 `useEvent` 第三个参数或 `EventPluginOptions.manager` 传入。

## 行为约定

以下语义是稳定契约，升级前请确认仍然成立。

### 同步派发与派发快照

- `emit` 同步执行全部监听器，返回即派发结束。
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
- 上报优先级：`onError` → `logger.error` → `console.error`。
- `onError` 自身抛错时退回 `logger.error`，仍失败则 `console.error`；整个兜底链路（含事件名格式化）包在 `try` 中，任何环节抛错都不会冒泡到 `emit`。
- 生产构建可能删除 `console.*`，错误上报应显式接入 `logger` 或 `onError`。

### 入参兜底

自 `0.5.0` 起，公开入口对非法入参做静默兜底，不因类型错误中断调用：

- `createEventManager(options)`：`options` 为 `null` / 非对象按空选项处理；`onError` / `logger` 类型不符回落默认上报链路。
- `setLogger(logger)`：`undefined` 恢复默认；非法值保持原配置，不覆盖已有 logger。
- `on` / `once` / `off`：handler 非函数时不注册（`on` / `once` 返回幂等空卸载函数，`off` 忽略），不会在派发时反复触发错误上报。
- `useEvent` / `useEventOnce`：非法 handler 不注册；`manager` 为 `null` / `undefined` 用默认，非法对象回退活跃 manager 并告警。
- `useEventManager`：`inject` 返回非法 manager 时回退活跃实例；`setActiveEventManager` 忽略非法值。
- `EventPlugin.install`：`options` 为 `null` / 非对象按空对象处理；非 app 形态跳过安装并告警；非法 `manager` 回退活跃实例；`isolate` 仅严格 `true` 生效。
- 自 `0.6.1` 起，`EventPlugin` 的 `manager` 具备 `on` / `once` / `off` / `emit` 但缺少
  `setLogger`（或读取 `setLogger` 抛错）时，忽略 `logger` 选项并输出 dev 告警
  （生产构建静默），不抛原生 `TypeError`。
- 自 `0.6.1` 起，形状守卫（`isEventManagerLike` / `isEventLogger` / `isAppLike`）与 options 读取对 Proxy / 抛错 getter 异常安全：读取抛错按非法值处理，静默兜底。
- 事件名仍允许任意运行时 key（`Map` 语义）；`emit` 的 payload 按契约原样透传，不做类型校验。

### 边界条件（已知限制）

以下语义在 `0.6.1` 中保持现状；需要修改公共签名或破坏性行为，留待后续 minor 版本处理。

- **`undefined` 事件名的哨兵歧义**：`clear()` 与 `clear(undefined)` 都清空全部，`off(event, undefined)` 也等同于清空该事件，因此无法定向清空 / 卸载 `undefined` 事件名；传具体 handler 的 `off(undefined, handler)` 仍可定向卸载。
- **`off` 不能只删直接注册**：`off(event, handler)` 会同时移除直接 `on` 的注册与原始 handler 匹配的 `once` 包装；要只移除直接注册，请使用 `on` 返回的卸载函数。

### EffectScope 与生命周期

- `useEvent` / `useEventOnce` 在当前 EffectScope 内注册时通过 `onScopeDispose` 自动 `off`；组件卸载会停止其 scope。
- `<KeepAlive>` 缓存期间组件未卸载，监听保留（deactivated 不触发清理）。
- 页面切后台 / bfcache（微信 H5 返回、iOS 侧滑返回）同样不触发清理；需要按可见性暂停时在 `onDeactivated` / `pagehide` 中手动 `off()` 并重新注册。
- scope 之外调用（`setTimeout`、`await` 之后）退化为手动模式，只在开发环境告警。

### 原型安全与浏览器基线

- 事件名存储在 `Map` 中，`__proto__`、`constructor` 等名称可正常工作，不会被原型链污染。
- 运行时不访问 DOM / `window`，只用 `Map` / `Set` / `Symbol` / `Array.from`；PC 浏览器、移动端 H5、微信内置浏览器行为一致。
- 构建目标 ES2020，兼容范围由使用方的 Vite / 构建配置决定。
- dev 提示只在非生产构建输出，同一条文案只打印一次，且不改变运行时行为。

## 活跃 manager 与隔离

- `getActiveEventManager()`：读取模块级活跃 manager，未设置时创建默认实例。
- `setActiveEventManager(manager)`：手动设置活跃 manager（测试、多 App 主实例）。
- `EventPlugin` 安装时默认把 `manager` 同步为活跃实例，因此组件注入与 `eventBus` 门面共用同一个 manager。
- `{ manager, isolate: true }` 只 `provide`、不修改活跃指针：组件内 `useEvent` 拿到隔离实例，门面仍指向原实例，此时不要使用 `eventBus`。
- 多 App（微前端）场景：每个 app 传独立 `manager` 并开 `isolate`，避免后安装的 app 覆盖全局指针。
- SSR：每个请求 `createSSRApp` + `createEventManager()` + `isolate: true`，组件内只用 `useEvent` / `inject`。活跃 manager 是模块级变量，并发请求会互相覆盖，SSR 下禁止使用 `eventBus` 门面。
