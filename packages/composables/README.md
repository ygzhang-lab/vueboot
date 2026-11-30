# @vueboot/composables — 主题 / 屏幕方向 / User-Agent

两个运行时 composable，共享同一套约定。

依赖：`vue` 3.5+、`@vueuse/core` 15+（由 `@vueuse/core` 的 peer 依赖决定）；入口为 `@vueboot/composables`。

| 入口 | 返回 | 作用 |
| --- | --- | --- |
| `useEnvironment()` | `EnvironmentState` | 主题（auto / light / dark）、横竖屏、视口尺寸 |
| `useUserAgent()` | `UserAgentState` | UA 解析出的系统 / 浏览器 / WebView / App 容器能力 |

```ts
import { useEnvironment, useUserAgent } from "@vueboot/composables";

const env = useEnvironment();
const ua = useUserAgent();

env.isPortrait;      // boolean，属性已解包
env.setThemeMode("dark");
ua.isWeChat;         // boolean
ua.osVersion;        // string | null
await ua.refreshUserAgent();
```

## 使用约定

- **模块级单例**：两个 composable 在模块加载时创建状态，多处调用返回同一个
  `readonly(reactive(...))`。不要在调用方解构，也不要写 `.value`。
- **响应式读取**：`watch` 必须传 getter：`watch(() => ua.isWeChat, cb)`；
  直接 `watch(ua.isWeChat, cb)` 会丢掉响应性。
- **只读 + 单一写入口**：主题只能通过 `env.setThemeMode()` 修改；UA 只能通过
  `ua.refreshUserAgent()` 重新解析。
- **SSR / 多 app**：模块级状态在同一 Node 进程内共享，不是每请求隔离。
  服务端只需要解析能力时，优先使用不依赖 Vue / DOM 的纯函数：
  `parseUserAgent(input)`、`resolveOrientation(input)`、`compareVersion(a, b)`。
  其中 `parseUserAgent` / `resolveOrientation` 不在桶文件导出，需从具体文件导入：
  `import { parseUserAgent } from "@vueboot/composables/user-agent"`、
  `import { resolveOrientation } from "@vueboot/composables/orientation"`；
  版本工具 `compareVersion` / `isVersionKnown` / `isVersionAtLeast` 已随入口导出。

## useEnvironment

`EnvironmentState` 主要字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `colorMode` | `"auto" \| "light" \| "dark"` | 当前主题模式（`auto` 跟随系统） |
| `isDark` / `colorTheme` | `boolean` / `"light" \| "dark"` | 解析后的暗色状态 |
| `isPortrait` | `boolean` | 是否竖屏 |
| `resolvedOrientation` / `orientationSource` | `"portrait" \| "landscape"` / `"screen" \| "window.orientation" \| "viewport" \| "fallback"` | 最终方向与判定来源 |
| `orientation` / `angle` / `orientationSupported` | `string \| undefined` / `number` / `boolean` | `screen.orientation` 原始信息 |
| `width` / `height` | `number` | viewport 宽高（CSS 像素）；视口不可读时为 `0`，不使用 `screen` 物理尺寸替代 |
| `setThemeMode(mode)` | `(mode: ThemeMode) => void` | 唯一主题写入口 |

初始化与 DOM 副作用：

- 调用 `useEnvironment()` 或 `setupEnvironment()` 后安装 watcher，把结果写到
  `<html>`：`data-theme`、`data-orientation`、`data-orientation-source`、
  `style.color-scheme`。
- 主题由 `useColorMode` 维护，默认 storage key 为 `vueboot-color-mode`，
  `auto` 跟随系统。默认只维护 `.light` / `.dark` class，**不写任何第三方 UI
  框架的亮色 / 暗色 class**；如果使用方样式依赖这两个 class，不要用自定义
  `onChanged` 覆盖掉它们。
- 需要自定义 storage key 或第三方亮色 / 暗色 class 时，在**首次**
  `useEnvironment()` 之前配置（之后配置固定）：

  ```ts
  setupEnvironment({
    storageKey: "my-app-color-mode", // 默认 "vueboot-color-mode"
    lightClass: "van-theme-light",   // 默认不写
    darkClass: "van-theme-dark",     // 默认不写；Vant 4 用户按需开启
  });
  ```

  从旧版本升级时传 `storageKey: "h5.color-mode"` 可保留用户已保存的主题；
  默认 key 变更后旧偏好不会自动迁移。
- **初始化后配置不生效**：首次初始化之后再调用带 `options` 的 `setupEnvironment()`
  不会生效，已生效的 `storageKey` / `lightClass` / `darkClass` 保持不变；每次调用都会在
  dev 构建下 `console.warn` 提示（生产构建静默、不抛错）。需要换配置时只在应用入口
  最先调用一次。
