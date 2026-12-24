<p align="center">
  <img src="https://raw.githubusercontent.com/ygzhang-lab/vueboot/main/assets/logo.svg" width="88" height="88" alt="VueBoot" />
</p>

# @vueboot/composables — Vue 3 主题 / 横竖屏 / User-Agent 与 HTTP 请求封装

<p align="center">
  <a href="https://www.npmjs.com/package/@vueboot/composables"><img src="https://img.shields.io/npm/v/@vueboot/composables" alt="npm" /></a>
  <a href="https://github.com/ygzhang-lab/vueboot/actions/workflows/ci.yml"><img src="https://github.com/ygzhang-lab/vueboot/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/ygzhang-lab/vueboot/blob/main/LICENSE"><img src="https://img.shields.io/github/license/ygzhang-lab/vueboot" alt="License" /></a>
  <img src="https://img.shields.io/badge/module-ESM%20only-f9a03c" alt="ESM only" />
  <img src="https://img.shields.io/badge/tree--shaking-yes-42b883" alt="Tree-shaking" />
  <img src="https://img.shields.io/badge/peer-vue%20%5E3.5-42b883" alt="peer vue ^3.5" />
  <img src="https://img.shields.io/badge/peer-axios%20optional-9ca3af" alt="optional peer axios" />
</p>

← [VueBoot](../../README.md) · [接口参考（API）](./docs/API.md) · [设计说明](./docs/design.md) · [环境与主题](./docs/environment.md) · [User-Agent](./docs/user-agent.md) · [HTTP 请求](./docs/http.md) · [插件与工具函数](./docs/utilities.md)

**Tree-shaking**：支持（ESM only + `sideEffects: false`，模块求值无副作用，按名导入即可移除未使用的导出）。

`@vueboot/composables` 把每个 Vue 3 项目都要写一遍的环境判断收敛成两行调用：主题（`auto` / `light` / `dark`）、横竖屏、视口尺寸，以及 UA 解析出的系统 / 浏览器 / 内核 / App 容器。状态是模块级单例的只读响应式对象，同时自动同步到 `<html>` 属性和 `.light` / `.dark` class，CSS 可以直接使用。另有 `@vueboot/composables/use-http` 子路径对接任意 axios 实例，提供响应式请求句柄（`useHttp`）与 Promise 风格（`useHttpPromise`）。

依赖：`vue` 3.5+（peer `^3.5.0`）；`use-http` 子路径另需 `axios` 1.7+（可选 peer 依赖，仅类型引用，运行时零依赖）。

## 1 介绍

### 1.1 简介

`@vueboot/composables` 提供三块能力与两个无 Vue 依赖的纯函数入口：

- **环境状态**：`useEnvironment()` 返回主题模式、暗色状态、横竖屏、视口宽高与方向来源；`setupEnvironment(options)` 在首次初始化前配置主题 key 与第三方 UI 的亮 / 暗 class；
- **User-Agent 状态**：`useUserAgent()` 返回平台、设备形态、浏览器品牌 / 内核、App 容器与版本；`ua.refreshUserAgent()` 主动刷新，Android 系统版本通过 UA-CH 异步补写；
- **HTTP 请求封装**：`@vueboot/composables/use-http` 子路径提供 `setupHttp`、`useHttp`、`useHttpPromise`，统一处理取消、`cancelKey` 互斥、loading / pendingCount 与响应式句柄状态；
- **插件与工具函数**：`ComposablesPlugin` 安装后提供全局 `$env`；`useColorMode`、`usePreferredDark`、`useEventListener` 作为包内实现同时导出；
- **纯函数子路径**：`@vueboot/composables/user-agent`（`parseUserAgent` / 能力探查 / 版本工具）与 `@vueboot/composables/orientation`（`resolveOrientation`）不依赖 Vue；`parseUserAgent` / `resolveOrientation` 不读运行时环境，能力探查对 `navigator` / `window` 有守卫并在 SSR 降级，可在 Node / SSR 中按请求使用。

```ts
import { useEnvironment, useUserAgent } from "@vueboot/composables";

const env = useEnvironment();
const ua = useUserAgent();

env.isDark; // boolean，跟随系统 + 用户选择后的结果
env.isPortrait; // boolean，竖屏
env.setThemeMode("dark"); // 写主题：唯一写入口

ua.isWeChat; // boolean，是否微信内置浏览器
ua.osName; // "Android" | "iOS" | "iPadOS" | ... | null
await ua.refreshUserAgent(); // 主动重新解析（例如切换了桌面/移动模式之后）
```

> 属性已经是解包后的值：模板和脚本里都写 `env.isPortrait` / `ua.isWeChat`，**不要**再写 `.value`，也不要在解构时丢响应性。CSS 侧可以直接用 `html[data-theme="dark"]`、`html[data-orientation="portrait"]` 或 `.light` / `.dark` class。

### 1.2 特性

- **模块级只读响应式单例**：`useEnvironment()` / `useUserAgent()` 多次调用返回同一对象（`readonly(reactive(...))`），属性自动解包；写入口固定为 `setThemeMode` 与 `refreshUserAgent`。
- **主题自动同步**：`auto` 跟随系统偏好，切换时自动更新 `<html>` 的 `data-theme` / `data-orientation` / `data-orientation-source` / `style.color-scheme` 与 `.light` / `.dark` class；可选 `lightClass` / `darkClass` 对接 Vant 4 等 UI 库。
- **跨标签页主题同步**：监听 `storage` 事件同步其他标签页的主题修改；正确处理其他标签页 `clear()`（不回写 storage）、非法存量值（不采用也不覆盖）与合成事件回流抑制。
- **视口优先的方向判定**：`resolveOrientation` 在 viewport 可用时以真实尺寸为准，规避 iOS / 微信 WebView 中 `screen.orientation` 长期停留在错误值的问题；viewport 不可用时回退 orientation API，最后以 `fallback` 标记猜测值。
- **自动响应环境变化**：`resize`（rAF 合帧）、`visualViewport.resize`、`orientationchange` / `pageshow`（立即 + 120ms 补读）、系统亮暗切换、其他标签页主题变化都会自动更新状态，无需手动刷新。
- **UA 解析全面**：支持 Android / iOS / iPadOS（含桌面版 UA 兜底）/ HarmonyOS / Windows / macOS / ChromeOS / Linux；区分浏览器品牌与内核、App 容器（微信 / 支付宝 / 今日头条 / 百度 / 手机 QQ）与版本、私有 WebView（XWEB / TBS / UWS / TTWebView / T7）与套壳浏览器；`deviceBrand` 尽力推断。
- **能力探查与 UA-CH**：`maxTouchPoints` / `ontouchstart` / `(pointer: coarse)` 判断触屏；`"standalone" in navigator` 与屏幕短边辅助识别 iPad / 手机；微信 JSBridge 探查；UA-CH `platformVersion` 补写被 Chromium 冻结的 Android 版本。
- **版本工具**：`compareVersion` / `isVersionAtLeast` / `isVersionKnown`（纯函数），区分「低版本」与「拿不到版本」。
- **HTTP 请求封装**：响应式句柄与 Promise 风格共用执行逻辑；独立 `AbortController`、`cancelKey` 同运行时互斥、作用域自动取消、`execute()` 重试与竞态保护；`axios` 仅类型引用，运行时零依赖。
- **懒初始化与 tree-shaking（0.4.0）**：import 时不解析 UA、不注册监听、不访问 DOM；初始化推迟到首次调用，打包器可按导出摇树。
- **入参兜底与异常安全**：公开入口对 `null` / 非对象 / 数组 / 字段类型错误 / Proxy / 抛错 getter / revoked Proxy 按契约兜底；非法访问不抛原生 `TypeError`（唯一文档化 `TypeError` 是 `setupHttp` 非法实例与 `useHttp` / `useHttpPromise` 无可用实例 / 显式非法 `options.instance`）。`useHttp` / `useHttpPromise` 实例级没有 `data` / `error` / `clearError`，结果与错误只在请求句柄 / Promise。
- **SSR 安全**：无 DOM 时状态退化为 `0` / `false` / 竖屏 / 空快照，不抛错；纯函数子路径可在服务端按请求显式调用。
- **插件安装**：`app.use(ComposablesPlugin, options)` 安装即初始化并挂载 `$env`；`app` 形状非法时跳过并在 dev 告警。

