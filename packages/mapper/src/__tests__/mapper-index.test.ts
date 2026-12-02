import { describe, expect, it } from "vitest";
import { Mapper, MapperError } from "../index";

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

  it("int 的 boolean 简写等价 coerce: true，且仍拒绝小数", () => {
    const shape = Mapper.define({ n: Mapper.int(7, true) });

    expect(shape.parse({ n: "18" })).toEqual({ n: 18 });
    expect(shape.parse({ n: "18.5" })).toEqual({ n: 7 });
  });

  it("number 的 coerce 接受数字字符串", () => {
    const shape = Mapper.define({ n: Mapper.number(0, { coerce: true }) });

    expect(shape.parse({ n: "3.5" })).toEqual({ n: 3.5 });
    expect(shape.parse({ n: "0x10" })).toEqual({ n: 0 });
  });

  it("选项对象省略 coerce 时按严格模式处理", () => {
    const shape = Mapper.define({ n: Mapper.float(0, {}) });

    expect(shape.parse({ n: "1.5" })).toEqual({ n: 0 });
    expect(shape.parse({ n: 1.5 })).toEqual({ n: 1.5 });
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
      id: Mapper.int().keys("a", "b").required(),
    });

    try {
      shape.parse({ a: "   " });
      expect.unreachable("应当抛出 MapperError");
    } catch (error) {
      const message = (error as MapperError).issues[0]?.message ?? "";
      expect(message).toContain("字段缺失");
      expect(message).toContain("a / b");
    }
  });
});

describe("array 元素字段的 required / optional / default", () => {
  it("required 元素缺失与类型不符都聚合到带下标的路径", () => {
    const shape = Mapper.define({
      list: Mapper.array(Mapper.int().required()),
    });

    try {
      shape.parse({ list: [null, "x"] });
      expect.unreachable("应当抛出 MapperError");
    } catch (error) {
      const issues = (error as MapperError).issues;
      expect(issues.map((issue) => issue.path)).toEqual(["list[0]", "list[1]"]);
      expect(issues[0]?.message).toContain("字段缺失");
      expect(issues[1]?.message).toContain("类型不符");
    }
  });

  it("required 元素为空白字符串时归类为字段缺失", () => {
    const shape = Mapper.define({
      list: Mapper.array(Mapper.int().required()),
    });

    try {
      shape.parse({ list: ["   "] });
      expect.unreachable("应当抛出 MapperError");
    } catch (error) {
      expect((error as MapperError).issues[0]?.message).toContain("字段缺失");
    }
  });

  it("optional 元素缺失为 undefined，不影响其他元素", () => {
    const shape = Mapper.define({
      list: Mapper.array(Mapper.int().optional()),
    });

    expect(shape.parse({ list: [null, 3] })).toEqual({
      list: [undefined, 3],
    });
  });

  it("default 元素缺失时使用字段默认值", () => {
    const shape = Mapper.define({
      list: Mapper.array(Mapper.int(9)),
    });

    expect(shape.parse({ list: [null, 1] })).toEqual({ list: [9, 1] });
  });
});
