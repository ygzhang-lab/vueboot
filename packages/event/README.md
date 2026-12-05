# @vueboot/event — 类型安全事件总线

> ← [VueBoot](../../README.md) · [Event 接口参考（API）](./API.md)

**Tree-shaking**：支持（ESM only + `sideEffects: false`，模块求值无副作用，按名导入即可移除未使用的导出）。

`@vueboot/event` 给 Vue 3 应用一个类型安全的事件总线：组件内注册的监听随组件卸载自动清理，组件外可以手动管理，单个 handler 抛错不影响其他监听器。适合跨组件通信、全局通知、插件与业务逻辑解耦。

要求：Vue `>= 3.2.0`（依赖 `getCurrentScope` / `onScopeDispose`），ESM only，无第三方运行时依赖。

## 安装

```bash
pnpm add @vueboot/event vue
```

## 快速开始

### 1. 安装插件（mount 之前）

```ts
// main.ts
import { createApp } from "vue";
import App from "./App.vue";
import { EventPlugin } from "@vueboot/event";
createApp(App).use(EventPlugin).mount("#app");
```

要在 `app.mount()` 之前 `app.use`，因为插件在安装时把 manager 注入组件树；mount 之后安装，已创建组件的监听可能挂在旧实例上，事件会静默丢失。

### 2. 组件内监听（自动清理）

```vue
<script setup lang="ts">
import { useEvent } from "@vueboot/event";

// 组件卸载时自动移除，无需手动 off
useEvent("user:update", (user: { id: number; name: string }) => {
  console.log(user.name);
});
</script>
```

### 3. 组件外监听（手动 off）

```ts
// 任意非组件模块：store、工具函数、路由守卫
import { eventBus } from "@vueboot/event";
const off = eventBus.on("auth:login", (token: string) => {
  localStorage.setItem("token", token);
});
off(); // 不需要时手动卸载
eventBus.emit("auth:login", "abc123");
```

## 常见用法

### 只监听一次

```ts
import { useEventOnce, eventBus } from "@vueboot/event";
useEventOnce("app:ready", () => console.log("就绪")); // 组件内，触发后自动移除
eventBus.once("app:ready", () => console.log("就绪")); // 组件外
```

### 提前手动卸载

```ts
import { useEvent } from "@vueboot/event";
const off = useEvent("news:push", (news) => console.log(news));
off(); // 提前卸载；组件销毁时的自动清理不会重复执行
```

### 类型化事件（推荐）

```ts
// events.ts
import { createEventManager } from "@vueboot/event";

export interface AppEvents {
  "user:update": [{ id: number; name: string }];
}
export const events = createEventManager<AppEvents>();

// 组件内：把 typed manager 作为第三个参数传入，handler 参数自动推导
import { useEvent } from "@vueboot/event";
useEvent("user:update", (user) => console.log(user.name), events);
```

事件表用 `interface` 或 `type` 均可，值必须是参数元组；事件名只支持 `string` / `symbol`。

### 不引入 Vue（Node / Worker 用 `@vueboot/event/core`）

```ts
import { createEventManager } from "@vueboot/event/core";
const manager = createEventManager();
manager.on("tick", () => {});
manager.emit("tick");
```

该入口只含 `EventManager` / `createEventManager` 与类型，不含 Vue 与 `EventPlugin` / `useEvent` / `eventBus`。

### 多 App 与 SSR 隔离

```ts
import { EventPlugin, createEventManager } from "@vueboot/event";
// 微前端：每个 app 独立 manager，isolate 避免互相覆盖活跃实例
appA.use(EventPlugin, { manager: createEventManager(), isolate: true });
appB.use(EventPlugin, { manager: createEventManager(), isolate: true });

// SSR：每个请求一个 manager，并在组件内只用 useEvent
const app = createSSRApp(App);
app.use(EventPlugin, { manager: createEventManager(), isolate: true });
```

注意：`isolate: true` 只 provide、不改活跃实例，此时 `eventBus` 门面仍指向原 manager，隔离场景下不要使用门面。

## FAQ

