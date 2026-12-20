import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import {
  isChinaUSCC,
  isEmail,
  isEmpty,
  isHex,
  isHttpUrl,
  isChinaIdCard,
  isChinaMobile,
  isNumeric,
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

  it("跨 realm 的空对象 / Map / Set 为空，arguments 不为空", () => {
    expect(isEmpty(runInNewContext("({})"))).toBe(true);
    expect(isEmpty(runInNewContext("new Map()"))).toBe(true);
    expect(isEmpty(runInNewContext("new Set()"))).toBe(true);
    expect(isEmpty(runInNewContext("new Set([1])"))).toBe(false);

    function getArguments(..._args: unknown[]): IArguments {
      return arguments;
    }
    expect(isEmpty(getArguments())).toBe(false);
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
    expect(isNumeric("+1")).toBe(true);
    expect(isNumeric(".5")).toBe(true);
    expect(isNumeric("1.")).toBe(true);
    expect(isNumeric("1e3")).toBe(true);
    expect(isNumeric("1E-3")).toBe(true);
  });

  it("只接受十进制字符串，不接受十六 / 二 / 八进制前缀", () => {
    expect(isNumeric("0x10")).toBe(false);
    expect(isNumeric("0b11")).toBe(false);
    expect(isNumeric("0o7")).toBe(false);
    expect(isNumeric("1e999")).toBe(false);
    expect(isNumeric("1_000")).toBe(false);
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


describe("isHex", () => {
  it("接受裸十六进制与 0x 前缀，可带符号与空白", () => {
    expect(isHex("1A")).toBe(true);
    expect(isHex("ff")).toBe(true);
    expect(isHex("0x1A")).toBe(true);
    expect(isHex("0XFF")).toBe(true);
    expect(isHex(" 1A ")).toBe(true);
    expect(isHex("-FF")).toBe(true);
    expect(isHex("+FF")).toBe(true);
    expect(isHex("+0x1A")).toBe(true);
    expect(isHex("0x0")).toBe(true);
  });

  it("拒绝空串、非法字符、小数与颜色写法", () => {
    expect(isHex("")).toBe(false);
    expect(isHex("0x")).toBe(false);
    expect(isHex("G")).toBe(false);
    expect(isHex("1.5")).toBe(false);
    expect(isHex("#FF0000")).toBe(false);
    expect(isHex(255)).toBe(false);
    expect(isHex(null)).toBe(false);
    expect(isHex(Symbol("h"))).toBe(false);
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

  it("拒绝超过 RFC 5321 长度上限的地址", () => {
    expect(isEmail(`${"a".repeat(250)}@b.com`)).toBe(false);
    expect(isEmail(`${"a".repeat(65)}@b.com`)).toBe(false);
    expect(isEmail(`${"a".repeat(64)}@b.com`)).toBe(true);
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

  it("isEmpty 对已撤销的 Proxy 返回 false，不抛错", () => {
    const proxy = revokedProxy();
    expect(() => isEmpty(proxy)).not.toThrow();
    expect(isEmpty(proxy)).toBe(false);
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
    // 加权求和 MOD 31 余数为 0 时校验码为 "0"
    expect(isChinaUSCC("C1350100M000100Y40")).toBe(true);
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
