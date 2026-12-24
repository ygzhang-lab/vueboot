import { describe, expect, it, vi } from "vitest";
import {
  compareVersion,
  detectDeviceCapabilities,
  detectTouchSupport,
  isVersionKnown,
  isVersionAtLeast,
  parseUserAgent,
} from "../user-agent";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1";

const IPHONE_WECHAT =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 15_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.20(0x1800142c) NetType/WIFI Language/zh_CN";

const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Mobile Safari/537.36";

const ANDROID_WECHAT =
  "Mozilla/5.0 (Linux; Android 12; V2134A Build/SP1A.210812.003; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/86.0.4240.99 XWEB/4390 MMWEBSDK/20220805 Mobile Safari/537.36 MMWEBID/2244 MicroMessenger/8.0.27.2240(0x28001B38) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64";

const ANDROID_ALIPAY =
  "Mozilla/5.0 (Linux; Android 11; M2012K11AC Build/RKQ1.200826.002; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/86.0.4240.99 Mobile Safari/537.36 AlipayClient/10.2.36.6000";

const ALIPAY_UWS =
  "Mozilla/5.0 (Linux; U; Android 10; zh-CN; V2034A Build/QP1A.190711.020) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/69.0.3497.100 UWS/3.22.2.33 Mobile Safari/537.36 UCBS/3.22.2.33_211025173018 NebulaSDK/1.8.100112 Nebula AlipayDefined(nt:WIFI,ws:360|0|2.0) AliApp(AP/10.2.51.7100) AlipayClient/10.2.51.7100 Language/zh-Hans";

const WECHAT_IOS =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.20(0x1800142c) NetType/WIFI Language/zh_CN";

const WECHAT_TBS =
  "Mozilla/5.0 (Linux; Android 7.0; SM-C5000 Build/NRD90M; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/57.0.2987.132 MQQBrowser/6.2 TBS/044109 Mobile Safari/537.36 MicroMessenger/6.6.7.1321(0x26060739) NetType/4G Language/zh_CN";

const TOUTIAO_ANDROID =
  "Mozilla/5.0 (Linux; Android 13; PGJM10 Build/TP1A.220905.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/88.0.4324.181 Mobile Safari/537.36 JsSdk/2 NewsArticle/1.8.1 GoldBrowser/1.8.1 NetType/5g TTWebView/0881130046417";

const BAIDU_ANDROID =
  "Mozilla/5.0 (Linux; Android 12; PKT110 Build/SP1A.210812.016; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/142.0.7444.58 Mobile Safari/537.36 T7/15.80 SP-engine/3.64.0 bd_dvt/0 baiduboxapp/15.80.0.10 (Baidu; P1 12) NABar/1.0";

const QQ_ANDROID =
  "Mozilla/5.0 (Linux; U; Android 10; zh-cn; MI 8 Build/QKQ1.190828.002) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/66.0.3359.126 MQQBrowser/6.2 TBS/045132 Mobile Safari/537.36 V1_AND_SQ_8.4.10_1490_YYB_D QQ/8.4.10.4770 NetType/4G WebP/0.4.0 Pixel/1080";

const QQ_IOS =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 QQ/8.4.8.500 V1_IPH_SQ_8.4.8_1_APP_A Pixel/1125 Core/WKWebView Device/Apple(iPhone) NetType/WIFI QBWebViewType/1";

const QQBROWSER_ANDROID =
  "Mozilla/5.0 (Linux; U; Android 9; zh-CN; V1938CT Build/PKQ1.190828.002) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/76.0.3809.89 MQQBrowser/10.6 Mobile Safari/537.36";

const HARMONY =
  "Mozilla/5.0 (Phone; OpenHarmony 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36 ArkWeb/4.1.6.1 Mobile";

// 部分 HarmonyOS 的 UA 会保留 Android 字样，按优先级不应再算 Android
const HARMONY_WITH_ANDROID =
  "Mozilla/5.0 (Linux; Android 10; HarmonyOS 3.0; TAS-AL00) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/99.0.4844.88 Mobile Safari/537.36";

const IPAD_DESKTOP =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";

const DESKTOP_CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const EDGE =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0";

const FIREFOX =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0";

const IPHONE_FIREFOX =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/120.0 Mobile/15E148 Safari/605.1.15";

const ANDROID_TABLET =
  "Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36";

// Samsung Internet 是 Chromium 套壳：带 Chrome/ 基线，但品牌不是 Chrome
const SAMSUNG_INTERNET =
  "Mozilla/5.0 (Linux; Android 8.0.0; SM-G955F) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/6.2 Chrome/56.0.2924.87 Mobile Safari/537.36";

