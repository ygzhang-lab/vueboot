import { describe, expect, it } from "vitest";
import { toBool } from "../index";

describe("toBool", () => {
  it("布尔值原样返回", () => {
    expect(toBool(true)).toBe(true);
    expect(toBool(false)).toBe(false);
  });

  it("falsy 原始值返回 false，非零数字返回 true", () => {
    expect(toBool(null)).toBe(false);
    expect(toBool(undefined)).toBe(false);
    expect(toBool("")).toBe(false);
    expect(toBool(0)).toBe(false);
    expect(toBool(-0)).toBe(false);
    expect(toBool(Number.NaN)).toBe(false);
    expect(toBool(0n)).toBe(false);

    expect(toBool(1)).toBe(true);
    expect(toBool(-1)).toBe(true);
  });

  it("识别默认的 true / false 字符串（不区分大小写并 trim）", () => {
    for (const value of ["true", "TRUE", "1", "t", "on", "yes", "y", " yes "]) {
      expect(toBool(value)).toBe(true);
    }
    for (const value of ["false", "FALSE", "0", "f", "off", "no", "n", " no "]) {
      expect(toBool(value)).toBe(false);
    }
  });

  it("未命中配置的字符串统一返回 true", () => {
    expect(toBool("enabled")).toBe(true);
    expect(toBool(" ")).toBe(true);
  });

  it("falseStrings 优先于 trueStrings，并支持自定义列表", () => {
    expect(toBool("2", ["2"])).toBe(true);
    expect(toBool("1", ["1"], ["1"])).toBe(false);
    expect(toBool("ok", ["ok"], ["ok"])).toBe(false);
  });

  it("包装对象取 valueOf 后递归转换", () => {
    expect(toBool(new Boolean(false))).toBe(false);
    expect(toBool(new String("false"))).toBe(false);
    expect(toBool(new String("yes"))).toBe(true);
    expect(toBool(new Number(0))).toBe(false);
  });

  it("普通对象、数组、函数与 Symbol 返回 true", () => {
    expect(toBool({})).toBe(true);
    expect(toBool([])).toBe(true);
    expect(toBool(() => undefined)).toBe(true);
    expect(toBool(Symbol("x"))).toBe(true);
  });

  it("无原型对象不会因为没有 valueOf 而抛错", () => {
    expect(toBool(Object.create(null))).toBe(true);
  });
});
