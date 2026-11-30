# @vueboot/composables — 接口参考

← [项目根 README](../../README.md) · [使用指南（README）](./README.md)

本文件是接口参考（字段表、签名、DOM 副作用时序、解析规则）；用户用法与常见问题看 [README](./README.md)。

依赖：`vue` 3.5+、`@vueuse/core` 15+。

## 入口清单

| 入口 | 导出 | 说明 |
| --- | --- | --- |
| `@vueboot/composables` | `useEnvironment` / `setupEnvironment` | 主题、横竖屏、视口状态 |
| `@vueboot/composables` | `useUserAgent` | UA 响应式状态与方法 |
| `@vueboot/composables` | `compareVersion` / `isVersionKnown` / `isVersionAtLeast` | 版本工具（纯函数） |
| `@vueboot/composables` | `detectDeviceCapabilities` | UA 之外的 JS 能力探查 |
| `@vueboot/composables/user-agent` | `parseUserAgent` / `readUserAgentSnapshot` / `detectTouchSupport` / `readAndroidVersionFromClientHints` | 纯解析与能力探查 |
| `@vueboot/composables/orientation` | `resolveOrientation` | 纯方向判定 |

类型随之导出：主入口有 `ThemeMode` / `EnvironmentOptions` / `EnvironmentState` /
`UserAgentState` / `UserAgentSnapshot` / `OSName` / `BrowserName` / `KernelName` /
`InAppWebViewName` / `DeviceCapabilities` / `Orientation` / `OrientationSource`；
`user-agent` 子路径另导出 `UserAgentInput` / `UserAgentClientHints` / `VersionInput`，
`orientation` 子路径另导出 `OrientationInput` / `OrientationResult`。

> `parseUserAgent` 与 `resolveOrientation` **不在主入口桶导出**，必须从子路径导入：
>
> ```ts
> import { parseUserAgent } from "@vueboot/composables/user-agent";
> import { resolveOrientation } from "@vueboot/composables/orientation";
> ```

## setupEnvironment / useEnvironment

```ts
function setupEnvironment(options?: EnvironmentOptions): void;
function useEnvironment(): EnvironmentState;
```

`setupEnvironment(options)` 与 `useEnvironment()` 都会触发首次初始化（懒创建
`useColorMode`、watcher 与 DOM 同步）。**配置只在首次初始化之前生效**：初始化之后
再调用带 `options` 的 `setupEnvironment()` 会被忽略（仅在 dev 构建下
`console.warn`，生产构建静默、不抛错），已生效的 `storageKey` / `lightClass` /
`darkClass` 保持不变。

### EnvironmentOptions

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `storageKey` | `string` | `"vueboot-color-mode"` | 主题持久化 key；同 origin 多应用应各用不同 key，兼容旧版本可传 `"h5.color-mode"` |
| `lightClass` | `string \| null` | 不写 | 额外写的第三方 UI 亮色 class（如 `van-theme-light`） |
| `darkClass` | `string \| null` | 不写 | 额外写的第三方 UI 暗色 class（如 `van-theme-dark`），不应与 `lightClass` 相同 |

`.light` / `.dark` 始终由 `useColorMode` 维护，不受上面两个 class 配置影响。

### ThemeMode

`"auto" | "light" | "dark"`，默认 `"auto"`（跟随系统偏好）。写入口只有
`env.setThemeMode(mode)`。

### EnvironmentState 字段

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `colorMode` | `ThemeMode` | 当前主题模式（`auto` 跟随系统） |
| `isDark` | `boolean` | 解析后的暗色状态 |
| `colorTheme` | `"light" \| "dark"` | 解析后的主题名，等于 `isDark ? "dark" : "light"` |
| `isPortrait` | `boolean` | 是否竖屏（`resolvedOrientation === "portrait"`） |
| `resolvedOrientation` | `Orientation` | 最终方向：`"portrait" \| "landscape"` |
| `orientationSource` | `OrientationSource` | 方向判定来源：`"screen" \| "window.orientation" \| "viewport" \| "fallback"` |
| `orientation` | `string \| undefined` | `screen.orientation.type` 原值，不可用时 `undefined` |
| `angle` | `number` | `screen.orientation.angle`，不可用时 `0` |
| `orientationSupported` | `boolean` | `screen.orientation.type` 是否可读 |
| `width` | `number` | 视口宽（CSS 像素）；不可读时 `0` |
| `height` | `number` | 视口高（CSS 像素）；不可读时 `0` |
| `setThemeMode` | `(mode: ThemeMode) => void` | 唯一主题写入口 |

