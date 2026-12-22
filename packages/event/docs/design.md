# @vueboot/event 设计说明（类型安全事件总线）

← [VueBoot](../../../README.md) · [Event 使用指南（README）](../README.md) · [Event 接口参考（API）](./API.md)

本文说明 `@vueboot/event` 的设计取舍、内部约束、依赖边界，以及适用于 / 不适用哪些项目。

## 定位

`@vueboot/event` 是一个 **Vue 3 类型安全事件总线**，分两层：

```text
@vueboot/event/core（src/core.ts）
  └─ EventManager / createEventManager（src/event-manager.ts，零依赖、不 import vue）

@vueboot/event（src/index.ts）
  ├─ EventPlugin（src/index.ts）        Vue 插件：provide / $event / 活跃实例指针
  ├─ event-bus.ts                       useEvent / useEventOnce / useEventManager / eventBus / 活跃 manager
  └─ core 的公开导出
```

- **核心层**只解决事件注册、派发、卸载、错误隔离与类型推导，不依赖 Vue / DOM / 第三方库；Node 脚本、Worker、纯逻辑层可以直接走 `@vueboot/event/core`。
- **Vue 集成层**解决「组件卸载时监听器怎么办」「组件如何拿到本次 App 的 manager」「组件外怎么发事件」「多 App / SSR 如何隔离」这几个问题。

## 核心设计取舍

### 为什么事件核心不依赖 Vue

核心用普通 `EventManager` 实现，Vue 依赖只出现在 `event-bus.ts` 与 `index.ts`。
这样 `dist/core.js` 不包含 `vue`，无框架环境也能复用一个经过测试的事件核心，
`@vueboot/event/core` 子路径才真正具备独立价值。`core.ts` 与 `event-manager.ts` 不得 import `vue` 或 `./event-bus`。

### 自动清理：EffectScope 而非组件实例

`useEvent` / `useEventOnce` 在 `getCurrentScope()` 存在时通过 `onScopeDispose(off)` 注册清理，
不直接依赖组件实例。因此：

- 在组件 setup 同步阶段调用会绑定到组件 EffectScope，组件卸载即停止 scope、自动 `off`；
- 在任意 `effectScope()` 中也可使用（测试、组合式函数内部）；
- 在 scope 之外调用退化为手动模式，只在开发环境告警，不改变运行时行为。

### 独立包装而非按 handler 去重

`EventManager.on` 按函数引用去重（`Set` 语义），同一函数重复 `on` 只保留一份。
但 `useEvent` / `useEventOnce` 每次调用都会新建包装函数再注册，使多个组件 / composable 复用同一个
handler 时互不牵连。代价是 `manager.off(event, 原 handler)` 卸不掉 `useEvent` 注册的监听，必须使用
返回值；这一点在 README FAQ 与 API 中均有说明。

### 错误隔离与上报链

`emit` 按注册顺序同步遍历快照，每个 handler 单独 `try/catch`，错误按 `onError` → `logger.error` →
`console.error` 回落（当前环节未配置或抛错时进入下一环）。整个兜底链路（含事件名格式化 `describeEvent`、
logger 实现、`console.error`）都做了异常保护：任何一环抛错都不会冒泡到 `emit`，也不会打断剩余 handler。
错误对象原样透传，本包不做脱敏或序列化，敏感信息由 `logger` / `onError` 自行处理。

### 活跃 manager 指针与隔离

组件外门面 `eventBus` 需要一个模块级「活跃 manager」，类似 Pinia 的 activePinia。
代价是 SSR 并发请求 / 多 App 会互相覆盖，因此：

- 提供了 `EventPlugin` 的 `{ manager, isolate: true }`：只 `provide`、不修改活跃指针；
- 未传 `manager`（或 `manager` 非法回退）时 `isolate: true` 仍复用活跃实例（可能懒初始化 / 重建），
  此时唯一可见效果是抑制 SSR 提示；
- 组件内 `useEvent` 优先走 `inject(EVENT_MANAGER_KEY)`，因此隔离场景用 `useEvent` 即可；
- 门面在隔离场景下不可用，文档明确禁止 SSR 使用门面；
- `isolate: true` 未传独立 manager 时并不隔离（开发期告警），完整隔离必须同时传 `manager: createEventManager()`；
- 隔离仅用于多 App / SSR 正确性，同源 JS 内不构成权限或信任边界（`EVENT_MANAGER_KEY` / `setActiveEventManager` 公开导出，`emit` 无来源认证）。

### 性能与内存

- `once` 触发时直接 `set.delete(wrapped)` 自移除，不经过 `off` 的全表反查，批量 once 一次触发为 O(n)；
- `once` 返回的卸载函数复用 `on` 的 O(1) 定向删除；
- `off(event, handler)` 直接遍历 `Set` 边删，不分配快照数组；
- `emit` 每轮用 `Array.from(set)` 新建快照，不复用缓冲，避免滞留上一轮 handler 引用。

## 约束

