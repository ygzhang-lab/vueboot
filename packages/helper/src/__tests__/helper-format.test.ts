import { describe, expect, it } from "vitest";
import {
  formatBytes,
  formatKW,
  formatMoney,
  formatMoneyUpper,
} from "../index";

describe("formatMoney", () => {
  it("千分位分组并固定两位小数", () => {
    expect(formatMoney(1234567.89)).toBe("￥1,234,567.89元");
    expect(formatMoney(1000)).toBe("￥1,000.00元");
    expect(formatMoney(" 1234.5 ")).toBe("￥1,234.50元");
    expect(formatMoney(1234.566)).toBe("￥1,234.57元");
  });

  it("支持自定义前后缀与负数", () => {
    expect(formatMoney(1000, "$", " USD")).toBe("$1,000.00 USD");
    expect(formatMoney(-1234.5, "", "")).toBe("-1,234.50");
  });

  it("非数字按 0 处理", () => {
    expect(formatMoney(0)).toBe("￥0.00元");
    expect(formatMoney("abc")).toBe("￥0.00元");
    expect(formatMoney(Number.NaN)).toBe("￥0.00元");
  });

  it("舍入到 0 的负数不带负号", () => {
    expect(formatMoney(-0.004)).toBe("￥0.00元");
    expect(formatMoney(-0.001, "", "")).toBe("0.00");
    expect(formatMoney(-0.005)).toBe("￥-0.01元");
  });
});

describe("非法入参兜底", () => {
  it("formatMoney 对非字符串前后缀按空串处理，不抛错", () => {
    expect(
      formatMoney(
        1000,
        Symbol("prefix") as unknown as string,
        Symbol("suffix") as unknown as string,
      ),
    ).toBe("1,000.00");
    expect(formatMoney(1000, null as unknown as string, null as unknown as string)).toBe(
      "1,000.00",
    );
    expect(formatMoney("abc", null as unknown as string, null as unknown as string)).toBe(
      "0.00",
    );
    // undefined 仍触发默认值
    expect(formatMoney(1, undefined, undefined)).toBe("￥1.00元");
  });

  it("格式化函数对 Symbol / 对象入参返回兜底值", () => {
    expect(formatMoney(Symbol("v") as unknown as string)).toBe("￥0.00元");
    expect(formatMoneyUpper(Symbol("v") as unknown as string)).toBe("");
    expect(formatBytes(Symbol("v") as unknown as string)).toBe("0 B");
    expect(formatKW({} as unknown as string)).toBe("-");
  });
});

describe("formatMoneyUpper", () => {
  it("金额、角、分按财务大写输出", () => {
    expect(formatMoneyUpper(1234.56)).toBe("壹仟贰佰叁拾肆元伍角陆分");
    expect(formatMoneyUpper(100.05)).toBe("壹佰元零伍分");
    expect(formatMoneyUpper(0.05)).toBe("伍分");
    expect(formatMoneyUpper(1234.5)).toBe("壹仟贰佰叁拾肆元伍角");
  });

  it("整额补「整」并处理十万亿级零位", () => {
    expect(formatMoneyUpper(0)).toBe("零元整");
    expect(formatMoneyUpper(10)).toBe("拾元整");
    expect(formatMoneyUpper(10000)).toBe("壹万元整");
    expect(formatMoneyUpper(100000000)).toBe("壹亿元整");
    expect(formatMoneyUpper(999999999999.99)).toBe(
      "玖仟玖佰玖拾玖亿玖仟玖佰玖拾玖万玖仟玖佰玖拾玖元玖角玖分",
    );
  });

  it("负数加「负」前缀", () => {
    expect(formatMoneyUpper(-1234.5)).toBe("负壹仟贰佰叁拾肆元伍角");
  });

  it("支持数字字符串", () => {
    expect(formatMoneyUpper("1234.56")).toBe("壹仟贰佰叁拾肆元伍角陆分");
  });

  it("非数字、非有限值与超出支持范围时返回空串", () => {
    expect(formatMoneyUpper("abc")).toBe("");
    expect(formatMoneyUpper(Number.NaN)).toBe("");
    expect(formatMoneyUpper(Number.POSITIVE_INFINITY)).toBe("");
    expect(formatMoneyUpper(1e12)).toBe("");
    // 极大金额不能让 String(cents) 变成指数形式而输出乱码
    expect(formatMoneyUpper(1e21)).toBe("");
    expect(formatMoneyUpper(-1e21)).toBe("");
  });
});

