import { describe, expect, it } from "vitest";
import {
  isChinaUSCC,
  isEmail,
  isEmpty,
  isHttpUrl,
  isChinaIdCard,
  isChinaMobile,
  isNumeric,
  isPlainObject,
} from "../index";

describe("isEmpty", () => {
  it("null / undefined / 空容器为空", () => {
    expect(isEmpty(null)).toBe(true);
    expect(isEmpty(undefined)).toBe(true);
    expect(isEmpty("")).toBe(true);
    expect(isEmpty([])).toBe(true);
    expect(isEmpty({})).toBe(true);
    expect(isEmpty(new Map())).toBe(true);
    expect(isEmpty(new Set())).toBe(true);
    expect(isEmpty(Object.create(null))).toBe(true);
  });

  it("有值或非容器值不为空", () => {
    expect(isEmpty(" ")).toBe(false);
    expect(isEmpty([0])).toBe(false);
    expect(isEmpty({ a: 1 })).toBe(false);
    expect(isEmpty({ a: undefined })).toBe(false);
    expect(isEmpty(new Map([["a", 1]]))).toBe(false);
    expect(isEmpty(new Set([0]))).toBe(false);
    expect(isEmpty(0)).toBe(false);
    expect(isEmpty(false)).toBe(false);
    expect(isEmpty(Number.NaN)).toBe(false);
    expect(isEmpty(new Date())).toBe(false);
    expect(isEmpty(() => undefined)).toBe(false);
  });
});