### 1.3 应用场景

- **Vue 3 移动端 H5 / 中后台项目**：需要跟随系统的暗色模式、用户主题持久化、Vant 4 等 UI 库亮暗 class 联动。
- **同源多标签页应用**：主题在多个 tab 之间自动同步，用户在一个 tab 切暗色其他 tab 立即生效。
- **移动端方向与视口适配**：横竖屏布局切换、软键盘弹出时读取视口尺寸、微信 / iOS WebView 方向判定修正。
- **App 内 H5 / 多端容器**：识别微信 / 支付宝 / 今日头条 / 百度 / 手机 QQ 容器版本、私有 WebView、系统与浏览器内核，做分享、下载引导或能力门控。
- **需要响应式请求状态的页面**：模板直接展示 `handle.loading` / `handle.data` / `handle.error` / `handle.canceled`，搜索联想用 `cancelKey` 取消旧请求，路由切换自动取消在途请求。
- **SSR / Node 按请求判断**：服务端根据 `User-Agent` 请求头或屏幕尺寸调用 `parseUserAgent` / `resolveOrientation`，不依赖 Vue 与 DOM。
- **需要全局 `$env` 或插件式安装**：选项式 API / 模板直接访问 `$env`，或通过插件对象取用工具函数。

### 1.4 详细设计、约束与依赖

更详细的子包介绍（设计取舍、关键约束、依赖边界、适用于 / 不适用于哪些场景）见 [docs/design.md](./docs/design.md)。

| 子文档 | 内容 |
| --- | --- |
| [设计说明](./docs/design.md) | 核心设计、约束、依赖、适用于 / 不适用场景、职责边界 |
| [环境与主题](./docs/environment.md) | `useEnvironment` / `setupEnvironment` / `useColorMode`、方向判定、DOM 副作用、跨标签页同步、初始化失败回滚、SSR 与 HMR |
| [User-Agent](./docs/user-agent.md) | 快照刷新、UA-CH、平台 / 形态 / 系统版本、浏览器与内核、App 容器、能力探查、版本工具、SSR 限制 |
| [HTTP 请求](./docs/http.md) | `setupHttp`、`useHttp` 响应式句柄、`useHttpPromise`、取消与 `cancelKey`、配置兜底、状态机 |
| [插件与工具函数](./docs/utilities.md) | `ComposablesPlugin`、`usePreferredDark`、`useEventListener` |

## 2 安装

```bash
pnpm add @vueboot/composables vue
# 使用 HTTP 子路径时再安装 axios（可选 peer 依赖）
pnpm add axios
```

- `vue` 是 peer 依赖（`^3.5.0`），需随项目一起安装；
- `axios` 是可选 peer 依赖（`^1.7.0`），只有从 `@vueboot/composables/use-http` 子路径导入时才需要，且仅类型引用，运行时零依赖；
- ESM only，不引入 Node 内置模块；构建目标 ES2020，与其他 `@vueboot/*` 包互不依赖，可独立安装、独立 tree-shake；
- 子路径入口随主包发布，安装 `@vueboot/composables` 后直接按子路径导入即可，不要再单独安装：
  `@vueboot/composables/environment`、`@vueboot/composables/use-user-agent`、`@vueboot/composables/user-agent`、`@vueboot/composables/orientation`、`@vueboot/composables/use-http`。

## 3 使用（Vue 3 项目）

下面按一个 Vue 3 项目接入环境状态与请求封装的工作流程展开：

```text
安装插件 / setupEnvironment（应用入口、mount 之前）
  → 主题模式与暗色适配（useEnvironment / setThemeMode / Vant class）
  → 横竖屏与视口状态（方向判定与自动更新）
  → User-Agent 状态、能力探查与版本门控（useUserAgent / 纯函数）
  → HTTP 请求封装（setupHttp / useHttp / useHttpPromise）
  → 插件与工具函数（ComposablesPlugin / usePreferredDark / useEventListener）
  → 按需引入、窄入口与 tree-shaking
  → 落地推荐、安全实践与边界提醒
```

每一部分都由浅入深给出可落地示例，并说明落地推荐与适配边界。更完整的字段表、选项与错误契约见 [docs/API.md](./docs/API.md)。

### 3.1 应用入口：初始化与插件安装

最简单的接入是在应用入口、`app.mount()` 之前调用 `setupEnvironment(options)`（不传 options 时自动用默认配置）：

```ts
// main.ts
import { createApp } from "vue";
import App from "./App.vue";
import { setupEnvironment } from "@vueboot/composables";

setupEnvironment({
  storageKey: "my-app-color-mode",
  lightClass: "van-theme-light",
  darkClass: "van-theme-dark",
});

createApp(App).mount("#app");
```

需要全局 `$env` 时改用插件安装，options 与 `setupEnvironment()` 相同：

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

安装后组件里可直接用 `$env`（等价于 `useEnvironment()`），插件对象上也带
`useColorMode` / `usePreferredDark` / `useEventListener`：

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

落地推荐与边界：

- **`setupEnvironment()` 必须在首次 `useEnvironment()` 之前调用**；插件安装即初始化，**options 只能在 `app.use()` 时给**。初始化之后再调用带 options 的 `setupEnvironment()` 不会生效——dev 构建下 `console.warn`，生产构建静默（原因见 FAQ b）。
- 插件安装时不传 options 不会触发无意义的 `setupEnvironment(undefined)`，交给 `useEnvironment()` 懒初始化用默认配置。
- 配置只在首次初始化时读取一次，`storageKey` / `lightClass` / `darkClass` 之后固定。
- 同一 origin 上若有多个应用，各自使用不同的 `storageKey`，避免主题互相串。