1. **ESM only**：不产出 CJS，不引入 Node 内置模块。
2. **包边界**：不 import 其他 `@vueboot/*` 包，不引入应用层代码 / 日志实现 / store。
3. **事件核心零依赖**：`event-manager.ts` 不得 import `vue`，不得访问 DOM / `window`。
4. **DOM / SSR 安全**：仅在 `EventPlugin.install` 时按需以 `typeof window !== 'undefined'` 判断
   是否输出 SSR 提示（`1.1.0` 起不再在模块加载时缓存），其余运行时不访问 DOM / `window`，不读写任何 window 属性。
   不出现 `typeof process !== "undefined" && process.env.NODE_ENV === "production"` 这类写法，
   生产判断统一走 `isProductionEnv()`。
5. **原型安全**：事件名用 `Map` 存储，不用普通对象属性，`__proto__` / `constructor` 等名称正常工作；构造选项与插件选项只读取自有属性，不受 `Object.prototype` 污染影响。
6. **日志安全**：错误文案中的事件名做转义（控制字符 / 引号 / 反斜杠 / `%`），普通事件名文案保持不变。
7. **浏览器基线**：只用 `Map` / `Set` / `Symbol` / `Array.from` 与 ES2020 语法，构建目标 ES2020。
8. **入参兜底**：公开入口对非法 handler / manager / options / app 做静默兜底或回退并输出 dev 警告，
   不抛原生 `TypeError`；形状守卫与 options / 属性读取对 Proxy / 抛错 getter 异常安全；
   `EventPlugin` 调用 `setLogger` 前先检查方法形状，缺失或读取抛错时忽略 `logger` 选项，
   `setLogger` 自身抛错也不中断安装。
9. **开发期警告**：统一走 `warnDev`——仅非生产构建输出、同一条完整文案只输出一次（模块级去重表）、
   不改变运行时行为；对非字符串消息、`console` / `console.warn` 缺失或抛错、`process.env` 读取抛错容错。
10. **双层入口共享实现**：主入口与 `./core` 子路径在构建时开启 `splitting`，共用同一份 `EventManager`，
   跨入口 `instanceof` 结果一致。
11. **文档分层**：用户用法看 `README.md`，接口与边界看 `docs/API.md`，协作者不变量看 `AGENTS.md`，
    专题细节看 `docs/*.md`。

## 依赖

| 依赖 | 声明方式 | 说明 |
| --- | --- | --- |
| `vue` | `peerDependencies: ^3.2.0` | 仅主入口运行时依赖 `getCurrentInstance` / `getCurrentScope` / `inject` / `onScopeDispose`；`@vueboot/event/core` 不引入 |
| 第三方运行时库 | 无 | `EventManager` 只使用标准 `Map` / `Set` / `Symbol` / `Array.from` |
| 构建工具 | `tsup`（dev） | 输出 `dist/index.js`、`dist/core.js` 及对应 `.d.ts`，目标 ES2020 |

## 适用于 / 不适用于

**适用**：

- Vue 3 SPA / 后台管理项目，需要跨组件、跨模块事件通信并希望自动清理监听；
- 多 App / 微前端、SSR 应用需要按 App / 按请求隔离事件实例；
- 需要事件类型推导、统一错误上报、原型安全事件名的项目；
- Node 脚本、Worker、纯逻辑层需要一个零依赖的事件管理器（`@vueboot/event/core`）。

**不适用或需要额外考虑**：

- 需要异步派发、等待所有 handler 完成的场景：`emit` 是同步派发，handler 返回的 Promise 不被等待；
- 需要事件重放 / 事件溯源 / 持久化队列：本包只做内存中的同步事件总线，没有重放机制（无重放调用次数语义）；
- 需要持久化或刷新恢复事件记录：本包不读写任何本地存储（`localStorage` / `sessionStorage` / `IndexedDB`），也没有存储策略或降级路径；刷新页面或重建实例后，监听器与历史事件都会丢失；
- 需要跨 tab 同步事件：本包不访问 `localStorage` / `BroadcastChannel`，跨 tab 通信需业务自行组合（可参考 `@vueboot/http` 的跨 tab 能力）；
- 强依赖 `undefined` 作为事件名并需要定向 `clear`：`clear(undefined)` 与 `clear()` 都清空全部，存在哨兵歧义（见 [API.md 边界条件](./API.md#边界条件已知限制)）；
- 期望 `console.*` 被生产构建移除的场景：错误上报必须显式配置 `logger` 或 `onError`。

## 文档地图

| 文档 | 面向 | 内容 |
| --- | --- | --- |
| [README](../README.md) | 使用者 | 安装、Vue 3 落地流程、QA、速查与覆盖率 |
| [events.md](./events.md) | 使用者 / 协作者 | 事件核心：注册、派发、卸载、`once`、错误上报、类型与边界 |
| [lifecycle.md](./lifecycle.md) | 使用者 / 协作者 | Vue 集成：插件安装、useEvent、EffectScope、KeepAlive / bfcache、门面、`$event` |
| [isolation.md](./isolation.md) | 使用者 / 协作者 | 多 App / SSR 隔离、活跃 manager、类型化 manager、`core` 子路径 |
| [API.md](./API.md) | 使用者 | 完整导出、签名、选项、执行顺序、入参兜底、边界条件、版本标注 |
| [AGENTS.md](../AGENTS.md) | 协作者 | 内部契约、装配与执行顺序、不变量、易错点、测试方式 |
| [CHANGELOG.md](./CHANGELOG.md) | 使用者 / 协作者 | 版本变更记录 |