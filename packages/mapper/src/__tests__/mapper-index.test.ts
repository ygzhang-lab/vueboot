import { describe, expect, it } from "vitest";
import { Mapper } from "../index";
import { mapperErrorOf } from "./helpers";

describe("Mapper 数值字段构造器", () => {
  it("float / number 接受有限数字，缺失或非数字回退默认值", () => {
    const shape = Mapper.define({
      a: Mapper.float(1),
      b: Mapper.number(2),
    });

    expect(shape.parse({ a: 2.5, b: 3.5 })).toEqual({ a: 2.5, b: 3.5 });
    expect(shape.parse({ a: "2.5", b: "3.5" })).toEqual({ a: 1, b: 2 });
    expect(shape.parse({})).toEqual({ a: 1, b: 2 });
  });

  it("NaN / Infinity 不是合法数字，即使开启 coerce 也回退", () => {
    const shape = Mapper.define({
      a: Mapper.float(1, true),
      b: Mapper.number(2, { coerce: true }),
    });

    expect(shape.parse({ a: Number.NaN, b: Number.POSITIVE_INFINITY })).toEqual({
      a: 1,
      b: 2,
    });
  });

  it("integer 的 boolean 简写等价 coerce: true，并对小数按 trunc 取整", () => {
    const shape = Mapper.define({ n: Mapper.integer(7, true) });

    expect(shape.parse({ n: "18" })).toEqual({ n: 18 });
    expect(shape.parse({ n: "18.5" })).toEqual({ n: 18 });
  });

  it("int 是 integer 的废弃别名，行为一致", () => {
    const shape = Mapper.define({ n: Mapper.int(7, true) });

    expect(shape.parse({ n: "18.5" })).toEqual({ n: 18 });
  });

  it("number 的 coerce 接受数字字符串", () => {
    const shape = Mapper.define({ n: Mapper.number(0, { coerce: true }) });

    expect(shape.parse({ n: "3.5" })).toEqual({ n: 3.5 });
    expect(shape.parse({ n: "0x10" })).toEqual({ n: 0 });
  });

  it("integer / float 开启 coerce 时非法字符串仍回退默认值", () => {
    const shape = Mapper.define({
      i: Mapper.integer(7, { coerce: true }),
      f: Mapper.float(1.5, { coerce: true }),
    });
    expect(shape.parse({ i: "0x10", f: "Infinity" })).toEqual({
      i: 7,
      f: 1.5,
    });
  });

  it("选项对象省略 coerce 时按严格模式处理", () => {
    const shape = Mapper.define({ n: Mapper.float(0, {}) });

    expect(shape.parse({ n: "1.5" })).toEqual({ n: 0 });
    expect(shape.parse({ n: 1.5 })).toEqual({ n: 1.5 });
  });
});

describe("Mapper.integer 取整选项", () => {
  it("默认按 trunc 截断浮点数，支持其它策略", () => {
    const shape = Mapper.define({
      a: Mapper.integer(),
      b: Mapper.integer(0, { roundMode: "floor" }),
      c: Mapper.integer(0, { roundMode: "ceil" }),
      d: Mapper.integer(0, { roundMode: "round" }),
    });

    expect(shape.parse({ a: 1.9, b: -1.2, c: 1.2, d: -1.5 })).toEqual({
      a: 1,
      b: -2,
      c: 2,
      d: -1,
    });
  });

  it("严格模式不认字符串小数，coerce + roundMode 可组合", () => {
    const strict = Mapper.define({ n: Mapper.integer(7) });
    expect(strict.parse({ n: "1.9" })).toEqual({ n: 7 });

    const coerced = Mapper.define({
      n: Mapper.integer(0, { coerce: true, roundMode: "floor" }),
    });
    expect(coerced.parse({ n: "-1.2" })).toEqual({ n: -2 });
  });

  it("缺失时的兜底值同样按 roundMode 取整", () => {
    const shape = Mapper.define({
      a: Mapper.integer(1.9),
      b: Mapper.integer(1.2, { roundMode: "ceil" }),
    });

    expect(shape.parse({})).toEqual({ a: 1, b: 2 });
  });

  it("非法 roundMode 在构造时抛 TypeError", () => {
    expect(() =>
      Mapper.integer(0, { roundMode: "banker" as unknown as "round" }),
    ).toThrow(TypeError);
  });
});

describe("Mapper.float 精度选项", () => {
  it("默认按四舍五入保留指定小数位", () => {
    const shape = Mapper.define({ n: Mapper.float(0, { precision: 2 }) });

    expect(shape.parse({ n: 1.2345 })).toEqual({ n: 1.23 });
    expect(
      Mapper.define({ n: Mapper.float(0, { precision: 1, roundMode: "ceil" }) }).parse({
        n: 1.21,
      }),
    ).toEqual({ n: 1.3 });
    expect(
      Mapper.define({ n: Mapper.float(0, { precision: 1, roundMode: "trunc" }) }).parse({
        n: -1.29,
      }),
    ).toEqual({ n: -1.2 });
  });

  it("缺失时的兜底值与 .default() 同样按精度处理", () => {
    const shape = Mapper.define({
      a: Mapper.float(1.236, { precision: 2 }),
      b: Mapper.float(0, { precision: 2 }).default(2.346),
    });

    expect(shape.parse({})).toEqual({ a: 1.24, b: 2.35 });
  });

  it("coerce 与 precision 可组合", () => {
    const shape = Mapper.define({
      n: Mapper.float(0, { coerce: true, precision: 2 }),
    });

    expect(shape.parse({ n: "1.2345" })).toEqual({ n: 1.23 });
  });

  it("非法 precision 在构造时抛错", () => {
    expect(() =>
      Mapper.float(0, { precision: "2" as unknown as number }),
    ).toThrow(TypeError);
    expect(() => Mapper.float(0, { precision: 1.5 })).toThrow(RangeError);
    expect(() => Mapper.float(0, { precision: 101 })).toThrow(RangeError);
  });

  it("未知 roundMode 在构造时抛 TypeError", () => {
    expect(() =>
      Mapper.float(0, { precision: 2, roundMode: "banker" as unknown as "round" }),
    ).toThrow(TypeError);
  });

  it("Mapper.number 不参与精度处理", () => {
    const shape = Mapper.define({
      n: Mapper.number(0, { precision: 2 } as unknown as { coerce: boolean }),
    });

    expect(shape.parse({ n: 1.2345 })).toEqual({ n: 1.2345 });
  });
});

