import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { watch } from "vue";

import { createDomStub } from "./dom-stub";

const IPHONE_WECHAT =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.20(0x1800142c) NetType/WIFI Language/zh_CN";

const ANDROID_WECHAT =
  "Mozilla/5.0 (Linux; Android 10; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 XWEB/1310001 MMWEBSDK/20240802 MicroMessenger/8.0.50.2701(0x2800323D) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const dom = createDomStub({ userAgent: IPHONE_WECHAT });

let useUserAgent: typeof import("../useUserAgent").useUserAgent;

function setUserAgent(userAgent: string): void {
  (globalThis.navigator as unknown as Record<string, unknown>).userAgent =
    userAgent;
}

function windowRecord(): Record<string, unknown> {
  return globalThis.window as unknown as Record<string, unknown>;
}

beforeAll(async () => {
  // 只替换 setTimeout / clearTimeout，避免影响 Vue 调度用的微任务
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  ({ useUserAgent } = await import("../useUserAgent"));
});

beforeEach(async () => {
  delete windowRecord().WeixinJSBridge;
  delete windowRecord().__wxjs_environment;
  setUserAgent(IPHONE_WECHAT);
  // 若实现错误地等待桥接超时，这里在假定时器下会一直挂起
  await useUserAgent().refreshUserAgent();
});

afterAll(async () => {
  delete windowRecord().WeixinJSBridge;
  delete windowRecord().__wxjs_environment;
  setUserAgent(IPHONE_SAFARI);
  await useUserAgent().refreshUserAgent();
  dom.restore();
  await useUserAgent().refreshUserAgent();
  vi.useRealTimers();
});

describe("useUserAgent 微信桥接异步复核", () => {
  it("UA 含 MicroMessenger 时先为 true，3 秒超时置 false", () => {
    const ua = useUserAgent();
    expect(ua.isWeChat).toBe(true);

    const changes: boolean[] = [];
    const stop = watch(
      () => ua.isWeChat,
      (value) => {
        changes.push(value);
      },
      { flush: "sync" },
    );
    try {
      vi.advanceTimersByTime(2999);
      expect(ua.isWeChat).toBe(true);

      vi.advanceTimersByTime(1);
      expect(ua.isWeChat).toBe(false);
      expect(changes).toEqual([false]);
    } finally {
      stop();
    }
  });

  it("UA 不含 MicroMessenger 时直接 false，即使已注入桥接也不检测", async () => {
    const ua = useUserAgent();
    windowRecord().WeixinJSBridge = {};
    setUserAgent(IPHONE_SAFARI);
    await ua.refreshUserAgent();

    expect(ua.isWeChat).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("已注入 WeixinJSBridge 时保持 true 且不创建定时器", async () => {
    const ua = useUserAgent();
    windowRecord().WeixinJSBridge = {};
    await ua.refreshUserAgent();

    expect(ua.isWeChat).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(3000);
    expect(ua.isWeChat).toBe(true);
  });

  it("已存在 __wxjs_environment 时视为桥接就绪", async () => {
    const ua = useUserAgent();
    windowRecord().__wxjs_environment = "miniprogram";
    await ua.refreshUserAgent();

    expect(ua.isWeChat).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("WeixinJSBridgeReady 先到时保持 true 并清理定时器", () => {
    const ua = useUserAgent();
    expect(vi.getTimerCount()).toBe(1);

    dom.fireDocument("WeixinJSBridgeReady");
    expect(vi.getTimerCount()).toBe(0);

    vi.advanceTimersByTime(3000);
    expect(ua.isWeChat).toBe(true);
  });

  it("新的刷新会取消旧探测，旧超时不覆盖新快照", async () => {
    const ua = useUserAgent();
    expect(vi.getTimerCount()).toBe(1);

    setUserAgent(IPHONE_SAFARI);
    await ua.refreshUserAgent();
    expect(ua.isIOS).toBe(true);
    expect(ua.isWeChat).toBe(false);
    expect(vi.getTimerCount()).toBe(0);

    vi.advanceTimersByTime(3000);
    expect(ua.isIOS).toBe(true);
    expect(ua.isWeChat).toBe(false);
  });

  it("超时置 false 后若桥接就绪，focus 会重新复核", async () => {
    const ua = useUserAgent();
    vi.advanceTimersByTime(3000);
    expect(ua.isWeChat).toBe(false);

    windowRecord().WeixinJSBridge = {};
    dom.fire("focus");
    expect(ua.isWeChat).toBe(true);
  });

  it("Android 微信：UA-CH 补写后桥接超时仍能把 isWeChat 置 false 且保留 osVersion", async () => {
    const ua = useUserAgent();
    const nav = globalThis.navigator as unknown as Record<string, unknown>;
    nav.userAgentData = {
      platform: "Android",
      getHighEntropyValues: async () => ({ platformVersion: "14.0.0" }),
    };
    try {
      setUserAgent(ANDROID_WECHAT);
      await ua.refreshUserAgent();
      expect(ua.osVersion).toBe("14");
      expect(ua.isWeChat).toBe(true);

      vi.advanceTimersByTime(3000);
      expect(ua.isWeChat).toBe(false);
      expect(ua.osVersion).toBe("14");
    } finally {
      delete nav.userAgentData;
    }
  });

  it("Android 微信：桥接超时后 UA-CH 晚到仍保留 isWeChat = false", async () => {
    const ua = useUserAgent();
    const nav = globalThis.navigator as unknown as Record<string, unknown>;
    let resolveHints!: (value: { platformVersion?: string }) => void;
    nav.userAgentData = {
      platform: "Android",
      getHighEntropyValues: () =>
        new Promise<{ platformVersion?: string }>((resolve) => {
          resolveHints = resolve;
        }),
    };
    try {
      setUserAgent(ANDROID_WECHAT);
      const pending = ua.refreshUserAgent();
      expect(ua.isWeChat).toBe(true);

      vi.advanceTimersByTime(3000);
      expect(ua.isWeChat).toBe(false);

      resolveHints({ platformVersion: "14.0.0" });
      await pending;
      expect(ua.osVersion).toBe("14");
      expect(ua.isWeChat).toBe(false);
    } finally {
      delete nav.userAgentData;
      resolveHints?.({});
    }
  });
});