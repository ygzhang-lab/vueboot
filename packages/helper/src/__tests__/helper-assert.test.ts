import { describe, expect, it } from "vitest";
import {
  assertArray,
  assertNumber,
  assertPrecision,
  assertRangeNumber,
  assertString,
} from "../index";

describe("assertString", () => {
  it("字符串通过，非字符串抛 TypeError", () => {
    expect(() => assertString("a")).not.toThrow();
    expect(() => assertString(1)).toThrow(TypeError);
    expect(() => assertString(null)).toThrow(TypeError);
  });

  it("消息包含函数名与参数名", () => {
    expect(() => assertString(1, "fn", "value")).toThrow(
      "[helper]fn: value:  必须是字符串类型",
    );
  });
});

describe("assertNumber", () => {
  it("number 通过（含 NaN / Infinity），其它类型抛 TypeError", () => {
    expect(() => assertNumber(1)).not.toThrow();
    expect(() => assertNumber(Number.NaN)).not.toThrow();
    expect(() => assertNumber(Number.POSITIVE_INFINITY)).not.toThrow();
    expect(() => assertNumber("1")).toThrow(TypeError);
  });
});

describe("assertRangeNumber", () => {
  it("合法区间通过，min > max 或 NaN 抛 RangeError", () => {
    expect(() => assertRangeNumber(1, 2)).not.toThrow();
    expect(() => assertRangeNumber(1, 1)).not.toThrow();
    expect(() => assertRangeNumber(2, 1)).toThrow(RangeError);
    expect(() => assertRangeNumber(Number.NaN, 1)).toThrow(RangeError);
  });
});

describe("assertPrecision", () => {
  it("0 到 100 的整数通过，否则抛 RangeError", () => {
    expect(() => assertPrecision(0)).not.toThrow();
    expect(() => assertPrecision(100)).not.toThrow();
    expect(() => assertPrecision(-1)).toThrow(RangeError);
    expect(() => assertPrecision(1.5)).toThrow(RangeError);
    expect(() => assertPrecision(101)).toThrow(RangeError);
    expect(() => assertPrecision(Number.NaN)).toThrow(RangeError);
  });
});

describe("assertArray", () => {
  it("数组通过，其它值抛 TypeError", () => {
    expect(() => assertArray([])).not.toThrow();
    expect(() => assertArray([1])).not.toThrow();
    expect(() => assertArray(null)).toThrow(TypeError);
    expect(() => assertArray({})).toThrow(TypeError);
  });
});

describe("入参兜底", () => {
  it("assertRangeNumber 对非数字边界抛 TypeError", () => {
    expect(() =>
      assertRangeNumber(Symbol("min") as unknown as number, 1),
    ).toThrow(TypeError);
    expect(() =>
      assertRangeNumber(1, null as unknown as number),
    ).toThrow(TypeError);
    expect(() =>
      assertRangeNumber("1" as unknown as number, 2),
    ).toThrow(TypeError);
    expect(() =>
      assertRangeNumber(Symbol("min") as unknown as number, 1),
    ).toThrow("[helper] min 与 max 必须是数字");
  });

  it("断言函数接受 Symbol 作为调用位置信息时仍保持 TypeError 与 [helper] 前缀", () => {
    for (const run of [
      () => assertString(1, Symbol("fn") as unknown as string),
      () => assertNumber("1", Symbol("fn") as unknown as string),
      () => assertArray(null, Symbol("fn") as unknown as string),
    ]) {
      expect(run).toThrow(TypeError);
      expect(run).toThrow(/^\[helper\]/);
    }
  });
});