视口尺寸只在 `window.innerWidth` / `documentElement.clientWidth` 之间回退，最后为
`0`；**不会**用 `screen` 的物理尺寸代替视口。`0` 是合法状态。

## DOM 副作用与时序

初始化后，内部 watcher 把结果写到 `<html>`：

| 目标 | 值 |
| --- | --- |
| `data-theme` | `"dark"` / `"light"` |
| `data-orientation` | `"portrait"` / `"landscape"` |
| `data-orientation-source` | `"screen"` / `"window.orientation"` / `"viewport"` / `"fallback"` |
| `style.color-scheme` | `"dark"` / `"light"` |
| class | `.light` / `.dark`（由 `useColorMode` 维护）+ 可选 `lightClass` / `darkClass` |

- **监听的事件**：`resize`、`orientationchange`、`pageshow`、`visualViewport.resize`
  （`visualViewport` 不存在时不挂）。
- **`resize` 合帧**：用 `requestAnimationFrame` 合帧，每帧最多读取一次布局；无 rAF 的
  环境降级为 `setTimeout(…, 16)`。`visualViewport.resize` 同样合帧。
- **`orientationchange` / `pageshow`**：立即读取一次，再延迟 **120ms** 补读一次
  （iOS 的 `orientationchange` 可能早于尺寸更新）。120ms 补读不挂在 `resize` 上。
- **首次初始化补读**：先调用一次刷新视口的逻辑，模块加载时读到的旧值（预渲染、隐藏
  容器、首帧 0）会被纠正，`width` / `height` 不需要等下一次 `resize`。
- **detached `effectScope`**：`useColorMode` 与 watcher 创建在
  `effectScope(true)` 里，生命周期属于模块而不是首次调用方。在组件 `setup()` 里首次调用
  后，组件卸载（路由切换、`v-if`、HMR）不会停止 DOM 同步。
- **初始化失败可重试**：初始化包在 `try/catch` 中；失败时停止并清空 detached scope 与
  内部状态、清理本次写入的存储默认值，**不置位**初始化标记，然后原样抛出该错误。
  环境恢复后再调用一次 `useEnvironment()` 会重新初始化。
- **HMR**：`hot.dispose` 移除监听、清理定时器与 rAF、停止环境 watcher 与 detached scope。

### 方向判定规则

`resolveOrientation(input)` 的输入是 `{ screenType?, legacyWindowOrientation?, width, height }`，
返回 `{ value, source }`：

1. `width` / `height` 都大于 0 时以 viewport 为准：
   - 与 `screen.orientation` 推断结果一致 → `source: "screen"`；
   - 否则与 `window.orientation`（`90` / `270` 为横屏）一致 → `source: "window.orientation"`；
   - 都冲突 → `source: "viewport"`。
2. viewport 不可用时回退 orientation API（`screen` 优先于 `window.orientation`）。
3. 三者都读不到 → 返回 `"portrait"` + `source: "fallback"`（表示猜测，不是真实读数）。

原因：iOS / 微信 WebView 的 `screen.orientation` 可能长期停在错误值，不能无条件信任。

### SSR 降级

`canUseDOM`（`window` + `document` 同时存在）在模块加载时确定。为 false 时不访问 DOM，
所有值退化为 `0` / `false` / 竖屏（`resolvedOrientation: "portrait"`，
`orientationSource: "fallback"`）。

## useUserAgent

```ts
function useUserAgent(): UserAgentState;
```

模块加载时解析一次 UA；`pageshow`（BFCache 恢复 / 页面返回）时重新解析。
`refreshUserAgent()` 同步替换快照后返回 `Promise<void>`，在 UA-CH 补写完成后 resolve。
状态是模块级单例 `readonly(reactive(...))`，属性已解包。

### UserAgentState 字段

| 分组 | 字段 |
| --- | --- |
| 平台 | `isAndroid` / `isIOS` / `isHarmony` / `isIPad` / `isIPhone` / `osName` / `osVersion` / `deviceBrand` |
| 形态 | `isMobile` / `isTablet` / `isDesktop` / `isTouch` |
| 浏览器 | `isChrome` / `isSafari` / `isEdge` / `isFirefox` / `browserName` / `browserVersion` |
| 内核 | `isWebKit` / `isBlink` / `isGecko` / `isChromium` / `kernelName` / `kernelVersion` |
| App 容器 | `isWeChat` / `isAlipay` / `isToutiao` / `isBaidu` / `isQQ` 与 `wechatVersion` / `alipayVersion` / `toutiaoVersion` / `baiduVersion` / `qqVersion` |
| 原始值 | `userAgent`（`navigator.userAgent` 快照） |
| 方法 | `refreshUserAgent()` / `compareVersion()` / `isVersionAtLeast()` / `isVersionKnown()` |