describe("parseUserAgent 解析规则", () => {
  it("识别四个 App 内置浏览器：版本 + 内核类型 + 内核版本", () => {
    const wechatIOS = parseUserAgent({ userAgent: WECHAT_IOS });
    expect(wechatIOS.isWeChat).toBe(true);
    expect(wechatIOS.wechatVersion).toBe("8.0.20");
    expect(wechatIOS.browserName).toBe("safari");
    expect(wechatIOS.browserVersion).toBe("16.5");
    // iOS 上一律 WKWebView，内核版本跟随系统
    expect(wechatIOS.kernelName).toBe("webkit");
    expect(wechatIOS.kernelVersion).toBe("605.1.15");

    const wechatXweb = parseUserAgent({ userAgent: ANDROID_WECHAT });
    expect(wechatXweb.wechatVersion).toBe("8.0.27.2240");
    expect(wechatXweb.browserName).toBe("xweb");
    expect(wechatXweb.browserVersion).toBe("4390");
    expect(wechatXweb.kernelName).toBe("blink");
    expect(wechatXweb.kernelVersion).toBe("86.0.4240.99");

    const wechatTbs = parseUserAgent({ userAgent: WECHAT_TBS });
    expect(wechatTbs.wechatVersion).toBe("6.6.7.1321");
    expect(wechatTbs.browserName).toBe("tbs");
    expect(wechatTbs.browserVersion).toBe("044109");
    expect(wechatTbs.kernelName).toBe("blink");
    expect(wechatTbs.kernelVersion).toBe("57.0.2987.132");

    const alipayAndroid = parseUserAgent({ userAgent: ALIPAY_UWS });
    expect(alipayAndroid.isAlipay).toBe(true);
    expect(alipayAndroid.alipayVersion).toBe("10.2.51.7100");
    expect(alipayAndroid.browserName).toBe("uws");
    expect(alipayAndroid.browserVersion).toBe("3.22.2.33");
    expect(alipayAndroid.kernelName).toBe("blink");
    expect(alipayAndroid.kernelVersion).toBe("69.0.3497.100");
    expect(alipayAndroid.isChrome).toBe(false);
    expect(alipayAndroid.isBlink).toBe(true);

    const alipayIOS = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 AliApp(AP/10.3.0.6000) AlipayClient/10.3.0.6000",
    });
    expect(alipayIOS.isAlipay).toBe(true);
    expect(alipayIOS.alipayVersion).toBe("10.3.0.6000");
    expect(alipayIOS.kernelName).toBe("webkit");
    expect(alipayIOS.kernelVersion).toBe("605.1.15");

    const toutiaoAndroid = parseUserAgent({ userAgent: TOUTIAO_ANDROID });
    expect(toutiaoAndroid.isToutiao).toBe(true);
    expect(toutiaoAndroid.toutiaoVersion).toBe("1.8.1");
    expect(toutiaoAndroid.browserName).toBe("ttwebview");
    expect(toutiaoAndroid.browserVersion).toBe("0881130046417");
    expect(toutiaoAndroid.kernelName).toBe("blink");
    expect(toutiaoAndroid.kernelVersion).toBe("88.0.4324.181");
    expect(toutiaoAndroid.isChrome).toBe(false);
    expect(toutiaoAndroid.isBlink).toBe(true);

    const toutiaoIOS = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 NewsArticle/9.0.8 JsSdk/2 NetType/WIFI",
    });
    expect(toutiaoIOS.isToutiao).toBe(true);
    expect(toutiaoIOS.toutiaoVersion).toBe("9.0.8");
    expect(toutiaoIOS.kernelName).toBe("webkit");
    expect(toutiaoIOS.kernelVersion).toBe("605.1.15");

    const baiduAndroid = parseUserAgent({ userAgent: BAIDU_ANDROID });
    expect(baiduAndroid.isBaidu).toBe(true);
    expect(baiduAndroid.baiduVersion).toBe("15.80.0.10");
    expect(baiduAndroid.browserName).toBe("t7");
    expect(baiduAndroid.browserVersion).toBe("15.80");
    expect(baiduAndroid.kernelName).toBe("blink");
    expect(baiduAndroid.kernelVersion).toBe("142.0.7444.58");
    expect(baiduAndroid.isChrome).toBe(false);
    expect(baiduAndroid.isBlink).toBe(true);

    const baiduIOS = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 SP-engine/2.74.0 main%2F1.0 matrixstyle/0 info baiduboxapp/6.12.1.10 (Baidu; P2 17.0.3) NABar/1.0",
    });
    expect(baiduIOS.isBaidu).toBe(true);
    expect(baiduIOS.baiduVersion).toBe("6.12.1.10");
    expect(baiduIOS.kernelName).toBe("webkit");
    expect(baiduIOS.kernelVersion).toBe("605.1.15");
  });

  it("普通浏览器 / 非目标 App 不会误判成四个 App", () => {
    const chrome = parseUserAgent({ userAgent: ANDROID_CHROME });
    expect(chrome.isToutiao).toBe(false);
    expect(chrome.isBaidu).toBe(false);
    expect(chrome.kernelName).toBe("blink");
    expect(chrome.kernelVersion).toBe("114.0.0.0");

    // 百度浏览器（BaiduBrowser）不是百度 App
    expect(
      parseUserAgent({
        userAgent:
          "Mozilla/5.0 (Linux; Android 10; MI 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/86.0.4240.99 Mobile Safari/537.36 BaiduBrowser/13.4.0.10",
      }).isBaidu,
    ).toBe(false);
  });

  it("识别 iOS Safari 与系统版本", () => {
    const result = parseUserAgent({ userAgent: IPHONE_SAFARI });
    expect(result.isIOS).toBe(true);
    expect(result.isIPad).toBe(false);
    expect(result.isMobile).toBe(true);
    expect(result.isTablet).toBe(false);
    expect(result.isDesktop).toBe(false);
    expect(result.isSafari).toBe(true);
    expect(result.isChrome).toBe(false);
    expect(result.osVersion).toBe("16.5");
    expect(result.deviceBrand).toBe("Apple");
    expect(result.browserName).toBe("safari");
    expect(result.browserVersion).toBe("16.5");
    expect(result.kernelName).toBe("webkit");
    expect(result.kernelVersion).toBe("605.1.15");
  });

  it("Safari 的 browserVersion 取 Version/，kernelVersion 取 AppleWebKit/", () => {
    const result = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
    });
    expect(result.browserName).toBe("safari");
    expect(result.browserVersion).toBe("18.5");
    expect(result.kernelName).toBe("webkit");
    // WebKit 引擎版本来自 AppleWebKit/，不是系统或 Safari 版本
    expect(result.kernelVersion).toBe("605.1.15");
  });

  it("识别 iOS 微信：报实际 WebView（safari），App 版本看 wechatVersion", () => {
    const result = parseUserAgent({ userAgent: IPHONE_WECHAT });
    expect(result.isWeChat).toBe(true);
    expect(result.isIOS).toBe(true);
    expect(result.isSafari).toBe(false);
    expect(result.isChrome).toBe(false);
    // iOS 上非品牌 WebView 都是 WKWebView，按 Safari 报，版本用系统版本近似
    expect(result.browserName).toBe("safari");
    expect(result.browserVersion).toBe("15.4");
    expect(result.wechatVersion).toBe("8.0.20");
    expect(result.osVersion).toBe("15.4");
  });

  it("识别 Android Chrome 与系统版本", () => {
    const result = parseUserAgent({ userAgent: ANDROID_CHROME });
    expect(result.isAndroid).toBe(true);
    expect(result.isMobile).toBe(true);
    expect(result.isTablet).toBe(false);
    expect(result.isChrome).toBe(true);
    expect(result.osVersion).toBe("13");
    expect(result.deviceBrand).toBe("Google");
    expect(result.browserName).toBe("chrome");
    expect(result.browserVersion).toBe("114.0.0.0");
    expect(result.isChromium).toBe(true);
    expect(result.isIOS).toBe(false);
  });

  it("浏览器品牌命中时优先于底层 WebView，browserVersion 取浏览器版本", () => {
    // 同时带 Safari 与微信标记的容器：先按浏览器品牌判定
    const result = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1 MicroMessenger/8.0.20(0x1800142c) NetType/WIFI Language/zh_CN",
    });
    expect(result.isWeChat).toBe(true);
    expect(result.isSafari).toBe(true);
    expect(result.browserName).toBe("safari");
    expect(result.browserVersion).toBe("16.5");
  });

  it("已知 Chromium 套壳报具体品牌（Samsung Internet），未知才报 chromium", () => {
    const samsung = parseUserAgent({ userAgent: SAMSUNG_INTERNET });
    expect(samsung.isChrome).toBe(false);
    expect(samsung.isChromium).toBe(true);
    expect(samsung.isBlink).toBe(true);
    expect(samsung.browserName).toBe("samsung");
    // 浏览器版本取 SamsungBrowser/，内核版本才是 Chromium 基线
    expect(samsung.browserVersion).toBe("6.2");
    expect(samsung.kernelName).toBe("blink");
    expect(samsung.kernelVersion).toBe("56.0.2924.87");
    expect(samsung.deviceBrand).toBe("Samsung");

    // App 私有内核比 Chromium 兜底更具体，仍然优先
    const wechat = parseUserAgent({ userAgent: ANDROID_WECHAT });
    expect(wechat.isChromium).toBe(true);
    expect(wechat.browserName).toBe("xweb");

    // 品牌命中时不会被套壳表抢走；非 Chromium 体系也不会误报
    expect(parseUserAgent({ userAgent: ANDROID_CHROME }).browserName).toBe(
      "chrome",
    );
    expect(parseUserAgent({ userAgent: IPHONE_SAFARI }).isChromium).toBe(false);
    expect(parseUserAgent({ userAgent: FIREFOX }).isChromium).toBe(false);
  });

  it("经典 Opera（Opera/ + Version/）有界匹配后仍能识别", () => {
    // 有界匹配的上界是 128 字符，必须覆盖真实 Opera UA 中两段标记的间距
    const result = parseUserAgent({
      userAgent:
        "Opera/9.80 (Windows NT 6.1; WOW64) Presto/2.12.388 Version/12.16",
    });
    expect(result.browserName).toBe("opera");
    expect(result.browserVersion).toBe("12.16");
  });

  it("常见 Chromium 套壳浏览器：识别品牌与自身版本，而不是 Chrome", () => {
    const cases: ReadonlyArray<[string, string, string]> = [
      [
        "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Mobile Safari/537.36 OPR/105.0.0.0",
        "opera",
        "105.0.0.0",
      ],
      [
        "Mozilla/5.0 (Linux; U; Android 12; zh-CN; V2134A Build/SP1A.210812.003) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/76.0.3809.89 MQQBrowser/10.6 Mobile Safari/537.36",
        "qqbrowser",
        "10.6",
      ],
      [
        "Mozilla/5.0 (Linux; Android 12; V2134A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/99.0.4844.88 Mobile Safari/537.36 HuaweiBrowser/12.0.0.300",
        "huawei",
        "12.0.0.300",
      ],
      [
        "Mozilla/5.0 (Linux; Android 13; 22021211RC) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/103.0.0.0 Mobile Safari/537.36 MiuiBrowser/16.0.0",
        "miui",
        "16.0.0",
      ],
      [
        "Mozilla/5.0 (Linux; Android 12; V2134A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/100.0.4896.127 Mobile Safari/537.36 Quark/6.5.0",
        "quark",
        "6.5.0",
      ],
      [
        "Mozilla/5.0 (Linux; Android 12; V2134A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/96.0.4664.104 Mobile Safari/537.36 Weibo__13.0.0",
        "weibo",
        "13.0.0",
      ],
      [
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0.0.0 Safari/537.36 QihooBrowser/15.0",
        "360",
        "15.0",
      ],
      [
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Vivaldi/6.5.3206.53",
        "vivaldi",
        "6.5.3206.53",
      ],
      [
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 YaBrowser/23.11.2.767 Safari/537.36",
        "yandex",
        "23.11.2.767",
      ],
      [
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Brave/1.60.118",
        "brave",
        "1.60.118",
      ],
      [
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Whale/3.24.223.21",
        "whale",
        "3.24.223.21",
      ],
      [
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0.0.0 Safari/537.36 Maxthon/7.1.6.1000",
        "maxthon",
        "7.1.6.1000",
      ],
      [
        "Mozilla/5.0 (Linux; Android 12; V2134A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/93.0.4577.82 Mobile Safari/537.36 SogouMobileBrowser/6.2.1",
        "sogou",
        "6.2.1",
      ],
    ];

    for (const [userAgent, name, version] of cases) {
      const result = parseUserAgent({ userAgent });
      expect(result.browserName).toBe(name);
      expect(result.browserVersion).toBe(version);
      // 这些套壳都带 Chrome/ 兼容段，但不是 Chrome 品牌
      expect(result.isChrome).toBe(false);
    }
  });

  it("HarmonyOS ArkWeb 报 arkweb 引擎版本", () => {
    const result = parseUserAgent({ userAgent: HARMONY });
    expect(result.kernelName).toBe("arkweb");
    expect(result.kernelVersion).toBe("4.1.6.1");
    // ArkWeb 是 Chromium 系
    expect(result.isBlink).toBe(true);
    expect(result.isChromium).toBe(true);
  });

  it("browserVersion 与 kernelVersion 是两个维度：同一 UA 可能相同也可能不同", () => {
    // Chrome：浏览器版本与 Blink 的 Chromium 基线相同
    const chrome = parseUserAgent({ userAgent: DESKTOP_CHROME });
    expect(chrome.browserName).toBe("chrome");
    expect(chrome.browserVersion).toBe("120.0.0.0");
    expect(chrome.kernelName).toBe("blink");
    expect(chrome.kernelVersion).toBe("120.0.0.0");

    // 微信 Android：browserName 是私有 WebView（XWEB 构建号），kernelName 是底层引擎
    const wechat = parseUserAgent({ userAgent: ANDROID_WECHAT });
    expect(wechat.browserName).toBe("xweb");
    expect(wechat.browserVersion).toBe("4390");
    expect(wechat.kernelName).toBe("blink");
    expect(wechat.kernelVersion).toBe("86.0.4240.99");
    expect(wechat.wechatVersion).toBe("8.0.27.2240");

    // iOS Chrome：品牌是 chrome，底层内核是 WebKit（跟随系统版本）
    const iosChrome = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/122.0.6261.89 Mobile/15E148 Safari/604.1",
    });
    expect(iosChrome.browserName).toBe("chrome");
    expect(iosChrome.browserVersion).toBe("122.0.6261.89");
    expect(iosChrome.kernelName).toBe("webkit");
    expect(iosChrome.kernelVersion).toBe("605.1.15");

    // Edge 是 Chromium 内核，但品牌不是 Chrome
    const edge = parseUserAgent({ userAgent: EDGE });
    expect(edge.browserName).toBe("edge");
    expect(edge.kernelName).toBe("blink");
    expect(edge.isChromium).toBe(true);
  });

  it("UA 只有 Chromium/ 标记时 browserVersion 与 kernelVersion 都能读到", () => {
    const result = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chromium/119.0.6045.199 Safari/537.36",
    });
    expect(result.isChrome).toBe(false);
    expect(result.isChromium).toBe(true);
    expect(result.browserName).toBe("chromium");
    expect(result.browserVersion).toBe("119.0.6045.199");
    expect(result.kernelName).toBe("blink");
    expect(result.kernelVersion).toBe("119.0.6045.199");
  });

  it("Android 微信同时命中 Chromium 内核", () => {
    const result = parseUserAgent({ userAgent: ANDROID_WECHAT });
    expect(result.isWeChat).toBe(true);
    expect(result.isAndroid).toBe(true);
    expect(result.osVersion).toBe("12");
    expect(result.deviceBrand).toBe("vivo");
    // XWEB 是微信自己的内核标记，算 Blink 内核、但不是 Chrome 品牌
    expect(result.isBlink).toBe(true);
    expect(result.isChromium).toBe(true);
    expect(result.isChrome).toBe(false);
    expect(result.browserName).toBe("xweb");
    expect(result.browserVersion).toBe("4390");
    expect(result.isSafari).toBe(false);
  });

  it("私有 WebView 的 UA 没有 Chrome/ 段时，内核仍归 Blink", () => {
    const result = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (Linux; Android 12; V2134A; wv) AppleWebKit/537.36 (KHTML, like Gecko) XWEB/4390 Mobile Safari/537.36 MicroMessenger/8.0.27.2240(0x28001B38)",
    });
    expect(result.browserName).toBe("xweb");
    expect(result.browserVersion).toBe("4390");
    expect(result.isBlink).toBe(true);
    expect(result.isChromium).toBe(true);
    expect(result.kernelName).toBe("blink");
    // 没有 Chrome/ 标记，拿不到 Chromium 基线版本
    expect(result.kernelVersion).toBeNull();
  });

  it("识别支付宝客户端", () => {
    const result = parseUserAgent({ userAgent: ANDROID_ALIPAY });
    expect(result.isAlipay).toBe(true);
    expect(result.isWeChat).toBe(false);
    expect(result.osVersion).toBe("11");
    expect(result.deviceBrand).toBe("Xiaomi");
    expect(result.browserName).toBe("chromium");
    expect(result.browserVersion).toBe("86.0.4240.99");
  });

  it("识别手机 QQ App 内置浏览器：版本、内核，且不误判 QQ 浏览器", () => {
    const android = parseUserAgent({ userAgent: QQ_ANDROID });
    expect(android.isQQ).toBe(true);
    expect(android.qqVersion).toBe("8.4.10.4770");
    expect(android.browserName).toBe("tbs");
    expect(android.browserVersion).toBe("045132");
    expect(android.isWeChat).toBe(false);
    expect(android.isChrome).toBe(false);
    expect(android.kernelName).toBe("blink");
    expect(android.kernelVersion).toBe("66.0.3359.126");
    expect(android.deviceBrand).toBe("Xiaomi");

    const ios = parseUserAgent({ userAgent: QQ_IOS });
    expect(ios.isQQ).toBe(true);
    expect(ios.qqVersion).toBe("8.4.8.500");
    expect(ios.browserName).toBe("safari");
    expect(ios.browserVersion).toBe("14.0");
    expect(ios.isIOS).toBe(true);
    expect(ios.isSafari).toBe(false);
    expect(ios.kernelName).toBe("webkit");
    expect(ios.kernelVersion).toBe("605.1.15");
    expect(ios.deviceBrand).toBe("Apple");

    // QQ 浏览器带 MQQBrowser/，不是手机 QQ
    expect(parseUserAgent({ userAgent: QQBROWSER_ANDROID }).isQQ).toBe(false);
    expect(
      parseUserAgent({ userAgent: QQBROWSER_ANDROID }).qqVersion,
    ).toBeNull();
    // 其它 App / 普通浏览器也不会命中
    expect(parseUserAgent({ userAgent: IPHONE_WECHAT }).isQQ).toBe(false);
    expect(parseUserAgent({ userAgent: ANDROID_CHROME }).isQQ).toBe(false);
    expect(parseUserAgent({ userAgent: ANDROID_CHROME }).qqVersion).toBeNull();
  });

  it("识别 HarmonyOS / ArkWeb", () => {
    const result = parseUserAgent({ userAgent: HARMONY });
    expect(result.isHarmony).toBe(true);
    expect(result.isAndroid).toBe(false);
    expect(result.isIOS).toBe(false);
    expect(result.isIPad).toBe(false);
    expect(result.isMobile).toBe(true);
    expect(result.isSafari).toBe(false);
    // HarmonyOS NEXT 用 OpenHarmony x.y 报版本，ArkWeb 是内核版本不参与
    expect(result.osVersion).toBe("5.0");
  });

  it("HarmonyOS 优先于 Android：同时命中时平台与版本互斥", () => {
    const result = parseUserAgent({ userAgent: HARMONY_WITH_ANDROID });
    expect(result.isHarmony).toBe(true);
    expect(result.isAndroid).toBe(false);
    expect(result.isIOS).toBe(false);
    expect(result.isIPad).toBe(false);
    // UA 里同时有 Android 10 与 HarmonyOS 3.0，osVersion 只取 HarmonyOS 的
    expect(result.osVersion).toBe("3.0");
    expect(result.deviceBrand).toBe("Huawei");
  });

  it("HarmonyOS 的 osVersion：区分 HarmonyOS / OpenHarmony 标记，拿不到就为 null", () => {
    expect(
      parseUserAgent({
        userAgent:
          "Mozilla/5.0 (Linux; Android 10; HarmonyOS 2.0; ELS-AN00) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/99.0.4844.88 Mobile Safari/537.36",
      }).osVersion,
    ).toBe("2.0");

    // 只有 ArkWeb 标记、没有系统版本段
    expect(
      parseUserAgent({
        userAgent:
          "Mozilla/5.0 (Phone; OpenHarmony) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36 ArkWeb/4.1.6.1 Mobile",
      }).osVersion,
    ).toBeNull();
  });

  it("iPadOS 桌面版 UA 依赖 maxTouchPoints 兜底", () => {
    const withTouch = parseUserAgent({
      userAgent: IPAD_DESKTOP,
      maxTouchPoints: 5,
    });
    expect(withTouch.isIPad).toBe(true);
    expect(withTouch.isIOS).toBe(true);
    expect(withTouch.isTablet).toBe(true);
    expect(withTouch.isMobile).toBe(false);
    expect(withTouch.isTouch).toBe(true);
    // 桌面版 UA 没有 iPhone OS 段，系统版本退化为 Safari 的 Version/
    expect(withTouch.osVersion).toBe("17.0");

    const withoutTouch = parseUserAgent({
      userAgent: IPAD_DESKTOP,
      maxTouchPoints: 0,
    });
    expect(withoutTouch.isIPad).toBe(false);
    expect(withoutTouch.isIOS).toBe(false);
    expect(withoutTouch.isTablet).toBe(false);
    expect(withoutTouch.isTouch).toBe(false);
    expect(withoutTouch.isSafari).toBe(true);
  });

  it("iPadOS 桌面版 UA 也能靠 navigator.standalone 识别，且单点触控不算 iPad", () => {
    const standalone = parseUserAgent({
      userAgent: IPAD_DESKTOP,
      hasIOSStandalone: true,
    });
    expect(standalone.isIPad).toBe(true);
    expect(standalone.isTablet).toBe(true);

    // 真 Mac 不会出现 standalone，触点数也不该 > 1
    const singleTouchMac = parseUserAgent({
      userAgent: IPAD_DESKTOP,
      maxTouchPoints: 1,
      hasIOSStandalone: false,
    });
    expect(singleTouchMac.isIPad).toBe(false);
    expect(singleTouchMac.isDesktop).toBe(true);
  });

  it("iOS 26 的系统版本取 Safari 的 Version/，UA 里冻结的 18_6 不再当真", () => {
    const safari = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
    });
    expect(safari.osVersion).toBe("26.0");
    expect(safari.browserName).toBe("safari");
    expect(safari.browserVersion).toBe("26.0");

    // iOS 上的 Chrome 没有 Version/ 段，UA 里只能拿到冻结值，这是已知限制
    const chrome = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1",
    });
    expect(chrome.osVersion).toBe("18.6");
    expect(chrome.isChrome).toBe(true);
    expect(chrome.browserName).toBe("chrome");
    expect(chrome.browserVersion).toBe("120.0.6099.119");
    expect(chrome.isWebKit).toBe(true);
    expect(chrome.isBlink).toBe(false);
    expect(chrome.isChromium).toBe(false);
  });

  it("Android Edge（EdgA）不再同时算 Chrome", () => {
    const result = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (Linux; Android 13; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 EdgA/120.0.0.0",
    });
    expect(result.isEdge).toBe(true);
    expect(result.browserName).toBe("edge");
    expect(result.browserVersion).toBe("120.0.0.0");
    expect(result.isChrome).toBe(false);
    expect(result.isBlink).toBe(true);
  });

  it("缩减 UA 的 Chromium Edge：内核按 Blink，版本用 Edg 兜底", () => {
    const result = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Edg/157.0.0.0 Mobile Safari/537.36",
    });
    expect(result.isEdge).toBe(true);
    expect(result.browserName).toBe("edge");
    expect(result.browserVersion).toBe("157.0.0.0");
    // UA 里没有 Chrome/ 标记，但 Chromium 版 Edge 仍是 Blink 内核
    expect(result.isBlink).toBe(true);
    expect(result.isChromium).toBe(true);
    expect(result.kernelName).toBe("blink");
    // 没有 Chromium 基线版本时用 Edg 版本兜底
    expect(result.kernelVersion).toBe("157.0.0.0");
    expect(result.deviceBrand).toBe("Google");
  });

  it("UA-CH 的 platformVersion 覆盖被冻结的 Android 版本", () => {
    const reduced =
      "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
    expect(parseUserAgent({ userAgent: reduced }).osVersion).toBe("10");
    expect(
      parseUserAgent({
        userAgent: reduced,
        clientHints: { platform: "Android", platformVersion: "14.0.0" },
      }).osVersion,
    ).toBe("14");
    // 非 Android 平台的 platformVersion 不能拿来当 Android 版本
    expect(
      parseUserAgent({
        userAgent: reduced,
        clientHints: { platform: "Windows", platformVersion: "15.0.0" },
      }).osVersion,
    ).toBe("10");
  });

  it("HarmonyOS 的形态按 Mobile / Tablet / PC 标记区分", () => {
    const pc = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (PC; OpenHarmony 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36 ArkWeb/4.1.6.1",
    });
    expect(pc.isHarmony).toBe(true);
    expect(pc.isDesktop).toBe(true);
    expect(pc.isMobile).toBe(false);
    expect(pc.isTablet).toBe(false);
    expect(pc.isBlink).toBe(true);
    expect(pc.isChrome).toBe(false);

    const tablet = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (Tablet; OpenHarmony 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36 ArkWeb/4.1.6.1",
    });
    expect(tablet.isTablet).toBe(true);
    expect(tablet.isMobile).toBe(false);
  });

  it("UA 缺 Mobile 段时，屏幕短边把手机判回来", () => {
    // 真实见过的 Android 微信 UA：没有 Mobile 段，只看 UA 会被当成平板
    const wechatPhoneNoMobile =
      "Mozilla/5.0 (Linux; Android 12; wwdroid12 Build/SQ1D.220205.004; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/146.0.0.0 Safari/537.36 XWEB/1460249 MMWEBSDK/20240802 MicroMessenger/8.0.53.2740(0x28003538) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64";

    expect(parseUserAgent({ userAgent: wechatPhoneNoMobile }).isTablet).toBe(true);

    const phone = parseUserAgent({
      userAgent: wechatPhoneNoMobile,
      screenShortSide: 393,
    });
    expect(phone.isMobile).toBe(true);
    expect(phone.isTablet).toBe(false);
    expect(phone.isDesktop).toBe(false);

    // 平板短边 800，探查结果不改变原有判定
    const tablet = parseUserAgent({
      userAgent: ANDROID_TABLET,
      screenShortSide: 800,
    });
    expect(tablet.isTablet).toBe(true);
    expect(tablet.isMobile).toBe(false);
  });

  it("isWeChat 只看 UA 的 MicroMessenger 标记，hasWeixinBridge 不参与判定", () => {
    expect(parseUserAgent({ userAgent: ANDROID_CHROME }).isWeChat).toBe(false);
    expect(
      parseUserAgent({ userAgent: ANDROID_CHROME, hasWeixinBridge: true })
        .isWeChat,
    ).toBe(false);
  });

  it("JS 能力探查汇总触屏、standalone、屏幕短边与微信 JSBridge", () => {
    vi.stubGlobal("navigator", {
      maxTouchPoints: 5,
      standalone: false,
      userAgent: "probe",
    });
    vi.stubGlobal("window", {
      screen: { width: 390, height: 844 },
      WeixinJSBridge: {},
      matchMedia: () => ({ matches: false }),
    });

    expect(detectDeviceCapabilities()).toEqual({
      maxTouchPoints: 5,
      touch: true,
      hasIOSStandalone: true,
      screenShortSide: 390,
      hasWeixinBridge: true,
    });
  });

  it("无 window 时能力探查退化为安全默认值", () => {
    vi.stubGlobal("navigator", { maxTouchPoints: 0, userAgent: "probe" });

    expect(detectDeviceCapabilities()).toEqual({
      maxTouchPoints: 0,
      touch: false,
      hasIOSStandalone: false,
      screenShortSide: 0,
      hasWeixinBridge: false,
    });
  });

  it("老 Edge（EdgeHTML）带 Chrome/ 标记但不算 Blink", () => {
    const result = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/52.0.2743.116 Safari/537.36 Edge/15.15063",
    });
    expect(result.isEdge).toBe(true);
    expect(result.isChrome).toBe(false);
    expect(result.isDesktop).toBe(true);
    expect(result.isBlink).toBe(false);
    expect(result.isWebKit).toBe(false);
    expect(result.isGecko).toBe(false);
    expect(result.isChromium).toBe(false);
    // EdgeHTML 是独立引擎，不算 Blink
    expect(result.kernelName).toBe("edgehtml");
    expect(result.kernelVersion).toBe("15.15063");
  });

  it("kernelName / kernelVersion 统一给出内核与对应版本", () => {
    const chrome = parseUserAgent({ userAgent: DESKTOP_CHROME });
    expect(chrome.kernelName).toBe("blink");
    expect(chrome.kernelVersion).toBe("120.0.0.0");

    // 桌面 Safari：WebKit 版本取 Safari 的 Version/
    const safari = parseUserAgent({ userAgent: IPAD_DESKTOP });
    expect(safari.isSafari).toBe(true);
    expect(safari.kernelName).toBe("webkit");
    expect(safari.kernelVersion).toBe("605.1.15");

    const firefox = parseUserAgent({ userAgent: FIREFOX });
    expect(firefox.kernelName).toBe("gecko");
    expect(firefox.kernelVersion).toBe("121.0");
  });

  it("osName 覆盖各平台，识别不出时为 null", () => {
    expect(parseUserAgent({ userAgent: IPHONE_SAFARI }).osName).toBe("iOS");
    expect(parseUserAgent({ userAgent: ANDROID_CHROME }).osName).toBe("Android");
    expect(parseUserAgent({ userAgent: HARMONY }).osName).toBe("HarmonyOS");
    expect(parseUserAgent({ userAgent: DESKTOP_CHROME }).osName).toBe("Windows");
    expect(parseUserAgent({ userAgent: FIREFOX }).osName).toBe("Windows");
    expect(parseUserAgent({ userAgent: IPAD_DESKTOP }).osName).toBe("macOS");
    // iPad 桌面版 UA 有了触控信号才升级成 iPadOS
    expect(
      parseUserAgent({ userAgent: IPAD_DESKTOP, maxTouchPoints: 5 }).osName,
    ).toBe("iPadOS");

    expect(
      parseUserAgent({
        userAgent:
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      }).osName,
    ).toBe("Linux");
    expect(
      parseUserAgent({
        userAgent:
          "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      }).osName,
    ).toBe("ChromeOS");
    expect(
      parseUserAgent({
        userAgent:
          "Mozilla/5.0 (compatible; MSIE 10.0; Windows Phone 8.0; Trident/6.0; IEMobile/10.0; ARM; Touch; NOKIA; Lumia 920)",
      }).osName,
    ).toBe("Windows Phone");
    // 无 UA 时全为 null
    expect(parseUserAgent({ userAgent: "" }).osName).toBeNull();
  });

  it("osVersion 覆盖各平台的系统版本，Linux 与未知系统为 null", () => {
    expect(parseUserAgent({ userAgent: IPHONE_SAFARI }).osVersion).toBe("16.5");
    expect(parseUserAgent({ userAgent: ANDROID_CHROME }).osVersion).toBe("13");
    expect(parseUserAgent({ userAgent: HARMONY }).osVersion).toBe("5.0");

    // Windows 只有 NT 版本，Win10 / Win11 都是 10.0
    expect(parseUserAgent({ userAgent: DESKTOP_CHROME }).osVersion).toBe("10.0");
    expect(parseUserAgent({ userAgent: FIREFOX }).osVersion).toBe("10.0");

    // 桌面 Mac 取 Mac OS X 段；带上触控信号后升级为 iPadOS 才走 iOS 逻辑
    expect(parseUserAgent({ userAgent: IPAD_DESKTOP }).osVersion).toBe(
      "10.15.7",
    );
    expect(
      parseUserAgent({ userAgent: IPAD_DESKTOP, maxTouchPoints: 5 }).osVersion,
    ).toBe("17.0");

    expect(
      parseUserAgent({
        userAgent:
          "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      }).osVersion,
    ).toBe("14541.0.0");
    expect(
      parseUserAgent({
        userAgent:
          "Mozilla/5.0 (compatible; MSIE 10.0; Windows Phone 8.0; Trident/6.0; IEMobile/10.0; ARM; Touch; NOKIA; Lumia 920)",
      }).osVersion,
    ).toBe("8.0");
    expect(
      parseUserAgent({
        userAgent:
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      }).osVersion,
    ).toBeNull();
    expect(parseUserAgent({ userAgent: "" }).osVersion).toBeNull();
  });

  it("deviceBrand 覆盖常见品牌，显式品牌名与型号前缀都能识别", () => {
    const brandOf = (device: string) =>
      parseUserAgent({
        userAgent: `Mozilla/5.0 (Linux; Android 13; ${device})`,
      }).deviceBrand;

    // 型号前缀
    expect(brandOf("SM-S911B")).toBe("Samsung");
    expect(brandOf("TAS-AL00")).toBe("Huawei");
    expect(brandOf("M2012K11AC")).toBe("Xiaomi");
    expect(brandOf("V2134A")).toBe("vivo");
    expect(brandOf("PBEM00")).toBe("OPPO");
    expect(brandOf("IN2010")).toBe("OnePlus");
    expect(brandOf("RMX2001")).toBe("realme");
    expect(brandOf("Pixel 7")).toBe("Google");
    expect(brandOf("LG-H870")).toBe("LG");
    expect(brandOf("LM-G710")).toBe("LG");

    // Nexus 按代工厂映射，不能一见 Nexus 就报 Google
    expect(brandOf("Nexus 4")).toBe("LG");
    expect(brandOf("Nexus 5")).toBe("LG");
    expect(brandOf("Nexus 5X")).toBe("LG");
    expect(brandOf("Nexus 6")).toBe("Motorola");
    expect(brandOf("Nexus 6P")).toBe("Huawei");
    expect(brandOf("Nexus 7")).toBe("ASUS");
    expect(brandOf("Nexus 9")).toBe("HTC");
    expect(brandOf("Nexus 10")).toBe("Samsung");
    expect(brandOf("Nexus S")).toBe("Samsung");
    expect(brandOf("Galaxy Nexus")).toBe("Samsung");

    // 显式品牌名
    expect(brandOf("OnePlus 11")).toBe("OnePlus");
    expect(brandOf("OPPO Find X6")).toBe("OPPO");
    expect(brandOf("HONOR Magic4")).toBe("Honor");
    expect(brandOf("Redmi Note 12")).toBe("Xiaomi");

    // 识别不出 / 非移动设备
    expect(brandOf("TestDevice")).toBeNull();
    expect(parseUserAgent({ userAgent: DESKTOP_CHROME }).deviceBrand).toBeNull();
    expect(parseUserAgent({ userAgent: "" }).deviceBrand).toBeNull();
  });

  it("微信开发者工具模拟的 Nexus 5（LG）能识别品牌", () => {
    const result = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (Linux; Android 6.0; Nexus 5 Build/MRA58N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/75.0.3770.142 Mobile Safari/537.36 wechatdevtools/2.02.2608060 MicroMessenger/8.0.5 Language/zh_CN webview/1795050721439828 webdebugger proxyPort/40310 consoleLogDebugEnabled/0 winId/webdebugger envWSSPort/54953",
    });
    expect(result.deviceBrand).toBe("LG");
    expect(result.osName).toBe("Android");
    expect(result.osVersion).toBe("6.0");
    expect(result.isWeChat).toBe(true);
    expect(result.wechatVersion).toBe("8.0.5");
    expect(result.browserName).toBe("chrome");
    expect(result.kernelName).toBe("blink");
  });

  it("Android 平板不带 Mobile，判定为 tablet 而非 mobile", () => {
    const result = parseUserAgent({ userAgent: ANDROID_TABLET });
    expect(result.isAndroid).toBe(true);
    expect(result.deviceBrand).toBe("Samsung");
    expect(result.isTablet).toBe(true);
    expect(result.isMobile).toBe(false);
    expect(result.isDesktop).toBe(false);
  });

  it("isIPhone 只认 iPhone：安卓微信 / iPad / 桌面都是 false", () => {
    // 安卓微信是「手机」(isMobile) 但不是 iPhone
    const androidWeChat = parseUserAgent({ userAgent: ANDROID_WECHAT });
    expect(androidWeChat.isIOS).toBe(false);
    expect(androidWeChat.isMobile).toBe(true);
    expect(androidWeChat.isIPhone).toBe(false);

    const iphone = parseUserAgent({ userAgent: IPHONE_SAFARI });
    expect(iphone.isIPhone).toBe(true);
    expect(iphone.isIPad).toBe(false);

    // iPad（含桌面版 UA）不是 iPhone
    const ipad = parseUserAgent({ userAgent: IPAD_DESKTOP, maxTouchPoints: 5 });
    expect(ipad.isIPad).toBe(true);
    expect(ipad.isIPhone).toBe(false);

    // 桌面 Mac 更不是
    expect(parseUserAgent({ userAgent: IPAD_DESKTOP }).isIPhone).toBe(false);
  });

  it("桌面 Chrome 不是 Safari，Edge 不报 Chrome", () => {
    const chrome = parseUserAgent({ userAgent: DESKTOP_CHROME });
    expect(chrome.isChrome).toBe(true);
    expect(chrome.isSafari).toBe(false);
    expect(chrome.isDesktop).toBe(true);
    expect(chrome.isMobile).toBe(false);
    expect(chrome.isTouch).toBe(false);

    const edge = parseUserAgent({ userAgent: EDGE });
    expect(edge.isChrome).toBe(false);
    expect(edge.isEdge).toBe(true);
    expect(edge.browserName).toBe("edge");
    expect(edge.browserVersion).toBe("120.0.0.0");
    expect(edge.isFirefox).toBe(false);
  });

  it("识别 Firefox（桌面与 iOS）", () => {
    const desktop = parseUserAgent({ userAgent: FIREFOX });
    expect(desktop.isFirefox).toBe(true);
    expect(desktop.isChrome).toBe(false);
    expect(desktop.isSafari).toBe(false);
    expect(desktop.isEdge).toBe(false);
    expect(desktop.browserName).toBe("firefox");
    expect(desktop.browserVersion).toBe("121.0");

    const ios = parseUserAgent({ userAgent: IPHONE_FIREFOX });
    expect(ios.isFirefox).toBe(true);
    expect(ios.isIOS).toBe(true);
    expect(ios.isSafari).toBe(false);
    expect(ios.isEdge).toBe(false);
    expect(ios.browserName).toBe("firefox");
    expect(ios.browserVersion).toBe("120.0");
  });

  it("桌面触屏设备（maxTouchPoints > 0）isTouch 为 true", () => {
    const result = parseUserAgent({
      userAgent: DESKTOP_CHROME,
      maxTouchPoints: 10,
    });
    expect(result.isTouch).toBe(true);
    expect(result.isDesktop).toBe(true);
  });

  it("isTouch 支持 JS 能力检查结果覆盖 maxTouchPoints", () => {
    const touch = parseUserAgent({
      userAgent: DESKTOP_CHROME,
      maxTouchPoints: 0,
      touch: true,
    });
    expect(touch.isTouch).toBe(true);

    const noTouch = parseUserAgent({
      userAgent: IPHONE_SAFARI,
      maxTouchPoints: 5,
      touch: false,
    });
    expect(noTouch.isTouch).toBe(false);
  });

  it("未知 UA（curl / Node / 爬虫）不臆测形态，三者全为 false", () => {
    for (const userAgent of [
      "curl/8.0",
      "Node.js/22",
      "Go-http-client/1.1",
      "python-requests/2.31",
    ]) {
      const result = parseUserAgent({ userAgent });
      expect(result.osName).toBeNull();
      expect(result.isMobile).toBe(false);
      expect(result.isTablet).toBe(false);
      // 与空 UA 一致：平台未知时不能把“不是手机 / 平板”当成桌面
      expect(result.isDesktop).toBe(false);
    }
  });

  it("空 UA 时保留触屏，其余保持 unknown（hasWeixinBridge 不再判定 isWeChat）", () => {
    const result = parseUserAgent({
      userAgent: "",
      maxTouchPoints: 5,
      hasWeixinBridge: true,
    });

    expect(result.rawUserAgent).toBe("");
    expect(result.isTouch).toBe(true);
    expect(result.isWeChat).toBe(false);
    // 没有 UA 时不臆测平台与形态
    expect(result.isMobile).toBe(false);
    expect(result.isTablet).toBe(false);
    expect(result.isDesktop).toBe(false);
    expect(result.osName).toBeNull();
    expect(result.browserName).toBeNull();
    expect(result.kernelName).toBeNull();
  });

  it("数组 / 原始值 input 按空 UA 处理", () => {
    for (const input of [[], [IPHONE_SAFARI], 0, "iPhone", false]) {
      expect(
        parseUserAgent(input as unknown as Parameters<typeof parseUserAgent>[0]),
      ).toEqual(parseUserAgent());
    }
  });

  it("单个字段 getter 抛错只丢弃该字段，其余字段继续参与解析", () => {
    const input = {
      userAgent: ANDROID_CHROME,
      get maxTouchPoints(): number {
        throw new Error("maxTouchPoints boom");
      },
    };

    const snapshot = parseUserAgent(
      input as unknown as Parameters<typeof parseUserAgent>[0],
    );
    expect(snapshot.isAndroid).toBe(true);
    expect(snapshot.isMobile).toBe(true);
    expect(snapshot.isTouch).toBe(false);
  });

  it("hasWeixinBridge / touch 只认严格布尔", () => {
    const snapshot = parseUserAgent({
      userAgent: "",
      hasWeixinBridge: "true" as unknown as boolean,
      touch: 1 as unknown as boolean,
    });

    expect(snapshot.isWeChat).toBe(false);
    expect(snapshot.isTouch).toBe(false);
  });

  it("今日头条 MicroApp 与 QQ 容器版本标记的回退", () => {
    const toutiao = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (Linux; Android 13; PGJM10) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/88.0.4324.181 Mobile Safari/537.36 ToutiaoMicroApp/2.3.4",
    });
    expect(toutiao.isToutiao).toBe(true);
    expect(toutiao.toutiaoVersion).toBe("2.3.4");

    const qqAndroid = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (Linux; U; Android 10; zh-cn; MI 8 Build/QKQ1.190828.002) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/66.0.3359.126 Mobile Safari/537.36 V1_AND_SQ_8.4.10_1490_YYB_D",
    });
    expect(qqAndroid.isQQ).toBe(true);
    expect(qqAndroid.qqVersion).toBe("8.4.10");

    const qqIOS = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 V1_IPH_SQ_8.4.8_1_APP_A QBWebViewType/1",
    });
    expect(qqIOS.isQQ).toBe(true);
    expect(qqIOS.qqVersion).toBe("8.4.8");
  });

  it("UA-CH 平台缺失时按 Android 解析，非 Android / 非字符串平台忽略", () => {
    const withoutPlatform = parseUserAgent({
      userAgent: ANDROID_CHROME,
      clientHints: { platformVersion: "14.0.0" },
    });
    expect(withoutPlatform.osVersion).toBe("14");

    const windows = parseUserAgent({
      userAgent: ANDROID_CHROME,
      clientHints: { platform: "Windows", platformVersion: "15.0.0" },
    });
    expect(windows.osVersion).toBe("13");

    const badPlatform = parseUserAgent({
      userAgent: ANDROID_CHROME,
      clientHints: {
        platform: 123 as unknown as string,
        platformVersion: "14.0.0",
      },
    });
    expect(badPlatform.osVersion).toBe("13");
  });

  it("空 UA 时全部为 false / null", () => {
    const result = parseUserAgent({ userAgent: "" });
    expect(result).toEqual({
      rawUserAgent: "",
      isAndroid: false,
      isIOS: false,
      isHarmony: false,
      isIPad: false,
      osName: null,
      deviceBrand: null,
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
      browserName: null,
      browserVersion: null,
      osVersion: null,
    });
  });
});

