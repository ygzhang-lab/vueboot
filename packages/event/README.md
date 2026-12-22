<p align="center">
  <img src="https://raw.githubusercontent.com/ygzhang-lab/vueboot/main/assets/logo.svg" width="88" height="88" alt="VueBoot" />
</p>

# @vueboot/event — 类型安全事件总线

<p align="center">
  <a href="https://www.npmjs.com/package/@vueboot/event"><img src="https://img.shields.io/npm/v/@vueboot/event" alt="npm" /></a>
  <a href="https://github.com/ygzhang-lab/vueboot/actions/workflows/ci.yml"><img src="https://github.com/ygzhang-lab/vueboot/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/ygzhang-lab/vueboot/blob/main/LICENSE"><img src="https://img.shields.io/github/license/ygzhang-lab/vueboot" alt="License" /></a>
  <img src="https://img.shields.io/badge/module-ESM%20only-f9a03c" alt="ESM only" />
  <img src="https://img.shields.io/badge/node-%3E%3D18-339933" alt="Node 18+" />
  <img src="https://img.shields.io/badge/tree--shaking-yes-42b883" alt="Tree-shaking" />
  <img src="https://img.shields.io/badge/peer-vue%20%5E3.2-42b883" alt="peer vue ^3.2" />
</p>

← [VueBoot](../../README.md) · [Event 接口参考（API）](./docs/API.md) · [设计说明](./docs/design.md) · [事件核心与派发语义](./docs/events.md) · [Vue 集成与生命周期](./docs/lifecycle.md) · [多 App 与 SSR 隔离](./docs/isolation.md)

**Tree-shaking**：支持（ESM only + `sideEffects: false`，模块求值无副作用，按名导入即可移除未使用的导出）。

`@vueboot/event` 是面向 Vue 3 的**类型安全事件总线**：组件内在 setup 同步阶段注册的监听随组件卸载自动清理，组件外可以手动管理，单个 handler 抛错不影响其他监听器，多 App / SSR 可隔离。核心 `EventManager` 同构、零第三方依赖，也可以通过 `@vueboot/event/core` 在 Node / Worker 中脱离 Vue 使用。

要求：Vue 3.2+（peer 依赖 `^3.2.0`，依赖 `getCurrentScope` / `onScopeDispose`），ESM only，核心零第三方运行时依赖。

## 1 介绍

### 1.1 简介

`@vueboot/event` 把 Vue 3 项目里分散的事件通信收口成一个可自动清理、类型可推导的事件总线：

- 组件内用 `useEvent` / `useEventOnce` 注册监听，随 EffectScope / 组件卸载自动 `off`，避免忘记卸载导致监听器泄漏与重复触发；
- 组件外用 `eventBus` 门面或显式持有的 manager 手动管理，跨组件、跨模块、路由守卫都能通信；
- 事件表可以用 `interface` 或 `type` 声明，事件名与参数自动推导；
- 单个 handler 抛错被隔离，不中断后续监听器，错误按 `onError` → `logger.error` → `console.error` 上报；
- 每个 App / SSR 请求可创建独立 manager 并通过 `isolate: true` 隔离，避免全局活跃实例互相覆盖。

### 1.2 特性

- **类型安全**：`createEventManager<AppEvents>()` 约束事件名与 payload 元组，支持无索引签名的 `interface` 事件表。
- **自动清理**：在 setup 同步阶段（或 `effectScope` 内）调用时，`useEvent` / `useEventOnce` 注册在当前 EffectScope 上，组件卸载即卸载监听。
- **组件外可用**：`eventBus` 门面每次调用实时读取活跃 manager；也可直接持有 manager 手动 `off()`。
- **错误隔离**：同步逐个派发，单个 handler 抛错不影响其他 handler；日志格式化 / logger / `console` 自身抛错也不冒泡。
- **once 自移除**：触发前先移除自身再执行，handler 抛错也不残留；`off(event, 原始 handler)` 可反查卸载。
- **原型安全**：事件名存储在 `Map` 中，`__proto__` / `constructor` 等名称正常工作。
- **多 App / SSR 隔离**：`{ manager, isolate: true }` 只 provide、不修改全局活跃指针；SSR 每个请求独立 manager。
- **非 Vue 入口**：`@vueboot/event/core` 只含 `EventManager` / `createEventManager` 与类型，产物不引入 `vue`。
- **入参兜底**：非法 handler / manager / options / app 静默兜底或回退并输出 dev 警告，不抛原生 `TypeError`。
- **开发期提示**：无 EffectScope、组件内未 provide、mount 后安装插件、非浏览器环境未隔离、非法入参等只在非生产构建提示，且同文案只输出一次。
- **ESM only、可 Tree-shaking、不操作 DOM**：核心只依赖 `Map` / `Set` / `Symbol` / `Array.from`；Vue 集成仅在 `EventPlugin.install` 时按需用 `typeof window` 做环境判断，不访问 DOM API；构建目标 ES2020，现代浏览器与微信内置浏览器行为一致。