### 3.2 主题模式与暗色适配

```vue
<script setup lang="ts">
import { computed } from "vue";
import { useEnvironment } from "@vueboot/composables";

const env = useEnvironment();
const nextMode = computed(() => (env.isDark ? "light" : "dark"));
</script>

<template>
  <p>当前主题：{{ env.colorTheme }}（模式 {{ env.colorMode }}）</p>
  <button @click="env.setThemeMode(nextMode)">切换主题</button>
  <button @click="env.setThemeMode('auto')">跟随系统</button>
</template>
```

CSS 可以直接依赖本包维护的 DOM 副作用：

```css
:root {
  color-scheme: light;
}
html.dark {
  color-scheme: dark;
}
html[data-theme="dark"] {
  /* 暗色主题变量 */
}
html[data-orientation="portrait"] .panel {
  /* 竖屏布局 */
}
```

- **持久化**：主题默认存 `localStorage` 的 `vueboot-color-mode`（原始字符串 `"auto"` / `"light"` / `"dark"`）。兼容旧版本（原 key `h5.color-mode`）时在 `setupEnvironment` 显式传回 `storageKey: "h5.color-mode"`。
- **不会覆盖未知数据**：storage 中若存了非三值内容，回落到 `initialValue`（`useEnvironment` 内部为 `"auto"`）且不改写该键；通过 setter 写入非法值会被忽略。
- **只维护 `.light` / `.dark`**：默认不写任何第三方 UI class；Vant 4 等通过 `lightClass` / `darkClass` 显式开启。两个 class 只接受**单个 class 名**：不要带前导 `.`，不要包含空格、逗号、制表符等字符（正确写法 `"van-theme-dark"`，不是 `".van-theme-dark"` 或 `"van-theme-dark other-class"`；本包不拆分、不 trim、不修正；非字符串 / 空字符串会被忽略；带空白在 dev 构建会告警，`classList.toggle` 抛错自 1.1.0 起被捕获并跳过该 class，不再中断 watcher）。
- **跨标签页同步**：其他标签页修改主题会自动同步到当前页（`storage` 事件，匹配 `storageArea` 与 key）；其他标签页 `clear()` 回到 `initialValue` 且不回写 storage（详见 [环境与主题专题](./docs/environment.md#33-跨标签页同步)）。
- **直接使用 `useColorMode()`**：需要可写主题 ref 时可在模块 / 应用级作用域调用（默认 key 是 `"vueuse-color-scheme"`，与 `useEnvironment` 内部的 `"vueboot-color-mode"` 不同）；**不要在组件 `setup()` 里随意创建**——组件卸载后持久化与 `<html>` 同步都会停止，dev 构建只 `console.warn` 一次；也不要在 watch / 事件回调里重复调用（无活跃 scope 时监听与 watcher 会累积，自 1.1.0 从第二次起 dev 告警）。选项与 VueUse 差异见 [docs/API.md](./docs/API.md#usecolormode)。
- **SSR**：无 `window` / `document` 时默认退化为纯内存主题，不监听、不写 `localStorage`、不抛错；若显式传入合法的自定义 `storage`，仍会读写该后端（但不注册监听、不写 `<html>`）。

### 3.3 横竖屏与视口状态

```vue
<script setup lang="ts">
import { useEnvironment } from "@vueboot/composables";

const env = useEnvironment();
</script>

<template>
  <p>
    {{ env.isPortrait ? "竖屏" : "横屏" }}
    （{{ env.width }} × {{ env.height }}，来源 {{ env.orientationSource }}）
  </p>
</template>
```

- `resolvedOrientation` 为最终方向（`"portrait" | "landscape"`），`orientationSource` 标记判定依据：`"screen"` / `"window.orientation"` / `"viewport"` / `"fallback"`。`fallback` 表示三条读数都不可用、只是猜测竖屏，排查现场时不要当成真实读数。
- **视口优先**：viewport 可用时以真实尺寸为准，即使 `screen.orientation` 与它冲突（iOS / 微信 WebView 的 `screen.orientation` 可能长期停在错误值）；viewport 不可用才依次回退 `screen.orientation`、`window.orientation`，最后 `portrait` / `fallback`。
- **视口尺寸来源**：只读 `window.innerWidth` / `documentElement.clientWidth`（高度同理），读不到时保持 `0`，**不会**用 `screen` 的物理尺寸代替——两者语义不同，混用会把方向判错。`0` 是合法状态（预渲染、隐藏容器、首帧 0、SSR），此时方向由 orientation API 决定。首次初始化会补读一次视口，避免预渲染 / 隐藏容器读到 0 后一直停在旧值。
- **自动更新**：窗口缩放、软键盘弹出（`visualViewport`）、横竖屏切换、系统亮暗切换、其他标签页修改主题都会自动更新状态；`resize` 与 `visualViewport.resize` 用 rAF 合帧，`orientationchange` / `pageshow` 立即读取并额外延迟 120ms 补读（见 FAQ h 与 [环境与主题专题](./docs/environment.md#5-响应式与更新时机)）。
- **自动更新到的 DOM**：`<html>` 上写入 `data-theme`、`data-orientation`、`data-orientation-source`、`style.color-scheme` 与 `.light` / `.dark`（及可选第三方 class）。
- **SSR**：状态退化为 `width = 0`、`height = 0`、`resolvedOrientation = "portrait"`、`orientationSource = "fallback"`，不注册监听；首屏不要用这些值决定渲染分支，否则会 hydration 不一致。

### 3.4 User-Agent 状态、能力识别与版本门控

```ts
import { useUserAgent } from "@vueboot/composables";

const ua = useUserAgent();

if (ua.isWeChat) {
  console.log("微信版本", ua.wechatVersion);
}
if (ua.isIOS && ua.isVersionKnown(ua.osVersion) && ua.isVersionAtLeast(ua.osVersion, "16.4")) {
  // iOS 16.4+ 能力
}
await ua.refreshUserAgent(); // 主动重新解析（如切换桌面/移动模式后）
```

- 常用分组：平台 `isAndroid` / `isIOS` / `isHarmony` / `isIPad` / `isIPhone` / `osName` / `osVersion` / `deviceBrand`；形态 `isMobile` / `isTablet` / `isDesktop` / `isTouch`；浏览器 `isChrome` / `isSafari` / `isEdge` / `isFirefox` / `browserName` / `browserVersion`；内核 `isWebKit` / `isBlink` / `isGecko` / `isChromium` / `kernelName` / `kernelVersion`；App 容器 `isWeChat` / `isAlipay` / `isToutiao` / `isBaidu` / `isQQ` 与对应 `*Version`；原始 `userAgent`；方法 `refreshUserAgent` / `compareVersion` / `isVersionAtLeast` / `isVersionKnown`。
- **更新时机**：首次 `useUserAgent()` 解析一次；`pageshow`（BFCache / 返回）自动重新解析；自 `1.1.2` 起，窗口重新聚焦（`focus`）或页面回到可见（`visibilitychange`）时也会重读原始 UA，仅在与当前快照不同时刷新。页面存活期内不做持续观测，切换桌面 / 移动模式或首屏读数不可信时仍可手动 `await ua.refreshUserAgent()`。`refreshUserAgent()` 同步替换快照后返回 Promise，在 UA-CH 补写完成后 resolve；微信桥接复核在后台进行，不阻塞它。
- **微信识别（`1.1.2`）**：`isWeChat` 只认 UA 的 `MicroMessenger`，不含直接 `false`；含则先为 `true`，再由 `useUserAgent` 后台复核：已有 `WeixinJSBridge` / `__wxjs_environment` 保持 `true`，否则监听 `WeixinJSBridgeReady`，3 秒超时未就绪补写为 `false`。纯函数 `parseUserAgent` 不做异步复核。
- **形态互斥且不臆测**：`isMobile` / `isTablet` / `isDesktop` 至多一个为 true；平台无法识别时三者通常全为 false（仅带 `Tablet` 或 `Windows Phone` / `IEMobile` 标记的裁剪 UA 可能例外）；`isTouch` 是能力检查，不由 UA 推断。
- **版本门控先判平台**：`osVersion` 在所有平台共用，但主版本语义不同（Windows NT / ChromeOS 构建号等），跨平台比较没有意义。`isVersionKnown` 用于区分「低版本」与「拿不到版本」；Android 在 Chromium 110+ 的 UA 系统版本被冻结为 `10`（真实版本靠 UA-CH 异步补写），iOS 26+ 取 Safari `Version/`，Windows 10/11 无法区分（见 FAQ f）。
- **能力探查与纯函数**：`detectDeviceCapabilities()` / `detectTouchSupport()` / `parseUserAgent()` 从 `@vueboot/composables/user-agent` 导入，不依赖 Vue；服务端按请求头判断时用 `parseUserAgent({ userAgent })`（见 FAQ d 与 [User-Agent 专题](./docs/user-agent.md)）。
- 完整解析规则、App 容器 / 内核 / 品牌识别顺序、UA-CH 细节见 [User-Agent 专题](./docs/user-agent.md) 与 [docs/API.md](./docs/API.md#useuseragent)。

### 3.5 HTTP 请求封装（`useHttp` / `useHttpPromise`）

HTTP 请求封装只从 `@vueboot/composables/use-http` 子路径导入（不进入主入口，未安装 axios 的项目不受影响）。先在应用入口注入你的 axios 实例（可以是 `@vueboot/http` 的 `createHttp()` 返回的 `http`）：

```ts
import { setupHttp } from "@vueboot/composables/use-http";
import { http } from "@/http";

setupHttp(http);
```

每次使用时可自由选择风格。二者共用 `setupHttp` 注入的默认 axios 实例与同一套请求执行 / 取消逻辑，但每次调用 `useHttp()` / `useHttpPromise()` 都会创建独立 runtime：

```ts
import { useHttp, useHttpPromise } from "@vueboot/composables/use-http";

// Promise 风格：方法与 axios 签名一致
const { get, post } = useHttpPromise();
const res = await get<User[]>("/users");

// 响应式风格：返回响应式句柄，模板直接写 handle.loading / handle.data
const reactiveHttp = useHttp();
const detail = reactiveHttp.get<User>("/user/1");
// detail.status / detail.loading / detail.data / detail.response / detail.error / detail.canceled
```

```vue
<script setup lang="ts">
import { useHttp } from "@vueboot/composables/use-http";

interface User {
  id: number;
  name: string;
}

const { get } = useHttp();
const detail = get<User>("/user/1");
</script>

<template>
  <div v-if="detail.loading">加载中…</div>
  <div v-else-if="detail.error">加载失败</div>
  <div v-else-if="detail.canceled">已取消</div>
  <div v-else>{{ detail.data?.name }}</div>
  <button @click="detail.execute()">重新加载</button>
  <button @click="detail.cancel()">取消</button>
</template>
```

- **自动取消**：组件 / 作用域卸载时自动取消在途请求（`autoCancel` 默认 `true`）；`useHttp({ autoCancel: false })` 可关闭。无活跃 scope 时只不自动取消，不告警。
- **手动取消**：单请求传 `config.signal`、响应式句柄 `handle.cancel(reason?)`，按 `cancelKey` 用实例 `cancel("key")`，全部用 `cancelAll(reason?)`。取消以 `ERR_CANCELED` 判定，不写入句柄 `error`，但正常扣减 `pendingCount`；句柄状态在请求以取消错误 settle 后才进入 `canceled`。
- **竞态控制**：传 `cancelKey`（仅非空字符串生效），在同一次 `useHttp()` / `useHttpPromise()` 返回的 runtime 内，同 key 的新请求会自动取消旧请求；不同次调用创建的 runtime 之间、不同 axios 实例之间互不影响。
- **延迟 / 手动执行**：`useHttp({ immediate: false })` 或单次 `get(url, { immediate: false })` 返回 `idle` 句柄（不发请求、不占 `pendingCount`、`promise = null`），调用 `handle.execute()` 发起或再次请求；再次 `execute()` 会先取消同句柄旧请求并隔离旧请求的后续 settle。
- **多实例项目**：`useHttp({ instance: otherAxios })` / `useHttpPromise({ instance: otherAxios })` 单次覆盖默认实例；显式传入非法实例或没有可用默认实例会同步抛 `TypeError`。
- **配置可省略**：所有请求方法的 `config` 都可以省略、传 `undefined` 或 `null`，运行时都按空配置处理；其他非法值（非对象、数组、函数、不可遍历 / revoked Proxy、单个字段 getter 抛错）在运行时也按空配置或丢弃该字段处理。`cancelKey` / `immediate` / `initialData` / `signal` 在转发前被剥离，不修改调用方配置。
- **实例级状态只有 `loading` / `pendingCount` 与 `cancel` / `cancelAll`**：没有实例级 `data` / `error` / `clearError`。响应式请求的数据、响应、错误、取消状态只由各自的 `HttpRequestHandle` 持有；`useHttpPromise` 只通过返回的 Promise 交付结果或错误。
- **错误与取消错误**：`useHttpPromise` / `execute()` 返回的 Promise 不吞错，调用方需处理 rejection；响应式句柄内部挂了空 `catch` 防止仅消费模板状态时触发 `unhandledrejection`，显式 `await handle.promise` 仍收到原始 rejection。

`cancelKey` 只在同一个 runtime 内互斥，`cancel("key")` 也只作用于所属 runtime 的登记：

```ts
import { useHttp } from "@vueboot/composables/use-http";

const searchHttp = useHttp();
const first = searchHttp.get("/search?q=a", { cancelKey: "search" });
const second = searchHttp.get("/search?q=ab", { cancelKey: "search" });
// 同一个 runtime：second 发起时自动取消 first

const otherHttp = useHttp();
const third = otherHttp.get("/search?q=abc", { cancelKey: "search" });
// otherHttp 是另一次 useHttp() 创建的 runtime，不会取消 second
```

> `useHttp()` 返回的实例与请求句柄都是 `shallowReadonly(reactive(...))`：属性自动解包，
> 模板和脚本都写 `detail.loading`，**不要**写 `.value`，**不要解构状态字段**；`watch` 传
> getter：`watch(() => detail.loading, cb)`。方法可以安全解构：`const { get, post } = useHttp()`。
> 句柄的 `data` / `error` / `response` / `canceled` / `status` 只属于该次请求；实例上只有
> `loading`、`pendingCount` 与取消方法。

更完整的配置兜底、句柄状态机、取消 / `AbortController` 降级与错误契约见 [HTTP 请求专题](./docs/http.md) 与 [docs/API.md](./docs/API.md#setuphttp--usehttp--usehttppromise)。

### 3.6 插件与工具函数

`ComposablesPlugin` 的安装方式见 [3.1](#31-应用入口初始化与插件安装)。另外两个常用工具：

```ts
import { computed } from "vue";
import { usePreferredDark, useEventListener } from "@vueboot/composables";

// 系统是否偏好暗色（只读 ComputedRef<boolean>）
const prefersDark = usePreferredDark();
const label = computed(() => (prefersDark.value ? "暗色" : "亮色"));

// 组件内监听：随组件 scope 自动摘除；组件外使用返回的 stop()
const stop = useEventListener(window, "resize", () => {
  // handle resize
}, { passive: true });
```

- `usePreferredDark()` 等价于内部 `useMediaQuery("(prefers-color-scheme: dark)")`；无 DOM / 无 `matchMedia` / `matchMedia()` 调用抛错 / 相关属性读取抛错时恒为 `false`。`useMediaQuery` 本身不导出。
- `useEventListener()` 只接受**静态 target**（不支持 ref / `toValue`）；返回值 `stop` 幂等；有活跃 `effectScope` 时随 scope 释放自动摘除；空 target / 非法 event / 非函数 listener / 不可注册 / 抛错 target 统一返回 `noop`，从不抛错。
- `ComposablesPlugin.useColorMode` / `usePreferredDark` / `useEventListener` 与主入口具名导出是同一实现。详见 [插件与工具函数专题](./docs/utilities.md)。

### 3.7 按需引入、窄入口与 tree-shaking

`0.4.0` 起主入口 `import` 时**不再产生任何副作用**：不解析 UA、不注册 `window` / `matchMedia` 监听、不访问 DOM，打包器可以按导出摇树。这些初始化推迟到首次调用 `useEnvironment()` / `setupEnvironment()` / `useUserAgent()` 时才开始。

需要显式窄入口时用子路径，语义与主入口完全一致：

```ts
import { useEnvironment } from "@vueboot/composables/environment";
const env = useEnvironment();
```

```ts
import { useUserAgent } from "@vueboot/composables/use-user-agent";
const ua = useUserAgent();
```

HTTP 请求封装只从子路径导入，未安装 axios 的项目不受影响：

```ts
import { setupHttp, useHttp, useHttpPromise } from "@vueboot/composables/use-http";
```

纯函数（不依赖 Vue、可在服务端用）走 `@vueboot/composables/user-agent` 与 `@vueboot/composables/orientation`：

```ts
import { parseUserAgent, detectDeviceCapabilities, compareVersion } from "@vueboot/composables/user-agent";
import { resolveOrientation } from "@vueboot/composables/orientation";
```

- 主入口导出集合：`useEnvironment` / `setupEnvironment` / `useUserAgent` / `useColorMode` / `usePreferredDark` / `useEventListener` / `ComposablesPlugin` / `compareVersion` / `isVersionKnown` / `isVersionAtLeast` / `detectDeviceCapabilities` 及类型；`parseUserAgent` / `resolveOrientation` / `useHttp` / `useHttpPromise` 不在主入口桶导出。
- 完整入口与导出清单见 [docs/API.md 的「入口清单」](./docs/API.md#入口清单)。
- 导入模块无副作用依赖「禁止模块顶层调用 `ref` / `computed` / `effectScope` / `useEventListener`」这一不变量；SSR 判定 `canUseDOM` 仍在模块加载时确定。

### 3.8 落地推荐、安全实践与边界提醒

- **模块级单例，不要解构**：多次 `useEnvironment()` / `useUserAgent()` 返回同一个对象，解构（`const { isPortrait } = env`）会丢掉响应性。
- **`watch` 必须传 getter**：`watch(() => ua.isWeChat, cb)`；直接传 `ua.isWeChat` 不会触发。
- **只读 + 单一写入口**：`useEnvironment()` / `useUserAgent()` 返回只读状态，主题通过 `env.setThemeMode()` 修改、UA 通过 `ua.refreshUserAgent()` 重新解析；需要可写主题 ref 时用 `useColorMode()`。其余属性都由库维护。
- **先 `setupEnvironment()` 再首次 `useEnvironment()`**；插件方式只能在 `app.use()` 时传 options；初始化后配置固定。同源多应用使用不同 `storageKey`。
- **第三方 UI class 只传单个 class 名**：不带 `.`、不含空白 / 逗号，例如 `"van-theme-dark"`。
- **`useColorMode()` 在模块 / 应用级作用域创建**：组件 `setup()` 内创建会随组件卸载停止持久化与 DOM 同步（dev 构建只告警一次，生产静默）。
- **SSR / Node 只用纯函数做请求级判断**：服务端 `useEnvironment` / `useUserAgent` 是进程级单例且降级为默认值；需要按请求 UA / 方向时用 `parseUserAgent` / `resolveOrientation`。首屏不要用 `isMobile` / `isPortrait` / `isWeChat` 决定渲染分支，避免 hydration 不一致（`isWeChat` 在 `1.1.2` 起还可能在解析后 3 秒内由桥接复核翻转）。UA、方向、视口、`isWeChat`、`isTouch` 等探测结果可被客户端或请求头伪造，只能用于展示与渐进增强，**不能作为支付、风控、鉴权、强制升级等安全决策依据**。
- **视口为 0 是合法降级态**：不要当真实设备尺寸；需要物理尺寸请直接读 `window.screen`。
- **UA 不做持续观测**：只在 `pageshow`、`window.focus` / `document.visibilitychange`（可见且原始 UA 变化，`1.1.2`）与 `refreshUserAgent()` 重算；切换桌面 / 移动模式后仍可主动刷新。`isWeChat` 在 `1.1.2` 起为 UA 命中后由桥接复核动态补写，可能 3 秒内翻转，不要用首屏瞬时值做不可逆分支。带版本门控先判平台，再用 `isVersionKnown` + `isVersionAtLeast`；`deviceBrand` 仅作展示。
- **`useEnvironment` 的自动更新范围**：视口缩放、`visualViewport`、横竖屏切换、系统亮暗切换、其他标签页修改主题、`pageshow` 自动更新；主题配置与 UA 快照不随路由或组件卸载重置。
- **初始化失败可重试**：`useEnvironment()` 在受限 WebView 中可能抛错并回滚状态 / 清理本次写入的默认主题值；环境恢复后再调用一次即可重新初始化，不要吞掉原始异常。
- **`useHttp()` / `useHttpPromise()` 的状态不要解构**，方法可以解构；`watch` 传 getter；每次调用创建独立 runtime，需要共享 `pendingCount` / `cancelKey` 时复用同一实例。
- **取消与 Promise**：`useHttpPromise` 与响应式句柄 `execute()` / `handle.promise` 的 rejection 需要调用方处理；句柄取消后状态在 settle 时更新；`cancelKey` 仅同一 runtime 互斥；`AbortController` 不可用时取消能力降级为空操作（合法用户 `signal` 仍透传）。
- **实例形状与入参**：`setupHttp` 要求 12 个方法（含 `getUri`）且支持 `axios.create()` 返回的可调用函数对象；非法实例 / 无可用实例抛 `TypeError`。`config` 的 `cancelKey` / `immediate` / `initialData` / `signal` 不会转发给 axios。
- **SSR 不要用 `setupHttp` 注入请求级实例**：默认实例是模块级全局可变单例（同源代码可替换，且并发请求会互相覆盖导致认证 / 租户上下文串号）；SSR / 多请求场景请在每请求内使用 `useHttp({ instance })` / `useHttpPromise({ instance })`，服务端调用非 `null` 的 `setupHttp` 会在 dev 构建一次性告警。
- **错误上报先脱敏**：`handle.error`、Promise rejection 与 `AxiosError.toJSON()` 可能带有 `config.headers`（含 `Authorization` / `Cookie`）、`request`、`response`，上报或序列化前请剥离这些字段。
- **取消判定边界**：任意错误对象带 `code: "ERR_CANCELED"` / `__CANCEL__: true` / `name: "CanceledError"` 会被判为取消（句柄 `canceled = true`、`error = null`，Promise 仍 reject 原错误）；业务错误不要复用这些字段。
- **不在本包范围**：认证头注入、JWT 刷新、响应信封解包、错误归一化、session 持久化不属于 `useHttp`；这些能力请使用 `@vueboot/http` 或在应用层处理。
- **防御性细节**：`lightClass` / `darkClass` 原样交给 `classList.toggle`；受保护 WebView 的 `querySelector` 抛错会触发初始化回滚；`storage` 读写 / `StorageEvent` / 禁过渡样式异常吞掉；Proxy / 抛错 getter / revoked Proxy 在各公开入口按文档兜底（见 FAQ 首条与 [docs/API.md 的「边界条件与当前边界」](./docs/API.md#边界条件与当前边界)）。

## 4 QA 常见问题与解决方案

**传 `null` 或错误类型会抛错吗？**

自 `0.5.0` 起，`parseUserAgent`、`resolveOrientation`、`useColorMode` 等公开入口会兜底：`null` 按空对象 / 空快照处理，非有限尺寸视为不可用，`setThemeMode` 的非法值被忽略并保持当前主题。自 `0.6.1` 起，这些入口的类型签名与运行时一致（可直接传 `null` / 省略尺寸）；`useEventListener` 对非法 event / listener 返回 noop；`detectTouchSupport` 不再把字符串 `maxTouchPoints` 当成有触屏；`ComposablesPlugin` 对非法 app 跳过安装。自 `1.0.0` 起入口按白名单**逐字段**安全读取（单个字段 getter 抛错不影响其余字段），`Array.isArray` 对 revoked Proxy 的异常在形状守卫内捕获，`useEnvironment` 的视口 / `documentElement` / `visualViewport` / `requestAnimationFrame` 读取异常按不可用降级。唯一会抛 `TypeError` 的是 `setupHttp` 非法实例，以及 `useHttp` / `useHttpPromise` 显式传入非法 `options.instance` 或没有可用默认实例；`useColorMode` 的 `document.querySelector("html")` 与 `.light` / `.dark` classList 异常按设计向上抛（供初始化回滚）；`useEnvironment` 的第三方 class toggle 与 DOM 属性写入异常自 `1.1.0` 起逐项降级。细节见 [docs/API.md](./docs/API.md#边界条件与当前边界)。

**a) 如何自定义主题持久化 key 和 Vant 等框架的亮 / 暗 class？**

用 `setupEnvironment()`，并且**必须在首次 `useEnvironment()` 之前**调用（通常放在应用入口、`app.mount()` 之前）：

```ts
import { createApp } from "vue";
import App from "./App.vue";
import { setupEnvironment } from "@vueboot/composables";

setupEnvironment({
  storageKey: "my-app-color-mode", // 默认 "vueboot-color-mode"
  lightClass: "van-theme-light", // 默认不写任何第三方 class
  darkClass: "van-theme-dark", // Vant 4 用户按需开启
});

createApp(App).mount("#app");
```

默认只维护 `.light` / `.dark` 两个 class；需要兼容旧版本时传 `storageKey: "h5.color-mode"` 可保留用户已保存的主题。

`lightClass` / `darkClass` **只接受单个 class 名**：不要带前导 `.`，不要包含空格、逗号、制表符等字符（含空白会由 `classList.toggle` 抛 `InvalidCharacterError`）。正确写法是 `"van-theme-dark"`，不是 `".van-theme-dark"`，也不是 `"van-theme-dark other-class"`——本包不会拆分或修正这些值。两者相同时只维护一个 class。

**b) 为什么初始化之后再调用 `setupEnvironment()` 不生效？**

`storageKey` / `lightClass` / `darkClass` 在首次初始化时读取一次，之后固定——这样配置不会中途变化，也不会在初始化之后被悄悄覆盖。初始化之后调用带 options 的 `setupEnvironment()` 会被忽略，dev 构建下会 `console.warn` 提示（生产构建静默、不抛错；当前实现中只要 options 为 truthy 就会告警，包括非法数组 / 非对象）。

**c) 为什么 `watch` 不触发 / 为什么不能解构？**

两者是同一个原因：状态对象是 `readonly(reactive(...))`，属性访问即求值。解构会把值复制成普通布尔，`watch` 直接传值则拿到的是一次性快照。正确写法：`watch(() => ua.isWeChat, cb)`。

**d) 服务端怎么做 UA / 方向判断？**

用不依赖 Vue 与 DOM 的纯函数子路径，显式把请求信息传进去：

```ts
import { parseUserAgent } from "@vueboot/composables/user-agent";

const rawHeader = req.headers["user-agent"];
const ua = parseUserAgent({
  userAgent: Array.isArray(rawHeader) ? rawHeader[0] ?? "" : rawHeader ?? "",
});
```

方向判断同理：`import { resolveOrientation } from "@vueboot/composables/orientation"`，传入 `screenType` / `legacyWindowOrientation`（即 `window.orientation` 的读数）/ 视口宽高即可。注意首屏不要用 `isMobile` 决定渲染分支，否则会出现 hydration 不一致。

**e) 为什么 `width` / `height` 会是 `0`？**

视口尺寸只从 `window.innerWidth` / `documentElement.clientWidth` 读取，读不到时保持 `0`（预渲染、隐藏容器、`display: none`、SSR），不会用 `screen` 的物理尺寸代替——两者语义不同，混用会把方向判错。`0` 是合法状态，此时方向会退回到 orientation API 判断；首次初始化会补读一次视口以修正预渲染 / 隐藏容器读到的旧值。

**f) 为什么 `osVersion` 会是 `"10"` 或 `"18.6"`，为什么 `deviceBrand` 可能是 `null`？**

UA 里的版本号会被浏览器冻结，读到的不一定是真实版本：Android 在 Chromium 110 起把系统版本固定成 `10`（真实版本靠 UA-CH 异步补写）；iOS 26+ 把系统版本冻结在 18.6，此时取 Safari 的 `Version/`；Windows 只有 NT 版本，Windows 10 / 11 都是 `"10.0"`。`deviceBrand` 是先匹配品牌名、再用常见厂商型号前缀尽力推断出来的，Android UA 多数只报型号，识别不出就是 `null`——把它当「可有可无的展示信息」，不要用于功能分支。完整规则与限制见 [User-Agent 专题](./docs/user-agent.md) 与 [docs/API.md](./docs/API.md#useuseragent)。

**g) 为什么把 `@vueuse/core` 的三个函数内联进来？**

本包原先只用到三个 VueUse 函数：`useEventListener`、`usePreferredDark`、`useColorMode`，`0.3.3` 起改为包内实现并作为公共导出。等价范围包括跨标签页 storage 同步、切换主题时禁用过渡、读取阶段写回默认值（read-time writeDefaults），持久化格式与 `.light` / `.dark` 行为不变；未实现的 VueUse 选项列在 [docs/API.md](./docs/API.md#与-vueuse-的差异) 的差异清单里。

**h) 状态会自动更新吗？哪些变化会触发更新？**

会。`useEnvironment()` 的状态由包内部监听驱动，不需要手动刷新：

| 客户端变化 | 自动更新的状态 |
| --- | --- |
| 窗口缩放、软键盘弹出（`visualViewport`） | `width` / `height` / 方向字段 / `<html>` 属性（rAF 合帧） |
| 横竖屏切换 | 立即重读方向，并延迟 120ms 补读（iOS 尺寸更新可能晚于事件） |
| `pageshow`（BFCache / 返回） | 重读视口 / 方向（立即 + 120ms 补读）并重新解析 UA |
| `focus` / `visibilitychange`（回到可见） | 重读原始 UA，仅与快照不同时重新解析（`1.1.2`） |
| `WeixinJSBridgeReady` / 3 秒超时 | 复核 UA 命中的 `MicroMessenger`：事件先到保持 `isWeChat = true`，超时未就绪置 `false`（`1.1.2`） |
| 系统亮 / 暗模式切换 | `isDark` / `colorTheme` / `<html>` 属性（`colorMode` 为 `auto` 时） |
| 其他标签页修改主题 | `colorMode` / `isDark` / `colorTheme` / `.light` / `.dark` class / `<html>` 属性 |
| `env.setThemeMode()` | 同上 |
| `ua.refreshUserAgent()` | `UserAgentState` 全部字段（UA-CH 补写后 `osVersion` 可能再更新） |

**UA 状态不做持续观测**：页面存活期内 UA 基本不变，只在 `pageshow`、`window.focus` / `document.visibilitychange`（可见且原始 UA 变化，`1.1.2`）与 `refreshUserAgent()` 时重新解析；`screenShortSide` 只在解析时采样一次，窗口缩放不会重算形态字段。切换桌面 / 移动模式后，或首屏读数不可信时，仍可主动调用 `await ua.refreshUserAgent()`。

监听在首次初始化时注册，不会因为调用方组件卸载而停止。完整的触发源与更新方式见 [docs/API.md 的「响应式与更新时机」](./docs/API.md#响应式与更新时机)。

**i) `useHttp` 和 `useHttpPromise` 怎么选？**

- 模板里要直接展示请求状态（句柄的 `loading` / `data` / `error` / `canceled` / `status`）、
  需要手动刷新（`execute()`）或延迟请求，选响应式风格 `useHttp`：每次请求返回独立的
  `HttpRequestHandle`，响应式数据与错误由句柄承担；实例上只提供 `loading` / `pendingCount`
  与 `cancel` / `cancelAll`，请求结果与错误一律读句柄。
- 命令式调用、直接 `await` 或链式处理响应，选 `useHttpPromise`：调用即返回 Promise / axios
  响应，不提供响应式句柄，额外提供 `getUri`。
- 两者可以在同一项目甚至同一组件里混用。每次调用 `useHttp()` / `useHttpPromise()` 都会创建
  独立 runtime，`loading` / `pendingCount` 与 `cancelKey` 作用域互不共享。
- **命名变更（`1.1.2`）**：Promise 风格入口原名 `useSyncHttp`，其中 `Sync` 容易被误解为同步
  （阻塞式）请求，但该入口实际返回 Promise、属于异步调用风格，因此更名为 `useHttpPromise`，与
  响应式风格的 `useHttp` 形成明确对照；`useSyncHttp` 与类型 `UseSyncHttp` / `UseSyncHttpOptions` 保留为
  `@deprecated` 兼容别名，行为一致，将在 `2.0.0` 移除，新代码请使用 `useHttpPromise`。

**j) 如何取消单个请求或全部请求？**

```ts
const { get, cancel, cancelAll } = useHttp();

// 单个请求：原生 AbortController
const controller = new AbortController();
get("/users", { signal: controller.signal });
controller.abort();

// 单个响应式句柄
const detail = get("/user/1");
detail.cancel();

// 按 cancelKey 取消
get("/search?q=a", { cancelKey: "search" });
cancel("search");

// 全部取消
cancelAll();
```

取消产生的错误是 axios `CanceledError`（`code: "ERR_CANCELED"`），不会写入句柄的 `error`；
调用方仍需处理返回的 Promise 的 rejection，句柄的 `canceled` 会变为 `true`（请求以取消错误
settle 后）。`AbortController` 不存在时取消方法降级为空操作，合法用户 `signal` 仍透传。

**k) 怎么延迟发送请求或手动刷新？**

```ts
const http = useHttp({ immediate: false });
const req = http.get("/list", { initialData: [] }); // 此时 status=idle，不发请求
await req.execute(); // 点击按钮 / 条件满足时发起
await req.execute(); // 再次调用会先取消当前在途请求，再重新发起
```

`immediate` 也可以只对某一次请求覆盖：`http.get("/list", { immediate: false })`。
请求期间句柄的 `data` / `response` 保留旧值，成功后才替换；失败时句柄的 `error` 写入错误，重试开始时
会清空该句柄的 `error` 与 `canceled`。错误只记录在对应句柄上，实例不保存请求结果；旧请求晚于新请求
settle 也不会覆盖新状态。

**l) 实例级 loading / pendingCount 和取消怎么用？**