describe("formatBytes", () => {
  it("按 1024 进位选择单位", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1023)).toBe("1023 B");
    expect(formatBytes(1024)).toBe("1 KB");
    expect(formatBytes(1024 ** 2)).toBe("1 MB");
    expect(formatBytes(1024 ** 3)).toBe("1 GB");
    expect(formatBytes(1024 ** 4)).toBe("1 TB");
    expect(formatBytes(1024 ** 5)).toBe("1 PB");
    expect(formatBytes(1024 ** 6)).toBe("1024 PB");
  });

  it("使用向上舍入并按 precision 保留小数", () => {
    expect(formatBytes(10241234)).toBe("9.77 MB");
    expect(formatBytes(1536, 0)).toBe("2 KB");
    expect(formatBytes(1536, 1)).toBe("1.5 KB");
  });

  it("非数字返回 0 B，负数原样按字节输出", () => {
    expect(formatBytes("abc")).toBe("0 B");
    expect(formatBytes(Number.NaN)).toBe("0 B");
    expect(formatBytes(-5)).toBe("-5 B");
  });

  it("非法精度抛 RangeError", () => {
    expect(() => formatBytes(1024, 101)).toThrow(RangeError);
    expect(() => formatBytes("abc", 1.5)).toThrow(RangeError);
  });

  it("超大数值不被安全整数钳制", () => {
    const result = formatBytes(1e300);
    expect(result).toContain(" PB");
    expect(result).not.toContain(String(Number.MAX_SAFE_INTEGER));
    // precision 很大时乘法溢出为 Infinity，回退到未缩放的原始值
    const overflow = formatBytes(1e300, 100);
    expect(overflow).toContain(" PB");
    expect(overflow).not.toContain("Infinity");
  });
});

describe("formatKW", () => {
  it("小于 1000 原样输出，1 万以内用 K，以上用 W", () => {
    expect(formatKW(0)).toBe("0");
    expect(formatKW(999)).toBe("999");
    expect(formatKW(1000)).toBe("1K");
    expect(formatKW(5632)).toBe("5.6K");
    expect(formatKW(9999)).toBe("9.9K");
    expect(formatKW(10000)).toBe("1W");
    expect(formatKW(20600)).toBe("2W");
    expect(formatKW(1032550)).toBe("103.2W");
  });

  it("按 precision 向下保留小数", () => {
    expect(formatKW(5632, 2)).toBe("5.63K");
    expect(formatKW(19999, 0)).toBe("1W");
  });

  it("接受数字字符串，小于 1 返回 0，非数字返回 -", () => {
    expect(formatKW("12345")).toBe("1.2W");
    expect(formatKW(-5)).toBe("0");
    expect(formatKW("abc")).toBe("-");
    expect(formatKW(Number.POSITIVE_INFINITY)).toBe("-");
  });

  it("非法精度抛 RangeError", () => {
    expect(() => formatKW(1000, -1)).toThrow(RangeError);
    expect(() => formatKW("abc", 2.5)).toThrow(RangeError);
  });

  it("超大数值不被安全整数钳制", () => {
    const result = formatKW(1e300);
    expect(result.endsWith("W")).toBe(true);
    expect(result).not.toContain(String(Number.MAX_SAFE_INTEGER));
    // precision 很大时乘法溢出为 Infinity，回退到未缩放的原始值
    const overflow = formatKW(1e300, 100);
    expect(overflow.endsWith("W")).toBe(true);
    expect(overflow).not.toContain("Infinity");
  });
});
