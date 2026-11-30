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

describe("useUserAgent", () => {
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
