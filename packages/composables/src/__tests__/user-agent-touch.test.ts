import { afterEach, describe, expect, it, vi } from "vitest";

import {
  detectTouchSupport,
  readAndroidVersionFromClientHints,
} from "../user-agent";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("detectTouchSupport", () => {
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
        throw new Error("受限 WebView");
      },
    });
    expect(detectTouchSupport()).toBe(false);
  });
});

describe("readAndroidVersionFromClientHints", () => {
  it("getHighEntropyValues 拒绝时返回 null", async () => {
    vi.stubGlobal("navigator", {
      userAgentData: {
        platform: "Android",
        getHighEntropyValues: async () => {
          throw new Error("权限被拒绝");
        },
      },
    });

    await expect(readAndroidVersionFromClientHints()).resolves.toBeNull();
  });

  it("没有 UA-CH 能力时返回 null", async () => {
    vi.stubGlobal("navigator", {});
    await expect(readAndroidVersionFromClientHints()).resolves.toBeNull();
  });
});
