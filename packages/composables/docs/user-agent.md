# @vueboot/composables User-Agent 专题（useUserAgent / 纯函数解析）

← [VueBoot](../../../README.md) · [@vueboot/composables 使用指南（README）](../README.md) · [接口参考（API）](./API.md)

本专题说明 `useUserAgent` 的响应式快照、`parseUserAgent` 的解析规则、能力探查、UA-CH 异步补写与版本工具，以及已知的设备 / 浏览器限制。完整类型与字段定义见 [API](./API.md#useuseragent)。

## 1 工作流程

```text
首次 useUserAgent()
  → readUserAgentSnapshot() 读取浏览器 UA + JS 能力探查
  → parseUserAgent() 生成快照（模块级单例 shallowRef）
  → 若为 Android：异步读取 UA-CH platformVersion 补写 osVersion
  → pageshow（BFCache / 返回）时重新解析
  → focus / visibilitychange（变为 visible）时按原始 UA 是否变化按需重新解析（1.1.2）
  → UA 含 MicroMessenger 时后台复核微信桥接：已有桥接保持 true，否则监听 WeixinJSBridgeReady，3 秒超时置 false（1.1.2）
  → refreshUserAgent() 时手动重新解析
```

```ts
import { useUserAgent } from "@vueboot/composables";

const ua = useUserAgent();

if (ua.isWeChat) {
  console.log("微信版本", ua.wechatVersion);
}
if (ua.isIOS && ua.isVersionAtLeast(ua.osVersion, "16.4")) {
  // 使用 iOS 16.4+ 能力
}
await ua.refreshUserAgent(); // 切换桌面/移动模式后主动刷新
```

```vue
<script setup lang="ts">
import { computed } from "vue";
import { useUserAgent } from "@vueboot/composables";

const ua = useUserAgent();
const isHarmonyMobile = computed(() => ua.isHarmony && ua.isMobile);
</script>

<template>
  <p v-if="ua.isWeChat">当前在微信内打开（{{ ua.wechatVersion }}）</p>
  <p v-else-if="isHarmonyMobile">HarmonyOS 手机</p>
  <p v-else>{{ ua.osName ?? "未知系统" }} / {{ ua.browserName ?? "未知浏览器" }}</p>
</template>
```

- `useUserAgent()` 返回模块级单例 `readonly(reactive(...))`，属性已解包：写 `ua.isWeChat`，**不要 `.value`、不要解构**；`watch` 传 getter：`watch(() => ua.isWeChat, cb)`。
- 写入口只有 `ua.refreshUserAgent()`；其余字段由快照派生。
- 首次调用时解析一次；`pageshow`（BFCache 恢复 / 浏览器返回）时自动重新解析；自 `1.1.2` 起，`window.focus` 与 `document.visibilitychange`（变为 `visible`）时也会重读原始 UA，仅在与当前快照不同时重新解析。页面存活期内不做其他持续观测。
- 自 `1.1.2` 起 `isWeChat` 只认 UA 的 `MicroMessenger`：不含则直接 `false`；含则先为 `true`，再由 `useUserAgent` 后台复核微信桥接（见 2.3），3 秒内未就绪会补写为 `false`，`await refreshUserAgent()` 不等待这 3 秒。
- 切换桌面 / 移动模式、或首屏读数不可信时，仍可手动 `await ua.refreshUserAgent()`。
- 服务端按请求判断时**不要**调用 `useUserAgent()`，改用纯函数子路径 `parseUserAgent({ userAgent })`（见第 8 节）。

## 2 快照刷新与 UA-CH 补写

### 2.1 readUserAgentSnapshot

- 要求**真实浏览器环境**：`navigator`、`window`、`document` 同时存在；否则返回空快照（全部 `false` / `null`）。Node 21+ / Deno / Bun 自带 `navigator`，但仍按 SSR 处理，不会把 `Node.js/22` 当成桌面浏览器。
- 读取 `navigator.userAgent` 放在 `try/catch`：getter 抛错或返回非字符串时按空 UA 处理，能力探查结果（`touch` / `hasWeixinBridge` 等）仍然保留；`isWeChat` 自 `1.1.2` 起只由 UA 的 `MicroMessenger` 决定，空 UA 恒为 `false`。
- 能力探查读取 `navigator.maxTouchPoints`、`"standalone" in navigator`、`window.screen`、`window.WeixinJSBridge` / `window.__wxjs_environment`，每个读取都有异常保护（Proxy / 抛错 getter 按不可用处理）。

### 2.2 useUserAgent 首次初始化与刷新

- 首次 `useUserAgent()` 创建模块级快照（`shallowRef`），在 detached `effectScope(true)` 中注册 `window` 的 `pageshow` / `focus` 与 `document` 的 `visibilitychange` 监听，并触发首次 UA-CH 补写。
- `pageshow` 回调就是 `refreshUserAgent`：重新读取快照并替换，然后异步补写 Android 版本。
- `focus` 与 `visibilitychange`（仅在 `visibilityState === "visible"` 时）先比较 `navigator.userAgent` 与当前快照的 `rawUserAgent`，不同才调用 `refreshUserAgent()`（`1.1.2`）；未变化直接返回，不替换快照、不触发响应式更新。`navigator.userAgent` 或 `visibilityState` 读取抛错时按无变化 / 不可见安全跳过。
- `refreshUserAgent()` 返回 `Promise<void>`：同步替换快照后返回，在 UA-CH 补写完成后 resolve；调用方可以 `await`，但首屏不依赖它。微信桥接复核在后台进行，不阻塞这个 Promise。
- HMR 时 `hot.dispose` 摘除全部监听（`pageshow` / `focus` / `visibilitychange`）并取消进行中的桥接复核。

### 2.3 微信桥接异步复核（`1.1.2`）

`isWeChat` 的初始值只看 UA 是否含 `MicroMessenger`；`useUserAgent` 拿到快照后按以下规则复核：

- **非候选**：UA 不含 `MicroMessenger` → `isWeChat` 直接为 `false`，不做桥接检测（即使 `window.WeixinJSBridge` 存在），不注册监听、不创建定时器；
- **已有桥接**：`window` 上 `"WeixinJSBridge" in window || "__wxjs_environment" in window` 为真 → 保持 `true`，直接返回，不创建定时器；
- **等待桥接**：监听 `document` 的 `WeixinJSBridgeReady` 并启动 3 秒定时器：
  - 事件先到 → 保持 `true`，清理定时器与监听；
  - 3 秒超时仍未到 → 仅当快照仍指向本次结果时把 `isWeChat` 补写为 `false`，并清理监听；
- **竞态与清理**：每次首次解析 / 刷新都会先取消上一次未完成的复核（清定时器 + 摘监听），旧超时不会覆盖新快照；HMR 清理同样取消复核；`document` 缺失或 `addEventListener` 抛错时退化为只等超时；
- **超时后恢复**：若超时把 `isWeChat` 置为 `false` 后桥接才就绪，之后 `focus` / `visibilitychange` 发现原始 UA 仍含 `MicroMessenger` 且桥接已存在时，会重新复核回 `true`；
- **纯函数不受影响**：`parseUserAgent` 仍为纯同步函数，不做复核，`hasWeixinBridge` 入参不再影响其 `isWeChat`；复核只存在于 `useUserAgent` 层。
- `useEnvironment` 的 `pageshow` 监听也会重读视口 / 方向；两者独立注册。

### 2.4 UA-CH（User-Agent Client Hints）

Chromium 110 起 UA 里的 Android 版本被冻结成 `Android 10`，真实版本通过
`navigator.userAgentData.getHighEntropyValues(["platformVersion"])` 获取：

- `readAndroidVersionFromClientHints()`：
  - 读取 `navigator.userAgentData` 与 `getHighEntropyValues`（整个链路 `try/catch`，读取异常返回 `null`）；
  - 要求 `platformVersion` 为非空字符串；
  - 若 `platform` 存在，必须是字符串且严格匹配 `Android`（忽略大小写）；`platform` 缺省时仍按 Android 解析；其他平台（如 Windows 的 `"15.0.0"`）返回 `null`；
  - 返回 `platformVersion` 的主版本（`"14.0.0"` → `"14"`），非字符串 / 无前导数字返回 `null`。
- `applyOsVersionHints(current)`：
  - 只对 `current.isAndroid` 的快照执行；非 Android 不调用 UA-CH；
  - 拿到版本后仅在 `getSnapshot().value === current`（快照未被新一次刷新替换）时写入 `{ ...current, osVersion: hinted }`；
  - 旧补写在等待期间被新刷新替换时丢弃，不覆盖新快照的 `osVersion`；
  - 拿不到版本（`null`）时保留 UA 里的冻结版本。
- 已知限制：Android 首次解析返回 UA 里的 `"10"`，补写完成后变为真实主版本（如 `"14"`）；iOS 26+ 的 UA 系统版本冻结在 `18.6`，此时取 Safari 的 `Version/`（见 4.1）。

## 3 平台与设备形态

### 3.1 平台判定（互斥优先级）

`parseUserAgent` 按顺序短路：

1. **HarmonyOS**：命中 `/HarmonyOS|OpenHarmony|ArkWeb/i` 后 `isAndroid` / `isIOS` / `isIPad` 一律为 `false`；`osName = "HarmonyOS"`。
2. **Android**：未命中 HarmonyOS 且 `/Android/i` 命中；`isIOS` / `isIPad` 为 `false`；`osName = "Android"`。
3. **iOS / iPad**：`/iPhone|iPad|iPod/i` 命中，或 iPadOS 桌面版 UA 信号命中（见 3.2）；`osName` 为 `"iPadOS"`（`isIPad`）或 `"iOS"`（否则）；`isIPhone = isIOS && !isIPad`（安卓恒为 false）。
4. **其他系统**：`Windows Phone` → `Windows` → `ChromeOS`（`/CrOS/i`）→ `macOS`（`/Macintosh|Mac OS X/i`）→ `Linux`（`/Linux|X11/i`）→ `null`。

`osName` 类型为 `OSName`：`"Android" | "iOS" | "iPadOS" | "HarmonyOS" | "Windows" | "Windows Phone" | "macOS" | "ChromeOS" | "Linux" | null`。

### 3.2 设备形态（互斥但不覆盖未知）

`isMobile` / `isTablet` / `isDesktop` 至多一个为 `true`；平台无法识别时（`curl`、`Node.js/22`、爬虫、裁剪过的 UA）三者通常全为 `false`，**不把未知当桌面**。例外：UA 带 `Tablet` 或 `Windows Phone` / `IEMobile` 标记时，即使 `osName` 为 `null`，`isTablet` / `isMobile` 仍可能为 `true`（标记判断独立于平台名）。

- `isIPad`：`isIOS` 且 UA 含 `iPad`，或命中 iPadOS 桌面版信号。
- **iPadOS 13+ 桌面版 UA**：UA 是 `Macintosh`，靠以下任一信号识别为 iPad：`hasIOSStandalone === true`（`"standalone" in navigator` 的结果）或 `maxTouchPoints > 1`。真正触屏 Mac 不存在；普通 Mac 两个信号都不命中，表现为 `macOS` + `isDesktop`。
- **平板**：`isIPad`，或 UA 含 `Tablet`，或 Android 不含 `Mobile` 且屏幕短边不窄于 768。
- **HarmonyOS 桌面 / PC**：`HARMONY_DESKTOP_PATTERN = /\bPC\b|Desktop/i` 命中时 `isHarmonyDesktop = true`，不算手机，也不算平板；其余 HarmonyOS 按手机处理（无 Tablet 时为 `isMobile`）。
- **屏幕短边修正**：`screenShortSide`（CSS 像素）在 `(0, 768)` 之间视为窄屏，会把缺 `Mobile` 段的 Android 手机 UA 判回手机；`< 768` 的常量 `TABLET_MIN_SHORT_SIDE`。`screenShortSide` 非有限数 / 字符串 / `0` 视为不可用（不参与修正）。
- `isDesktop = !isMobile && !isTablet && osName !== null`。
- **`isTouch` 是能力检查**，不由 UA 推断；桌面触屏设备同样为 `true`，SSR 下为 `false`。

### 3.3 空 UA

UA 为空字符串或非字符串时：

- 平台、形态、浏览器、内核、App 容器全部保持 unknown（`false` / `null`）；
- `isTouch` 仍按 JS 能力探查结果保留：`isTouch = typeof input.touch === "boolean" ? input.touch : maxTouchPoints > 0`；`isWeChat` 自 `1.1.2` 起只认 UA 里的 `MicroMessenger`，空 UA 恒为 `false`（`hasWeixinBridge` 不再参与判定）。

## 4 系统版本（osVersion）

所有平台统一收口到 `osVersion`；做特性门控时**先判断平台布尔**（`isAndroid` / `isIOS` …）再比较版本，不同平台主版本语义不同，跨平台比较没有意义。

| 平台 | 来源 | 已知限制 |
| --- | --- | --- |
| Android | UA-CH `platformVersion` 主版本优先；否则 `Android[\s/]x.y` | Chromium 110+ UA 冻结为 `"10"`，首次解析可能是 `"10"`，UA-CH 补写后为真实主版本；UA-CH 拿不到时保留 `"10"` |
| HarmonyOS | `HarmonyOS x.y` / `OpenHarmony x.y`（不取 `ArkWeb/` 内核版本） | HarmonyOS 2/3/4 与 NEXT 的标记不同 |
| iOS / iPadOS | `OS x_y` 与 Safari `Version/` 中较大者（`safariVersion` 存在且冻结值为 null 或更小时取 `Version/`） | iOS 26+ UA 系统版本冻结在 `18.6`，此时取 Safari `Version/`；iPadOS 桌面版 UA 没有 `iPhone OS` 段，退化为 `Version/` |
| Windows | `Windows NT x.y` | Win10 / Win11 都是 `"10.0"`，无法区分 |
| Windows Phone | `Windows Phone x.y` | — |
| macOS | `Mac OS X 10_15_7` → `"10.15.7"` | — |
| ChromeOS | `CrOS <设备> <版本>` | — |
| Linux / 未知 | `null` | — |

## 5 浏览器、内核与 App 容器

### 5.1 品牌布尔与内核布尔

- **品牌布尔**：`isChrome` / `isSafari` / `isEdge` / `isFirefox`。`isChrome` 要求存在 `Chrome/` 或 `CriOS/` 版本且 UA 不命中 `NON_CHROME_CHROMIUM_PATTERN`（Edge / Opera / Samsung / 华为 / MIUI / QQ 浏览器 / UC / XWEB / ArkWeb / AlipayClient / 新闻 App / TBS / UWS / baiduboxapp 等都不是 Chrome 品牌）。`isSafari` 要求同时有 `Safari/` 与 `Version/`，且不命中 `NON_SAFARI_PATTERN`。
- **内核布尔**：`isWebKit` / `isBlink` / `isGecko`，三者至多一个为 true。
  - `isWebKit = isIOS || isIPad || isSafari`：iOS 上 Chrome / Edge / Firefox 都是 WebKit（品牌与内核分离）。
  - `isGecko = !isWebKit && isFirefox`：Firefox 系（非 FxiOS）是 Gecko。
  - `isBlink = !isWebKit && !isGecko && !isLegacyEdgeHtml && (存在 Chrome/ 或 Chromium/ 标记 || 缩减 UA 的 Chromium Edge || 命中 App 私有 WebView)`。
  - 老 Edge（`Edge/`，EdgeHTML）带 `Chrome/` 兼容标记但不算 Blink，内核报 `edgehtml`。
- **`isChromium`**：是否 Chromium 系（Chrome / Edge / 各种 Chromium 套壳 / Android WebView）；与品牌布尔不冲突（Edge 同时 `isEdge` 与 `isChromium`，Firefox / Safari / iOS 上所有浏览器为 false）；当前恒等于 `isBlink`。

### 5.2 kernelName / kernelVersion

`kernelName` 为 `"webkit" | "blink" | "gecko" | "edgehtml" | "arkweb" | null`；`kernelVersion` 为 `string | null`。判定顺序：

1. **WebKit**：版本取 `AppleWebKit/x.y.z`；缺少该标记时回退（iOS 系取 `osVersion`，其他 Safari 取 `safariVersion`）。
2. **Gecko**：取 Firefox 版本（`Firefox/` / `FxiOS/` 标记；iOS 上仍归 WebKit）。
3. **老 Edge（EdgeHTML）**：`edgehtml` + `Edge/` 版本。
4. **ArkWeb**（HarmonyOS Chromium 系）：`arkweb` + `ArkWeb/` 版本。
5. **Blink**：`blink` + UA 里的 Chromium 基线版本（`Chrome/` 或 `Chromium/`；缩减版 Edge 没有 `Chrome/` 时用 `Edg/` 版本兜底）。
6. 无法判断：`null` + `null`。

App 私有 WebView（XWEB / TBS / UWS / TTWebView / T7）都是 Chromium 定制，统一归 `blink`；具体产品名在 `browserName` / `browserVersion`，其 `kernelVersion` 是底层 Chromium 基线版本，通常与 WebView 构建号不同。

### 5.3 browserName / browserVersion

`browserName` 取值：浏览器品牌（`chrome` / `safari` / `edge` / `firefox`）、常见 Chromium 套壳（`opera` / `samsung` / `uc` / `qqbrowser` / `huawei` / `miui` / `quark` / `weibo` / `360` / `vivaldi` / `yandex` / `brave` / `whale` / `maxthon` / `sogou`）、无独立品牌标记的 `chromium`、App 私有 WebView（`xweb` / `tbs` / `uws` / `ttwebview` / `t7`），无法识别为 `null`。`browserVersion` 与 `browserName` 同生同灭。

判定顺序：

1. 品牌命中优先：`edge` → `firefox` → `safari` → `chrome`（各取自身版本标记，如 `Edg/` / `EdgiOS/`、`Firefox/` / `FxiOS/`、`Version/`、`Chrome/` / `CriOS/`）。
2. 品牌未命中时是底层 WebView：App 私有 WebView（非 WebKit 平台）报 `xweb` / `tbs` / `uws` / `ttwebview` / `t7` 及构建号。
3. 常见 Chromium 套壳按 `BROWSER_SKINS` 顺序取第一个命中（Opera 在非 Chrome 品牌检查后仍可用 `OPR/` / `OPiOS/` / `Opera/` 识别）。
4. iOS / 桌面 WebKit 的非品牌 WebView 报 `safari`，版本取 Safari `Version/`，拿不到时用 `osVersion` 近似。
5. 其余 Chromium 套壳报 `chromium` + Chromium 基线版本。
6. 否则 `null`。

`browserName` **不报 App 容器名**：微信 / 支付宝 / QQ 等身份看 App 容器布尔与版本字段；微信 Android 报其私有 WebView（`xweb` / `tbs`），iOS 微信报 `safari`（WKWebView）。

### 5.4 App 容器与版本

| 容器 | 识别标记（任一） | 版本字段与来源 |
| --- | --- | --- |
| 微信 | `/MicroMessenger/i`（自 `1.1.2` 起只认 UA；`useUserAgent` 再异步复核桥接，见 2.3） | `wechatVersion`：`MicroMessenger/x` |
| 支付宝 | `/AlipayClient/i` 或 `/AliApp\(AP\//i` | `alipayVersion`：`AlipayClient/x`，否则 `AliApp(AP/x)` |
| 今日头条 | `/NewsArticle\//i` 或 `/ToutiaoMicroApp\//i` | `toutiaoVersion`：`NewsArticle/x`，否则 `ToutiaoMicroApp/x` |
| 百度 | `/baiduboxapp\//i` | `baiduVersion`：`baiduboxapp/x` |
| 手机 QQ | `/\bQQ\/\d\|V1_(?:AND\|IPH)_SQ_\|QBWebViewType\//i` | `qqVersion`：`QQ/x`，否则 `V1_AND_SQ_x`，否则 `V1_IPH_SQ_x` |

- `isQQ` 只识别手机 QQ App 内置浏览器；`MQQBrowser/`（QQ 浏览器）不算，会作为 `qqbrowser` 套壳识别。
- 微信 / 支付宝在 Android 上使用 Chromium 内核，因此通常命中 Blink 内核（`isBlink` / `isChromium`）；App 私有 WebView / 容器标记（`XWEB` / `TBS` / `UWS` / `AlipayClient` 等）会排除 `isChrome` 品牌，需要精确判断容器时应优先看 `isWeChat` / `isAlipay`。
- `hasWeixinBridge` 仍由 `detectDeviceCapabilities()` 按 `"WeixinJSBridge" in window || "__wxjs_environment" in window`（只判断键存在，不读值）探查并保留在能力结果里，但自 `1.1.2` 起不再参与 `isWeChat` 判定；`useUserAgent` 的桥接复核会复用同一口径判断「已有桥接」。

### 5.5 deviceBrand

先匹配显式品牌名（`Apple` / `Samsung` / `Huawei` / `Honor` / `Google` / `Xiaomi` / `OnePlus` / `OPPO` / `vivo` / `realme` / `Sony` / `LG` / `Motorola` / `Nokia` / `Lenovo` / `Meizu` / `ZTE` / `Nubia` / `TCL` / `ASUS` / `HTC`），再补充常见厂商型号前缀（如 `SM-`、`ELS-AN00`、`M2012K11AC`、`V2134A`、`IN2010`）做尽力推断。

- Android UA 多数只报型号，识别不全是正常的，识别不出返回 `null`。
- 把 `deviceBrand` 当「可有可无的展示信息」，不要用于功能分支。

## 6 能力探查

### 6.1 detectTouchSupport

按顺序：

1. `navigator.maxTouchPoints`：只接受有限数字且 `> 0`（字符串 `"5"`、`NaN`、`Infinity`、抛错 getter 一律归一为 `0`，不再隐式转换）；
2. `"ontouchstart" in window`；
3. `window.matchMedia("(pointer: coarse)").matches`（不存在 / 抛错按 `false`）。

无 `navigator` / 无 `window`（SSR / Node）时返回 `false`。这是「有没有触屏」的能力查询，不要拿它判断是不是 iPad。

### 6.2 detectDeviceCapabilities

返回 `DeviceCapabilities`：

| 字段 | 来源与兜底 |
| --- | --- |
| `maxTouchPoints` | `navigator.maxTouchPoints`，经 `toFiniteNumber` 归一（非有限数字 / 错误类型 / 抛错 → `0`） |
| `touch` | `detectTouchSupport()` |
| `hasIOSStandalone` | `navigator` 为对象且 `"standalone" in navigator`；读取抛错 / null → `false` |
| `screenShortSide` | `min(window.screen.width, window.screen.height)`，两者都 `> 0` 时取有限数值，否则 `0` |
| `hasWeixinBridge` | `window` 为对象且 `"WeixinJSBridge" in window || "__wxjs_environment" in window`；读取抛错 / null → `false` |

### 6.3 readAndroidVersionFromClientHints

见 2.4；无 Chromium UA-CH、非 Android、字段缺失、getter 抛错、Promise reject 均返回 `null`，不向外抛错。

## 7 版本工具

| 函数 | 语义 |
| --- | --- |
| `compareVersion(a, b)` | 按 `.` / `_` / `-` / `+` 分段做数值比较，缺位按 0 处理；`a > b` 返回 `1`，相等 `0`，`a < b` 返回 `-1` |
| `isVersionKnown(version)` | 至少有一段能 `parseInt` 出有限数字时为 `true`，用于区分「低版本」与「拿不到版本」 |
| `isVersionAtLeast(version, target)` | 等价于 `compareVersion(version, target) >= 0` |

- `VersionInput = string | number | null | undefined`；`null` / `undefined` / 空串 / 其他运行时类型（对象、Symbol 等）视为 0；有限数字才转字符串，`NaN` / `Infinity` 视为空串。
- 只做数值比较，**不实现 SemVer 预发布语义**：`"1.0.0-beta.1"` 分段为 `[1,0,0,0,1]`，会大于 `"1.0.0"`；UA 版本号里不会出现预发布标记，本包不处理。
- `isVersionKnown("16.x")` 为 `true`（存在可解析段）；`"abc"` / `"v16"` 为 `false`。
- 以上函数可从主入口 / `user-agent` 子路径 / `useUserAgent()` 状态对象上取用。

```ts
import { useUserAgent } from "@vueboot/composables";
import { compareVersion, isVersionAtLeast, isVersionKnown } from "@vueboot/composables/user-agent";

const ua = useUserAgent();

compareVersion("16.5", "16.4"); // 1
compareVersion("13", "13.0.0"); // 0
isVersionKnown(ua.osVersion); // 拿不到版本时先判断，再做特性门控
isVersionAtLeast(ua.osVersion, "16.4");
```

## 8 纯函数解析与 SSR

`parseUserAgent(input?)` 不读运行时环境，同一份输入永远得到同一份结果：

- 输入字段（白名单，逐字段拷贝）：`userAgent`、`maxTouchPoints`、`touch`、`hasIOSStandalone`、`screenShortSide`、`hasWeixinBridge`、`clientHints`。
- 入参兜底（0.5.0 / 0.6.1 / `1.0.0`）：
  - `null` / `undefined` / 省略 / 非对象 / 数组返回空快照；
  - `userAgent` 非字符串按空 UA；
  - `maxTouchPoints` / `screenShortSide` 非有限数字按不可用；
  - `touch` / `hasIOSStandalone` / `hasWeixinBridge` 只认严格布尔；
  - `clientHints` 非对象 / 字段类型不符 / getter 抛错按拿不到版本；
  - Proxy / 单个字段 getter 抛错只丢弃该字段，其余字段继续解析；顶层输入对象只读取一次白名单字段，`clientHints` 的 `platform` / `platformVersion` 在版本解析时安全读取（抛错按拿不到版本）；
  - 字符串 / 数字 / 布尔等非法 `input` 不抛原生 `TypeError`。

服务端按请求头解析：

```ts
import { parseUserAgent } from "@vueboot/composables/user-agent";

const rawHeader = req.headers["user-agent"];
const ua = parseUserAgent({
  userAgent: Array.isArray(rawHeader) ? (rawHeader[0] ?? "") : (rawHeader ?? ""),
});
```

- 首屏不要依赖 `isMobile` 决定渲染分支，否则会出现 hydration 不一致。
- 模块级状态在同一 Node 进程内共享，不是每请求隔离；需要请求级 UA 时只用纯函数子路径。

## 9 落地推荐与边界提醒

- **不要解构 `useUserAgent()` 的状态，也不要写 `.value`**；`watch` 传 getter。
- **UA 在首次调用、`pageshow`、`window.focus` / `document.visibilitychange`（可见且原始 UA 变化，`1.1.2`）、`refreshUserAgent()` 时更新**；桌面 / 移动模式切换或首屏可疑时仍可主动刷新。`screenShortSide` 只在解析时采样一次，窗口缩放不会重算形态。
- **带版本门控先判平台再用 `osVersion`**，拿不到版本时用 `isVersionKnown` 区分低版本与未知：
  ```ts
  if (ua.isIOS && isVersionKnown(ua.osVersion) && isVersionAtLeast(ua.osVersion, "16.4")) {
    // ...
  }
  ```
- **Windows 10 / 11 无法区分**（UA 都是 `10.0`）；Android 冻结版本等待 UA-CH 补写；iOS 26+ 看 Safari `Version/`。
- **`isChrome` 是品牌，不是内核**：iOS 上 Chrome 内核是 WebKit；需要内核判断看 `isWebKit` / `isBlink` / `isGecko` / `isChromium`。
- **`deviceBrand` 是尽力推断**，不可用于功能分支；`isTouch` 是能力查询，不用于判断设备类型。
- **`hasWeixinBridge` 只判断键存在**，不读取桥实现；自 `1.1.2` 起它不再影响 `isWeChat`，微信识别看 UA 的 `MicroMessenger` + `useUserAgent` 的桥接复核；`isWeChat` 可能在解析后 3 秒内由 `true` 翻转 `false`，不要用首屏瞬时值做不可逆分支。
- **`useUserAgent()` 在 SSR 下返回空快照**（能力探查字段在无 DOM 时也退化为安全默认值），不会把 Node 自带 `navigator` 当成桌面浏览器。