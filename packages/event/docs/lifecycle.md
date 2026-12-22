# Vue 集成与生命周期

← [VueBoot](../../../README.md) · [Event 使用指南（README）](../README.md) · [Event 接口参考（API）](./API.md)

本文说明 **类型安全事件总线** `@vueboot/event` 在 Vue 3 中的接入方式：插件安装、组件内注册与 EffectScope 自动清理、
KeepAlive / bfcache 行为、组件外 `eventBus` 门面、`$event` 全局属性与开发期警告。
事件核心语义见 [events.md](./events.md)，隔离与 SSR 见 [isolation.md](./isolation.md)。

## 插件安装

```ts
// main.ts
import { createApp } from "vue";
import App from "./App.vue";
import { EventPlugin } from "@vueboot/event";

createApp(App).use(EventPlugin).mount("#app");
```

`EventPlugin.install(app, options?)` 的安装顺序（与源码一致）：

0. 校验 `app` 形状（`provide` 为函数、`config.globalProperties` 为对象）；非法则输出 dev 警告并跳过安装；
1. 读取 options（`null` / 非对象 / 读取抛错按空选项）；`manager` 未传或非法 → 当前活跃 manager（非法时告警）；
2. 传入了 `logger` 且 manager 具备函数类型 `setLogger` 才调用；manager 缺少 `setLogger` 或读取抛错时忽略该选项并输出 dev 警告；`setLogger` 自身抛错也不中断安装；
3. 非浏览器环境且未开 `isolate` → dev 警告提示 SSR / 多 app 应隔离；
4. `app._instance` 存在（已 mount）→ dev 警告提示在 mount 之前安装；
5. `app.provide(EVENT_MANAGER_KEY, manager)`：抛错时告警并跳过安装、不切换活跃指针；
6. 挂载 `app.config.globalProperties.$event = normalizeEventManager(manager)`：赋值抛错（如冻结对象）只告警不抛出；
7. 未开 `isolate` 时 `setActiveEventManager(manager)`。

关键点：

- **必须在 `app.mount()` 之前 `app.use(EventPlugin)`**。警告只提示，不自动修复；mount 之后安装时，已创建组件的监听可能注册在旧实例上，事件会静默丢失。
- `isolate` 只认严格 `true`，字符串 `"false"` 等非布尔真值不生效。
- `logger` 选项只在安装时调用一次 `manager.setLogger(logger)`，之后可用 `manager.setLogger()` 替换。
- `EventPlugin.install` 是公开方法，允许被直接调用；对 `null` / 数组 / 残缺对象 / 读取抛错的 Proxy 都安全跳过并告警。
- 插件选项自 `1.1.0` 起只读取自有属性，原型污染继承的 `manager` / `logger` / `isolate` 不生效；非浏览器判断也在安装时按需执行。
- `isolate: true` 但未传独立 `manager` 时，自 `1.1.0` 起开发期告警提示仍共享活跃实例，不能构成 SSR / 多 App 隔离。

## 组件内监听

```vue
<script setup lang="ts">
import { useEvent, useEventOnce, useEventManager } from "@vueboot/event";
import { events } from "./events"; // 按项目实际路径调整

// 随组件卸载自动 off；第三个参数传入 typed manager 后 user 自动推导
const off = useEvent(
  "user:update",
  (user) => {
    console.log(user.name);
  },
  events,
);

// 只触发一次
useEventOnce("app:ready", () => console.log("就绪"));

// 取出当前 App 的 manager（优先 inject）
const manager = useEventManager();

// 提前手动卸载
// off();
</script>
```

