export type VersionInput = string | number | null | undefined;

/**
 * 已取得的 UA-CH（User-Agent Client Hints）平台信息。
 *
 * Chromium 110 起把 Android 版本在 UA 里冻结成 `Android 10`（Phase 6 缩减），
 * 真实版本只能从 `navigator.userAgentData.getHighEntropyValues(["platformVersion"])` 拿。
 */
export interface UserAgentClientHints {
  /** `navigator.userAgentData.platform`，例如 "Android" / "Windows" / "macOS" */
  platform?: string;
  /** UA-CH `platformVersion`，Android 形如 "14.0.0" */
  platformVersion?: string;
}

export interface UserAgentInput {
  userAgent: string;
  /** 用于识别 iPadOS 13+ 桌面版 UA（Macintosh + 多点触控） */
  maxTouchPoints?: number;
  /** 由 JS 能力检查得出的触屏结论，优先于 maxTouchPoints；不传则按 maxTouchPoints 推断 */
  touch?: boolean;
  /**
   * `"standalone" in navigator` 的结果。
   *
   * 该属性只在 iOS 系浏览器（Safari / 各家用 WKWebView 的浏览器）里存在，
   * 是区分「iPadOS 桌面版 UA」与「真 Mac」最可靠的信号。
   */
  hasIOSStandalone?: boolean;
  /**
   * 屏幕短边（CSS 像素，`min(screen.width, screen.height)`）。
   *
   * 用来修正纯 UA 的形态判断：部分 Android 微信 UA 不带 `Mobile` 段，
   * 只看 UA 会误判成平板，配合窄屏即可判回手机。
   */
  screenShortSide?: number;
  /**
   * JS 探查到微信 JSBridge（`WeixinJSBridge` / `__wxjs_environment`）。
   *
   * 自 `1.1.2` 起不再参与 `isWeChat` 判定（`isWeChat` 只要求 UA 含 `MicroMessenger`），
   * 字段为兼容既有调用方保留；实时桥接复核由 `useUserAgent` 异步完成。
   */
  hasWeixinBridge?: boolean;
  /** UA-CH 平台信息；传入后优先用于 Android 系统版本 */
  clientHints?: UserAgentClientHints;
}

/** JS 能力探查结果：会话开始时探测一次，作为 UA 解析的辅助输入 */
export interface DeviceCapabilities {
  maxTouchPoints: number;
  touch: boolean;
  hasIOSStandalone: boolean;
  screenShortSide: number;
  hasWeixinBridge: boolean;
}

export interface UserAgentSnapshot {
  /** 原始 UA，随快照一起刷新 */
  rawUserAgent: string;
  /** 互斥：HarmonyOS 命中时 isAndroid / isIOS / isIPad 均为 false */
  isAndroid: boolean;
  isIOS: boolean;
  isHarmony: boolean;
  isIPad: boolean;
  /**
   * 操作系统名称：`Android` / `iOS` / `iPadOS` / `HarmonyOS` / `Windows` /
   * `Windows Phone` / `macOS` / `ChromeOS` / `Linux`；识别不出为 null。
   *
   * 注意 iPadOS 桌面版 UA 在拿不到 `standalone` / maxTouchPoints 时会表现为 `macOS`。
   */
  osName: OSName;
  /**
   * 设备品牌名，例如 `Apple` / `Samsung` / `Huawei` / `Xiaomi` / `Google` /
   * `vivo` / `OPPO` / `OnePlus` / `realme` / `Honor` 等；识别不出为 null。
   *
   * Android 的 UA 多数只报型号，这里在显式品牌名之外补了常见厂商型号前缀
   * （`SM-`、`ELS-AN00`、`M2012K11AC`、`V2134A` …）做尽力推断，不保证覆盖全部机型。
   */
  deviceBrand: string | null;
  /** iPhone（iOS 且非 iPad）；与 `isIPad` 互斥 */
  isIPhone: boolean;
  /** 设备形态，三者互斥 */
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isTouch: boolean;
  isChrome: boolean;
  isSafari: boolean;
  isEdge: boolean;
  isFirefox: boolean;
  isWeChat: boolean;
  isAlipay: boolean;
  /** 今日头条 App 内置浏览器 */
  isToutiao: boolean;
  /** 百度 App 内置浏览器 */
  isBaidu: boolean;
  /** 手机 QQ App 内置浏览器（QQ 浏览器 / MQQBrowser 不算） */
  isQQ: boolean;
  /** 微信版本，例如 "8.0.20"；非微信为 null */
  wechatVersion: string | null;
  /** 支付宝版本，例如 "11.0.0"；非支付宝为 null */
  alipayVersion: string | null;
  /** 今日头条版本，例如 "8.0.0"；非头条为 null */
  toutiaoVersion: string | null;
  /** 百度 App 版本，例如 "14.0.0"；非百度为 null */
  baiduVersion: string | null;
  /** 手机 QQ 版本，例如 "8.4.10.4770"；非 QQ 为 null */
  qqVersion: string | null;
  /**
   * 实际渲染引擎：`webkit` / `blink` / `gecko`（与 isWebKit / isBlink / isGecko 对应）。
   *
   * 只报引擎家族，不报 App 私有 WebView 名；App 内的 XWEB / TBS / UWS 等
   * 属于 WebView 产品，见 `browserName`。老 Edge（EdgeHTML）与识别不出时为 null。
   */
  kernelName: KernelName;
  /**
   * 内核版本：WebKit 取 `AppleWebKit/` 版本（如 `"605.1.15"`），Gecko 取 Firefox 版本，
   * Blink（含 App 私有 WebView）取 UA 里的 Chromium 基线版本
   * （Chromium 版 Edge 的缩减 UA 没有 `Chrome/` 时用 `Edg/` 版本兜底）。
   *
   * 不一定等于 `browserVersion`：App 私有 WebView 的 browserVersion 是 XWEB / TBS 等
   * 构建号，这里才是底层 Chromium 基线版本。
   */
  kernelVersion: string | null;
  /**
   * 渲染引擎，三者至多一个为 true（无法判断时全为 false）。
   *
   * 不要用 isChrome 推断内核：iOS 上 Chrome/Edge/Firefox 都是 WebKit。
   */
  isWebKit: boolean;
  isBlink: boolean;
  isGecko: boolean;
  /**
   * 是否 Chromium 系（Chrome / Edge / 各种 Chromium 套壳 / Android WebView）。
   *
   * 与 isChrome / isEdge / isFirefox / isSafari 这些**品牌**布尔不冲突：
   * Edge 系 isChromium 与 isEdge 同时为 true，Firefox / Safari / iOS 上所有浏览器为 false。
   * Chromium 都以 Blink 渲染，因此当前判定下恒等于 isBlink。
   */
  isChromium: boolean;
  /**
   * 实际浏览器 / WebView 名称：`chrome` / `safari` / `edge` / `firefox` /
   * `chromium` / `xweb` / `tbs` / `uws` / `ttwebview` / `t7`；无法识别为 null。
   *
   * 不报 App 容器名（微信 / 支付宝 / QQ 等身份看 `isWeChat` / `isAlipay` / `isQQ`）：
   * 微信 Android 报其私有 WebView（`xweb` / `tbs`），iOS 微信报 `safari`（WKWebView），
   * 其它 App 同理。与 `kernelName` 的关系：browserName 是 WebView / 浏览器产品
   * （XWEB / TBS / UWS 等基本都是 Chromium 定制），kernelName 是它底层的引擎家族。
   */
  browserName: BrowserName;
  /**
   * 浏览器 / WebView 对应的版本号，例如 `"120.0.0.0"`、XWEB 构建号 `"4390"`；
   * 与 `browserName` 同时为 null。App 的版本请用 `wechatVersion` / `alipayVersion` 等。
   *
   * 浏览器品牌：iOS 上 Chrome / Edge / Firefox 取自各自的 `CriOS/` / `EdgiOS/` / `FxiOS/`；
   * App 私有 WebView 取 `XWEB/` / `TBS/` / `UWS/` / `TTWebView/` / `T7/` 的版本。
   */
  browserVersion: string | null;
  /**
   * 操作系统版本，所有平台共用这一个字段：Android `"13"`、iOS / iPadOS `"16.5"`、
   * HarmonyOS `"5.0"`、Windows `"10.0"`、Windows Phone `"8.0"`、macOS `"10.15.7"`、
   * ChromeOS `"14541.0.0"`；Linux 与识别不出的系统为 null。
   *
   * 已知限制：
   * - Android：Chromium 110 起 UA 把系统版本冻结成 `Android 10`，真实版本靠 UA-CH 补写
   * - iOS 26+：UA 里的系统版本冻结在 18.6，此时取 Safari 的 `Version/`；
   *   iPadOS 桌面版 UA 没有 iPhone OS 段，同样退化为 `Version/`
   * - Windows：UA 只有 NT 版本，Windows 10 / 11 都是 `"10.0"`，无法区分
   */
  osVersion: string | null;
}