### 1.3 应用场景

- **Vue 3 跨组件通信**：兄弟组件、深层嵌套组件之间的事件通知，如用户信息更新、主题切换、列表刷新。
- **全局通知 / 业务事件总线**：登录、退出、网络状态变化、埋点等全局事件，组件内自动清理、组件外手动管理。
- **组件库与插件解耦**：组件只负责 `emit` 事件，业务层通过 `useEvent` 订阅，不需要层层透传 props / emits。
- **多 App / 微前端**：每个子应用独立 manager 并开启 `isolate: true`，互不覆盖全局活跃实例。
- **SSR / Nuxt 类应用**：每个请求创建独立 manager，组件内只用 `useEvent`（走 inject），不碰模块级单例。
- **Node 脚本 / Worker / 纯逻辑层**：通过 `@vueboot/event/core` 使用零依赖的 `EventManager`，不引入 Vue。
- **需要统一错误上报的项目**：通过 `onError` 或 `logger` 接入埋点 / 上报平台，替代生产环境可能被移除的 `console.error`。

### 1.4 详细设计、约束与依赖

更详细的子包介绍（设计取舍、关键约束、依赖边界、适用于 / 不适用于哪些场景）见 [docs/design.md](./docs/design.md)。

| 子文档 | 内容 |
| --- | --- |
| [设计说明](./docs/design.md) | 核心设计、约束、依赖、适用于 / 不适用场景 |
| [事件核心与派发语义](./docs/events.md) | `EventManager` 的注册 / 派发 / 卸载、`once`、错误上报链、类型约束、边界条件 |
| [Vue 集成与生命周期](./docs/lifecycle.md) | `EventPlugin`、`useEvent`、EffectScope 自动清理、KeepAlive / bfcache、`eventBus` 门面、`$event` |
| [多 App 与 SSR 隔离](./docs/isolation.md) | 活跃 manager 指针、`isolate`、每请求实例、类型化 manager、`@vueboot/event/core` 子路径 |

## 2 安装

```bash
pnpm add @vueboot/event vue
```

- `vue` 是 peer 依赖（`^3.2.0`），需随项目一起安装；
- 本包 ESM only，不引入 Node 内置模块，与其他 `@vueboot/*` 包互不依赖；
- 只使用 `@vueboot/event/core` 时运行时不加载 Vue（`dist/core.js` 不含 `from "vue"`）；但整个包仍在 `package.json` 声明 `vue` 为 peer 依赖，纯 Node 项目安装时可能仍需满足该 peer（npm / pnpm 可能自动安装或告警），已有 Vue 3 的业务项目会自然满足；
- 事件核心只用 `Map` / `Set` / `Symbol` / `Array.from` 与 ES2020 语法，构建目标 ES2020，兼容范围由使用方的 Vite / 构建配置决定。

## 3 使用（Vue 3 项目）

下面按一个 Vue 3 项目接入事件总线的真实工作流程展开：

```text
安装插件（app.mount 之前）
  → 组件内注册监听（自动清理）
  → 组件外 / 跨模块通信（手动 off）
  → 类型化事件表
  → 错误上报与日志接入
  → 多 App / SSR 隔离
  → 非 Vue 场景使用 core 子路径
  → 落地建议、安全实践与边界提醒
```