**传入非法 handler / manager 会怎样？**
自 `0.5.0` 起，`on` / `once` 对非函数 handler 不注册并返回空卸载函数；`useEvent` / `useEventOnce` 的非法 manager 回退活跃实例；`EventPlugin.install` 对 `null` options、非 app、非法 manager 只告警并跳过或回退，不会因类型错误中断调用。自 `0.6.1` 起，守卫对 Proxy / 抛错 getter 也异常安全；自定义 manager 形状缺少 `setLogger` 时，插件会忽略 `logger` 选项而不是抛错。详见 [API.md](./API.md#入参兜底)。

**为什么必须在 `app.mount()` 之前安装插件？**

插件安装时才把 manager `provide` 给组件树，并把 `$event` 挂到 `globalProperties`。mount 之后再装，组件已经开始创建，先创建的组件监听会注册到旧的全局实例上，emit 时收不到；开发环境会额外打印一条警告，但不会自动修复。

**组件卸载、KeepAlive、微信返回后监听还在不在？什么时候需要手动 off？**

- 组件正常卸载：EffectScope 停止，监听自动移除。
- `<KeepAlive>` 缓存：组件没有卸载，监听保留，`deactivated` 不会清理。
- 微信 H5 返回、iOS 侧滑返回（bfcache）：同样不触发清理，监听仍然存活。
- 在这些「未卸载」场景里想暂停接收，就在 `onDeactivated` / `pagehide` 里调用返回的 `off()`，需要时重新注册。另外在 `setTimeout` / `await` 之后调用 `useEvent` 会退化为手动模式（dev 有警告），此时也必须自己 `off()`。

**为什么 `manager.off(event, handler)` 卸不掉 `useEvent` 注册的监听？**

`useEvent` 每次调用都会包一层新函数再注册，这样多个组件复用同一个 handler 时互不牵连（manager 的 `on` 按函数引用去重，直接传原函数会让一方的 off 带走另一方）。所以必须使用 `useEvent` 返回的卸载函数；`off(event, 原 handler)` 只对直接 `on` / 传入原始 handler 的注册有效。

**SSR / 多 App 会不会串事件？怎么隔离？**

活跃 manager 是模块级变量，不隔离时多 App 会互相覆盖，SSR 并发请求也会串数据。做法：每个 app / 每个请求 `createEventManager()` + `{ manager, isolate: true }`，组件内只用 `useEvent`（走 inject）。SSR 中不要用 `eventBus` 门面。

**生产环境怎么接入错误上报？**

传入 `logger`（任意带 `error(message, data)` 的对象）替换默认的 `console.error`；需要更多上下文时用 `onError`，优先级更高，可以拿到原始 `error` 与事件名。

```ts
const manager = createEventManager({
  onError: (e, ev) => report(e, { event: String(ev) }),
});
createApp(App).use(EventPlugin, { manager }).mount("#app");
```

## 行为速查

- **同步派发**：`emit` 返回即派发结束；handler 返回的 Promise 不被 await，也不进 `onError`。
- **派发快照**：派发期间新增的监听下次生效，派发期间 `off` 的本次仍可能执行。
- **once 自移除**：先移除自身再执行，handler 抛错也不残留。
- **错误隔离**：单个 handler 抛错不中断派发，按 `onError` → `logger.error` → `console.error` 上报。
- **自动清理靠 EffectScope**：setup 同步阶段注册才随组件卸载清理，KeepAlive / bfcache 不触发。
- **不访问 DOM**：只用 `Map` / `Set` / `Symbol` / `Array.from`，构建目标 ES2020，浏览器与微信内置浏览器行为一致。

完整签名、选项与逐条语义见 [API 参考](./API.md)。

## 测试覆盖率

`pnpm test:coverage` 最近一次全量结果：

| 语句 | 分支 | 函数 | 行 |
| --- | --- | --- | --- |
| 99.07% | 97.01% | 100% | 99.48% |

在仓库根目录执行 `pnpm test:coverage` 可复现；低于 `vitest.config.ts` 的阈值时命令失败。

## 延伸阅读

- [Event 接口参考（API）](./API.md) — 完整签名、选项表、行为约定与边界
- [VueBoot](../../README.md) — 各子包定位与组合使用方式