/** App 私有 WebView 名称；它们几乎都是基于 Chrome / Chromium 定制的 */
export type InAppWebViewName = "xweb" | "tbs" | "uws" | "ttwebview" | "t7";

/**
 * 实际浏览器 / WebView 名称。
 *
 * `chrome` / `safari` / `edge` / `firefox` 是浏览器品牌，判定优先级最高；
 * `opera` / `samsung` / `uc` / `qqbrowser` / `huawei` / `miui` / `quark` /
 * `weibo` / `360` / `vivaldi` / `yandex` / `brave` / `whale` / `maxthon` / `sogou`
 * 是常见 Chromium 套壳浏览器（识别顺序参考 ua-parser-js）；
 * `chromium` 是没有独立品牌标记的 Chromium 套壳（未收录的定制浏览器 / ArkWeb 等）；
 * `xweb` / `tbs` / `uws` / `ttwebview` / `t7` 是 App 实际使用的私有 WebView。
 */
export type BrowserName =
  | "chrome"
  | "safari"
  | "edge"
  | "firefox"
  | "opera"
  | "samsung"
  | "uc"
  | "qqbrowser"
  | "huawei"
  | "miui"
  | "quark"
  | "weibo"
  | "360"
  | "vivaldi"
  | "yandex"
  | "brave"
  | "whale"
  | "maxthon"
  | "sogou"
  | "chromium"
  | InAppWebViewName
  | null;

/**
 * 渲染引擎名称。
 *
 * - `webkit`：iOS 上所有 App 都是 WKWebView
 * - `blink`：Chrome / Edge / 各种 Chromium 套壳与 Android WebView（含 App 私有 WebView）
 * - `gecko`：Firefox
 * - `edgehtml`：老 Edge（EdgeHTML）
 * - `arkweb`：HarmonyOS 的 ArkWeb（Chromium 系）
 */
export type KernelName = "webkit" | "blink" | "gecko" | "edgehtml" | "arkweb" | null;

export type OSName =
  | "Android"
  | "iOS"
  | "iPadOS"
  | "HarmonyOS"
  | "Windows"
  | "Windows Phone"
  | "macOS"
  | "ChromeOS"
  | "Linux"
  | null;

const EMPTY_SNAPSHOT: UserAgentSnapshot = {
  rawUserAgent: "",
  deviceBrand: null,
  isAndroid: false,
  isIOS: false,
  isHarmony: false,
  isIPad: false,
  osName: null,
  osVersion: null,
  browserName: null,
  browserVersion: null,
  isIPhone: false,
  isMobile: false,
  isTablet: false,
  isDesktop: false,
  isTouch: false,
  isChrome: false,
  isSafari: false,
  isEdge: false,
  isFirefox: false,
  isWeChat: false,
  isAlipay: false,
  isToutiao: false,
  isBaidu: false,
  isQQ: false,
  wechatVersion: null,
  alipayVersion: null,
  toutiaoVersion: null,
  baiduVersion: null,
  qqVersion: null,
  kernelName: null,
  kernelVersion: null,
  isWebKit: false,
  isBlink: false,
  isGecko: false,
  isChromium: false,
};

const IOS_VERSION_PATTERN = /OS (\d+(?:[_.]\d+)*)/i;
const SAFARI_VERSION_PATTERN = /Version\/([\d.]+)/i;
/** WebKit 引擎版本：iOS / macOS 的 UA 都会带 `AppleWebKit/605.1.15` */
const WEBKIT_VERSION_PATTERN = /AppleWebKit\/([\d.]+)/i;
const ANDROID_VERSION_PATTERN = /Android[\s/]([\d.]+)/i;
const WINDOWS_VERSION_PATTERN = /Windows NT ([\d.]+)/i;
const WINDOWS_PHONE_VERSION_PATTERN = /Windows Phone[ /]([\d.]+)/i;
const MACOS_VERSION_PATTERN = /Mac OS X[ /]([\d_.]+)/i;
const CHROMEOS_VERSION_PATTERN = /CrOS \S+ ([\d.]+)/i;
const CHROME_VERSION_PATTERN = /(?:Chrome|CriOS)\/([\d.]+)/i;
/** Chromium 基线版本：套壳浏览器报 `chromium` 时取这个版本 */
const CHROMIUM_VERSION_PATTERN = /(?:Chrome|Chromium)\/([\d.]+)/i;
/** 长标记在前，避免 `Edg` 抢走 `EdgA/` / `EdgiOS/` */
const EDGE_VERSION_PATTERN = /(?:EdgiOS|EdgA|Edge|Edg)\/([\d.]+)/i;
const FIREFOX_VERSION_PATTERN = /(?:FxiOS|Firefox)\/([\d.]+)/i;
/** HarmonyOS 的 ArkWeb（Chromium 系，UA 里同时带 Chrome/ 与 ArkWeb/） */
const ARKWEB_VERSION_PATTERN = /ArkWeb\/([\d.]+)/i;

/**
 * 同样是 Chromium 内核、但带 `Chrome/` 标记却不是 Chrome 品牌的浏览器。
 *
 * 命中后 `isChrome` 为 false、`browserName` 报实际浏览器 / WebView，内核判断请看 `isBlink`。
 * `XWEB` 是微信 Android 的内核标记、`ArkWeb` 是 HarmonyOS 的、`AlipayClient` 是支付宝容器，
 * 都不是 Chrome 品牌。
 */
const NON_CHROME_CHROMIUM_PATTERN =
  /(?:EdgiOS|EdgA|Edge|Edg|OPiOS|OPR|Opera|SamsungBrowser|HuaweiBrowser|MiuiBrowser|MQQBrowser|QQBrowserLite|QQBrowser|UCBrowser|Vivaldi|YaBrowser|Whale|Quark|Brave|QihooBrowser|Maxthon|MxBrowser|SogouMobileBrowser|XWEB|ArkWeb|AlipayClient|NewsArticle|ToutiaoMicroApp|TTWebView|TBS|UWS|baiduboxapp)\/|Weibo__/i;