每一部分都由浅入深给出可落地示例，并说明落地推荐与适配边界。

### 3.1 安装插件（mount 之前）

```ts
// main.ts
import { createApp } from "vue";
import App from "./App.vue";
import { EventPlugin } from "@vueboot/event";

createApp(App).use(EventPlugin).mount("#app");
```

必须在 `app.mount()` 之前 `app.use(EventPlugin)`：插件在安装时把 manager `provide` 给组件树，并把 `$event` 挂到 `globalProperties`。mount 之后再装，组件已经开始创建，先创建的组件监听可能注册到旧的全局实例上，事件会静默丢失；开发环境会额外打印一条警告，但不会自动修复。

- 不传选项时，插件使用（或懒初始化）模块级活跃 manager，`eventBus` 门面与组件 `inject` 共用同一个实例。
- 需要自定义 manager、接入 `logger` 或开启 `isolate` 时，传入选项对象（见 3.5 / 3.6）。
- 安装后组件实例上会注入全局属性 `$event`，模板与选项式 API 中可直接使用：

```vue
<script lang="ts">
export default {
  methods: {
    refresh() {
      this.$event.emit("list:refresh");
    },
  },
};
</script>
```

> 模板中也可以访问 `$event`，但不要在 `@click="$event.emit(...)"` 这类内联表达式里直接写：Vue 会把内联处理器中的 `$event` 解析为原生事件对象。请在方法里调用 `this.$event`，或写成 `@click="() => $event.emit('list:refresh')"`。

### 3.2 组件内监听（自动清理）

```vue
<script setup lang="ts">
import { useEvent, useEventOnce } from "@vueboot/event";

// 组件卸载时自动移除，无需手动 off
useEvent("user:update", (user: { id: number; name: string }) => {
  console.log(user.name);
});

// 只监听一次，触发后自动移除
useEventOnce("app:ready", () => {
  console.log("就绪");
});
</script>
```

- 必须在 setup 同步阶段（或 `effectScope` 内）调用；在 `onMounted` / `onActivated` 等生命周期回调以及 `setTimeout` / `await` 之后调用会退化为手动模式（没有当前 EffectScope），开发环境有警告，必须自己调用返回的 `off()`。
- 示例里的参数注解只是本地类型声明；要让事件名与 payload 在 `emit` / `on` 两端都受约束，请按 3.4 使用类型化 manager。
- 返回的 `off()` 支持提前手动卸载，重复调用无害；组件卸载时的自动清理不会重复执行。
- `useEvent` 每次调用都注册独立包装：多个组件 / composable 复用同一个 handler 时互不牵连，一方卸载不会带走另一方。代价是 `manager.off(event, 原 handler)` 卸不掉 `useEvent` 注册的监听，必须使用返回值。
- 多个组件复用同一个 handler 时，`useEventOnce` 每个实例各自触发一次（同样是独立包装，不做去重）。
- 组件内也可以调用 `useEventManager()` 取出当前 manager（优先 `inject(EVENT_MANAGER_KEY)`，未 provide 时回退活跃实例并输出 dev 警告）。

完整生命周期语义（KeepAlive、bfcache、微信 H5 返回、异步竞态）见 [docs/lifecycle.md](./docs/lifecycle.md)。

### 3.3 组件外监听（手动 off）

```ts
// 任意非组件模块：store、工具函数、路由守卫
import { eventBus } from "@vueboot/event";

const off = eventBus.on("auth:login", (token: string) => {
  if (typeof localStorage !== "undefined") {
    localStorage.setItem("token", token);
  }
});
off(); // 不需要时手动卸载
eventBus.emit("auth:login", "abc123");
```

门面提供的全部方法：

| 方法 | 说明 |
| --- | --- |
| `on(event, handler)` | 注册监听，返回卸载函数 |
| `once(event, handler)` | 一次性监听，返回卸载函数 |
| `off(event, handler?)` | 不传 handler 卸载该事件全部监听；传 handler 卸载直接注册与对应 once 包装 |
| `emit(event, ...args)` | 同步派发 |
| `clear(event?)` | 不传参数清空全部事件，传事件名清空该事件 |
| `listenerCount(event)` | 当前事件的监听器数量 |
| `hasListeners(event)` | 当前事件是否有监听器 |

