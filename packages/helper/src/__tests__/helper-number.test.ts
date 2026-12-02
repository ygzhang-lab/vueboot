import { describe, expect, it } from "vitest";
import {
  inRange,
  rangeClamp,
  toCeil,
  toFixed,
  toFloor,
  toRound,
} from "../index";

describe("rangeClamp", () => {
  it("限制在闭区间内", () => {
    expect(rangeClamp(5, 1, 10)).toBe(5);
    expect(rangeClamp(-1, 0, 1)).toBe(0);
    expect(rangeClamp(11, 0, 1)).toBe(1);
    expect(rangeClamp(1, 1, 1)).toBe(1);
    expect(Number.isNaN(rangeClamp(Number.NaN, 0, 1))).toBe(true);
  });

  it("min 大于 max 抛 RangeError", () => {
    expect(() => rangeClamp(1, 2, 1)).toThrow(RangeError);
  });
});

describe("toRound", () => {
  it("按精度四舍五入", () => {
    expect(toRound(1.2345, 2)).toBe(1.23);
    expect(toRound(1.2356, 3)).toBe(1.236);
    expect(toRound(2.5)).toBe(3);
    expect(toRound(-2.5)).toBe(-2);
    expect(toRound(1.005, 2)).toBe(1);
  });

  it("接受数字字符串", () => {
    expect(toRound("1.235", 2)).toBe(1.24);
    expect(toRound(" 2.5 ")).toBe(3);
  });

  it("非数字输入返回 0", () => {
    expect(toRound(Number.NaN, 2)).toBe(0);
    expect(toRound(Number.POSITIVE_INFINITY, 2)).toBe(0);
    expect(toRound(Number.NEGATIVE_INFINITY, 2)).toBe(0);
    expect(toRound("abc", 2)).toBe(0);
    expect(toRound("", 2)).toBe(0);
  });

  it("非法精度抛 RangeError", () => {
    expect(() => toRound(1, -1)).toThrow(RangeError);
    expect(() => toRound(1, 1.5)).toThrow(RangeError);
    expect(() => toRound(1, 101)).toThrow(RangeError);
    expect(() => toRound("abc", 2.5)).toThrow(RangeError);
  });
});

describe("toFloor", () => {
  it("按精度向下舍入", () => {
    expect(toFloor(1.239, 2)).toBe(1.23);
    expect(toFloor(-1.23, 1)).toBe(-1.3);
    expect(toFloor(2.9)).toBe(2);
    expect(toFloor("1.239", 2)).toBe(1.23);
  });

  it("非数字输入返回 0", () => {
    expect(toFloor(Number.NaN, 2)).toBe(0);
    expect(toFloor("abc", 2)).toBe(0);
  });

  it("非法精度抛 RangeError", () => {
    expect(() => toFloor(1, 101)).toThrow(RangeError);
  });
});

describe("toCeil", () => {
  it("按精度向上舍入", () => {
    expect(toCeil(1.231, 2)).toBe(1.24);
    expect(toCeil(-1.23, 1)).toBe(-1.2);
    expect(toCeil(2.1)).toBe(3);
    expect(toCeil("1.231", 2)).toBe(1.24);
  });

  it("非数字输入返回 0", () => {
    expect(toCeil(Number.NaN, 2)).toBe(0);
    expect(toCeil("abc", 2)).toBe(0);
  });

  it("非法精度抛 RangeError", () => {
    expect(() => toCeil(1, -1)).toThrow(RangeError);
  });
});

describe("inRange", () => {
  it("闭区间判断", () => {
    expect(inRange(1, 1, 3)).toBe(true);
    expect(inRange(3, 1, 3)).toBe(true);
    expect(inRange(2, 1, 3)).toBe(true);
    expect(inRange(4, 1, 3)).toBe(false);
    expect(inRange(0, 1, 3)).toBe(false);
    expect(inRange(Number.NaN, 0, 1)).toBe(false);
  });

  it("min 大于 max 抛 RangeError", () => {
    expect(() => inRange(1, 3, 1)).toThrow(RangeError);
  });
});

describe("toFixed", () => {
  it("补足小数位并四舍五入", () => {
    expect(toFixed(1.2, 2)).toBe("1.20");
    expect(toFixed(1.235, 2)).toBe("1.24");
    expect(toFixed("1.2")).toBe("1.20");
    expect(toFixed(1, 0)).toBe("1");
  });

  it("非数字输入原样转成字符串", () => {
    expect(toFixed("abc")).toBe("abc");
    expect(toFixed(Number.NaN)).toBe("NaN");
    expect(toFixed(Number.POSITIVE_INFINITY)).toBe("Infinity");
  });

  it("非法精度抛 RangeError", () => {
    expect(() => toFixed(1, 1.5)).toThrow(RangeError);
    expect(() => toFixed(1, 101)).toThrow(RangeError);
  });
});
