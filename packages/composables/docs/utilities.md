# @vueboot/composables 插件与工具函数专题（ComposablesPlugin / usePreferredDark / useEventListener）

← [VueBoot](../../../README.md) · [@vueboot/composables 使用指南（README）](../README.md) · [接口参考（API）](./API.md)

本专题说明插件安装、系统暗色偏好与通用事件监听工具的用法与边界。环境状态与主题见 [环境与主题专题](./environment.md)。

## 1 ComposablesPlugin

```ts
import { createApp } from "vue";
import { ComposablesPlugin } from "@vueboot/composables";

const app = createApp(App);
app.use(ComposablesPlugin, {
  storageKey: "my-app-color-mode",
  lightClass: "van-theme-light",
  darkClass: "van-theme-dark",
});
app.mount("#app");
```

- 安装即初始化：`app.use(ComposablesPlugin, options)` 在传入合法对象 `options` 时等价于在应用入口最先调用 `setupEnvironment(options)`（未传 / 非法 options 不会调用 `setupEnvironment`，由随后的 `useEnvironment()` 走默认初始化），随后把 `useEnvironment()` 的返回值挂到 `app.config.globalProperties.$env`。
- `options` 与 `EnvironmentOptions` 相同；`options` 只能在 `app.use()` 时给——初始化之后再调用带 options 的 `setupEnvironment()` 不会生效（dev 告警，生产静默）。
- **options 形状兜底**：省略 / `null` / 非对象 / 数组 / revoked Proxy 按缺省配置处理，不触发 `setupEnvironment` 调用；单个字段 getter 抛错只丢弃该字段。
- **app 形状校验**：`app` 不是对象、缺少 `config` 或 `config.globalProperties` 不是对象、或形状读取抛错（Proxy / 抛错 getter）时跳过安装并返回；dev 构建（`import.meta.env?.DEV === true`）下每次非法安装调用一次 `console.warn`，生产构建静默，不抛原生 `TypeError`。
- `$env` 的类型经 `declare module "vue"` 的 `ComponentCustomProperties` 增强，模板与选项式 API 既可写 `$env`，也可写 `this.$env`。
- 插件对象上同时挂有三个工具函数（`ComposablesPlugin.useColorMode` / `usePreferredDark` / `useEventListener`），与主入口具名导出是同一实现，按需取用即可。

```vue
<script lang="ts">
import { defineComponent } from "vue";

export default defineComponent({
  mounted() {
    console.log(this.$env.isDark, this.$env.colorMode);
  },
});
</script>

<template>
  <p>{{ $env.isPortrait }}</p>
</template>
```

> 首次安装后再安装插件（例如热更新 / 测试里重复 `app.use`）：`useEnvironment()` 仍返回同一单例，但 `setupEnvironment(options)` 只在首次初始化前生效。

## 2 usePreferredDark

```ts
import { computed } from "vue";
import { usePreferredDark } from "@vueboot/composables";

const prefersDark = usePreferredDark();
const label = computed(() => (prefersDark.value ? "暗色" : "亮色"));
```

- 返回只读 `ComputedRef<boolean>`，等价于内部 `useMediaQuery("(prefers-color-scheme: dark)")`；`useMediaQuery` 是内部实现，不从任何入口导出。
- 有 DOM（`window` 与 `document` 同时存在）且 `window.matchMedia` 为函数时创建 `MediaQueryList`，监听 `change` 事件更新；无 DOM / 无 `matchMedia` / `matchMedia()` 调用抛错 / `window.matchMedia`、`mql.matches`、`mql.addEventListener`、`mql.addListener` 属性读取抛错 / 非法 query 时恒为 `false`（属性读取异常由安全读取兜底），不抛错。
- 老 Safari 只有 `addListener` / `removeListener` 时同样可跟踪变化；在活跃 scope 内注册会随 scope 释放自动摘除（没有 scope 时不注册清理）。
- 自 `1.1.0` 起，在无活跃 `effectScope` 的上下文重复调用 `usePreferredDark()`（或 `useMediaQuery`）时，从第二次起 dev 构建输出一次告警，提示 `matchMedia` 监听会累积且无法自动清理；请在模块 / 应用级创建一次或在组件 `setup()` 内调用。
- `addListener` 抛错时保持初始值；`removeListener` 抛错忽略。
- 适合在自定义主题逻辑或组件内读取系统偏好；`useEnvironment()` 与 `useColorMode()` 已内部使用系统偏好，一般无需重复调用。

## 3 useEventListener

```ts
import { onMounted } from "vue";
import { useEventListener } from "@vueboot/composables";

onMounted(() => {
  const stop = useEventListener(window, "resize", () => {
    // handle resize
  }, { passive: true });

  // 组件卸载时随 scope 自动摘除；需要提前移除时手动调用 stop()
  // stop();
});
```

- **静态 target**：只接受已经确定的 `EventTarget`，**不支持** ref / `toValue` target；调用方负责在 target 就绪后再调用。
- **返回值**：幂等的 `stop()`，重复调用只执行一次 `removeEventListener`。
- **scope 自动清理**：有活跃 `effectScope`（`getCurrentScope()` 为真）时注册 `onScopeDispose(stop)`，随 scope 释放自动摘除；没有 scope 时只依赖手动 `stop()`，不会裸调 `onScopeDispose` 触发 Vue 告警。
- **降级**：`target` 为空（`null` / `undefined`）、`event` 不是非空字符串、`listener` 不是函数、target 没有函数 `addEventListener`、target 属性读取抛错（Proxy / 抛错 getter）或 `addEventListener` 抛错（SSR / 受限 WebView）时返回 `noop`，从不抛错。
- `removeEventListener` 抛错时忽略（没有补救手段），`stop()` 本身仍不抛错。
- 本包内部用它挂载 `window` / `visualViewport` / `MediaQueryList` / `storage` 监听；业务侧需要响应式 target 时请自行配合 `watch` 或使用其它工具。

## 4 落地推荐与边界提醒

- 需要全局 `$env` 或偏好插件式安装时用 `ComposablesPlugin`，**必须在 `app.mount()` 之前安装**；不需要 `$env` 时直接调用 `setupEnvironment()` 即可。
- 插件的 options 与 `setupEnvironment()` 相同，只生效一次；重复安装不会更新配置。
- `usePreferredDark()` 返回的是 `ComputedRef`，读取需要 `.value`；与 `useEnvironment()` 的解包属性不同，不要混用写法。
- `useEventListener` 只负责监听与清理，不负责事件节流 / 合帧；需要合帧时在回调里自行处理（`useEnvironment` 的 resize 合帧是内部实现，未导出）。
- `useEventListener` 在无活跃 scope 时不会自动清理，务必保存并调用返回的 `stop()`；在组件 `setup()`（或 `onMounted` 等有组件作用域的上下文）内调用时会随组件 scope 自动摘除，无需手动清理。
- `useColorMode()` / `usePreferredDark()` 不返回 `stop()`，在无活跃 scope 时请只在模块 / 应用级调用一次，不要在 watch 回调 / 事件回调 / 循环里重复调用（自 `1.1.0` 起从第二次起 dev 告警）。
- 无 DOM 环境下调用 `useEventListener` 传入空 target 会安全返回 noop；不要依赖它在 SSR 下注册任何监听。