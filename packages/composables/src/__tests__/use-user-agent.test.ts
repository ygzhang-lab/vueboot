import { describe, expect, it, vi } from "vitest";
import { isReactive, isReadonly, isRef, watch, watchEffect } from "vue";

import { useUserAgent } from "../useUserAgent";

const IPHONE_WECHAT =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.20(0x1800142c) NetType/WIFI Language/zh_CN";

const ANDROID_WECHAT_REDUCED =
  "Mozilla/5.0 (Linux; Android 10; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 XWEB/1310001 MMWEBSDK/20240802 MicroMessenger/8.0.50.2701(0x2800323D) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64";

const QQ_IOS =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 QQ/8.4.8.500 V1_IPH_SQ_8.4.8_1_APP_A Pixel/1125 Core/WKWebView Device/Apple(iPhone) NetType/WIFI QBWebViewType/1";

/**
 * `readUserAgentSnapshot` 要求真正的浏览器环境（window + document），
 * 只 stub navigator 会被当成 Node SSR 并返回空快照。
 */
function stubBrowserGlobals(navigatorValue: Record<string, unknown>): void {
  vi.stubGlobal("navigator", navigatorValue);
  vi.stubGlobal("window", { screen: { width: 0, height: 0 } });
  vi.stubGlobal("document", {});
}