- `useEvent` / `useEventOnce` 必须在 **setup 同步阶段**（或 `effectScope` 内）调用；在 `onMounted` / `onActivated` 等生命周期钩子回调、`setTimeout` / `await` 之后调用时 `getCurrentScope()` 为 undefined（生命周期钩子回调不在 setup 的 EffectScope 内），退化为手动模式并输出 dev 警告，必须自己调用返回的 `off()`。
- 返回值 `off()` 支持提前手动卸载，重复调用无害；组件卸载时 `onScopeDispose` 触发的清理与手动 `off()` 重复执行不会报错。
- **独立包装**：每次调用都注册新的包装函数。多个组件 / composable 复用同一个 handler 引用时互不牵连，一方卸载不会带走另一方；代价是 `manager.off(event, 原 handler)` 卸不掉 `useEvent` 注册的监听，必须使用返回值。
- `useEventOnce` 同样是独立包装：多个组件复用同一个 handler 时每个实例各触发一次。
- `useEvent` / `useEventOnce` 的第三个参数可显式传 manager（测试或局部覆盖），**不再**走 inject / 活跃实例；传入类型化 manager 时 handler 参数自动推导。`null` / `undefined` 走默认；非法对象回退活跃 manager 并输出 dev 警告。
- 非法 handler（非函数）不注册、不抛错，返回幂等空卸载函数。

### `useEventManager()`

- 组件内：优先 `inject(EVENT_MANAGER_KEY)`；未 provide 时回退活跃 manager 并输出 dev 警告；provide 了但值残缺（缺少 `on` / `once` / `off` / `emit`）时回退活跃 manager 并输出另一条 dev 警告；只实现 4 个核心方法的自定义 manager 自 `1.1.0` 起补齐 `clear` / `listenerCount` / `hasListeners` 默认实现并告警。
- `useEvent` / `useEventOnce` 自 `1.1.0` 起校验自定义 manager 的 `on` / `once` 返回值，非函数时回落幂等空卸载函数并告警。
- 组件外：直接返回当前活跃 manager，不输出警告。
- 建议在 setup 同步阶段调用；在 `setTimeout` / `await` 等异步回调中 `getCurrentInstance()` 失效，会退化为读取活跃实例。生命周期钩子回调（如 `onMounted` / `onActivated`）中 Vue 仍会保留当前实例、`inject` 可用，但仍推荐统一在 setup 同步阶段取用。

## EffectScope 生命周期

| 场景 | 监听是否保留 | 说明 |
| --- | --- | --- |
| 组件正常卸载 | 否，自动 `off` | EffectScope 停止，`onScopeDispose` 回调执行 |
| `effectScope().stop()` | 否，自动 `off` | 手动 scope 同样生效 |
| `<KeepAlive>` 缓存（`deactivated`） | **是** | 组件未卸载，scope 未停止；需暂停接收时在 `onDeactivated` 中调用返回的 `off()`，重新激活时再注册（不要在 `onActivated` 回调里直接调用 `useEvent`，没有当前 scope） |
| 微信 H5 返回、iOS 侧滑返回（bfcache） | **是** | pagehide / pageshow 不触发 Vue 卸载；需暂停时在 `pagehide` 中手动 `off()` |
| 生命周期钩子回调（如 `onMounted` / `onActivated`）中调用 `useEvent` | 手动模式 | 不在 setup 的 EffectScope 内，dev 警告；必须自行 `off()` |
| `setTimeout` / `await` 之后调用 `useEvent` | 手动模式 | 没有当前 scope，dev 警告；必须自行 `off()` |
| 普通函数 / 模块顶层调用 `useEvent` | 手动模式 | 没有当前 scope，dev 警告；组件外请用 `eventBus.on` 或持有 manager |

```vue
<script setup lang="ts">
// KeepAlive 缓存场景：在 setup 同步阶段注册一次，用开关控制是否处理事件
import { onActivated, onDeactivated } from "vue";
import { useEvent } from "@vueboot/event";

let enabled = true;

const off = useEvent("ticker", () => {
  if (!enabled) return;
  handleTick();
});

function handleTick() {
  // 处理 tick
}

onDeactivated(() => {
  enabled = false;
  // 若确实要彻底卸载，可在这里调用 off()
});
onActivated(() => {
  enabled = true;
});
</script>
```

> 在 `onActivated` / `pagehide` 之后重新调用 `useEvent` 时没有当前 EffectScope，会输出 dev 警告并退化为手动模式。若确实需要「激活时注册、失活时卸载」，不要直接在 `onActivated` 回调里调用 `useEvent`，可在 `onActivated` 中新建 `effectScope()` 包裹 `useEvent`，并在 `onDeactivated` / `onUnmounted` 调用 `scope.stop()`（已停止的 scope 不能复用）；更简单的做法是保留上面的开关方案，或自行 `off()` 并接受该警告。

