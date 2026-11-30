/**
 * 真实 UA 样本回归（2016–2026）。
 *
 * 每条样本只断言与设备/版本判定相关的字段，注释写清"为什么是这条"：
 * - Chromium 110 起 UA 里的 Android 版本冻结在 "10"（[UA Reduction](https://www.chromium.org/updates/ua-reduction/)）
 * - iOS 26 起 UA 里的系统版本冻结在 18.6，真实版本在 Safari 的 `Version/`
 * - iPadOS 13 起默认桌面版 UA，只能靠 `navigator.standalone` / maxTouchPoints 兜底
 */
import { describe, expect, it } from "vitest";

import {
  compareVersion,
  isVersionAtLeast,
  parseUserAgent,
  type UserAgentInput,
  type UserAgentSnapshot,
} from "../user-agent";

interface UaCase {
  year: number;
  label: string;
  input: UserAgentInput;
  expect: Partial<UserAgentSnapshot>;
}

const CASES: UaCase[] = [
  // ---------------- iOS / iPadOS ----------------
  {
    year: 2016,
    label: "iPhone 6s / iOS 9.3.5 Safari",
    input: {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 9_3_5 like Mac OS X) AppleWebKit/601.1.46 (KHTML, like Gecko) Version/9.0 Mobile/13G36 Safari/601.1",
    },
    expect: {
      isIOS: true,
      isIPad: false,
      isMobile: true,
      isSafari: true,
      isWebKit: true,
      isBlink: false,
      osVersion: "9.3.5",
      browserName: "safari", browserVersion: "9.0",
    },
  },
  {
    year: 2016,
    label: "iPad / iOS 10 Safari（UA 里还有 iPad 段）",
    input: {
      userAgent:
        "Mozilla/5.0 (iPad; CPU OS 10_0_2 like Mac OS X) AppleWebKit/602.1.50 (KHTML, like Gecko) Version/10.0 Mobile/14A456 Safari/602.1",
    },
    expect: {
      isIOS: true,
      isIPad: true,
      osName: "iPadOS",
      isTablet: true,
      isMobile: false,
      osVersion: "10.0.2",
      isWebKit: true,
    },
  },
  {
    year: 2017,
    label: "iPhone X / iOS 11.2 Safari",
    input: {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 11_2_6 like Mac OS X) AppleWebKit/604.5.6 (KHTML, like Gecko) Version/11.0 Mobile/15D100 Safari/604.1",
    },
    expect: { isIOS: true, isMobile: true, osVersion: "11.2.6", browserName: "safari", browserVersion: "11.0" },
  },
  {
    year: 2018,
    label: "iPhone / iOS 12 微信（无 Version 段）",
    input: {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 12_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/16A366 MicroMessenger/6.7.3(0x16070321) NetType/WIFI Language/zh_CN",
    },
    expect: {
      isIOS: true,
      isMobile: true,
      isWeChat: true,
      isSafari: false,
      isChrome: false,
      isWebKit: true,
      isBlink: false,
      osVersion: "12.0",
    },
  },
  {
    year: 2019,
    label: "iPadOS 13 桌面版 UA（maxTouchPoints 兜底）",
    input: {
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.0 Safari/605.1.15",
      maxTouchPoints: 5,
    },
    expect: {
      isIOS: true,
      isIPad: true,
      osName: "iPadOS",
      isTablet: true,
      isMobile: false,
      isDesktop: false,
      isWebKit: true,
      // 桌面版 UA 没有 iPhone OS 段 → 退化到 Version/
      osVersion: "13.0",
      browserName: "safari", browserVersion: "13.0",
    },
  },
  {
    year: 2020,
    label: "iPhone / iOS 14.4 Safari",
    input: {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 14_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.0.3 Mobile/15E148 Safari/604.1",
    },
    expect: { isIOS: true, isMobile: true, osVersion: "14.4", browserName: "safari", browserVersion: "14.0.3" },
  },
  {
    year: 2021,
    label: "iPhone / iOS 15.4 微信",
    input: {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 15_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.20(0x1800142c) NetType/WIFI Language/zh_CN",
    },
    expect: {
      isIOS: true,
      isWeChat: true,
      isSafari: false,
      osVersion: "15.4",
      isWebKit: true,
      browserName: "safari",
      browserVersion: "15.4",
      wechatVersion: "8.0.20",
      kernelName: "webkit",
      kernelVersion: "605.1.15",
    },
  },
  {
    year: 2022,
    label: "iPhone / iOS 16.5 Safari",
    input: {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1",
    },
    expect: {
      isIOS: true,
      isIPhone: true,
      isMobile: true,
      isSafari: true,
      osVersion: "16.5",
      browserName: "safari", browserVersion: "16.5",
    },
  },
  {
    year: 2023,
    label: "iPhone / iOS 17 Safari",
    input: {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    },
    expect: { isIOS: true, osVersion: "17.0", browserName: "safari", browserVersion: "17.0", isWebKit: true },
  },
  {
    year: 2024,
    label: "iPhone / iOS 17.4 Chrome（品牌不是内核）",
    input: {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/122.0.6261.89 Mobile/15E148 Safari/604.1",
    },
    expect: {
      isIOS: true,
      isChrome: true,
      browserName: "chrome", browserVersion: "122.0.6261.89",
      isSafari: false,
      isWebKit: true,
      isBlink: false,
      isChromium: false,
      osVersion: "17.4",
    },
  },
  {
    year: 2024,
    label: "iPhone / iOS 17.4 Edge（EdgiOS）",
    input: {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) EdgiOS/124.0.2478.71 Mobile/15E148 Safari/604.1",
    },
    expect: {
      isIOS: true,
      isEdge: true,
      browserName: "edge", browserVersion: "124.0.2478.71",
      isChrome: false,
      isWebKit: true,
      isBlink: false,
    },
  },
  {
    year: 2025,
    label: "iPhone / iOS 18.6 Safari",
    input: {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1",
    },
    expect: {
      isIOS: true,
      osVersion: "18.6",
      browserName: "safari",
      browserVersion: "18.6",
      kernelName: "webkit",
      kernelVersion: "605.1.15",
    },
  },
  {
    year: 2025,
    label: "iPhone / iOS 26 Safari（OS 段冻结在 18_6）",
    input: {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
    },
    expect: { isIOS: true, osVersion: "26.0", browserName: "safari", browserVersion: "26.0" },
  },
  {
    year: 2025,
    label: "iPadOS 26 桌面版 UA（standalone 兜底）",
    input: {
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
      hasIOSStandalone: true,
    },
    expect: { isIPad: true, isIOS: true, isTablet: true, osVersion: "26.0", isWebKit: true },
  },
  {
    year: 2026,
    label: "iPhone / iOS 26 微信（系统版本只能拿到冻结值）",
    input: {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.60(0x28003C3C) NetType/WIFI Language/zh_CN",
    },
    expect: { isIOS: true, isWeChat: true, isSafari: false, osVersion: "18.6", isWebKit: true },
  },
  {
    year: 2021,
    label: "iPadOS 16 桌面版 UA + Chrome（无 Version 段）",
    input: {
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/122.0.6261.89 Mobile/15E148 Safari/604.1",
      maxTouchPoints: 5,
    },
    expect: {
      isIPad: true,
      osName: "iPadOS",
      isTablet: true,
      isChrome: true,
      isWebKit: true,
      isBlink: false,
      osVersion: null,
    },
  },
  {
    year: 2020,
    label: "iPhone WKWebView（无 Safari / Version 段）",
    input: {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
    },
    expect: { isIOS: true, isMobile: true, isSafari: false, isWebKit: true, isBlink: false },
  },

  // ---------------- Android ----------------
  {
    year: 2016,
    label: "Nexus 5X / Android 6.0.1 Chrome 52",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/52.0.2743.98 Mobile Safari/537.36",
    },
    expect: {
      isAndroid: true,
      isMobile: true,
      isChrome: true,
      browserName: "chrome", browserVersion: "52.0.2743.98",
      isBlink: true,
      osVersion: "6.0.1",
    },
  },
  {
    year: 2017,
    label: "Android 7 UC 浏览器",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; U; Android 7.0; zh-CN; Redmi Note 4X Build/NRD90M) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/57.0.2987.108 UCBrowser/11.8.2.1003 Mobile Safari/537.36",
    },
    expect: {
      isAndroid: true,
      isChrome: false,
      isChromium: true,
      browserName: "uc",
      browserVersion: "11.8.2.1003",
      isBlink: true,
      isSafari: false,
      kernelName: "blink",
      kernelVersion: "57.0.2987.108",
      osVersion: "7.0",
    },
  },
  {
    year: 2017,
    label: "Galaxy S8 / Android 8 Samsung Internet 6.2",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 8.0.0; SM-G955F) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/6.2 Chrome/56.0.2924.87 Mobile Safari/537.36",
    },
    expect: {
      isAndroid: true,
      isChrome: false,
      isBlink: true,
      isEdge: false,
      deviceBrand: "Samsung",
      isChromium: true,
      browserName: "samsung",
      browserVersion: "6.2",
      kernelName: "blink",
      kernelVersion: "56.0.2924.87",
      osVersion: "8.0.0",
    },
  },
  {
    year: 2018,
    label: "Android 9 Chrome 70",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 9; Pixel 3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/70.0.3538.110 Mobile Safari/537.36",
    },
    expect: { isAndroid: true, isChrome: true, osVersion: "9", isBlink: true },
  },
  {
    year: 2019,
    label: "Android 10 Chrome 78",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 10; SM-G973F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/78.0.3904.108 Mobile Safari/537.36",
    },
    expect: { isAndroid: true, isChrome: true, osVersion: "10", isMobile: true },
  },
  {
    year: 2020,
    label: "Android 12 微信 XWEB（Blink 内核、非 Chrome 品牌）",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 12; V2134A Build/SP1A.210812.003; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/86.0.4240.99 XWEB/4390 MMWEBSDK/20220805 Mobile Safari/537.36 MMWEBID/2244 MicroMessenger/8.0.27.2240(0x28001B38) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64",
    },
    expect: {
      isAndroid: true,
      isWeChat: true,
      isChrome: false,
      isBlink: true,
      isSafari: false,
      isChromium: true,
      deviceBrand: "vivo",
      osVersion: "12",
      browserName: "xweb",
      browserVersion: "4390",
      wechatVersion: "8.0.27.2240",
      kernelName: "blink",
      kernelVersion: "86.0.4240.99",
    },
  },
  {
    year: 2021,
    label: "Android 11 支付宝客户端",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 11; M2012K11AC Build/RKQ1.200826.002; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/86.0.4240.99 Mobile Safari/537.36 AlipayClient/10.2.36.6000",
    },
    expect: {
      isAndroid: true,
      isAlipay: true,
      isWeChat: false,
      isChrome: false,
      osVersion: "11",
      browserName: "chromium",
      browserVersion: "86.0.4240.99",
      alipayVersion: "10.2.36.6000",
      kernelName: "blink",
      kernelVersion: "86.0.4240.99",
    },
  },
  {
    year: 2022,
    label: "Android 13 Chrome 114",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Mobile Safari/537.36",
    },
    expect: {
      isAndroid: true,
      osName: "Android",
      isChrome: true,
      browserName: "chrome", browserVersion: "114.0.0.0",
      deviceBrand: "Google",
      osVersion: "13",
      isBlink: true,
    },
  },
  {
    year: 2022,
    label: "Android 12 Edge（EdgA 不再算 Chrome）",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 12; SM-A525F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/104.0.0.0 Mobile Safari/537.36 EdgA/104.0.1293.66",
    },
    expect: {
      isAndroid: true,
      isEdge: true,
      browserName: "edge", browserVersion: "104.0.1293.66",
      isChrome: false,
      isBlink: true,
      osVersion: "12",
    },
  },
  {
    year: 2026,
    label: "Android 16 Edge 缩减 UA（只有 Edg/，没有 Chrome/）",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Edg/157.0.0.0 Mobile Safari/537.36",
    },
    expect: {
      isAndroid: true,
      isEdge: true,
      browserName: "edge",
      browserVersion: "157.0.0.0",
      isChromium: true,
      isBlink: true,
      kernelName: "blink",
      kernelVersion: "157.0.0.0",
      deviceBrand: "Google",
      osVersion: "16",
    },
  },
  {
    year: 2023,
    label: "Android 缩减版 UA（未取 UA-CH，版本退化为 10）",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
    },
    expect: { isAndroid: true, isChrome: true, osVersion: "10", isBlink: true },
  },
  {
    year: 2023,
    label: "Android 14 缩减版 UA + UA-CH",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
      clientHints: { platform: "Android", platformVersion: "14.0.0" },
    },
    expect: { isAndroid: true, osVersion: "14", isChrome: true },
  },
  {
    year: 2024,
    label: "Android 14 Opera",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36 OPR/80.0.2254.75536",
    },
    expect: { isAndroid: true, isChrome: false, isBlink: true, osVersion: "14" },
  },
  {
    year: 2024,
    label: "Android 15 Firefox（Gecko，版本同样被冻结）",
    input: {
      userAgent:
        "Mozilla/5.0 (Android 10; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0",
    },
    expect: {
      isAndroid: true,
      isFirefox: true,
      browserName: "firefox", browserVersion: "133.0",
      isGecko: true,
      isBlink: false,
      osVersion: "10",
    },
  },
  {
    year: 2025,
    label: "Android 15 Chrome + UA-CH",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
      clientHints: { platform: "Android", platformVersion: "15.0.0" },
    },
    expect: { isAndroid: true, osVersion: "15", isChrome: true, browserName: "chrome", browserVersion: "131.0.0.0" },
  },
  {
    year: 2025,
    label: "Android 平板缩减版 UA（无 Mobile 段）",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    },
    expect: {
      isAndroid: true,
      isTablet: true,
      isMobile: false,
      isDesktop: false,
      osVersion: "10",
    },
  },
  {
    year: 2025,
    label: "Android 15 华为浏览器",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 15; ALN-AL80) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Mobile Safari/537.36 HuaweiBrowser/15.0.6.301",
    },
    expect: { isAndroid: true, isChrome: false, isBlink: true, osVersion: "15" },
  },
  {
    year: 2026,
    label: "Android 16 WebView 缩减版 + UA-CH（微信）",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 10; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 XWEB/1400001 MMWEBSDK/20260101 MicroMessenger/8.0.69.3040(0x2800453C) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64",
      clientHints: { platform: "Android", platformVersion: "16.0.0" },
    },
    expect: {
      isAndroid: true,
      isWeChat: true,
      isChrome: false,
      isBlink: true,
      osVersion: "16",
    },
  },
  {
    year: 2016,
    label: "Android 4.4 老平板（无 Mobile 段）",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 4.4.2; SM-T230 Build/KOT49H) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/34.0.1847.114 Safari/537.36",
    },
    expect: { isAndroid: true, isTablet: true, osVersion: "4.4.2", isBlink: true },
  },
  {
    year: 2024,
    label: "Android 微信 UA 缺 Mobile 段 + 窄屏探查（判回手机）",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 12; wwdroid12 Build/SQ1D.220205.004; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/146.0.0.0 Safari/537.36 XWEB/1460249 MMWEBSDK/20240802 MicroMessenger/8.0.53.2740(0x28003538) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64",
      screenShortSide: 393,
    },
    expect: {
      isAndroid: true,
      isMobile: true,
      isTablet: false,
      isWeChat: true,
      isChrome: false,
      isBlink: true,
    },
  },

  // ---------------- HarmonyOS ----------------
  {
    year: 2021,
    label: "HarmonyOS 2（UA 仍保留 Android 段，按 Harmony 优先）",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 10; HarmonyOS 2.0; ELS-AN00) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/99.0.4844.88 Mobile Safari/537.36",
    },
    expect: {
      isHarmony: true,
      osName: "HarmonyOS",
      isAndroid: false,
      isIOS: false,
      isIPad: false,
      deviceBrand: "Huawei",
      osVersion: "2.0",
      isMobile: true,
    },
  },
  {
    year: 2023,
    label: "HarmonyOS 3 平板（Tablet 标记）",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 12; HarmonyOS 3.0; DBY-W09 Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/99.0.4844.88 Safari/537.36",
    },
    expect: {
      isHarmony: true,
      isTablet: true,
      isMobile: false,
      isDesktop: false,
      osVersion: "3.0",
    },
  },
  {
    year: 2024,
    label: "HarmonyOS NEXT 手机（ArkWeb）",
    input: {
      userAgent:
        "Mozilla/5.0 (Phone; OpenHarmony 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36 ArkWeb/4.1.6.1 Mobile",
    },
    expect: {
      isHarmony: true,
      isMobile: true,
      isChrome: false,
      isBlink: true,
      isSafari: false,
      osVersion: "5.0",
    },
  },
  {
    year: 2025,
    label: "HarmonyOS NEXT 平板（ArkWeb）",
    input: {
      userAgent:
        "Mozilla/5.0 (Tablet; OpenHarmony 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36 ArkWeb/4.1.6.1",
    },
    expect: {
      isHarmony: true,
      isTablet: true,
      isMobile: false,
      isBlink: true,
      osVersion: "5.0",
    },
  },
  {
    year: 2025,
    label: "HarmonyOS PC（PC 标记，不能算 mobile）",
    input: {
      userAgent:
        "Mozilla/5.0 (PC; OpenHarmony 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36 ArkWeb/4.1.6.1",
    },
    expect: {
      isHarmony: true,
      isDesktop: true,
      isMobile: false,
      isTablet: false,
      isChrome: false,
      isBlink: true,
      osVersion: "5.0",
    },
  },

  // ---------------- App 内置浏览器 ----------------
  {
    year: 2016,
    label: "百度 App / Android 5.1（T7 内核）",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 5.1; m2 note Build/LMY47D; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/48.0.2564.116 Mobile Safari/537.36 T7/10.9 baiduboxapp/10.9.5.10 (Baidu; P1 5.1)",
    },
    expect: {
      isAndroid: true,
      isMobile: true,
      isBaidu: true,
      baiduVersion: "10.9.5.10",
      browserName: "t7",
      browserVersion: "10.9",
      kernelName: "blink",
      kernelVersion: "48.0.2564.116",
      isChrome: false,
      isBlink: true,
      osVersion: "5.1",
    },
  },
  {
    year: 2017,
    label: "微信 Android X5 / TBS 内核",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 7.0; SM-C5000 Build/NRD90M; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/57.0.2987.132 MQQBrowser/6.2 TBS/044109 Mobile Safari/537.36 MicroMessenger/6.6.7.1321(0x26060739) NetType/4G Language/zh_CN",
    },
    expect: {
      isAndroid: true,
      isWeChat: true,
      wechatVersion: "6.6.7.1321",
      browserName: "tbs",
      browserVersion: "044109",
      kernelName: "blink",
      kernelVersion: "57.0.2987.132",
      isChrome: false,
      isBlink: true,
      osVersion: "7.0",
    },
  },
  {
    year: 2024,
    label: "微信 Android / XWEB 1160065（新内核）",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 14; V2309A Build/UKQ1.231003.002; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/116.0.0.0 Mobile Safari/537.36 XWEB/1160065 MMWEBSDK/20231202 MicroMessenger/8.0.47.2560(0x28002F30) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64",
    },
    expect: {
      isAndroid: true,
      isWeChat: true,
      browserName: "xweb",
      browserVersion: "1160065",
      kernelName: "blink",
      kernelVersion: "116.0.0.0",
      isChromium: true,
      isChrome: false,
    },
  },
  {
    year: 2025,
    label: "微信 Android / UA 被精简掉 XWEB 与 TBS 标记",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 13; 22021211RC Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/122.0.6261.120 Mobile Safari/537.36 MicroMessenger/8.0.49.2600(0x28003131) NetType/WIFI Language/zh_CN",
    },
    expect: {
      isWeChat: true,
      wechatVersion: "8.0.49.2600",
      // 品牌布尔优先：UA 里的 Chrome/ 让 browserName 变成 chrome（这是既定规则）
      browserName: "chrome",
      browserVersion: "122.0.6261.120",
      // 没有 App 私有内核标记，内核只能是 Blink + Chromium 基线
      kernelName: "blink",
      kernelVersion: "122.0.6261.120",
    },
  },
  {
    year: 2023,
    label: "百度 App / iOS 17.0.3（WKWebView）",
    input: {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 SP-engine/2.74.0 main%2F1.0 matrixstyle/0 info baiduboxapp/6.12.1.10 (Baidu; P2 17.0.3) NABar/1.0",
    },
    expect: {
      isIOS: true,
      isBaidu: true,
      baiduVersion: "6.12.1.10",
      kernelName: "webkit",
      kernelVersion: "605.1.15",
      isWebKit: true,
      isBlink: false,
    },
  },
  {
    year: 2024,
    label: "支付宝 / Android 10（UWS 内核）",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; U; Android 10; zh-CN; V2034A Build/QP1A.190711.020) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/69.0.3497.100 UWS/3.22.2.33 Mobile Safari/537.36 UCBS/3.22.2.33_211025173018 NebulaSDK/1.8.100112 Nebula AlipayDefined(nt:WIFI,ws:360|0|2.0) AliApp(AP/10.2.51.7100) AlipayClient/10.2.51.7100 Language/zh-Hans",
    },
    expect: {
      isAndroid: true,
      isAlipay: true,
      alipayVersion: "10.2.51.7100",
      kernelName: "blink",
      kernelVersion: "69.0.3497.100",
      isChrome: false,
      isBlink: true,
      osVersion: "10",
      browserName: "uws",
      browserVersion: "3.22.2.33",
    },
  },
  {
    year: 2024,
    label: "今日头条 / Android 13（TTWebView）",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 13; PGJM10 Build/TP1A.220905.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/88.0.4324.181 Mobile Safari/537.36 JsSdk/2 NewsArticle/1.8.1 GoldBrowser/1.8.1 NetType/5g TTWebView/0881130046417",
    },
    expect: {
      isAndroid: true,
      isToutiao: true,
      toutiaoVersion: "1.8.1",
      browserName: "ttwebview",
      browserVersion: "0881130046417",
      kernelName: "blink",
      kernelVersion: "88.0.4324.181",
      isChrome: false,
      isBlink: true,
      osVersion: "13",
    },
  },
  {
    year: 2026,
    label: "今日头条 / OpenHarmony 6（BytedanceWebview）",
    input: {
      userAgent:
        "Mozilla/5.0 (Phone; OpenHarmony 6.0; Android 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36 Channel/huawei_store_13 AppName/news_article AppVersion/16.9.0 app_version/16.9.0 NewsArticle/16.9.0 BytedanceWebview/d8a21c6 aid/13 argus_biz/anniex",
    },
    expect: {
      isHarmony: true,
      osVersion: "6.0",
      isToutiao: true,
      toutiaoVersion: "16.9.0",
      browserName: "chromium",
      browserVersion: "132.0.0.0",
      kernelName: "blink",
      kernelVersion: "132.0.0.0",
      isChrome: false,
    },
  },
  {
    year: 2026,
    label: "百度 App / HarmonyOS 3.0（BDOS，T7 内核）",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; Android 12; PKT110 Build/SP1A.210812.016; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/142.0.7444.58 Mobile Safari/537.36 T7/15.81 BDOS/1.0 (HarmonyOS 3.0.0) SP-engine/3.64.0 bd_dvt/0 baiduboxapp/15.81.0.10 (Baidu; P1 12) NABar/1.0",
    },
    expect: {
      isHarmony: true,
      osVersion: "3.0.0",
      isBaidu: true,
      baiduVersion: "15.81.0.10",
      browserName: "t7",
      browserVersion: "15.81",
      kernelName: "blink",
      kernelVersion: "142.0.7444.58",
    },
  },
  {
    year: 2020,
    label: "手机 QQ / Android 10（MQQBrowser + TBS 内核）",
    input: {
      userAgent:
        "Mozilla/5.0 (Linux; U; Android 10; zh-cn; MI 8 Build/QKQ1.190828.002) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/66.0.3359.126 MQQBrowser/6.2 TBS/045132 Mobile Safari/537.36 V1_AND_SQ_8.4.10_1490_YYB_D QQ/8.4.10.4770 NetType/4G WebP/0.4.0 Pixel/1080",
    },
    expect: {
      isQQ: true,
      qqVersion: "8.4.10.4770",
      browserName: "tbs",
      browserVersion: "045132",
      isChromium: true,
      isWeChat: false,
      isChrome: false,
      kernelName: "blink",
      kernelVersion: "66.0.3359.126",
      deviceBrand: "Xiaomi",
    },
  },
  {
    year: 2021,
    label: "手机 QQ / iOS 14（WKWebView）",
    input: {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 QQ/8.4.8.500 V1_IPH_SQ_8.4.8_1_APP_A Pixel/1125 Core/WKWebView Device/Apple(iPhone) NetType/WIFI QBWebViewType/1",
    },
    expect: {
      isQQ: true,
      qqVersion: "8.4.8.500",
      browserName: "safari",
      browserVersion: "14.0",
      isChromium: false,
      isIOS: true,
      isSafari: false,
      kernelName: "webkit",
      kernelVersion: "605.1.15",
      deviceBrand: "Apple",
    },
  },

  // ---------------- 桌面 ----------------
  {
    year: 2016,
    label: "Windows 7 Chrome 50",
    input: {
      userAgent:
        "Mozilla/5.0 (Windows NT 6.1; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/50.0.2661.102 Safari/537.36",
    },
    expect: {
      isDesktop: true,
      isChrome: true,
      isBlink: true,
      isWebKit: false,
      isChromium: true,
      osVersion: "6.1",
    },
  },
  {
    year: 2017,
    label: "Windows 10 老 Edge（EdgeHTML，带 Chrome/ 伪装）",
    input: {
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/52.0.2743.116 Safari/537.36 Edge/15.15063",
    },
    expect: {
      isDesktop: true,
      isEdge: true,
      browserName: "edge", browserVersion: "15.15063",
      isChrome: false,
      isBlink: false,
      isWebKit: false,
      isGecko: false,
      isChromium: false,
    },
  },
  {
    year: 2018,
    label: "macOS High Sierra Safari 11",
    input: {
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_13_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/11.1.2 Safari/605.1.15",
    },
    expect: {
      isDesktop: true,
      isSafari: true,
      browserName: "safari", browserVersion: "11.1.2",
      isWebKit: true,
      isBlink: false,
      osVersion: "10.13.6",
    },
  },
  {
    year: 2019,
    label: "Windows 10 Chrome 78",
    input: {
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/78.0.3904.108 Safari/537.36",
    },
    expect: { isDesktop: true, isChrome: true, browserName: "chrome", browserVersion: "78.0.3904.108" },
  },
  {
    year: 2020,
    label: "macOS Catalina Safari 14",
    input: {
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.0.3 Safari/605.1.15",
    },
    expect: { isDesktop: true, isSafari: true, isWebKit: true, osVersion: "10.15.6" },
  },
  {
    year: 2021,
    label: "Windows 10 Firefox 94",
    input: {
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:94.0) Gecko/20100101 Firefox/94.0",
    },
    expect: {
      isDesktop: true,
      isFirefox: true,
      browserName: "firefox", browserVersion: "94.0",
      isGecko: true,
      isBlink: false,
      isWebKit: false,
      isChromium: false,
    },
  },
  {
    year: 2022,
    label: "Windows 10 Edge 107（Chromium 版）",
    input: {
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/107.0.0.0 Safari/537.36 Edg/107.0.1418.62",
    },
    expect: {
      isDesktop: true,
      isEdge: true,
      browserName: "edge", browserVersion: "107.0.1418.62",
      isChrome: false,
      isBlink: true,
      isChromium: true,
    },
  },
  {
    year: 2023,
    label: "macOS Ventura Safari 16.4",
    input: {
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.4 Safari/605.1.15",
    },
    expect: { isDesktop: true, isSafari: true, browserName: "safari", browserVersion: "16.4", isWebKit: true },
  },
  {
    year: 2024,
    label: "Windows 10 Chrome 126（缩减版 UA）",
    input: {
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    },
    expect: { isDesktop: true, isChrome: true, browserName: "chrome", browserVersion: "126.0.0.0", osVersion: "10.0" },
  },
  {
    year: 2024,
    label: "macOS Sonoma Safari 17.4",
    input: {
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
    },
    expect: { isDesktop: true, isSafari: true, browserName: "safari", browserVersion: "17.4", isWebKit: true },
  },
  {
    year: 2025,
    label: "Windows 11 Chrome 131（NT 10.0 无法区分 Win10/11）",
    input: {
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    },
    expect: { isDesktop: true, isChrome: true, browserName: "chrome", browserVersion: "131.0.0.0", isBlink: true },
  },
  {
    year: 2025,
    label: "macOS Safari 26",
    input: {
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
    },
    expect: { isDesktop: true, isSafari: true, browserName: "safari", browserVersion: "26.0", isWebKit: true },
  },
  {
    year: 2026,
    label: "Linux Chrome 140",
    input: {
      userAgent:
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
    },
    expect: { isDesktop: true, isChrome: true, isBlink: true, osVersion: null },
  },
  {
    year: 2016,
    label: "Windows 8.1 IE 11（Trident）",
    input: {
      userAgent: "Mozilla/5.0 (Windows NT 6.3; Trident/7.0; rv:11.0) like Gecko",
    },
    expect: {
      isDesktop: true,
      isChrome: false,
      isSafari: false,
      isEdge: false,
      isFirefox: false,
      isWebKit: false,
      isBlink: false,
      isGecko: false,
      osVersion: "6.3",
    },
  },
  {
    year: 2019,
    label: "Linux Firefox 69",
    input: {
      userAgent:
        "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:69.0) Gecko/20100101 Firefox/69.0",
    },
    expect: { isDesktop: true, isFirefox: true, isGecko: true, isBlink: false },
  },
  {
    year: 2024,
    label: "Windows 11 Edge 120",
    input: {
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0",
    },
    expect: { isDesktop: true, isEdge: true, isChrome: false, isBlink: true, browserName: "edge", browserVersion: "120.0.0.0" },
  },
];

describe("真实 UA 样本（2016-2026）", () => {
  it(`覆盖不少于 50 条样本（实际 ${CASES.length} 条）`, () => {
    expect(CASES.length).toBeGreaterThanOrEqual(50);
  });

  it.each(CASES)("$year · $label", (testCase) => {
    expect(parseUserAgent(testCase.input)).toMatchObject(testCase.expect);
  });
});

describe("从 UA 样本中拿到的版本号参与比较", () => {
  it("iOS 26 与旧系统按数值比较，不会把 26 当成 2", () => {
    const ios26 = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
    });
    const ios16 = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1",
    });
    expect(compareVersion(ios26.osVersion, ios16.osVersion)).toBe(1);
    expect(isVersionAtLeast(ios26.osVersion, "26")).toBe(true);
    expect(isVersionAtLeast(ios16.osVersion, "26")).toBe(false);
  });

  it("Android 版本与 UA-CH 版本比较结果一致", () => {
    const android14 = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
      clientHints: { platform: "Android", platformVersion: "14.0.0" },
    });
    expect(isVersionAtLeast(android14.osVersion, "14")).toBe(true);
    expect(isVersionAtLeast(android14.osVersion, "15")).toBe(false);
  });
});