- 方向判定优先级：`viewport` 可用时以实际宽高为准；与 `screen.orientation`
  一致时来源记为 `screen`，与 `window.orientation` 一致时记为
  `window.orientation`，都冲突时记为 `viewport`。`viewport` 不可用才回退到
  orientation API；两者都读不到时按竖屏兜底，来源记为 `fallback`（表示猜测，
  不是真实读数）。原因见 `orientation.ts` 注释（iOS / 微信 WebView 的
  `screen.orientation` 可能长期停在错误值）。
- 视口尺寸读不到（`innerWidth` 与 `clientWidth` 都是 0）时，`width` / `height`
  保持为 0，不会回退到 `screen` 的物理尺寸；方向判定仍会使用 orientation API。
- 自动监听 `resize` / `orientationchange` / `pageshow` / `visualViewport.resize`；
  `resize` 用 `requestAnimationFrame` 合帧，每帧最多读取一次布局；
  `orientationchange` / `pageshow` 会立即读取并延迟 120ms 再补读一次。
- 内部 watcher 使用 detached `effectScope`，生命周期属于模块而非首次调用方：
  在组件 `setup()` 里首次调用后，组件卸载（路由切换、`v-if`、HMR）不会停止
  主题与方向的 DOM 同步。
- 首次初始化失败（例如受限 WebView 里 `querySelector` 抛错）会回滚内部状态并
  原样抛出该错误；环境恢复后再调用一次 `useEnvironment()` 会重新初始化，而不是
  永久失败。
- 首次初始化会补读一次视口：如果模块加载时容器还不可见（预渲染、隐藏容器、
  首帧尺寸为 0），初始化完成后 `width` / `height` 就是当时的真实视口，
  不需要等待 `resize`。
- 模块在 SSR / node 下可安全 import：`canUseDOM` 为 false 时不访问 DOM，
  所有值退化为 0 / false / 竖屏。

## useUserAgent

`UserAgentState` 字段分组：

| 分组 | 字段 |
| --- | --- |
| 平台 | `isAndroid` / `isIOS` / `isHarmony` / `isIPad` / `isIPhone` / `osName` / `osVersion` |
| 形态 | `isMobile` / `isTablet` / `isDesktop` / `isTouch` / `deviceBrand` |
| 浏览器 | `isChrome` / `isSafari` / `isEdge` / `isFirefox` / `browserName` / `browserVersion` |
| 内核 | `isWebKit` / `isBlink` / `isGecko` / `isChromium` / `kernelName` / `kernelVersion` |
| App 容器 | `isWeChat` / `isAlipay` / `isToutiao` / `isBaidu` / `isQQ` 及对应 `*Version` |
| 方法 | `refreshUserAgent()` / `compareVersion()` / `isVersionAtLeast()` / `isVersionKnown()` |

- 模块加载时解析一次 UA；`pageshow`（BFCache 恢复、页面返回）时重新解析。
- **SSR**：`readUserAgentSnapshot()` 要求真正的浏览器环境（`window` + `document`）。
  Node 21+ / Deno / Bun 虽然自带 `navigator`，但仍会返回空快照（`isDesktop` 等
  全部为 false / null），不会把 `Node.js/22` 当成桌面浏览器。服务端需要按请求
  UA 判断时，显式调用 `parseUserAgent({ userAgent: req.headers["user-agent"] })`；
  首屏也不要依赖 `isMobile` 决定渲染分支，否则会出现 hydration 不一致。
- UA 为空时无法判断平台 / 形态 / 浏览器，但 JS 能力探查仍会保留：`isTouch` 与
  `isWeChat`（来自 WeixinJSBridge）不会因为 UA 被清空而丢失。
- `isMobile` / `isTablet` / `isDesktop` 互斥，但**不保证覆盖所有情况**：平台无法
  识别时（`curl`、`Node.js/22`、爬虫、裁剪过的 UA）三者都为 `false`，未知不会被
  当成桌面。
- Android 版本被 Chromium 110 冻结为 `10` 时，会异步用 UA-CH
  `getHighEntropyValues(["platformVersion"])` 补写 `osVersion`；失败静默忽略。
  `refreshUserAgent()` 返回的 Promise 在补写完成后 resolve。
- 解析结果包含：系统 / 版本、设备形态（mobile / tablet / desktop）、品牌、
  浏览器品牌与版本、渲染内核（WebKit / Blink / Gecko / EdgeHTML / ArkWeb）、
  App 容器（微信 / 支付宝 / 头条 / 百度 / QQ / 微博等）。
- `isChrome` / `isEdge` 等是**品牌**布尔；内核判断用 `isWebKit` / `isBlink` /
  `isGecko` / `isChromium`。iOS 上 Chrome / Edge / Firefox 都是 WebKit。
- 版本工具：`compareVersion(a, b)`（分段数值比较）、`isVersionKnown(v)`
  （区分「低版本」与「拿不到版本」）、`isVersionAtLeast(v, target)`
  （已随入口导出，也可从 `useUserAgent()` 上取）。