## 组件外 `eventBus` 门面

```ts
import { eventBus } from "@vueboot/event";

const off = eventBus.on("auth:login", (token: string) => {
  if (typeof localStorage !== "undefined") {
    localStorage.setItem("token", token);
  }
});

eventBus.emit("auth:login", "abc123");
off();
```

- 门面方法：`on` / `once` / `off` / `emit` / `clear` / `listenerCount` / `hasListeners`，每次调用都实时读取活跃 manager，`setActiveEventManager()` 切换后立即生效。
- 门面不带泛型，事件名与参数是宽类型；需要类型推导时直接持有 manager。
- 活跃 manager 未设置时，`getActiveEventManager()` 会懒创建默认实例，未安装插件调用门面也不会报错。
- 门面没有 `setLogger`，替换日志请操作 manager 实例。
- 门面只适合单 App；多 App / SSR 请使用组件内 `useEvent`，详见 [isolation.md](./isolation.md)。

## `$event` 全局属性

安装插件后，`app.config.globalProperties.$event` 指向当前 App 的 manager，类型通过 `ComponentCustomProperties` 扩展：

```vue
<script lang="ts">
// 选项式 API
export default {
  methods: {
    notify() {
      this.$event.emit("notice", "已保存");
    },
    refresh() {
      this.$event.emit("list:refresh");
    },
  },
};
</script>

<template>
  <!-- 模板中可直接访问全局属性 -->
  <button @click="notify">通知</button>
  <button @click="refresh">刷新</button>
  <!-- 不要写成 @click="$event.emit('list:refresh')"：Vue 会把内联处理器里的 $event 当作原生事件对象；
       需要内联时写 @click="() => $event.emit('list:refresh')" -->
</template>
```

## 开发期警告

`warnDev` 仅在非生产构建输出（判断走 `isProductionEnv()`），同一条文案只打印一次（模块级去重表），且**不改变运行时行为**。覆盖以下场景：

| 警告文案关键词 | 触发条件 |
| --- | --- |
| `invalid app argument` | `EventPlugin.install` 收到非 app 形状（`null` / 数组 / 缺 `provide` 或 `config.globalProperties` / 读取抛错） |
| `Invalid manager option` | 插件 `manager` 选项非 `null` / `undefined` 且缺少 `on` / `once` / `off` / `emit`，回退活跃实例 |
| `missing the setLogger method` | 插件收到 `logger` 选项，但 manager 无 `setLogger` 方法或读取抛错，忽略 `logger` |
| `SSR / multi-app` | 非浏览器环境（无 `window`）且未开 `isolate: true` |
| `installed after app.mount()` | 安装时 `app._instance` 存在（已 mount） |
| `was not provided` | 组件内 `useEventManager` 找不到 `EVENT_MANAGER_KEY` |
| `without a dedicated manager` | `isolate: true` 但未传独立 `manager`（仍共享活跃实例） |
| `invalid unsubscribe value` | 自定义 manager 的 `on` / `once` 返回非函数，已回落空卸载函数 |
| `missing clear / listenerCount / hasListeners` | 自定义 manager 缺少辅助方法，已补齐默认实现 |
| `app.provide` / `$event` | 安装时 `provide` 或 `$event` 赋值失败，已告警兜底 |
| `Invalid EventManager provide value` | 组件内 inject 到的 manager 形状残缺 |
| `outside an EffectScope` | `useEvent` / `useEventOnce` 调用时没有当前 scope |
| `Invalid manager argument` | `useEvent` / `useEventOnce` 显式传入的 manager 非法，回退活跃实例 |

> 去重表是模块级状态：同一条警告在一次页面生命周期内只出现一次；测试可用包内的 `resetDevWarnings()`（不从包入口导出）清空。
> `warnDev` 对非字符串消息（`symbol`、`toString` 抛错的对象）与 `console.warn` 缺失 / 抛错均安全兜底，不会冒泡。