- 门面的每个方法每次调用都实时读取活跃 manager，`setActiveEventManager()` 切换后立即生效；活跃 manager 未设置时会懒创建一个，因此未安装插件调用门面也不会报错。
- 门面不带泛型，事件名与参数是宽类型；需要类型推导时直接持有 manager（见 3.4）。
- 门面没有 `setLogger`，替换日志请操作 manager 实例。
- 多 App / SSR 场景不要使用门面，改用组件内 `useEvent`（见 3.6）。

### 3.4 类型化事件（推荐）

```ts
// events.ts
import { createEventManager } from "@vueboot/event";

export interface AppEvents {
  "user:update": [{ id: number; name: string }];
  "list:refresh": [];
  notice: [message: string, level?: "info" | "error"];
}

export const events = createEventManager<AppEvents>();
```

```ts
// 组件内：把 typed manager 作为第三个参数传入，handler 参数自动推导
import { useEvent } from "@vueboot/event";
import { events } from "./events";

useEvent("user:update", (user) => console.log(user.name), events);
```

```ts
// 组件外：直接使用 typed manager，类型与参数推导完整
events.on("notice", (...args) => {
  const [message, level] = args;
  console.log(level ?? "info", message);
});
events.emit("notice", "保存成功");
```

- 事件表既可以用 `interface`，也可以用 `type` 字面量，值必须是参数元组；`interface` 不要求索引签名。
- 带可选参数的元组事件（如 `notice: [message: string, level?: "info" | "error"]`）当前建议在 handler 中用 rest 参数解构（如上例），直接声明 `(message, level)` 两个参数会因 `EventArgs<T, K>` 的可选/必填类型不兼容报错（源码侧类型限制，后续版本处理）。
- 事件名只支持 `string` / `symbol`，不支持数字字面量，请用字符串或 `Symbol`。
- `EventManager<any>` 会丢失事件名与参数的推导；业务需要类型时用 `createEventManager<AppEvents>()`，并在组件内把 typed manager 作为 `useEvent` 第三个参数传入（或直接持有 manager 调用 `on` / `emit`）。通过 `EventPluginOptions.manager` 安装只保证组件 `inject` 拿到该实例，`useEventManager()` 返回的仍是 `EventManager<any>`。
- 未传泛型时默认事件表是 `EventMap = Record<EventKey, any[]>`，接受任意 `string` / `symbol` 事件名。
- 需要跨组件共享 typed manager 时，在模块里导出实例并通过插件 `{ manager: events }` 安装（见 3.6）；多 App 隔离场景应为每个 App 各自创建实例，不要共享同一个模块级 typed manager。