describe("compareVersion 版本比较", () => {
  it("逐段数值比较，缺位按 0 处理", () => {
    expect(compareVersion("16.5", "16.4")).toBe(1);
    expect(compareVersion("16.4", "16.5")).toBe(-1);
    expect(compareVersion("13", "13.0.0")).toBe(0);
    expect(compareVersion("9.3", "10.0")).toBe(-1);
    expect(compareVersion("16_5", "16.5")).toBe(0);
  });

  it("NaN / Infinity / 非有限数字按空版本（0）处理", () => {
    expect(compareVersion(Number.NaN, "1")).toBe(-1);
    expect(compareVersion(Number.POSITIVE_INFINITY, "1")).toBe(-1);
    expect(compareVersion(Number.POSITIVE_INFINITY, 0)).toBe(0);
  });

  it("null / undefined / 空串视为 0", () => {
    expect(compareVersion(null, "1")).toBe(-1);
    expect(compareVersion(undefined, undefined)).toBe(0);
    expect(compareVersion("", "0")).toBe(0);
  });

  it("可直接传入 composable 的版本状态", () => {
    const osVersion: string | null = "16.5";
    expect(isVersionAtLeast(osVersion, "16.4")).toBe(true);
    expect(isVersionAtLeast(osVersion, "17")).toBe(false);
    expect(isVersionAtLeast(null, "1")).toBe(false);
  });
});

