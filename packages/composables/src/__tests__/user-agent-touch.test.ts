import { afterEach, describe, expect, it, vi } from "vitest";

import {
  detectTouchSupport,
  readAndroidVersionFromClientHints,
} from "../user-agent";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("detectTouchSupport 触屏能力探查", () => {
  it("maxTouchPoints 大于 0 时直接判定为触屏", () => {
    vi.stubGlobal("navigator", { maxTouchPoints: 1 });
    expect(detectTouchSupport()).toBe(true);
  });

  it("无 window（SSR / node）时退化为 false", () => {
    vi.stubGlobal("navigator", { maxTouchPoints: 0 });
    expect(detectTouchSupport()).toBe(false);
  });

  it("回退到 ontouchstart 能力标记", () => {
    vi.stubGlobal("navigator", { maxTouchPoints: 0 });
    vi.stubGlobal("window", { ontouchstart: null });
    expect(detectTouchSupport()).toBe(true);
  });

  it("回退到 (pointer: coarse) 媒体查询", () => {
    vi.stubGlobal("navigator", { maxTouchPoints: 0 });
    vi.stubGlobal("window", {
      matchMedia: (query: string) => ({ matches: query === "(pointer: coarse)" }),
    });
    expect(detectTouchSupport()).toBe(true);

    vi.stubGlobal("window", {
      matchMedia: () => ({ matches: false }),
    });
    expect(detectTouchSupport()).toBe(false);
  });

  it("matchMedia 抛错时吞掉异常并返回 false", () => {
    vi.stubGlobal("navigator", { maxTouchPoints: 0 });
    vi.stubGlobal("window", {
      matchMedia: () => {
        throw new Error("restricted WebView");
      },
    });
    expect(detectTouchSupport()).toBe(false);
  });
});

describe("readAndroidVersionFromClientHints UA-CH Android 版本读取", () => {
  it("getHighEntropyValues 拒绝时返回 null", async () => {
    vi.stubGlobal("navigator", {
      userAgentData: {
        platform: "Android",
        getHighEntropyValues: async () => {
          throw new Error("permission denied");
        },
      },
    });

    await expect(readAndroidVersionFromClientHints()).resolves.toBeNull();
  });

  it("没有 UA-CH 能力时返回 null", async () => {
    vi.stubGlobal("navigator", {});
    await expect(readAndroidVersionFromClientHints()).resolves.toBeNull();
  });

  it("非 Android 平台返回 null，不把 Windows 平台版本当成 Android 版本", async () => {
    vi.stubGlobal("navigator", {
      userAgentData: {
        platform: "Windows",
        getHighEntropyValues: async () => ({ platformVersion: "15.0.0" }),
      },
    });

    await expect(readAndroidVersionFromClientHints()).resolves.toBeNull();
  });

  it("platform 缺省时仍从 platformVersion 解析 Android 主版本", async () => {
    vi.stubGlobal("navigator", {
      userAgentData: {
        getHighEntropyValues: async () => ({ platformVersion: "14.0.0" }),
      },
    });

    await expect(readAndroidVersionFromClientHints()).resolves.toBe("14");
  });

  it("platformVersion 缺失或返回值非对象时返回 null", async () => {
    vi.stubGlobal("navigator", {
      userAgentData: {
        platform: "Android",
        getHighEntropyValues: async () => ({}),
      },
    });
    await expect(readAndroidVersionFromClientHints()).resolves.toBeNull();

    vi.stubGlobal("navigator", {
      userAgentData: {
        platform: "Android",
        getHighEntropyValues: async () => null,
      },
    });
    await expect(readAndroidVersionFromClientHints()).resolves.toBeNull();
  });
});
