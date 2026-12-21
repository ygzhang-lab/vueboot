# 多 App 与 SSR 隔离

← [VueBoot](../../../README.md) · [Event 使用指南（README）](../README.md) · [Event 接口参考（API）](./API.md)

本文说明 **类型安全事件总线** `@vueboot/event` 的活跃 manager 模型、多 App / SSR 隔离方式、类型化 manager 的共享方式，
以及 `@vueboot/event/core` 子路径的使用。事件核心语义见 [events.md](./events.md)，Vue 生命周期见 [lifecycle.md](./lifecycle.md)。

## 活跃 manager 模型

模块级变量 `activeManager` 保存「当前活跃 manager」，`eventBus` 门面每次调用实时读取它：

- `getActiveEventManager()`：读取活跃 manager；未设置或指针被污染（形状残缺）时自动创建默认实例；
- `setActiveEventManager(manager)`：手动设置，传入 `null` / 非对象 / 缺少 `on` / `once` / `off` / `emit` 的对象会被静默忽略，保持原活跃实例；
- `EventPlugin` 安装时默认把 `manager` 同步为活跃实例（未传 `manager` 时使用活跃实例）；
- `{ manager, isolate: true }` 只 `provide`、不修改活跃指针。

```ts
import { createEventManager, setActiveEventManager, getActiveEventManager } from "@vueboot/event";

setActiveEventManager(createEventManager());
getActiveEventManager(); // 返回刚设置的实例
```

## 多 App / 微前端

多个 App 共享同一个模块实例时，后安装的 App 会覆盖活跃指针，导致前一个 App 的门面调用落到新实例上。推荐每个 App 创建独立 manager 并开启 `isolate`：

```ts
import { createApp } from "vue";
import RootA from "./RootA.vue";
import RootB from "./RootB.vue";
import { EventPlugin, createEventManager } from "@vueboot/event";

const managerA = createEventManager();
const managerB = createEventManager();
const appA = createApp(RootA);
const appB = createApp(RootB);

appA.use(EventPlugin, { manager: managerA, isolate: true });
appB.use(EventPlugin, { manager: managerB, isolate: true });
```

- 组件内 `useEvent` / `useEventOnce` / `useEventManager` 通过 `inject(EVENT_MANAGER_KEY)` 拿到所属 App 的 manager；
- 活跃指针保持不变，`eventBus` 门面仍指向原实例（可能是默认懒创建的实例）；隔离场景下**不要使用门面**，需要组件外发事件时直接持有 `managerA` / `managerB` 引用；
- 如果只用一个 App，可以省略 `isolate: true`，此时插件会把 manager 同步为活跃实例，`eventBus` 与组件注入共用同一个实例。

## SSR

模块级活跃 manager 在 Node 进程内是进程级状态，SSR 并发请求不隔离时会互相覆盖、串事件。
**仅传 `isolate: true` 不能隔离**：必须为每个请求传入独立的 `createEventManager()`（自 `1.1.0` 起只传 `isolate: true` 会输出开发期告警）：

```ts
// 服务端每个请求创建独立应用与 manager
import { createSSRApp, type Component } from "vue";
import { EventPlugin, createEventManager } from "@vueboot/event";

export function createRequestApp(App: Component) {
  const app = createSSRApp(App);
  const manager = createEventManager();
  app.use(EventPlugin, { manager, isolate: true });
  return { app, manager };
}
```

规则：

1. 每个请求 `createEventManager()` + `isolate: true`；
2. 组件内只用 `useEvent` / `useEventOnce` / `useEventManager`（走 inject）；
3. **SSR 下禁止使用 `eventBus` 门面**；
4. 非浏览器环境且未开 `isolate` 时，开发环境会输出 `Non-browser environment detected` 警告；`isolate: true` 但未传独立 manager 时输出 `without a dedicated manager` 警告；
5. 请求结束可按需调用 `manager.clear()` 兜底清理监听器。

## 类型化 manager 的跨模块共享

需要全局类型推导时，推荐在独立模块创建并导出 typed manager，再通过插件传入：