/** 这些标记出现时，`Safari/` + `Version/` 组合不代表 Safari 品牌 */
const NON_SAFARI_PATTERN =
  /(?:Chrome|CriOS|FxiOS|EdgiOS|EdgA|Edge|Edg|OPiOS|OPR|Opera|SamsungBrowser|HuaweiBrowser|MiuiBrowser|MQQBrowser|QQBrowserLite|QQBrowser|UCBrowser|Vivaldi|YaBrowser|Whale|Quark|Brave|QihooBrowser|Maxthon|MxBrowser|SogouMobileBrowser|NewsArticle|ToutiaoMicroApp|TTWebView|TBS|UWS|baiduboxapp)\/|Weibo__/i;

/** 带 `Chrome/` 标记的 Chromium 系 UA（含 WebView / 各家壳） */
const BLINK_PATTERN = /(?:Chrome|Chromium)\//i;

/**
 * 常见 Chromium 套壳浏览器，按顺序取第一个命中的。
 *
 * 顺序参考 ua-parser-js：品牌私有标记在前，通用 Chrome 兜底在后；
 * App 私有 WebView（XWEB / TBS / UWS / TTWebView / T7）优先于这里。
 */
const BROWSER_SKINS: ReadonlyArray<{
  name: BrowserName;
  patterns: readonly RegExp[];
}> = [
  {
    name: "opera",
    patterns: [
      /\bOPR\/([\d.]+)/i,
      /\bOPiOS\/([\d.]+)/i,
      /\bOpera\s?(?:Mini|Mobi)\/([\d.]+)/i,
      // 有界匹配：真实 UA 中 Opera 与 Version/ 的间距很短，
      // 无界 .+? 在重复 "Opera" 的长输入上会退化为 O(k·n)
      /\bOpera\b[^]{0,128}?\bVersion\/([\d.]+)/i,
      /\bOpera[\/ ]([\d.]+)/i,
    ],
  },
  { name: "samsung", patterns: [/\bSamsungBrowser\/([\d.]+)/i] },
  { name: "uc", patterns: [/\bUCBrowser\/([\d.]+)/i] },
  {
    name: "qqbrowser",
    patterns: [
      /\bMQQBrowser\/([\d.]+)/i,
      /\bQQBrowserLite\/([\d.]+)/i,
      /\bQQBrowser\/([\d.]+)/i,
    ],
  },
  { name: "huawei", patterns: [/\bHuaweiBrowser\/([\d.]+)/i] },
  { name: "miui", patterns: [/\bMiuiBrowser\/([\d.]+)/i] },
  { name: "quark", patterns: [/\bQuark(?:PC)?\/([\d.]+)/i] },
  { name: "weibo", patterns: [/\bWeibo__([\d.]+)/i] },
  { name: "360", patterns: [/\bQihooBrowser\/([\d.]+)/i] },
  { name: "vivaldi", patterns: [/\bVivaldi\/([\d.]+)/i] },
  { name: "yandex", patterns: [/\bYaBrowser\/([\d.]+)/i] },
  { name: "brave", patterns: [/\bBrave\/([\d.]+)/i] },
  { name: "whale", patterns: [/\bWhale\/([\d.]+)/i] },
  {
    name: "maxthon",
    patterns: [/\bMaxthon\/([\d.]+)/i, /\bMxBrowser\/([\d.]+)/i],
  },
  { name: "sogou", patterns: [/\bSogouMobileBrowser\/([\d.]+)/i] },
];

/** App 内置 WebView 的 App 版本标记 */
const WECHAT_VERSION_PATTERN = /MicroMessenger\/([\d.]+)/i;
const ALIPAY_VERSION_PATTERN = /AlipayClient\/([\d.]+)/i;
const ALIPAY_ALIAPP_PATTERN = /AliApp\(AP\/([\d.]+)\)/i;
const TOUTIAO_NEWS_PATTERN = /NewsArticle\/([\d.]+)/i;
const TOUTIAO_MICROAPP_PATTERN = /ToutiaoMicroApp\/([\d.]+)/i;
const BAIDU_BOXAPP_PATTERN = /baiduboxapp\/([\d.]+)/i;

/**
 * 手机 QQ 的内置浏览器标记。
 *
 * `QQ/x.y.z` 是 App 版本；`V1_AND_SQ_` / `V1_IPH_SQ_` 是 Android / iOS 的容器标记，
 * `QBWebViewType/` 是 iOS 上 WKWebView 的壳标记。QQ 浏览器（`MQQBrowser/`）走的是另一套，
 * `QQ/` 前不出现斜杠，这里不会被误判。
 */
const QQ_APP_PATTERN = /\bQQ\/\d|V1_(?:AND|IPH)_SQ_|QBWebViewType\//i;
const QQ_VERSION_PATTERN = /\bQQ\/([\d.]+)/i;
const QQ_AND_VERSION_PATTERN = /V1_AND_SQ_([\d.]+)/i;
const QQ_IOS_VERSION_PATTERN = /V1_IPH_SQ_([\d.]+)/i;

/**
 * 设备品牌识别规则，按顺序取第一个命中的。
 *
 * UA 里品牌名经常缺席（Android 一般只报型号），所以除显式品牌名外，
 * 补充各家常见型号前缀做尽力推断：`SM-`（三星）、`ELS-AN00`（华为）、
 * `M2012K11AC`（小米）、`V2134A`（vivo）、`IN2010`（一加）等。
 * 型号库并不完整，识别不出时返回 null。
 */
const DEVICE_BRAND_PATTERNS: ReadonlyArray<{
  brand: string;
  pattern: RegExp;
}> = [
  { brand: "Apple", pattern: /iPhone|iPad|iPod|Macintosh|Mac OS X/i },
  {
    brand: "Samsung",
    pattern:
      /\bSamsung\b|\bSM-[A-Z0-9]+|\bGT-[A-Z0-9]+|\bSCH-|\bSGH-|\bSPH-|\bSHW-|\bNexus (?:10|S)\b|\bGalaxy Nexus\b/i,
  },
  {
    brand: "Huawei",
    pattern: /\bHUAWEI\b|华为|\b[A-Z]{3}-[A-Z]{2}\d{2}\b|\bNexus 6P\b/i,
  },
  { brand: "Honor", pattern: /\bHONOR\b|荣耀/i },
  // 排除 `Pixel/1080` 这类屏幕宽度标记（手机 QQ 等 UA 会带）
  { brand: "Google", pattern: /\bPixel(?!\/)|\bGoogle\b/i },
  {
    brand: "Xiaomi",
    pattern:
      /\bXiaomi\b|\bRedmi\b|\bPOCO\b|\bMi\s?(?:Pad|\d)|\bM\d{4}[A-Z]\d+/i,
  },
  {
    brand: "OnePlus",
    pattern: /\bOnePlus\b|\b(?:IN|NE|HD|LE|KB|GM|DN)\d{4}\b/i,
  },
  {
    brand: "OPPO",
    pattern: /\bOPPO\b|\bCPH\d{4}\b|\bP[A-Z]{2}M\d{2}\b/i,
  },
  { brand: "vivo", pattern: /\bvivo\b|\bV\d{4}[A-Z]\b/i },
  { brand: "realme", pattern: /\brealme\b|\bRMX\d{4}\b/i },
  { brand: "Sony", pattern: /\bSony\b|\bXperia\b/i },
  {
    brand: "LG",
    // Nexus 4 / 5 / 5X 由 LG 代工；LGE / LG- / LM- / LG G5 是常见型号写法
    pattern:
      /\bLG Electronics\b|\bLG-[A-Z0-9]+|\bLG\s[A-Z0-9]+|\bLGE\b|\bLM-[A-Z0-9]+|\bNexus [45]X?\b/i,
  },
  {
    brand: "Motorola",
    pattern:
      /\bMotorola\b|\bmoto\s?[a-z0-9]|\bXT\d{3,4}\b|\bNexus 6\b/i,
  },
  { brand: "Nokia", pattern: /\bNokia\b/i },
  { brand: "Lenovo", pattern: /\bLenovo\b/i },
  { brand: "Meizu", pattern: /\bMeizu\b|\bMZ-/i },
  { brand: "ZTE", pattern: /\bZTE\b/i },
  { brand: "Nubia", pattern: /\bNubia\b|\bRedMagic\b/i },
  { brand: "TCL", pattern: /\bTCL\b/i },
  {
    brand: "ASUS",
    pattern: /\bASUS\b|\bZenFone\b|\bROG Phone\b|\bNexus 7\b|\bNexus Player\b/i,
  },
  { brand: "HTC", pattern: /\bHTC\b|\bNexus 9\b|\bNexus One\b/i },
];