类型声明细节与边界见 [docs/events.md](./docs/events.md) 与 [API.md](./docs/API.md#类型约束)。

### 3.5 错误上报与日志接入

handler 抛错会被隔离，不会中断其他监听器；默认上报链路为 `onError` → `logger.error` → `console.error`：

- 配置 `onError` 时优先调用它，可拿到原始 `error` 与事件名；
- 未配置 `onError` 时，有 `logger` 走 `logger.error`，否则打印到 `console.error`；
- 上报链路任何一环抛错都继续向下回落，最终不冒泡到 `emit`。

```ts
import { createApp } from "vue";
import App from "./App.vue";
import { createEventManager, EventPlugin } from "@vueboot/event";
import { report } from "./report"; // 业务侧错误上报封装

const manager = createEventManager({
  onError: (error, event) => report(error, { event: String(event) }),
  // 或只传 logger（任意带 error(message, data) 方法的对象）
  logger: { error: (message, data) => report(data, { message }) },
});

createApp(App).use(EventPlugin, { manager }).mount("#app");
```

也可以用插件选项 `logger` 在安装时调用一次 `manager.setLogger(logger)`；如果 manager 是缺少 `setLogger` 的自定义适配器，插件会忽略该选项并输出 dev 警告，不抛错。

- 生产构建可能删除 `console.*`，错误上报应显式接入 `logger` 或 `onError`，不要依赖 `console.error` 兜底。
- `setLogger(undefined)` 恢复默认 `console.error`；传入非法值（含 `null`、缺少 `error` 方法、读取抛错的 Proxy）会被忽略，保持当前配置不变。
- 单个 handler 抛错不影响后续 handler；handler 返回的 Promise 不被 `emit` 接管、不进 `onError`，异步错误需在 handler 内自行 `try/catch`。

完整错误链路与日志格式见 [docs/events.md](./docs/events.md) 与 [API.md](./docs/API.md#错误隔离)。

### 3.6 多 App 与 SSR 隔离

```ts
import { createApp, createSSRApp, type Component } from "vue";
import RootA from "./RootA.vue";
import RootB from "./RootB.vue";
import { EventPlugin, createEventManager } from "@vueboot/event";

// 微前端：每个 app 独立 manager，isolate 避免互相覆盖活跃实例
const appA = createApp(RootA);
const appB = createApp(RootB);
appA.use(EventPlugin, { manager: createEventManager(), isolate: true });
appB.use(EventPlugin, { manager: createEventManager(), isolate: true });

// SSR：每个请求一个 manager，并在组件内只用 useEvent
export function createRequestApp(App: Component) {
  const app = createSSRApp(App);
  const manager = createEventManager();
  app.use(EventPlugin, { manager, isolate: true });
  return { app, manager };
}
```

- `isolate: true` 只 `provide`、不修改活跃指针，因此组件内 `useEvent` / `useEventManager()` 拿到隔离实例，而 `eventBus` 门面仍指向原 manager；隔离场景下不要使用门面。
- `isolate` 只认严格 `true`，字符串 `"false"` 等非布尔真值不生效。
- 活跃 manager 是模块级变量，不隔离时多 App 会互相覆盖，SSR 并发请求也会串数据。
- **仅 `isolate: true` 不构成隔离**：必须同时传入独立的 `manager: createEventManager()`；只传 `isolate: true` 时仍共享活跃实例（自 `1.1.0` 起开发期会告警）。
- 非浏览器环境（SSR / Node）未开启 `isolate` 时，开发环境会提示 SSR / 多 app 应传入独立 manager 并设置 `isolate: true`。
- 依赖树中务必只保留一份 `@vueboot/event`：`EVENT_MANAGER_KEY` 是模块级 `Symbol`，多副本会各自持有不同 key 与活跃实例，`inject` 失败后静默回退可能导致监听挂错管理器（可用 `pnpm why @vueboot/event` 检查）。
- 隔离是多 App / SSR 的**正确性机制，不是安全边界**：同源 JS 可 `inject` / `provide` 获取或替换 manager，`emit` 不带来源认证；需要可信事件来源请在业务层增加校验。
- 需要在组件外访问某个隔离实例时，直接从创建处持有 manager 引用，或用 `eventBus` 以外的方式传递；不要在隔离请求间共享模块级 manager。

完整隔离策略与测试重置方法见 [docs/isolation.md](./docs/isolation.md)。

### 3.7 不引入 Vue（Node / Worker 用 `@vueboot/event/core`）

```ts
import { createEventManager } from "@vueboot/event/core";

const manager = createEventManager();
manager.on("tick", () => {});
manager.emit("tick");
```

该入口只含 `EventManager` / `createEventManager` 与五个类型（`EventManagerOptions` / `EventLogger` / `EventHandler` / `EventKey` / `EventMap`），不含 Vue 与 `EventPlugin` / `useEvent` / `useEventOnce` / `useEventManager` / `eventBus` / `setActiveEventManager` / `getActiveEventManager` / `EVENT_MANAGER_KEY`；产物 `dist/core.js` 中不会出现 `from "vue"`。注意包的 `vue` peer 声明仍存在，见 [2 安装](#2-安装)。

### 3.8 落地建议、安全实践与边界提醒

**落地建议**

- 单 App：`app.use(EventPlugin)` + 组件内 `useEvent`、组件外 `eventBus`；需要类型推导时按 3.4 导出 typed manager 并传入插件。
- 需要自定义日志 / 上报：通过构造选项 `onError` / `logger` 或插件选项 `logger` 接入，不要依赖生产构建可能删除的 `console.error`。
- 多 App / SSR：每个 App / 请求独立 `createEventManager()` + `isolate: true`，组件内只用 `useEvent` / `useEventManager`，组件外直接持有 manager 引用，不要使用 `eventBus`。
- 非 Vue 场景（Node / Worker）：从 `@vueboot/event/core` 导入，运行时不加载 Vue。

**安全实践**

- 事件名存储在 `Map` 中，`__proto__` / `constructor` 等原型属性名不会造成污染；不要把敏感信息只放在事件名或默认日志文案里。
- 错误日志中的事件名自 `1.1.0` 起会转义控制字符 / 引号 / 反斜杠 / `%`，普通事件名文案不变；构造选项与插件选项只读取自有属性，避免受原型污染影响。
- 组件内监听依赖 EffectScope 自动清理：只在 setup 同步阶段或 `effectScope()` 内调用 `useEvent` / `useEventOnce`。
- 插件必须在 `app.mount()` 之前安装；SSR 下不要使用模块级活跃门面。
- 示例中的 `localStorage` / `window` 访问需按项目做 SSR 守卫；本包只做 SSR 安全的 `typeof window` 环境判断，不提供浏览器存储封装。

**边界提醒**

- `emit` 同步派发：handler 返回的 Promise 不会被等待，reject 也不会进 `onError`，异步错误需在 handler 内 `try/catch`。
- 派发使用快照：派发期间新增的监听下次生效，派发期间 `off` / `clear` 的监听本次仍可能执行。
- `useEvent` / `useEventOnce` 每次独立包装：必须使用返回的 `off()` 卸载，`manager.off(event, 原 handler)` 卸不掉；`useEventOnce` 复用同一 handler 时每个实例各触发一次。
- `once` 同一 handler 重复注册不去重；`on` 按 handler 引用去重。
- `off(event, null)` 被忽略；省略 handler 或传 `undefined` 才清空该事件；`clear()` / `clear(undefined)` 清空全部，无法只清 `undefined` 键。
- `<KeepAlive>` 缓存与 bfcache 不触发清理，需要暂停时用开关或手动 `off()`。
- 完整错误语义与限制见 [docs/events.md](./docs/events.md#已知边界) 与 [API.md 边界条件](./docs/API.md#边界条件已知限制)。

## 4 QA 常见问题与解决方案

**传入非法 handler / manager 会怎样？**

自 `0.5.0` 起，`on` / `once` 对非函数 handler 不注册并返回空卸载函数；`off(event, 非函数)` 被忽略，不清空也不误删；`useEvent` / `useEventOnce` 的非法 manager 回退活跃实例；`EventPlugin.install` 对 `null` options、非 app、非法 manager 只告警并跳过或回退，不会因类型错误中断调用。自 `0.6.1` 起，守卫对 Proxy / 抛错 getter 也异常安全；自定义 manager 形状缺少 `setLogger` 时，插件会忽略 `logger` 选项而不是抛错。详见 [API.md 的「入参兜底」](./docs/API.md#入参兜底)。

**为什么必须在 `app.mount()` 之前安装插件？**

插件安装时才把 manager `provide` 给组件树，并把 `$event` 挂到 `globalProperties`。mount 之后再装，组件已经开始创建，先创建的组件监听会注册到旧的全局实例上，emit 时收不到；开发环境会额外打印一条警告，但不会自动修复。

**组件卸载、KeepAlive、微信返回后监听还在不在？什么时候需要手动 off？**

- 组件正常卸载：EffectScope 停止，监听自动移除。
- `<KeepAlive>` 缓存：组件没有卸载，监听保留，`deactivated` 不会清理。在 `onActivated` 回调里直接调用 `useEvent` 同样没有当前 EffectScope，会退化为手动模式（dev 有警告），不会随组件卸载自动清理。
- 微信 H5 返回、iOS 侧滑返回（bfcache）：同样不触发清理，监听仍然存活。
- 在这些「未卸载」场景里想暂停接收，就在 `onDeactivated` / `pagehide` 里调用返回的 `off()`，需要时重新注册。另外在 `setTimeout` / `await` 之后调用 `useEvent` 会退化为手动模式（dev 有警告），此时也必须自己 `off()`。

细节见 [docs/lifecycle.md](./docs/lifecycle.md)。

**为什么 `manager.off(event, handler)` 卸不掉 `useEvent` 注册的监听？**

`useEvent` 每次调用都会包一层新函数再注册，这样多个组件复用同一个 handler 时互不牵连（manager 的 `on` 按函数引用去重，直接传原函数会让一方的 off 带走另一方）。所以必须使用 `useEvent` 返回的卸载函数；`off(event, 原 handler)` 只对直接 `on` / 传入原始 handler 的注册有效。

**SSR / 多 App 会不会串事件？怎么隔离？**

活跃 manager 是模块级变量，不隔离时多 App 会互相覆盖，SSR 并发请求也会串数据。做法：每个 app / 每个请求 `createEventManager()` + `{ manager, isolate: true }`，组件内只用 `useEvent`（走 inject）。SSR 中不要用 `eventBus` 门面。详见 [docs/isolation.md](./docs/isolation.md)。

**生产环境怎么接入错误上报？自定义 logger 有什么要求？**

传入 `logger`（任意带 `error(message, data)` 方法的对象）替换默认的 `console.error`；需要更多上下文时用 `onError`，优先级更高，可拿到原始 `error` 与事件名。`setLogger(undefined)` 恢复默认 `console.error`；传入非法值（含 `null`、缺少 `error` 方法、读取抛错的 Proxy）会被忽略并保持当前配置。handler 返回的 Promise reject 不进 `onError`，异步错误需在 handler 内自行 `try/catch`。

```ts
import { createApp } from "vue";
import App from "./App.vue";
import { createEventManager, EventPlugin } from "@vueboot/event";
import { report } from "./report"; // 业务侧错误上报封装

const manager = createEventManager({
  onError: (error, event) => report(error, { event: String(event) }),
});
createApp(App).use(EventPlugin, { manager }).mount("#app");
```

**`eventBus` 没有 `setLogger`，怎么替换日志？**

`eventBus` 只是活跃 manager 的转发门面，只暴露 `on` / `once` / `off` / `emit` / `clear` / `listenerCount` / `hasListeners`，不代理配置方法。日志属于 manager：创建时通过 `onError` / `logger` 配置，或对创建出的 manager 调用 `setLogger()`；只拿到门面时可用 `getActiveEventManager()` 取得当前活跃实例再设置（隔离场景下直接操作各自持有的 manager）。

**事件名能用 `__proto__` / `constructor` 吗？可以用 Symbol 吗？**

可以。事件名存储在 `Map` 中，原型链属性名不会造成污染或冲突；`string` 与 `symbol` 事件名等价，同名 `symbol` 与字符串互不影响。`Symbol("demo")` 只与同一个 Symbol 引用相等，不会与另一个 `Symbol("demo")` 冲突。数字字面量事件名不作为类型支持，请用字符串或 `Symbol`。

**为什么 `emit` 里 `off` 掉另一个监听器，它这次还会执行？**

`emit` 使用派发时刻的快照遍历：派发期间新增的监听器下次生效，派发期间 `off` 的监听器本次仍可能执行。这是固定契约，用于保证派发顺序可预期；如需立即生效，请在 handler 中自行判断状态。

**为什么 `once` 注册同一个 handler 多次会触发多次？**

`on` 按 handler 引用去重（`Set` 语义），而 `once` 每次调用都会包装成新的函数，所以同一原始 handler 多次 `once` 会注册多份包装，每次触发都执行；`off(event, 原始 handler)` 可以一次全部移除（这里的「原始 handler」指直接传给 `manager.once` / `eventBus.once` 的函数；`useEventOnce` 因独立包装，必须使用返回值卸载）。

**`off(event, null)` 会清空事件吗？`undefined` 事件名和 `off` / `clear` 的边界是什么？**

不会。`off(event, null)` 被忽略，只有省略 handler 或显式传 `undefined` 才是清空该事件；`null` / 其他非函数既不清空也不误删。`off(event, undefined)` 等同于清空指定事件（`event` 为 `undefined` 时只会删除键为 `undefined` 的监听器）；`clear()` 与 `clear(undefined)` 都清空全部，因此 `clear` 无法只清空 `undefined` 键。`undefined` 不在 `EventKey` 类型内，业务不要依赖它作为事件名。另外 `off(event, handler)` 会同时移除直接 `on` 与原始 handler 匹配的 `once` 包装，要只移除直接注册请使用 `on` 返回的卸载函数。详见 [events.md 的「已知边界」](./docs/events.md#已知边界) 与 [API.md 的「边界条件」](./docs/API.md#边界条件已知限制)。

**多 App 场景如何复用同一份类型化事件表？**

把 `AppEvents` 接口放在独立模块，每个 App 各自 `createEventManager<AppEvents>()` 并 `isolate: true` 安装；组件内把各自的 manager 作为 `useEvent` 第三参数传入以获得类型推导。只有明确需要跨 App 共享事件时才共用同一个 manager 实例。`eventBus` 与 `useEventManager()` 都返回 `EventManager<any>`，不会携带业务事件表类型。详见 [isolation.md](./docs/isolation.md)。

**构建产物和 Tree-shaking 是怎样的？**

ESM only、`sideEffects: false`，按名导入即可移除未使用的导出；运行时核心只使用 `Map` / `Set` / `Symbol` / `Array.from` 等 ES2020 能力，构建目标 ES2020，兼容范围由使用方的 Vite / 构建配置决定。`@vueboot/event/core` 产物不 import Vue（`dist/core.js` 无 `from "vue"`），但包的 `peerDependencies` 仍声明 `vue ^3.2.0`（见 [2 安装](#2-安装)）。

## 5 接口和 API 文档

完整导出表、方法签名、选项表、执行顺序、入参兜底与边界条件见 [Event 接口参考（API）](./docs/API.md)；按主题拆分的深入说明：

- [设计说明](./docs/design.md) — 设计取舍、约束、依赖、适用与不适用场景
- [事件核心与派发语义](./docs/events.md) — 类型化事件表、注册 / 派发 / 卸载、`once`、错误上报链、性能与原型安全
- [Vue 集成与生命周期](./docs/lifecycle.md) — `EventPlugin`、`useEvent`、EffectScope、KeepAlive / bfcache、`eventBus` 门面、`$event`
- [多 App 与 SSR 隔离](./docs/isolation.md) — 活跃 manager、`isolate`、每请求实例、类型化 manager、`core` 子路径

### 行为速查

- **同步派发**：`emit` 返回即派发结束；handler 返回的 Promise 不被 await，也不进 `onError`。
- **派发快照**：派发期间新增的监听下次生效，派发期间 `off` 的本次仍可能执行。
- **once 自移除**：先移除自身再执行，handler 抛错也不残留。
- **错误隔离**：单个 handler 抛错不中断派发，按 `onError` → `logger.error` → `console.error` 上报；上报链自身抛错不冒泡。
- **自动清理靠 EffectScope**：setup 同步阶段注册才随组件卸载清理，KeepAlive / bfcache 不触发。
- **不操作 DOM**：核心只用 `Map` / `Set` / `Symbol` / `Array.from`，Vue 集成仅在 `EventPlugin.install` 时按需以 `typeof window` 做环境判断；构建目标 ES2020，浏览器与微信内置浏览器行为一致。
- **入参兜底**：非法 handler / manager / options / app 不抛原生 `TypeError`；`isolate` 只认严格 `true`。
- **开发期警告**：仅在非生产构建输出，同一条文案只打印一次，不改变运行时行为。

### 测试覆盖率

`pnpm test:coverage` 最近一次全量结果：

| 语句 | 分支 | 函数 | 行 |
| --- | --- | --- | --- |
| 100% | 100% | 100% | 100% |

在仓库根目录执行 `pnpm test:coverage` 可复现；低于 `vitest.config.ts` 的阈值时命令失败。

### 延伸阅读

- [Event 接口参考（API）](./docs/API.md) — 完整签名、选项表、行为约定与边界
- [版本变更记录](./docs/CHANGELOG.md) — 各版本变更与迁移提示
- [VueBoot](../../README.md) — 各子包定位与组合使用方式