关键类型：`osName` 为 `OSName`（`Android` / `iOS` / `iPadOS` / `HarmonyOS` / `Windows` /
`Windows Phone` / `macOS` / `ChromeOS` / `Linux` / `null`）；`browserName` 为 `BrowserName`
（浏览器品牌、常见 Chromium 套壳、App 私有 WebView `xweb` / `tbs` / `uws` / `ttwebview` /
`t7`）；`kernelName` 为 `KernelName`（`webkit` / `blink` / `gecko` / `edgehtml` / `arkweb` /
`null`）；所有版本字段为 `string | null`。

### 解析规则

- **单次解析**：模块加载时解析一次，`pageshow` 时重新解析；不会随路由变化反复解析。
- **空 UA**：`isTouch` 与 `isWeChat`（来自 `WeixinJSBridge` / `__wxjs_environment`）不依赖
  UA，仍会保留；平台 / 形态 / 浏览器保持未知。
- **三形态互斥但不覆盖未知**：`isMobile` / `isTablet` / `isDesktop` 至多一个为 true；
  平台无法识别时（`curl`、`Node.js/22`、爬虫、裁剪过的 UA）三者都为 `false`，未知不会被
  当成桌面。屏幕短边 < 768 会把缺 `Mobile` 段的手机 UA 纠正回手机。
- **品牌 vs 内核**：`isChrome` / `isEdge` / `isSafari` / `isFirefox` 是品牌布尔；内核看
  `isWebKit` / `isBlink` / `isGecko` / `isChromium`。iOS 上 Chrome / Edge / Firefox 都是
  WebKit；`isChromium` 与品牌布尔不冲突（Chromium 系都以 Blink 渲染，当前恒等于 `isBlink`）。
- **Android 版本冻结**：Chromium 110 起 UA 把 Android 版本固定为 `10`，此时异步用 UA-CH
  `getHighEntropyValues(["platformVersion"])` 补写 `osVersion`；失败静默忽略，且只在快照
  未被新一次刷新替换时写入。`refreshUserAgent()` 返回的 Promise 在补写后 resolve。
- **App 容器**：`isWeChat` / `isAlipay` / `isToutiao` / `isBaidu` / `isQQ` 与对应 `*Version`
  独立于 `browserName`；`browserName` 报 App 实际使用的 WebView（如微信 Android 报
  `xweb` / `tbs`，iOS 报 `safari`），不报 App 名。

## SSR 行为

- `readUserAgentSnapshot()` 要求**真实浏览器环境**（`window` + `document` 同时存在）。
  Node 21+ / Deno / Bun 自带 `navigator`，但仍返回空快照（全部 `false` / `null`），不会把
  `Node.js/22` 当成桌面浏览器。
- 服务端按请求头判断时，显式调用纯函数：

  ```ts
  import { parseUserAgent } from "@vueboot/composables/user-agent";

  const ua = parseUserAgent({ userAgent: req.headers["user-agent"] ?? "" });
  ```

  `parseUserAgent(input)` 不读运行时环境，同一份输入永远得到同一份结果；辅助输入可选
  `maxTouchPoints` / `touch` / `hasIOSStandalone` / `screenShortSide` / `hasWeixinBridge` /
  `clientHints`。
- 首屏不要依赖 `isMobile` 决定渲染分支，否则会出现 hydration 不一致。
- 模块级状态在同一 Node 进程内共享，不是每请求隔离；需要请求级主题时不要依赖本模块。

## 版本工具

| 函数 | 签名 | 语义 |
| --- | --- | --- |
| `compareVersion` | `(a: VersionInput, b: VersionInput) => number` | 按 `.` / `_` / `-` / `+` 分段做数值比较，缺位补 0；`a > b` 返回 `1`，相等 `0`，`a < b` 返回 `-1` |
| `isVersionKnown` | `(version: VersionInput) => boolean` | 至少有一段能解析出数字时为 `true`，用来区分「低版本」与「拿不到版本」 |
| `isVersionAtLeast` | `(version: VersionInput, target: VersionInput) => boolean` | 等价于 `compareVersion(version, target) >= 0` |

`VersionInput = string | number | null | undefined`；`null` / `undefined` / 空串视为 0。
分段只做数值比较，不实现 SemVer 预发布语义（`"1.0.0-beta.1"` 会大于 `"1.0.0"`）。

```ts
compareVersion("16.5", "16.4");   // 1
compareVersion("13", "13.0.0");   // 0
isVersionKnown(ua.osVersion);     // 拿不到版本时先判断，再做特性门控
isVersionAtLeast(ua.osVersion, "16.4");
```