/**
 * Android 侧 App 私有 WebView 的标记，按顺序取第一个命中的。
 *
 * 微信：`XWEB/882`（新）→ `TBS/044109`（旧 X5）；支付宝：`UWS/3.22.2.33`；
 * 今日头条：`TTWebView/0881130046417`；百度：`T7/15.81`。
 * 它们都是 Chromium 定制，因此 `kernelName` 仍统一为 `blink`。
 */
const IN_APP_WEBVIEWS: ReadonlyArray<{
  name: InAppWebViewName;
  pattern: RegExp;
}> = [
  { name: "xweb", pattern: /XWEB\/(\d+)/i },
  { name: "tbs", pattern: /TBS\/(\d+)/i },
  { name: "uws", pattern: /UWS\/([\d.]+)/i },
  { name: "ttwebview", pattern: /TTWebView\/(\d+)/i },
  { name: "t7", pattern: /T7\/([\d.]+)/i },
];

/** HarmonyOS PC / 桌面形态的 UA 用 `PC` 或 `Desktop` 标记 */
const HARMONY_DESKTOP_PATTERN = /\bPC\b|Desktop/i;

/** HarmonyOS 2/3/4 报 `HarmonyOS 3.0`，HarmonyOS NEXT 报 `OpenHarmony 5.0` */
const HARMONY_VERSION_PATTERN = /(?:HarmonyOS|OpenHarmony)[ /]([\d.]+)/i;

/**
 * 屏幕短边低于此值（CSS px）按手机处理。
 *
 * iPad 竖屏短边就是 768，Android 平板常见 800+，手机普遍 360–430，
 * 留出 768 这条线可以在 UA 缺 `Mobile` 段时把手机判回来。
 */
const TABLET_MIN_SHORT_SIDE = 768;

function readVersion(source: string, pattern: RegExp): string | null {
  const version = source.match(pattern)?.[1];
  return version ? version.replace(/_/g, ".") : null;
}

interface KernelResolution {
  name: KernelName;
  version: string | null;
}

/**
 * 解析实际 WebView 内核名与版本。
 *
 * 判定顺序（与 `resolveBrowserBrand` 的品牌判定相互独立）：
 * 1. WebKit（含 iOS 上所有 App 与桌面 Safari）→ 版本取 UA 的 `AppleWebKit/`；
 * 2. Gecko → Firefox 版本；
 * 3. 老 Edge（EdgeHTML）→ `edgehtml` + `Edge/` 版本；
 * 4. ArkWeb（HarmonyOS 的 Chromium 系内核）→ `arkweb` + `ArkWeb/` 版本；
 * 5. 其余 Blink + UA 里的 Chromium 基线版本（Chromium 版 Edge 没有 `Chrome/`
 *    标记时用 `Edg/` 版本兜底）。
 *
 * App 私有 WebView（XWEB / TBS / UWS / TTWebView / T7）都是 Chromium 定制，
 * 在这里统一归为 `blink`，具体产品名见 `browserName`。
 *
 * 所以同一份 UA 的 `kernelVersion` 可能与 `browserVersion` 相同（Chrome / Chromium 套壳），
 * 也可能不同（Safari 报 `Version/`、WebKit 报 `AppleWebKit/`；微信报 XWEB 构建号）。
 */
function resolveKernel(
  ua: string,
  options: {
    isBlink: boolean;
    isWebKit: boolean;
    isGecko: boolean;
    isLegacyEdgeHtml: boolean;
    edgeVersion: string | null;
    webkitVersion: string | null;
    firefoxVersion: string | null;
    chromiumVersion: string | null;
  },
): KernelResolution {
  const {
    isWebKit,
    isGecko,
    isBlink,
    isLegacyEdgeHtml,
    edgeVersion,
    webkitVersion,
    firefoxVersion,
    chromiumVersion,
  } = options;
  if (isWebKit) {
    // WebKit 引擎版本取 AppleWebKit/；缺这个标记时才退回 Safari / 系统版本
    return {
      name: "webkit",
      version: readVersion(ua, WEBKIT_VERSION_PATTERN) ?? webkitVersion,
    };
  }
  if (isGecko) return { name: "gecko", version: firefoxVersion };
  if (isLegacyEdgeHtml) return { name: "edgehtml", version: edgeVersion };
  const arkWebVersion = readVersion(ua, ARKWEB_VERSION_PATTERN);
  if (arkWebVersion) return { name: "arkweb", version: arkWebVersion };
  if (isBlink) {
    // 这里取的是 UA 里的 Chromium 基线版本（App 壳不算 Chrome 品牌）
    return { name: "blink", version: chromiumVersion };
  }
  return { name: null, version: null };
}

/**
 * 从 UA 里识别 App 私有 WebView（XWEB / TBS / UWS / TTWebView / T7）。
 *
 * 只用于 `browserName` / `browserVersion`；底层引擎统一是 Blink。
 */
function resolveInAppWebView(
  ua: string,
): { name: InAppWebViewName; version: string } | null {
  for (const entry of IN_APP_WEBVIEWS) {
    const version = readVersion(ua, entry.pattern);
    if (version) return { name: entry.name, version };
  }
  return null;
}

/**
 * 从 UA 里识别常见 Chromium 套壳浏览器（Opera / Samsung Internet / UC / QQ 浏览器等）。
 *
 * 只用于 `browserName` / `browserVersion`；识别顺序见 `BROWSER_SKINS`。
 */
function resolveBrowserSkin(
  ua: string,
): { name: BrowserName; version: string | null } | null {
  for (const skin of BROWSER_SKINS) {
    for (const pattern of skin.patterns) {
      const version = readVersion(ua, pattern);
      if (version) return { name: skin.name, version };
    }
  }
  return null;
}