```ts
// src/events.ts
import { createEventManager } from "@vueboot/event";

export interface AppEvents {
  "user:update": [{ id: number; name: string }];
  "list:refresh": [];
}

export const events = createEventManager<AppEvents>();
```

```ts
// src/main.ts
import { createApp } from "vue";
import App from "./App.vue";
import { EventPlugin } from "@vueboot/event";
import { events } from "./events";

createApp(App).use(EventPlugin, { manager: events }).mount("#app");
```

```ts
// 组件内：显式传 typed manager，handler 参数自动推导
import { useEvent } from "@vueboot/event";
import { events } from "./events"; // 按项目实际路径调整

useEvent("user:update", (user) => console.log(user.name), events);
```

- 传入 `manager` 且未开 `isolate` 时，`events` 同时成为活跃实例，组件外也可以直接用 `events.emit(...)`；
- 在隔离场景下，跨模块使用 `events` 直接操作该实例，不依赖 `eventBus`；
- 即使插件已通过 `provide` 注入 manager，`useEventManager()` 返回的仍是 `EventManager<any>`，不会携带事件表类型；需要 handler 参数推导时仍应把 typed manager 作为 `useEvent` 第三参数传入，或直接调用 `events.on` / `events.emit`。
- 多 App 隔离时不要共用同一个模块级 typed manager 实例（否则监听会跨 App 串用）；每个 App 各自 `createEventManager<AppEvents>()` 即可复用同一份事件表类型，只有明确需要共享事件时才共用实例。
- `EventManager<any>` 会丢失推导；`eventBus` 门面与 `useEventManager()` 也返回 `EventManager<any>`。

## 测试与模块级状态

活跃 manager 与警告去重表是模块级状态：

- 测试中每个用例前调用 `setActiveEventManager(createEventManager())` 重置活跃实例；
- 需要断言开发期警告时，用包内 `resetDevWarnings()`（`src/event-bus.ts`，不从包入口导出）清空去重表；
- 不提供公共 reset 入口，`--no-isolate` 不是受支持的验收模式，验收使用默认逐文件隔离。

## 非 Vue 场景：`@vueboot/event/core`

```ts
// Node 脚本 / Worker / 纯逻辑层
import { createEventManager } from "@vueboot/event/core";

const manager = createEventManager<{ ready: [] }>();
manager.once("ready", () => console.log("ready"));
manager.emit("ready");
```

该子路径的边界：

- 只导出 `EventManager`、`createEventManager` 与五个类型（`EventManagerOptions` / `EventLogger` / `EventHandler` / `EventKey` / `EventMap`）；
- 不 import `vue`，产物 `dist/core.js` 中不会出现 `from "vue"`；
- 不含 `EventPlugin`、`useEvent`、`useEventOnce`、`useEventManager`、`eventBus`、`setActiveEventManager`、`getActiveEventManager`、`EVENT_MANAGER_KEY`；
- 主入口与 `./core` 子路径共享同一份 `EventManager` 实现，跨入口 `instanceof` 结果一致。
## 依赖去重与安全边界（1.1.0 说明）

- **多副本风险**：`EVENT_MANAGER_KEY` 是模块求值时的 `Symbol('EventManager')`，模块级活跃实例也随副本独立。若运行时存在两份及以上 `@vueboot/event`（多版本嵌套、未去重、微前端各自打包），副本 A 的 `provide` 对副本 B 的 `inject` 不可见，B 会静默回退到自己的活跃实例，导致隔离失效、监听挂错管理器。请确保依赖树只装一份（如 `pnpm why @vueboot/event` 检查）；跨副本 `Symbol.for` 方案存在版本不兼容意外命中等取舍，留待 `2.0.0` 评估。
- **隔离不是安全边界**：`EVENT_MANAGER_KEY`、`setActiveEventManager`、`eventBus` 都是公开导出，同源任意模块 / 组件都可以获取、替换或向 manager `emit`；`emit` 也不携带来源身份。隔离机制解决的是多 App / SSR 的**实例作用域正确性**，不是权限或信任边界；需要认证事件来源时应在业务层使用不可伪造的凭据或私有闭包校验。
