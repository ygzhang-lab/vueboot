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

  it("valueOf 访问或调用抛错时按普通对象返回 true", () => {
    const getterThrows = Object.defineProperty({}, "valueOf", {
      get() {
        throw new Error("getter boom");
      },
    });
    const callThrows = {
      valueOf() {
        throw new Error("call boom");
      },
    };
    expect(() => toBool(getterThrows)).not.toThrow();
    expect(toBool(getterThrows)).toBe(true);
    expect(() => toBool(callThrows)).not.toThrow();
    expect(toBool(callThrows)).toBe(true);
  });

  it("自定义列表忽略大小写与首尾空白", () => {
    expect(toBool("NO", undefined, ["NO"])).toBe(false);
    expect(toBool(" yes ", [" YES "])).toBe(true);
    expect(toBool("1", [" 1 "], ["1"])).toBe(false); // falseStrings 优先
  });

  it("有 valueOf 的对象按其返回值转换（含 Date）", () => {
    expect(toBool(new Date(0))).toBe(false);
    expect(toBool(new Date(1))).toBe(true);
  });

  it("trueStrings / falseStrings 非数组时回退默认列表", () => {
    expect(toBool("no", null as unknown as string[])).toBe(false);
    expect(toBool("yes", undefined, null as unknown as string[])).toBe(true);
    expect(toBool("0", Symbol("list") as unknown as string[])).toBe(false);
  });

  it("列表为已撤销 Proxy 或读取抛错的数组代理时按未命中回退", () => {
    const revoked = Proxy.revocable(["no"], {});
    revoked.revoke();
    expect(
      toBool("no", undefined, revoked.proxy as unknown as string[]),
    ).toBe(false);
    expect(
      toBool("yes", revoked.proxy as unknown as string[]),
    ).toBe(true);

    const throwingList = new Proxy(["yes"], {
      get(target, key, receiver) {
        if (key === "some") throw new Error("some boom");
        return Reflect.get(target, key, receiver);
      },
    });
    expect(toBool("ok", throwingList as unknown as string[])).toBe(true);
  });

  it("value 为已撤销 Proxy 时按普通对象返回 true，不抛错", () => {
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    expect(() => toBool(revoked.proxy)).not.toThrow();
    expect(toBool(revoked.proxy)).toBe(true);
  });

  it("valueOf 返回原始值时继续递归转换", () => {
    expect(toBool({ valueOf: () => 0 })).toBe(false);
    expect(toBool({ valueOf: () => "false" })).toBe(false);
    expect(toBool({ valueOf: () => "yes" })).toBe(true);
    // null / undefined 是原始值，按 toBool 自身规则返回 false
    expect(toBool({ valueOf: () => null })).toBe(false);
    expect(toBool({ valueOf: () => undefined })).toBe(false);
    // 返回对象（或自身）时不递归，按普通对象处理
    const self = { valueOf: () => self };
    expect(toBool(self)).toBe(true);
  });
});