/**
 * 把版本入参转成可比较的字符串。
 *
 * 只接受文档化的 `string | number | null | undefined`；其它运行时类型
 * （对象 / 数组 / Symbol 等）视为空版本，避免 `String()` 在缺少
 * `toString` / `valueOf` 的对象上抛 TypeError。有限数字才转字符串，
 * `NaN` / `Infinity` 与空串一样按 0 处理。
 */
function toVersionText(version: VersionInput): string {
  if (typeof version === "string") return version.trim();
  if (typeof version === "number") {
    return Number.isFinite(version) ? String(version) : "";
  }
  return "";
}

function toVersionSegments(version: VersionInput): number[] {
  const text = toVersionText(version);
  if (!text) return [];
  return text.split(/[.\-_+]/).map((segment) => {
    const value = Number.parseInt(segment, 10);
    return Number.isFinite(value) ? value : 0;
  });
}

/**
 * 比较两个版本号（按 `.` / `_` / `-` / `+` 分段做数值比较，缺位按 0 处理）。
 *
 * @param a 左版本（字符串 / 数字 / null / undefined）
 * @param b 右版本（字符串 / 数字 / null / undefined）
 * @returns a > b 返回 1，相等返回 0，a < b 返回 -1；`null` / `undefined` / 空串视为 0
 *
 * 注意：分段只做数值比较，不实现 SemVer 的预发布语义，
 * `"1.0.0-beta.1"` 会大于 `"1.0.0"`。UA 版本号里不会出现预发布标记，这里不处理。
 *
 * @example
 * compareVersion("16.5", "16.4") // 1
 * compareVersion("13", "13.0.0")  // 0
 * compareVersion(osVersion, "10") // 可直接传版本状态
 */