describe("useUserAgent UA 状态与响应式", () => {
  it("多处调用拿到同一份单例", () => {
    expect(useUserAgent()).toBe(useUserAgent());
  });

  it("返回只读 reactive 对象，属性已解包成普通值", () => {
    const userAgent = useUserAgent();

    expect(isReactive(userAgent)).toBe(true);
    expect(isReadonly(userAgent)).toBe(true);
    // 属性是值不是 ref：模板里写 userAgent.isWeChat 即可，不能再写 .value
    expect(isRef(userAgent.isWeChat)).toBe(false);
    expect(typeof userAgent.isWeChat).toBe("boolean");
    expect(typeof userAgent.userAgent).toBe("string");
    expect(isRef(userAgent.osVersion)).toBe(false);
    expect(userAgent.osVersion).toBeNull();
    expect(isRef(userAgent.browserName)).toBe(false);
    expect(userAgent.browserName).toBeNull();
    expect(userAgent.browserVersion).toBeNull();
    expect(isRef(userAgent.deviceBrand)).toBe(false);
    expect(userAgent.deviceBrand).toBeNull();
    expect(userAgent.isQQ).toBe(false);
    expect(userAgent.qqVersion).toBeNull();
    expect(isRef(userAgent.isChromium)).toBe(false);
    expect(userAgent.isChromium).toBe(false);
    expect(isRef(userAgent.kernelName)).toBe(false);
    expect(userAgent.kernelName).toBeNull();
    expect(typeof userAgent.refreshUserAgent).toBe("function");
    expect(typeof userAgent.compareVersion).toBe("function");
  });

  it("refreshUserAgent 后属性随快照更新", async () => {
    const userAgent = useUserAgent();

    try {
      stubBrowserGlobals({
        userAgent: IPHONE_WECHAT,
        maxTouchPoints: 5,
      });
      await userAgent.refreshUserAgent();
      expect(userAgent.isWeChat).toBe(true);
      expect(userAgent.isIOS).toBe(true);
      expect(userAgent.isIPhone).toBe(true);
      expect(userAgent.isMobile).toBe(true);
      expect(userAgent.osName).toBe("iOS");
      expect(userAgent.osVersion).toBe("16.5");
      // 容器版本与内核同样走响应式状态
      expect(userAgent.browserName).toBe("safari");
      expect(userAgent.browserVersion).toBe("16.5");
      expect(userAgent.wechatVersion).toBe("8.0.20");
      expect(userAgent.kernelName).toBe("webkit");
      expect(userAgent.kernelVersion).toBe("605.1.15");
    } finally {
      vi.unstubAllGlobals();
      await userAgent.refreshUserAgent();
    }
    expect(userAgent.isWeChat).toBe(false);
  });

  it("refreshUserAgent 会用 UA-CH 补写被冻结的 Android 版本", async () => {
    const userAgent = useUserAgent();

    try {
      stubBrowserGlobals({
        userAgent: ANDROID_WECHAT_REDUCED,
        maxTouchPoints: 5,
        userAgentData: {
          platform: "Android",
          getHighEntropyValues: async () => ({ platformVersion: "14.0.0" }),
        },
      });
      await userAgent.refreshUserAgent();

      expect(userAgent.isAndroid).toBe(true);
      expect(userAgent.isChromium).toBe(true);
      // UA 里是冻结的 "10"，真实版本来自 UA-CH
      expect(userAgent.osVersion).toBe("14");
      expect(userAgent.browserName).toBe("xweb");
      expect(userAgent.browserVersion).toBe("1310001");
      expect(userAgent.isWeChat).toBe(true);
      expect(userAgent.isIPhone).toBe(false);
      expect(userAgent.osName).toBe("Android");
      expect(userAgent.kernelName).toBe("blink");
      expect(userAgent.kernelVersion).toBe("131.0.0.0");
    } finally {
      vi.unstubAllGlobals();
      await userAgent.refreshUserAgent();
    }
  });

  it("QQ App 的 isQQ / qqVersion / deviceBrand 走响应式状态", async () => {
    const userAgent = useUserAgent();

    try {
      stubBrowserGlobals({ userAgent: QQ_IOS, maxTouchPoints: 5 });
      await userAgent.refreshUserAgent();

      expect(userAgent.isQQ).toBe(true);
      expect(userAgent.qqVersion).toBe("8.4.8.500");
      expect(userAgent.browserName).toBe("safari");
      expect(userAgent.browserVersion).toBe("14.0");
      expect(userAgent.deviceBrand).toBe("Apple");
      expect(userAgent.isWeChat).toBe(false);
    } finally {
      vi.unstubAllGlobals();
      await userAgent.refreshUserAgent();
    }
    expect(userAgent.isQQ).toBe(false);
  });

  it("真实 UA 下各平台 / 品牌 / 内核的响应式属性", async () => {
    const userAgent = useUserAgent();

    const cases: ReadonlyArray<{
      label: string;
      ua: string;
      expected: Record<string, unknown>;
    }> = [
      {
        label: "iOS Chrome：品牌为 Chrome，内核仍是 WebKit",
        ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/122.0.6261.89 Mobile/15E148 Safari/604.1",
        expected: {
          isChrome: true,
          isSafari: false,
          isWebKit: true,
          isBlink: false,
          isGecko: false,
          isChromium: false,
          isDesktop: false,
          isTablet: false,
          isTouch: true,
          browserName: "chrome",
        },
      },
      {
        label: "Android Edge：EdgA 不算 Chrome",
        ua: "Mozilla/5.0 (Linux; Android 12; SM-A525F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/104.0.0.0 Mobile Safari/537.36 EdgA/104.0.1293.66",
        expected: {
          isEdge: true,
          isChrome: false,
          isBlink: true,
          isChromium: true,
          isWebKit: false,
          isDesktop: false,
          browserName: "edge",
        },
      },
      {
        label: "HarmonyOS：命中后不再算 Android",
        ua: "Mozilla/5.0 (Linux; Android 10; HarmonyOS 2.0; ELS-AN00) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/99.0.4844.88 Mobile Safari/537.36",
        expected: {
          isHarmony: true,
          isAndroid: false,
          isIOS: false,
          isIPad: false,
          isIPhone: false,
          isMobile: true,
          isTablet: false,
          isDesktop: false,
          deviceBrand: "Huawei",
        },
      },
      {
        label: "iPadOS 桌面版 UA：靠 maxTouchPoints 识别为平板",
        ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.0 Safari/605.1.15",
        expected: {
          isIOS: true,
          isIPad: true,
          isIPhone: false,
          isTablet: true,
          isMobile: false,
          isDesktop: false,
          isWebKit: true,
        },
      },
      {
        label: "Android 支付宝：容器版本与 Blink 内核",
        ua: "Mozilla/5.0 (Linux; Android 11; M2012K11AC Build/RKQ1.200826.002; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/86.0.4240.99 Mobile Safari/537.36 AlipayClient/10.2.36.6000",
        expected: {
          isAlipay: true,
          alipayVersion: "10.2.36.6000",
          isChrome: false,
          isBlink: true,
        },
      },
      {
        label: "Android 今日头条：TTWebView 内核",
        ua: "Mozilla/5.0 (Linux; Android 13; PGJM10 Build/TP1A.220905.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/88.0.4324.181 Mobile Safari/537.36 JsSdk/2 NewsArticle/1.8.1 GoldBrowser/1.8.1 NetType/5g TTWebView/0881130046417",
        expected: {
          isToutiao: true,
          toutiaoVersion: "1.8.1",
          isBlink: true,
        },
      },
      {
        label: "iOS 百度 App：WKWebView 内核",
        ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 SP-engine/2.74.0 main%2F1.0 matrixstyle/0 info baiduboxapp/6.12.1.10 (Baidu; P2 17.0.3) NABar/1.0",
        expected: {
          isBaidu: true,
          baiduVersion: "6.12.1.10",
          isWebKit: true,
          isBlink: false,
        },
      },
      {
        label: "Android Firefox：Gecko 内核",
        ua: "Mozilla/5.0 (Android 10; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0",
        expected: {
          isFirefox: true,
          isGecko: true,
          isBlink: false,
          isWebKit: false,
          isDesktop: false,
          isMobile: true,
        },
      },
    ];

    try {
      for (const { label, ua, expected } of cases) {
        stubBrowserGlobals({ userAgent: ua, maxTouchPoints: 5 });
        await userAgent.refreshUserAgent();

        for (const [key, value] of Object.entries(expected)) {
          expect(
            userAgent[key as keyof typeof userAgent],
            `${label} → ${key}`,
          ).toBe(value);
        }
      }
    } finally {
      vi.unstubAllGlobals();
      await userAgent.refreshUserAgent();
    }
  });

  it("属性仍是响应式的：effect / watch 会跟着重新求值", async () => {
    const userAgent = useUserAgent();
    const effectValues: boolean[] = [];
    const watched: Array<boolean> = [];

    const stopEffect = watchEffect(
      () => {
        effectValues.push(userAgent.isWeChat);
      },
      { flush: "sync" },
    );
    const stopWatch = watch(
      () => userAgent.isWeChat,
      (value) => {
        watched.push(value);
      },
      { flush: "sync" },
    );

    expect(effectValues).toEqual([false]);

    try {
      stubBrowserGlobals({
        userAgent: IPHONE_WECHAT,
        maxTouchPoints: 5,
      });
      await userAgent.refreshUserAgent();

      // 读取解包后的属性同样能收集依赖：effect 重跑、watch 收到新值
      expect(effectValues).toEqual([false, true]);
      expect(watched).toEqual([true]);
    } finally {
      stopEffect();
      stopWatch();
      vi.unstubAllGlobals();
      await userAgent.refreshUserAgent();
    }
    expect(userAgent.isWeChat).toBe(false);
  });
});