describe("isVersionKnown 版本已知判断", () => {
  it("能解析出数字段才算已知", () => {
    expect(isVersionKnown("13")).toBe(true);
    expect(isVersionKnown("16.5.1")).toBe(true);
    expect(isVersionKnown(0)).toBe(true);
    expect(isVersionKnown(null)).toBe(false);
    expect(isVersionKnown(undefined)).toBe(false);
    expect(isVersionKnown("")).toBe(false);
    expect(isVersionKnown("   ")).toBe(false);
    // 非数字文本不能因为 split 后非空就算已知
    expect(isVersionKnown("abc")).toBe(false);
    expect(isVersionKnown("v16")).toBe(false);
    // 只要存在可解析的段就算已知
    expect(isVersionKnown("16.x")).toBe(true);
    expect(isVersionKnown(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isVersionKnown(Number.NaN)).toBe(false);
  });

  it("配合 compareVersion 区分「低版本」与「拿不到版本」", () => {
    const unknown: string | null = null;
    // 未知会被当成 0，直接门控等于「不支持」
    expect(isVersionAtLeast(unknown, "16.4")).toBe(false);
    // 显式区分后可以决定走特性检测而不是直接关掉功能
    expect(isVersionKnown(unknown)).toBe(false);
  });
});

describe("detectTouchSupport 触屏能力探测", () => {
  it("navigator.maxTouchPoints > 0 时判定为触屏", () => {
    vi.stubGlobal("navigator", { maxTouchPoints: 5 });
    expect(detectTouchSupport()).toBe(true);
  });

  it("node 环境无 window 且无触点时为 false", () => {
    vi.stubGlobal("navigator", { maxTouchPoints: 0 });
    expect(detectTouchSupport()).toBe(false);
  });
});

describe("parseUserAgent 补充边界", () => {
  it("WebKit UA 缺少 AppleWebKit/ 标记时内核版本回退系统或 Safari 版本", () => {
    const ios = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Mobile/15E148 Safari/604.1",
    });
    expect(ios.isWebKit).toBe(true);
    expect(ios.kernelName).toBe("webkit");
    expect(ios.kernelVersion).toBe("17.0");

    const mac = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/17.0 Safari/605.1.15",
    });
    expect(mac.isWebKit).toBe(true);
    expect(mac.kernelName).toBe("webkit");
    expect(mac.kernelVersion).toBe("17.0");
  });

  it("支付宝 UA 缺少 AlipayClient/ 时从 AliApp(AP/x) 取版本", () => {
    const snapshot = parseUserAgent({
      userAgent:
        "Mozilla/5.0 (Linux; Android 11; M2012K11AC) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/86.0.4240.99 Mobile Safari/537.36 AliApp(AP/10.3.0.6000)",
    });
    expect(snapshot.isAlipay).toBe(true);
    expect(snapshot.alipayVersion).toBe("10.3.0.6000");
  });

  it("UA-CH platformVersion 无前导数字时回落到 UA 版本", () => {
    const snapshot = parseUserAgent({
      userAgent: ANDROID_CHROME,
      clientHints: { platform: "Android", platformVersion: "beta" },
    });
    expect(snapshot.osVersion).toBe("13");
  });

  it("compareVersion 非数字段按 0 处理", () => {
    expect(compareVersion("1.x", "1")).toBe(0);
    expect(compareVersion("x", "0")).toBe(0);
  });
});