```ts
const http = useHttp();

http.get("/users", { cancelKey: "users" });
console.log(http.loading, http.pendingCount); // true, 1（请求在途时）
http.cancel("users"); // 按 cancelKey 取消，仅作用于这次 useHttp() 创建的 runtime
```

`loading` / `pendingCount` 是只读自动解包属性：`loading` 在任意并发请求在途时为 `true`，
全部 settle 后为 `false`；`pendingCount` 是当前在途请求数。实例级只有这两个状态和
`cancel(cancelKey)` / `cancelAll(reason)`；响应式数据与错误请直接读对应请求句柄的
`handle.data` / `handle.error`。

**m) 为什么 `handle.cancel()` 之后 `status` 还是 `pending`？**

`cancel()` 只触发内部 `AbortController.abort()`，状态要等请求以取消错误 settle 后才会更新为
`canceled`。如果底层实例不响应 abort（例如自定义假实例忽略 `signal`），句柄会保持 `pending` 直到
请求自然 settle 或被 `execute()` 替代。实例 `cancel(cancelKey)` / `cancelAll()` 同理只触发取消，
`pendingCount` 在 settle 时回减。

**n) 传入 Proxy / 抛错 getter / revoked Proxy 时怎么处理？**

公开入口按白名单逐字段安全读取，单个字段 getter 抛错只丢弃该字段，其余字段继续生效；形状守卫
（`options` / `config` / `storage` / 实例）读取异常或 revoked Proxy 按非法值 / 空配置 / 不可用处理，
不让原生 `TypeError` 透出。Web Storage 后端需要具备 `getItem` / `setItem` / `removeItem` 函数且不是数组；
非法后端退化为纯内存。完整兜底矩阵见 [docs/API.md 的「边界条件与当前边界」](./docs/API.md#边界条件与当前边界) 与仓库 `AGENTS.md` 的「入参兜底与契约约定」。

## 5 接口和 API 文档

### 入口速查

| 入口 | 返回 | 作用 |
| --- | --- | --- |
| `useEnvironment()` | `EnvironmentState` | 主题模式、横竖屏、视口宽高 |
| `setupEnvironment(options)` | `void` | 首次初始化前配置主题 key 与第三方亮 / 暗 class |
| `useUserAgent()` | `UserAgentState` | 系统、设备形态、浏览器、内核、App 容器 |
| `ComposablesPlugin` | — | `app.use()` 安装，提供 `$env` 与三个工具方法 |
| `useColorMode()` | `WritableComputedRef<ColorMode>` | 可写主题模式 ref（持久化 + 同步 `.light` / `.dark`） |
| `usePreferredDark()` | `ComputedRef<boolean>` | 系统是否偏好暗色 |
| `useEventListener()` | `() => void` | 可停止的事件监听，返回幂等 `stop()` |
| `@vueboot/composables/environment` | `EnvironmentState` | 窄入口：只含 `useEnvironment()` / `setupEnvironment()` |
| `@vueboot/composables/use-user-agent` | `UserAgentState` | 窄入口：只含 `useUserAgent()` |
| `@vueboot/composables/user-agent` | — | 纯函数：`parseUserAgent` / 能力探查 / 版本工具 |
| `@vueboot/composables/orientation` | — | 纯函数：`resolveOrientation` |
| `@vueboot/composables/use-http` | `setupHttp` / `useHttp` / `useHttpPromise` | HTTP 请求封装（响应式句柄 / Promise 风格） |

### 接口文档

完整的入口导出、类型、签名、选项、执行顺序、错误形状与版本标注见 [docs/API.md](./docs/API.md)。专题文档按特性拆分：

- [设计说明](./docs/design.md)：设计取舍、约束、依赖、适用于 / 不适用场景、职责边界；
- [环境与主题](./docs/environment.md)：`useEnvironment` / `setupEnvironment` / `useColorMode`、方向判定、DOM 副作用、跨标签页同步、初始化回滚、SSR 与 HMR；
- [User-Agent](./docs/user-agent.md)：解析规则、能力探查、UA-CH、版本工具与已知限制；
- [HTTP 请求](./docs/http.md)：`setupHttp`、`useHttp` / `useHttpPromise`、取消与 `cancelKey`、配置兜底与状态机；
- [插件与工具函数](./docs/utilities.md)：`ComposablesPlugin`、`usePreferredDark`、`useEventListener`。

### 行为速查

- `useEnvironment()` / `useUserAgent()`：模块级单例 `readonly(reactive(...))`，属性自动解包，不解构、不写 `.value`，`watch` 传 getter。
- 主题写入口 `env.setThemeMode(mode)`；UA 刷新入口 `ua.refreshUserAgent()`；`useColorMode()` 返回可写 ref。
- 首次初始化前调用 `setupEnvironment(options)`；初始化后配置固定（dev 告警、生产静默）。
- `<html>` 默认副作用：`data-theme` / `data-orientation` / `data-orientation-source` / `style.color-scheme` / `.light` / `.dark`；第三方 class 需显式配置。
- SSR / Node：`useEnvironment()` / `useUserAgent()` 降级为静态状态；请求级判断用纯函数子路径。
- `useHttp()` / `useHttpPromise()`：实例级只有 `loading` / `pendingCount` / `cancel` / `cancelAll`；句柄状态读 `handle.status` / `loading` / `data` / `response` / `error` / `canceled` / `promise`；方法可解构，状态字段不解构。
- 唯一同步 `TypeError`：`setupHttp` 非法实例、`useHttp` / `useHttpPromise` 非法或缺失实例；其余非法入参按文档兜底或忽略。

### 测试覆盖率

`pnpm test:coverage` 最近一次全量结果（`packages/composables/src`，36 个测试文件 / 467 条用例）：

| 语句 | 分支 | 函数 | 行 |
| --- | --- | --- | --- |
| 97.35% | 96.97% | 98.73% | 98.29% |

剩余未覆盖点为不可达或依赖 HMR 的防御分支（`useEnvironment.ts` / `useUserAgent.ts` 的 `hot.dispose` 回调，以及
`user-agent.ts` 私有 `readMajorVersion` 在公共路径已被类型检查拦截的非字符串分支）。
在仓库根目录执行 `pnpm test:coverage` 可复现；低于 `vitest.config.ts` 的阈值时命令失败。

### 延伸阅读

- [docs/API.md — @vueboot/composables 接口参考](./docs/API.md)：完整字段表、DOM 副作用与时序、UA 解析规则、HTTP 错误契约与版本标注。
- [docs/design.md — 设计说明](./docs/design.md)：核心设计、约束、依赖、适用于 / 不适用场景、职责边界。
- [VueBoot](../../README.md)：五个包的定位、安装与设计原则。