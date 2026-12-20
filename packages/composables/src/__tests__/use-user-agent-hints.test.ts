import { afterEach, describe, expect, it, vi } from "vitest";

import { createDomStub } from "./dom-stub";

/** Android 微信（Chromium 冻结版本为 "10"）与 iPhone Safari 的真实 UA */
const ANDROID_WECHAT =
  "Mozilla/5.0 (Linux; Android 10; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 XWEB/1310001 MMWEBSDK/20240802 MicroMessenger/8.0.50.2701(0x2800323D) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64";
const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useUserAgent UA-CH 补写边界", () => {
  it("非 Android 快照不读取 UA-CH，也不覆盖系统版本", async () => {
    const dom = createDomStub({ userAgent: IPHONE_SAFARI });
    const getHighEntropyValues = vi.fn(async () => ({
      platformVersion: "14.0.0",
    }));
    (globalThis.navigator as unknown as Record<string, unknown>).userAgentData =
      { platform: "Android", getHighEntropyValues };

    vi.resetModules();
    const { useUserAgent } = await import("../useUserAgent");
    try {
      const ua = useUserAgent();
      expect(ua.isIOS).toBe(true);
      expect(ua.osVersion).toBe("17.0");

      await flushMicrotasks();
      await ua.refreshUserAgent();
      expect(getHighEntropyValues).not.toHaveBeenCalled();
      expect(ua.osVersion).toBe("17.0");
    } finally {
      dom.restore();
    }
  });

  it("refreshUserAgent 返回的 Promise 在 UA-CH 补写完成后 resolve", async () => {
    const dom = createDomStub({ userAgent: ANDROID_WECHAT });
    (globalThis.navigator as unknown as Record<string, unknown>).userAgentData =
      {
        platform: "Android",
        getHighEntropyValues: async () => ({ platformVersion: "14.0.0" }),
      };

    vi.resetModules();
    const { useUserAgent } = await import("../useUserAgent");
    try {
      const ua = useUserAgent();
      expect(ua.osVersion).toBe("10");

      await ua.refreshUserAgent();
      expect(ua.osVersion).toBe("14");
      expect(ua.isAndroid).toBe(true);
    } finally {
      dom.restore();
    }
  });

  it("UA-CH 拿不到 platformVersion 时保留 UA 里的冻结版本", async () => {
    const dom = createDomStub({ userAgent: ANDROID_WECHAT });
    (globalThis.navigator as unknown as Record<string, unknown>).userAgentData =
      {
        platform: "Android",
        getHighEntropyValues: async () => ({}),
      };

    vi.resetModules();
    const { useUserAgent } = await import("../useUserAgent");
    try {
      const ua = useUserAgent();
      await ua.refreshUserAgent();
      expect(ua.osVersion).toBe("10");
    } finally {
      dom.restore();
    }
  });

  it("等待 UA-CH 期间快照被新一次刷新替换时，旧补写结果不覆盖新快照", async () => {
    const dom = createDomStub({ userAgent: ANDROID_WECHAT });
    let resolveHints!: (value: { platformVersion?: string }) => void;
    const getHighEntropyValues = vi.fn(
      () =>
        new Promise<{ platformVersion?: string }>((resolve) => {
          resolveHints = resolve;
        }),
    );
    (globalThis.navigator as unknown as Record<string, unknown>).userAgentData =
      { platform: "Android", getHighEntropyValues };

    vi.resetModules();
    const { useUserAgent } = await import("../useUserAgent");
    try {
      const ua = useUserAgent();
      expect(ua.isAndroid).toBe(true);
      expect(ua.osVersion).toBe("10");

      // 切到 iPhone UA 并刷新，新快照不再走 UA-CH 补写
      (globalThis.navigator as unknown as Record<string, unknown>).userAgent =
        IPHONE_SAFARI;
      await ua.refreshUserAgent();
      expect(ua.isIOS).toBe(true);
      expect(ua.osVersion).toBe("17.0");

      // 第一次快照的 UA-CH 此时才返回：必须丢弃，不能把 iOS 快照改成 Android 14
      resolveHints({ platformVersion: "14.0.0" });
      await flushMicrotasks();
      expect(ua.isIOS).toBe(true);
      expect(ua.isAndroid).toBe(false);
      expect(ua.osVersion).toBe("17.0");
    } finally {
      dom.restore();
    }
  });
});