export function compareVersion(a: VersionInput, b: VersionInput): number {
  const left = toVersionSegments(a);
  const right = toVersionSegments(b);
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

/**
 * 版本号是否"已知"（能解析出至少一段数字）。
 *
 * `compareVersion` 把未知版本当作 0，直接用它做特性门控会得到"未知即不支持"的结论；
 * 需要区分"低版本"与"拿不到版本"时先用这个函数判断。
 *
 * @param version 版本值；非法类型按未知处理
 * @returns 能解析出至少一段数字时为 `true`
 */
export function isVersionKnown(version: VersionInput): boolean {
  const text = toVersionText(version);
  if (!text) return false;
  // 只要有一段能解析出数字就算已知；"abc" / "v16" 这类纯文本不能因为
  // toVersionSegments 的补零逻辑被误判为已有版本。
  return text
    .split(/[.\-_+]/)
    .some((segment) => Number.isFinite(Number.parseInt(segment, 10)));
}

/**
 * 版本号是否不低于目标版本，例如 `isVersionAtLeast(osVersion, "16.4")`。
 *
 * @param version 待判断版本
 * @param target 目标版本
 * @returns `version >= target` 时为 `true`
 */
export function isVersionAtLeast(
  version: VersionInput,
  target: VersionInput,
): boolean {
  return compareVersion(version, target) >= 0;
}

/** 取版本号的主版本（"14.0.0" → "14"）；非字符串 / 无数字时返回 null */
function readMajorVersion(version: unknown): string | null {
  if (typeof version !== "string") return null;
  const major = version.trim().match(/^(\d+)/)?.[1];
  return major ? String(Number.parseInt(major, 10)) : null;
}

/**
 * 从 UA-CH 里解析 Android 版本。
 *
 * 非 Android 平台（Windows / macOS 也返回 platformVersion）一律返回 null，
 * 避免把 Windows 11 的 "15.0.0" 当成 Android 版本。
 * 入参来自 JS 调用方，`clientHints` / 字段类型均不可信，非法值按「拿不到」处理。
 */
function resolveAndroidVersion(
  hints: UserAgentClientHints | undefined,
): string | null {
  if (!hints || typeof hints !== "object") return null;
  let platformVersion: unknown;
  let platform: unknown;
  try {
    platformVersion = hints.platformVersion;
    platform = hints.platform;
  } catch {
    return null;
  }
  if (typeof platformVersion !== "string" || !platformVersion) return null;
  if (platform !== undefined) {
    // 平台字段存在但不是字符串：按非 Android 处理，不把未知平台当 Android
    if (typeof platform !== "string" || !/^Android$/i.test(platform)) {
      return null;
    }
  }
  return readMajorVersion(platformVersion);
}

/**
 * 解析系统版本，各平台统一收口到 `osVersion`。
 *
 * 做特性门控时先按平台布尔（`isAndroid` / `isIOS` …）判断，再比较 `osVersion`：
 * 不同平台的主版本语义不同（Windows 是 NT 版本、ChromeOS 是构建号），跨平台比较没有意义。
 */
function resolveOsVersion(options: {
  ua: string;
  osName: OSName;
  safariVersion: string | null;
  clientHints: UserAgentClientHints | undefined;
}): string | null {
  const { ua, osName, safariVersion, clientHints } = options;
  switch (osName) {
    case "Android":
      return (
        resolveAndroidVersion(clientHints) ??
        readVersion(ua, ANDROID_VERSION_PATTERN)
      );
    case "HarmonyOS":
      // HarmonyOS 2/3/4 报 `HarmonyOS x.y`，NEXT 报 `OpenHarmony x.y`；
      // `ArkWeb/x.y` 是内核版本，不参与
      return readVersion(ua, HARMONY_VERSION_PATTERN);
    case "iOS":
    case "iPadOS": {
      // iOS 26 起 WebKit 把 UA 里的系统版本冻结在 18.6；Safari 的 Version/ 才是真实版本。
      // iPadOS 桌面版 UA 没有 iPhone OS 段，同样只能用 Version/ 近似。
      const frozen = readVersion(ua, IOS_VERSION_PATTERN);
      return safariVersion !== null &&
        (frozen === null || compareVersion(safariVersion, frozen) > 0)
        ? safariVersion
        : frozen;
    }
    case "Windows":
      // UA 只有 NT 版本，Win10 / Win11 都是 10.0
      return readVersion(ua, WINDOWS_VERSION_PATTERN);
    case "Windows Phone":
      return readVersion(ua, WINDOWS_PHONE_VERSION_PATTERN);
    case "macOS":
      // Safari 的 Version/ 是浏览器版本，系统版本只能取 `Mac OS X 10_15_7`
      return readVersion(ua, MACOS_VERSION_PATTERN);
    case "ChromeOS":
      return readVersion(ua, CHROMEOS_VERSION_PATTERN);
    default:
      // Linux 与未知系统：UA 里没有可靠的系统版本
      return null;
  }
}

/**
 * 解析实际浏览器 / WebView 与版本，两者同生同灭。
 *
 * 1. 先按 `isChrome` / `isSafari` / `isEdge` / `isFirefox` 判定浏览器品牌；
 * 2. 品牌未命中时，实际浏览器就是底层 WebView：App 私有 WebView（xweb / tbs / uws /
 *    ttwebview / t7）报 WebView 名与构建号；
 * 3. 再按 ua-parser-js 的顺序识别常见 Chromium 套壳（Opera / Samsung Internet / UC /
 *    QQ 浏览器 / 华为 / MIUI / 夸克等）；
 * 4. iOS 上所有非品牌 WebView 都是系统 WKWebView（Safari），报 `safari`，
 *    版本取 Safari 的 `Version/`，拿不到就用系统版本近似；
 * 5. 其余 Chromium 套壳报 `chromium` + Chromium 基线版本。
 *
 * 不报 App 容器名：微信 / 支付宝 / QQ 的身份仍由 `isWeChat` 等布尔与 App 版本字段表达。
 * Edge / Firefox 的 UA 里也带 `Chrome/` 兼容段，所以 Chrome 放最后。
 */
function resolveBrowserBrand(options: {
  inAppWebView: { name: InAppWebViewName; version: string } | null;
  browserSkin: { name: BrowserName; version: string | null } | null;
  isChrome: boolean;
  isSafari: boolean;
  isEdge: boolean;
  isFirefox: boolean;
  isWebKit: boolean;
  isChromium: boolean;
  edgeVersion: string | null;
  firefoxVersion: string | null;
  safariVersion: string | null;
  chromeVersion: string | null;
  chromiumVersion: string | null;
  osVersion: string | null;
}): { name: BrowserName; version: string | null } {
  const {
    inAppWebView,
    browserSkin,
    isChrome,
    isSafari,
    isEdge,
    isFirefox,
    isWebKit,
    isChromium,
    edgeVersion,
    firefoxVersion,
    safariVersion,
    chromeVersion,
    chromiumVersion,
    osVersion,
  } = options;
  // 浏览器品牌优先
  if (isEdge) return { name: "edge", version: edgeVersion };
  if (isFirefox) return { name: "firefox", version: firefoxVersion };
  if (isSafari) return { name: "safari", version: safariVersion };
  if (isChrome) return { name: "chrome", version: chromeVersion };
  // 品牌未命中：实际浏览器就是底层 WebView
  if (inAppWebView) return inAppWebView;
  // 常见 Chromium 套壳浏览器（Samsung Internet / UC / QQ 浏览器等）
  if (browserSkin) return browserSkin;
  // iOS 上非品牌 WebView 都是 WKWebView，按 Safari 报
  if (isWebKit) {
    return { name: "safari", version: safariVersion ?? osVersion };
  }
  // 没有品牌标记的 Chromium 套壳：报 Chromium 体系与基线版本
  if (isChromium) return { name: "chromium", version: chromiumVersion };
  return { name: null, version: null };
}

/** 从 UA 里尽力识别设备品牌，规则见 `DEVICE_BRAND_PATTERNS` */
function resolveDeviceBrand(ua: string): string | null {
  for (const entry of DEVICE_BRAND_PATTERNS) {
    if (entry.pattern.test(ua)) return entry.brand;
  }
  return null;
}

/** 把数值入参规范成有限数字；`null` / `undefined` / 错误类型 / `NaN` 一律回落 0 */
function toFiniteNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** 安全读取能力字段：Proxy / 抛错 getter 一律按不可用处理 */
function safeMaxTouchPoints(navigatorRef: unknown): number {
  try {
    return toFiniteNumber(
      (navigatorRef as Navigator | null | undefined)?.maxTouchPoints,
    );
  } catch {
    return 0;
  }
}

/** `"standalone" in navigator`，navigator 为 null / 抛错时按 false */
function hasIOSStandalone(navigatorRef: unknown): boolean {
  if (navigatorRef === null || navigatorRef === undefined) return false;
  try {
    return typeof navigatorRef === "object" && "standalone" in navigatorRef;
  } catch {
    return false;
  }
}

/** 屏幕短边：读取失败按 0（不可用） */
function readScreenShortSide(windowRef: unknown): number {
  try {
    const screenRef = (windowRef as Window | null | undefined)?.screen;
    const width = toFiniteNumber(screenRef?.width);
    const height = toFiniteNumber(screenRef?.height);
    return width > 0 && height > 0 ? Math.min(width, height) : 0;
  } catch {
    return 0;
  }
}

/** 微信 JSBridge 探测：window 为 null / 抛错时按 false */
function hasWeixinBridge(windowRef: unknown): boolean {
  if (windowRef === null || typeof windowRef !== "object") return false;
  try {
    return (
      "WeixinJSBridge" in windowRef || "__wxjs_environment" in windowRef
    );
  } catch {
    return false;
  }
}

/**
 * JS 能力检查触屏：maxTouchPoints → ontouchstart → (pointer: coarse)。
 * 桌面触屏设备同样会返回 true；SSR 环境返回 false。
 *
 * 这是"有没有触屏"的能力查询，不要拿它判断是不是 iPad（见 `parseUserAgent`）。
 *
 * @returns 有触屏能力时为 `true`；SSR / 读取异常时为 `false`
 */
export function detectTouchSupport(): boolean {
  const navigatorRef = typeof navigator === "undefined" ? undefined : navigator;
  // 与 detectDeviceCapabilities 共用归一化：字符串 / NaN / Infinity 都按 0，
  // 避免 `"5" > 0` 这类隐式转换把非数字误判为有触屏；getter 抛错同样按 0。
  if (safeMaxTouchPoints(navigatorRef) > 0) return true;
  if (typeof window === "undefined") return false;
  try {
    if ("ontouchstart" in window) return true;
    return (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches
    );
  } catch {
    return false;
  }
}

/**
 * JS 能力探查：把 UA 之外的设备特性一次性取出来，作为 `parseUserAgent` 的辅助输入。
 *
 * 只探查对判定真正有用的三项，SSR 环境下全部退化为安全默认值：
 * - `maxTouchPoints` / `navigator.standalone`：区分 iPadOS 桌面版 UA 与真 Mac
 * - 屏幕短边：UA 缺 `Mobile` 段时区分手机和平板
 * - 微信 JSBridge：UA 被改写 / 精简时仍能识别微信容器
 *
 * @returns 归一化后的能力探查结果；非数字 / 非布尔值按安全默认值处理
 */
export function detectDeviceCapabilities(): DeviceCapabilities {
  const navigatorRef = (
    typeof navigator === "undefined" ? undefined : navigator
  ) as (Navigator & { standalone?: boolean }) | undefined;
  const windowRef =
    typeof window === "undefined"
      ? undefined
      : (window as Window & {
          WeixinJSBridge?: unknown;
          __wxjs_environment?: unknown;
        });
  return {
    maxTouchPoints: safeMaxTouchPoints(navigatorRef),
    touch: detectTouchSupport(),
    hasIOSStandalone: hasIOSStandalone(navigatorRef),
    screenShortSide: readScreenShortSide(windowRef),
    hasWeixinBridge: hasWeixinBridge(windowRef),
  };
}

interface NavigatorUADataLike {
  platform?: string;
  getHighEntropyValues?: (
    hints: string[],
  ) => Promise<{ platformVersion?: string }>;
}

/**
 * 读取 UA-CH 的 Android 版本（Chromium 系专用）。
 *
 * Chromium 110 起 UA 里的 Android 版本被冻结成 "10"，
 * 真实版本要走 `getHighEntropyValues(["platformVersion"])`；拿不到时返回 null。
 *
 * @returns Android 主版本（如 `"14"`）；非 Chromium / 非 Android / 失败时为 `null`
 */
export async function readAndroidVersionFromClientHints(): Promise<
  string | null
> {
  try {
    const navigatorRef = (
      typeof navigator === "undefined" ? undefined : navigator
    ) as (Navigator & { userAgentData?: NavigatorUADataLike }) | undefined;
    // navigator / userAgentData 的 getter 可能抛错，读取也必须在 try 内，
    // 否则 `void applyOsVersionHints(...)` 会产生未处理的 Promise rejection。
    const data = navigatorRef?.userAgentData;
    if (!data?.getHighEntropyValues) return null;
    const values = await data.getHighEntropyValues(["platformVersion"]);
    return resolveAndroidVersion({
      platform: data.platform,
      platformVersion: values.platformVersion,
    });
  } catch {
    return null;
  }
}

/**
 * 基于 UA 识别运行环境。
 *
 * 优先级与互斥规则（按顺序短路）：
 * 1. HarmonyOS：命中后 isAndroid / isIOS / isIPad 一律为 false，形态再按 Mobile / Tablet / PC 分
 * 2. Android：命中后 isIOS / isIPad 一律为 false
 * 3. iOS / iPad
 *
 * 其它说明：
 * - 微信 / 支付宝在 Android 上使用 Chromium 内核，因此会同时命中 isChrome；
 *   需要精确判断时应优先看 isWeChat / isAlipay。
 * - `isWeChat`（自 `1.1.2` 起）只看 UA 是否含 `MicroMessenger`；`hasWeixinBridge` 不再参与判定。
 * - iPadOS 13+ 默认请求桌面版 UA（Macintosh），靠 `hasIOSStandalone` 或
 *   `maxTouchPoints > 1` 兜底；真正触屏 Mac 不存在，普通 Mac 两个信号都不会命中。
 * - isChrome / isEdge / isFirefox 与 browserName / browserVersion 是"品牌"，
 *   内核看 isWebKit / isBlink / isGecko。
 * - isMobile / isTablet / isDesktop 互斥但不保证覆盖所有情况：平台无法识别时
 *   三者全为 false（不把未知当桌面）。
 * - isTouch 只做能力检查，不用 UA 猜测。
 * - `parseUserAgent` 不读 navigator / window 之外的任何环境信息，同一份输入永远得到同一份结果。
 *
 * @param input UA 与辅助能力信息；`null` / `undefined` / 省略时返回空快照
 * @returns 完整 UA 快照；空 UA 时平台 / 形态 / 浏览器保持 unknown
 *
 * @example
 * ```ts
 * const ua = parseUserAgent({ userAgent: navigator.userAgent });
 * ua.isWeChat; // boolean
 * ```
 */
export function parseUserAgent(
  input?: UserAgentInput | null,
): UserAgentSnapshot {
  // JS 调用方可能传 null / 非对象 / 字段类型错误：只读白名单字段并按「未知」处理，
  // 不能让 UA 解析因为错误入参抛出 TypeError。逐字段读取：Proxy / 单个字段 getter
  // 抛错只丢弃该字段，其余字段继续参与解析。后续不再触碰原输入对象。
  const source: Partial<UserAgentInput> = {};
  let isObjectInput = false;
  try {
    // 数组冒充对象按空快照处理；Array.isArray 对 revoked Proxy 会抛错，必须在 try 内
    isObjectInput =
      input !== null &&
      input !== undefined &&
      typeof input === "object" &&
      !Array.isArray(input);
  } catch {
    isObjectInput = false;
  }
  if (isObjectInput) {
    const record = input as unknown as Record<string, unknown>;
    const read = (key: keyof UserAgentInput): unknown => {
      try {
        return record[key];
      } catch {
        return undefined;
      }
    };
    source.userAgent = read("userAgent") as string;
    source.maxTouchPoints = read("maxTouchPoints") as number | undefined;
    source.touch = read("touch") as boolean | undefined;
    source.hasIOSStandalone = read("hasIOSStandalone") as boolean | undefined;
    source.screenShortSide = read("screenShortSide") as number | undefined;
    source.hasWeixinBridge = read("hasWeixinBridge") as boolean | undefined;
    source.clientHints = read("clientHints") as
      | UserAgentClientHints
      | undefined;
  }
  const ua = typeof source.userAgent === "string" ? source.userAgent : "";
  const maxTouchPoints = toFiniteNumber(source.maxTouchPoints);
  // touch 只认布尔值；字符串 / 数字等错误类型回落到 maxTouchPoints 推断，避免泄漏非布尔值
  const isTouch =
    typeof source.touch === "boolean" ? source.touch : maxTouchPoints > 0;

  if (!ua) {
    // UA 被完全清空时无法判断平台 / 形态 / 浏览器，其余字段保持 unknown；
    // 但 JS 能力探查仍然有效：触屏不依赖 UA。微信容器自 1.1.2 起只认 UA 里的
    // MicroMessenger 标记，不再用 hasWeixinBridge 兜底。
    return {
      ...EMPTY_SNAPSHOT,
      isTouch,
      isWeChat: false,
    };
  }

  const isHarmony = /HarmonyOS|OpenHarmony|ArkWeb/i.test(ua);
  const isAndroid = !isHarmony && /Android/i.test(ua);

  // iPadOS 13+ 桌面版 UA 与 macOS 几乎一致，只能用 iOS 专属信号区分
  const isDesktopIPad =
    /Macintosh/i.test(ua) &&
    (source.hasIOSStandalone === true || maxTouchPoints > 1);
  const rawIPad = /iPad/i.test(ua) || isDesktopIPad;
  const rawIOS = /iPhone|iPad|iPod/i.test(ua) || isDesktopIPad;

  const isIOS = !isHarmony && !isAndroid && rawIOS;
  const isIPad = isIOS && rawIPad;
  const isIPhone = isIOS && !isIPad;

  const osName: OSName = isHarmony
    ? "HarmonyOS"
    : isAndroid
      ? "Android"
      : isIPad
        ? "iPadOS"
        : isIOS
          ? "iOS"
          : /Windows Phone/i.test(ua)
            ? "Windows Phone"
            : /Windows/i.test(ua)
              ? "Windows"
              : /CrOS/i.test(ua)
                ? "ChromeOS"
                : /Macintosh|Mac OS X/i.test(ua)
                  ? "macOS"
                  : /Linux|X11/i.test(ua)
                    ? "Linux"
                    : null;

  // 屏幕短边能纠正缺失 Mobile 段的手机 UA
  const screenShortSide = toFiniteNumber(source.screenShortSide);
  const isNarrowScreen =
    screenShortSide > 0 && screenShortSide < TABLET_MIN_SHORT_SIDE;

  // Android 平板 UA 不带 "Mobile"；iPad 直接按平板处理；Harmony 有独立的 PC / Tablet 标记
  const isHarmonyDesktop = isHarmony && HARMONY_DESKTOP_PATTERN.test(ua);
  const isAndroidTablet = isAndroid && !/Mobile/i.test(ua) && !isNarrowScreen;
  const isTablet =
    isIPad || /Tablet/i.test(ua) || (isAndroidTablet && !isHarmonyDesktop);
  const isMobile =
    !isTablet &&
    !isHarmonyDesktop &&
    (isIOS || isAndroid || isHarmony || /Windows Phone|IEMobile/i.test(ua));
  // 平台未知（curl / Node / 爬虫 / 裁剪过的 UA）时三者全为 false，与空 UA 一致；
// 不要把“不是手机 / 平板”直接当成桌面
  const isDesktop = !isMobile && !isTablet && osName !== null;

  // 自 1.1.2 起 isWeChat 只认 UA 里的 MicroMessenger 标记；桥接复核在 useUserAgent 异步完成
  const isWeChat = /MicroMessenger/i.test(ua);
  const isAlipay = /AlipayClient/i.test(ua) || /AliApp\(AP\//i.test(ua);
  const isToutiao = /NewsArticle\//i.test(ua) || /ToutiaoMicroApp\//i.test(ua);
  const isBaidu = /baiduboxapp\//i.test(ua);
  const isQQ = QQ_APP_PATTERN.test(ua);

  const isNonChromeChromium = NON_CHROME_CHROMIUM_PATTERN.test(ua);
  const chromeVersion = isNonChromeChromium
    ? null
    : readVersion(ua, CHROME_VERSION_PATTERN);
  const isChrome = chromeVersion !== null;

  const isEdge = /(?:EdgiOS|EdgA|Edge|Edg)\//i.test(ua);
  const edgeVersion = isEdge ? readVersion(ua, EDGE_VERSION_PATTERN) : null;

  const isFirefox = /(?:FxiOS|Firefox)\//i.test(ua);
  const firefoxVersion = isFirefox
    ? readVersion(ua, FIREFOX_VERSION_PATTERN)
    : null;

  const isSafari =
    /Safari\//i.test(ua) &&
    /Version\//i.test(ua) &&
    !NON_SAFARI_PATTERN.test(ua);
  const safariVersion = isSafari
    ? readVersion(ua, SAFARI_VERSION_PATTERN)
    : null;

  // 系统版本统一收口：一个字段覆盖所有平台，做特性门控不用先判断平台
  const osVersion = resolveOsVersion({
    ua,
    osName,
    safariVersion,
    clientHints: source.clientHints,
  });

  // App 版本（内核统一在下面按实际 WebView 解析）
  const wechatVersion = isWeChat
    ? readVersion(ua, WECHAT_VERSION_PATTERN)
    : null;
  const alipayVersion = isAlipay
    ? (readVersion(ua, ALIPAY_VERSION_PATTERN) ??
      readVersion(ua, ALIPAY_ALIAPP_PATTERN))
    : null;
  const toutiaoVersion = isToutiao
    ? (readVersion(ua, TOUTIAO_NEWS_PATTERN) ??
      readVersion(ua, TOUTIAO_MICROAPP_PATTERN))
    : null;
  const baiduVersion = isBaidu ? readVersion(ua, BAIDU_BOXAPP_PATTERN) : null;
  const qqVersion = isQQ
    ? (readVersion(ua, QQ_VERSION_PATTERN) ??
      readVersion(ua, QQ_AND_VERSION_PATTERN) ??
      readVersion(ua, QQ_IOS_VERSION_PATTERN))
    : null;

  // 引擎：iOS 上所有浏览器都是 WebKit；Firefox 系（非 FxiOS）是 Gecko；
  // 其余带 Chrome/ 标记的是 Blink。老 Edge（EdgeHTML）带 Chrome/ 只是兼容伪装。
  const isLegacyEdgeHtml = /Edge\//i.test(ua);
  const isWebKit = isIOS || isIPad || isSafari;
  const isGecko = !isWebKit && isFirefox;
  // Chromium 版 Edge 的缩减 UA 可能只带 Edg/、不带 Chrome/，同样算 Blink
  const isChromiumEdge = isEdge && !isLegacyEdgeHtml;
  // App 私有 WebView：只用于 browserName，底层引擎统一归 Blink；
  // iOS 上都是 WKWebView，忽略这些 Android 侧标记
  const inAppWebView = isWebKit ? null : resolveInAppWebView(ua);
  // 常见 Chromium 套壳浏览器（品牌布尔未命中时使用）
  const browserSkin = resolveBrowserSkin(ua);
  const isBlink =
    !isWebKit &&
    !isGecko &&
    !isLegacyEdgeHtml &&
    (BLINK_PATTERN.test(ua) || isChromiumEdge || inAppWebView !== null);
  // Chromium 系（Chrome / Edge / 各家套壳 / Android WebView）都以 Blink 渲染
  const isChromium = isBlink;
  // Chromium 基线版本：优先 Chrome/Chromium 标记；缩减版 Edge 只有 Edg/ 时用它兜底
  const chromiumVersion =
    readVersion(ua, CHROMIUM_VERSION_PATTERN) ??
    (isChromiumEdge ? edgeVersion : null);

  const kernel = resolveKernel(ua, {
    isBlink,
    isWebKit,
    isGecko,
    isLegacyEdgeHtml,
    edgeVersion,
    // 桌面 Safari 的 WebKit 版本用 Safari 版本，iOS 用系统版本
    webkitVersion: isIOS ? osVersion : safariVersion,
    firefoxVersion,
    chromiumVersion,
  });

  // 浏览器 / WebView 名称与版本：品牌 → 私有 WebView → 套壳浏览器 → iOS WKWebView → Chromium 兜底
  const browserBrand = resolveBrowserBrand({
    inAppWebView,
    browserSkin,
    isChrome,
    isSafari,
    isEdge,
    isFirefox,
    isWebKit,
    isChromium,
    edgeVersion,
    firefoxVersion,
    safariVersion,
    chromeVersion,
    chromiumVersion,
    osVersion,
  });

  return {
    rawUserAgent: ua,
    isAndroid,
    isIOS,
    isHarmony,
    isIPad,
    osName,
    deviceBrand: resolveDeviceBrand(ua),
    isIPhone,
    isMobile,
    isTablet,
    isDesktop,
    isTouch,
    isChrome,
    isSafari,
    isEdge,
    isFirefox,
    isWeChat,
    isAlipay,
    isToutiao,
    isBaidu,
    isQQ,
    wechatVersion,
    alipayVersion,
    toutiaoVersion,
    baiduVersion,
    qqVersion,
    kernelName: kernel.name,
    kernelVersion: kernel.version,
    isWebKit,
    isBlink,
    isGecko,
    isChromium,
    browserName: browserBrand.name,
    browserVersion: browserBrand.version,
    osVersion,
  };
}

/**
 * 读取当前浏览器 UA 快照。
 *
 * Node 21+ / Deno / Bun 也提供 `navigator`，仅判断 `typeof navigator` 会把
 * `Node.js/22` 当成桌面浏览器，导致 SSR 首屏误判。这里要求真正的浏览器环境
 * （`window` + `document` 同时存在）；服务端需要解析请求头时请显式调用
 * `parseUserAgent({ userAgent: req.headers["user-agent"] })`。
 *
 * @returns 当前浏览器快照；SSR / 非浏览器环境或 UA 读取失败时按空 UA 处理，
 *   能力探查结果（如 `isTouch` / `isWeChat`）仍会保留
 */
export function readUserAgentSnapshot(): UserAgentSnapshot {
  if (
    typeof navigator === "undefined" ||
    typeof window === "undefined" ||
    typeof document === "undefined"
  ) {
    return { ...EMPTY_SNAPSHOT };
  }
  const capabilities = detectDeviceCapabilities();
  // 受限 WebView / 被改写的 navigator 上，userAgent getter 可能抛错；
  // 读取失败按空 UA 处理，能力探查结果仍然保留。
  let userAgent = "";
  try {
    const raw: unknown = navigator.userAgent;
    userAgent = typeof raw === "string" ? raw : "";
  } catch {
    userAgent = "";
  }
  return parseUserAgent({
    userAgent,
    maxTouchPoints: capabilities.maxTouchPoints,
    touch: capabilities.touch,
    hasIOSStandalone: capabilities.hasIOSStandalone,
    screenShortSide: capabilities.screenShortSide,
    hasWeixinBridge: capabilities.hasWeixinBridge,
  });
}