describe("isNumeric", () => {
  it("接受有限数字与数字字符串", () => {
    expect(isNumeric(0)).toBe(true);
    expect(isNumeric(-1.5)).toBe(true);
    expect(isNumeric("12")).toBe(true);
    expect(isNumeric(" 3.14 ")).toBe(true);
    expect(isNumeric("-0")).toBe(true);
  });

  it("拒绝非数字类型与不可解析的值", () => {
    expect(isNumeric(Number.NaN)).toBe(false);
    expect(isNumeric(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isNumeric("")).toBe(false);
    expect(isNumeric("   ")).toBe(false);
    expect(isNumeric("abc")).toBe(false);
    expect(isNumeric("NaN")).toBe(false);
    expect(isNumeric("Infinity")).toBe(false);
    expect(isNumeric(true)).toBe(false);
    expect(isNumeric(null)).toBe(false);
    expect(isNumeric(undefined)).toBe(false);
    expect(isNumeric([])).toBe(false);
    expect(isNumeric({})).toBe(false);
    expect(isNumeric(1n)).toBe(false);
  });
});

describe("isPlainObject", () => {
  class Point {
    constructor(public x: number) {}
  }

  it("接受普通对象与无原型对象", () => {
    expect(isPlainObject({})).toBe(true);
    expect(isPlainObject({ a: 1 })).toBe(true);
    expect(isPlainObject(Object.create(null))).toBe(true);
  });

  it("拒绝数组、类实例与其它对象", () => {
    expect(isPlainObject(null)).toBe(false);
    expect(isPlainObject([])).toBe(false);
    expect(isPlainObject(new Point(1))).toBe(false);
    expect(isPlainObject(new Date())).toBe(false);
    expect(isPlainObject(/a/)).toBe(false);
    expect(isPlainObject(new Map())).toBe(false);
    expect(isPlainObject(() => undefined)).toBe(false);
    expect(isPlainObject("a")).toBe(false);
  });
});

describe("isEmail", () => {
  it("接受常见邮箱格式", () => {
    expect(isEmail("a@b.co")).toBe(true);
    expect(isEmail("user.name@example.com")).toBe(true);
    expect(isEmail("user-name@example.com")).toBe(true);
    expect(isEmail("a_b@b.co")).toBe(true);
    expect(isEmail("a@b.c-d.com")).toBe(true);
  });

  it("拒绝非法输入", () => {
    expect(isEmail("a@b")).toBe(false);
    expect(isEmail("a b@c.com")).toBe(false);
    expect(isEmail(" a@b.com")).toBe(false);
    expect(isEmail("@b.com")).toBe(false);
    expect(isEmail("a@b.com ")).toBe(false);
    expect(isEmail("a@b..com")).toBe(false);
    expect(isEmail("a@-b.com")).toBe(false);
    expect(isEmail("user.name+tag@example.com")).toBe(false);
    expect(isEmail(123)).toBe(false);
    expect(isEmail(null)).toBe(false);
  });
});

describe("isHttpUrl", () => {
  it("只接受 http / https 绝对地址", () => {
    expect(isHttpUrl("https://example.com/path?x=1")).toBe(true);
    expect(isHttpUrl("http://localhost:3000")).toBe(true);
  });

  it("拒绝相对路径、缺协议与其它协议", () => {
    expect(isHttpUrl("/relative")).toBe(false);
    expect(isHttpUrl("example.com")).toBe(false);
    expect(isHttpUrl("ftp://example.com")).toBe(false);
    expect(isHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isHttpUrl(1)).toBe(false);
  });
});

describe("isChinaMobile", () => {
  it("接受 11 位大陆手机号", () => {
    expect(isChinaMobile("13812345678")).toBe(true);
    expect(isChinaMobile("19912345678")).toBe(true);
  });

  it("拒绝非法输入", () => {
    expect(isChinaMobile("12812345678")).toBe(false);
    expect(isChinaMobile("1381234567")).toBe(false);
    expect(isChinaMobile("138123456789")).toBe(false);
    expect(isChinaMobile("138 1234 5678")).toBe(false);
    expect(isChinaMobile(13812345678)).toBe(false);
  });
});

describe("isChinaIdCard", () => {
  it("接受校验码与出生日期正确的 18 位号码", () => {
    expect(isChinaIdCard("11010519491231002X")).toBe(true);
    expect(isChinaIdCard("11010519491231002x")).toBe(true);
  });

  it("拒绝校验码、长度或出生日期非法的号码", () => {
    expect(isChinaIdCard("110105194912310021")).toBe(false);
    expect(isChinaIdCard("1101051949123100X")).toBe(false);
    expect(isChinaIdCard("11010519491331002X")).toBe(false);
    expect(isChinaIdCard("11010519490230002X")).toBe(false);
    expect(isChinaIdCard("11010529991231002X")).toBe(false);
    expect(isChinaIdCard("11010519491231002X ")).toBe(false);
    expect(isChinaIdCard(Number("11010519491231002"))).toBe(false);
    expect(isChinaIdCard(null)).toBe(false);
  });
});

describe("极端对象入参", () => {
  function revokedProxy(): object {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    return proxy;
  }

  it("isEmpty / isPlainObject 对已撤销的 Proxy 返回 false，不抛错", () => {
    const proxy = revokedProxy();
    expect(() => isEmpty(proxy)).not.toThrow();
    expect(isEmpty(proxy)).toBe(false);
    expect(() => isPlainObject(proxy)).not.toThrow();
    expect(isPlainObject(proxy)).toBe(false);
  });

  it("其余判断函数对 Symbol 等 unknown 入参只返回 false", () => {
    expect(isNumeric(Symbol("n"))).toBe(false);
    expect(isEmail(Symbol("e"))).toBe(false);
    expect(isHttpUrl(Symbol("u"))).toBe(false);
    expect(isChinaMobile(Symbol("m"))).toBe(false);
    expect(isChinaIdCard(Symbol("i"))).toBe(false);
    expect(isChinaUSCC(Symbol("c"))).toBe(false);
  });
});

describe("isChinaUSCC", () => {
  it("接受校验码正确的 18 位统一社会信用代码", () => {
    expect(isChinaUSCC("91350100M000100Y43")).toBe(true);
    expect(isChinaUSCC("9144030071526726XG")).toBe(true);
  });

  it("拒绝校验码、字符集或长度非法的代码", () => {
    expect(isChinaUSCC("91350100M000100Y44")).toBe(false);
    expect(isChinaUSCC("91350100M000100I43")).toBe(false);
    expect(isChinaUSCC("91350100M000100O43")).toBe(false);
    expect(isChinaUSCC("91350100M000100Y4")).toBe(false);
    expect(isChinaUSCC("91350100m000100y43")).toBe(false);
    expect(isChinaUSCC(91350100)).toBe(false);
    expect(isChinaUSCC(null)).toBe(false);
  });
});
