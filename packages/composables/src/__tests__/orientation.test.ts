import { describe, expect, it } from "vitest";
import { resolveOrientation } from "../orientation";

describe("resolveOrientation 方向判定", () => {
  it("screen.orientation 与 viewport 一致时使用 screen 来源", () => {
    expect(
      resolveOrientation({
        screenType: "landscape-primary",
        width: 844,
        height: 390,
      }),
    ).toEqual({ value: "landscape", source: "screen" });
  });

  it("screen.orientation 与实际 viewport 冲突时以 viewport 为准", () => {
    // headless Chrome / 部分 iOS WebView：竖屏尺寸但 screen.orientation 仍是横屏
    expect(
      resolveOrientation({
        screenType: "landscape-primary",
        width: 390,
        height: 844,
      }),
    ).toEqual({ value: "portrait", source: "viewport" });
  });

  it("window.orientation 与 viewport 一致时使用 window.orientation 来源", () => {
    expect(
      resolveOrientation({
        legacyWindowOrientation: 90,
        width: 844,
        height: 390,
      }),
    ).toEqual({ value: "landscape", source: "window.orientation" });
  });

  it("screen 与 window.orientation 冲突时选择与 viewport 一致的一方", () => {
    expect(
      resolveOrientation({
        screenType: "landscape-primary",
        legacyWindowOrientation: 0,
        width: 390,
        height: 844,
      }),
    ).toEqual({ value: "portrait", source: "window.orientation" });
  });

  it("iOS 微信两个 orientation 都为 undefined 时回退 viewport（竖屏）", () => {
    expect(
      resolveOrientation({
        screenType: undefined,
        legacyWindowOrientation: undefined,
        width: 390,
        height: 844,
      }),
    ).toEqual({ value: "portrait", source: "viewport" });
  });

  it("iOS 微信两个 orientation 都为 undefined 时回退 viewport（横屏）", () => {
    expect(
      resolveOrientation({
        screenType: undefined,
        legacyWindowOrientation: undefined,
        width: 844,
        height: 390,
      }),
    ).toEqual({ value: "landscape", source: "viewport" });
  });

  it("viewport 不可用时回退到 screen.orientation", () => {
    expect(
      resolveOrientation({
        screenType: "portrait-primary",
        width: 0,
        height: 0,
      }),
    ).toEqual({ value: "portrait", source: "screen" });
  });

  it("非法 orientation 值不会破坏 viewport 兜底", () => {
    expect(
      resolveOrientation({
        screenType: "natural",
        legacyWindowOrientation: Number.NaN,
        width: 844,
        height: 390,
      }),
    ).toEqual({ value: "landscape", source: "viewport" });
  });
});

describe("resolveOrientation 边界", () => {
  it("数组 / 原始值 / 空对象输入按全部读数不可用处理", () => {
    for (const input of [[], [390, 844], 0, "portrait", false]) {
      expect(
        resolveOrientation(input as unknown as Parameters<typeof resolveOrientation>[0]),
      ).toEqual({ value: "portrait", source: "fallback" });
    }
    expect(resolveOrientation({})).toEqual({
      value: "portrait",
      source: "fallback",
    });
  });

  it("单个字段 getter 抛错只丢弃该字段，其余读数继续参与判定", () => {
    const input = {
      screenType: "landscape-primary",
      width: 390,
      get height(): number {
        throw new Error("height boom");
      },
    };

    // height 不可用 → viewport 不可用 → 回退 screen.orientation；不能因单个 getter 丢光全部读数
    expect(
      resolveOrientation(input as Parameters<typeof resolveOrientation>[0]),
    ).toEqual({ value: "landscape", source: "screen" });
  });

  it("legacy 180/-90/-270 的角度判定", () => {
    expect(
      resolveOrientation({
        legacyWindowOrientation: 180,
        width: 0,
        height: 0,
      }),
    ).toEqual({ value: "portrait", source: "window.orientation" });
    expect(
      resolveOrientation({
        legacyWindowOrientation: -90,
        width: 0,
        height: 0,
      }),
    ).toEqual({ value: "landscape", source: "window.orientation" });
    expect(
      resolveOrientation({
        legacyWindowOrientation: -270,
        width: 0,
        height: 0,
      }),
    ).toEqual({ value: "landscape", source: "window.orientation" });
  });

  it("正方形 viewport 按竖屏处理", () => {
    expect(
      resolveOrientation({ width: 500, height: 500 }),
    ).toEqual({ value: "portrait", source: "viewport" });
  });

  it("负尺寸视为 viewport 不可用", () => {
    expect(
      resolveOrientation({
        screenType: "landscape-primary",
        width: -1,
        height: 800,
      }),
    ).toEqual({ value: "landscape", source: "screen" });
    // 没有任何可用读数时是兜底猜测，不能冒充 viewport 真实读数
    expect(
      resolveOrientation({ width: -1, height: -1 }),
    ).toEqual({ value: "portrait", source: "fallback" });
  });

  it("screen 与 window.orientation 同时命中且一致时优先 screen 来源", () => {
    expect(
      resolveOrientation({
        screenType: "landscape-primary",
        legacyWindowOrientation: 90,
        width: 844,
        height: 390,
      }),
    ).toEqual({ value: "landscape", source: "screen" });
  });
});
