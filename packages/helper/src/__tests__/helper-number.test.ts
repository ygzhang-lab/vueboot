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

describe("非法入参兜底", () => {
  it("rangeClamp 对非 number 的 value 返回 NaN，不做隐式转换", () => {
    expect(Number.isNaN(rangeClamp("5" as unknown as number, 0, 10))).toBe(true);
    expect(Number.isNaN(rangeClamp(Symbol("v") as unknown as number, 0, 10))).toBe(
      true,
    );
    expect(Number.isNaN(rangeClamp({} as unknown as number, 0, 10))).toBe(true);
  });

  it("rangeClamp / inRange 对非数字边界抛 TypeError", () => {
    expect(() =>
      rangeClamp(1, Symbol("min") as unknown as number, 2),
    ).toThrow(TypeError);
    expect(() =>
      inRange(1, 0, null as unknown as number),
    ).toThrow(TypeError);
  });

  it("inRange 对非 number 的 value 返回 false", () => {
    expect(inRange("2" as unknown as number, 1, 3)).toBe(false);
    expect(inRange(Symbol("v") as unknown as number, 1, 3)).toBe(false);
    expect(inRange({} as unknown as number, 1, 3)).toBe(false);
  });

  it("toFixed 对无法转字符串的极端值返回空串", () => {
    expect(toFixed(Object.create(null) as unknown as string)).toBe("");
    expect(
      toFixed({ toString: () => {
        throw new Error("boom");
      } } as unknown as string),
    ).toBe("");
    expect(toFixed(Symbol("x") as unknown as string)).toBe("Symbol(x)");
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