describe("Mapper.oneOf 构造校验", () => {
  it("defaultVal 不在白名单内时构造即抛 TypeError", () => {
    expect(() =>
      Mapper.oneOf(["a", "b"] as const, "c" as "a" | "b"),
    ).toThrow(TypeError);
  });
});

describe("string 字段选项", () => {
  it("类型不符时回退默认值", () => {
    const shape = Mapper.define({ s: Mapper.string("d") });
    expect(shape.parse({ s: 1 })).toEqual({ s: "d" });
  });

  it("emptyAsInvalid 把空白字符串视为缺失", () => {
    const shape = Mapper.define({
      s: Mapper.string("d", { emptyAsInvalid: true }),
    });
    expect(shape.parse({ s: "   " })).toEqual({ s: "d" });
  });

  it("trim: false 保留原始空白", () => {
    const shape = Mapper.define({ s: Mapper.string("", { trim: false }) });
    expect(shape.parse({ s: "  a  " })).toEqual({ s: "  a  " });
  });
});

describe("bool 字段转换", () => {
  it("宽松转换数字、字符串与布尔值", () => {
    const shape = Mapper.define({
      a: Mapper.bool(),
      b: Mapper.bool(false, { trueStrings: ["ok"], falseStrings: ["ko"] }),
    });
    expect(shape.parse({ a: "yes", b: "ko" })).toEqual({ a: true, b: false });
    expect(shape.parse({ a: "off", b: "ok" })).toEqual({ a: false, b: true });
    expect(shape.parse({ a: 0, b: "maybe" })).toEqual({ a: false, b: true });
  });

  it("null / undefined 视为缺失回退默认值，非布尔默认值回退 false", () => {
    const shape = Mapper.define({
      a: Mapper.bool(true),
      b: Mapper.bool(1 as never),
    });
    expect(shape.parse({ a: null, b: true })).toEqual({ a: true, b: true });
    expect(shape.parse({ a: undefined, b: false })).toEqual({
      a: true,
      b: false,
    });
    expect(shape.parse({})).toEqual({ a: true, b: false });
  });
});

describe("raw 字段", () => {
  it("null / undefined 都视为缺失并回退默认值", () => {
    const shape = Mapper.define({ v: Mapper.raw(5) });

    expect(shape.parse({ v: null })).toEqual({ v: 5 });
    expect(shape.parse({ v: undefined })).toEqual({ v: 5 });
    expect(shape.parse({ v: 0 })).toEqual({ v: 0 });
  });
});

describe("required 候选中的空白字符串", () => {
  it("空白字符串不算命中，错误归类为字段缺失而不是类型不符", () => {
    const shape = Mapper.define({
      id: Mapper.integer().keys("a", "b").required(),
    });

    const message =
      mapperErrorOf(() => shape.parse({ a: "   " })).issues[0]?.message ?? "";
    expect(message).toContain("field missing");
    expect(message).toContain("a / b");
  });
});

describe("array 元素字段的 required / optional / default", () => {
  it("required 元素缺失与类型不符都聚合到带下标的路径", () => {
    const shape = Mapper.define({
      list: Mapper.array(Mapper.integer().required()),
    });

    const issues = mapperErrorOf(() =>
      shape.parse({ list: [null, "x"] }),
    ).issues;
    expect(issues.map((issue) => issue.path)).toEqual(["list[0]", "list[1]"]);
    expect(issues[0]?.message).toContain("field missing");
    expect(issues[1]?.message).toContain("type mismatch");
  });

  it("required 元素为空白字符串时归类为字段缺失", () => {
    const shape = Mapper.define({
      list: Mapper.array(Mapper.integer().required()),
    });

    expect(
      mapperErrorOf(() => shape.parse({ list: ["   "] })).issues[0]?.message,
    ).toContain("field missing");
  });

  it("optional 元素缺失为 undefined，不影响其他元素", () => {
    const shape = Mapper.define({
      list: Mapper.array(Mapper.integer().optional()),
    });

    expect(shape.parse({ list: [null, 3] })).toEqual({
      list: [undefined, 3],
    });
  });

  it("default 元素缺失时使用字段默认值", () => {
    const shape = Mapper.define({
      list: Mapper.array(Mapper.integer(9)),
    });

    expect(shape.parse({ list: [null, 1] })).toEqual({ list: [9, 1] });
  });
});
