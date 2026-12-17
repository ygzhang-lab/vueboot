import { describe, expect, it } from "vitest";
import { Mapper, MapperError } from "../index";

describe("define 基本映射", () => {
  it("按字段表产出实体，缺失字段使用默认值", () => {
    const card = Mapper.define({
      id: Mapper.integer(),
      title: Mapper.string(),
      vip: Mapper.bool(),
    });
    expect(card.parse({ id: 3, title: "  hi  ", vip: 1 })).toEqual({
      id: 3,
      title: "hi",
      vip: true,
    });
    expect(card.parse({})).toEqual({ id: 0, title: "", vip: false });
  });

  it("非普通对象源直接报错", () => {
    const card = Mapper.define({ id: Mapper.integer() });
    expect(() => card.parse(null)).toThrow(MapperError);
    expect(() => card.parse("x")).toThrow(MapperError);
  });
});

describe("required 与错误聚合", () => {
  it("多个必填缺失时一次性收集全部错误", () => {
    const card = Mapper.define({
      id: Mapper.integer().required(),
      sn: Mapper.string().required(),
    });
    try {
      card.parse({}, { api: "card/list" });
      expect.unreachable("应当抛出 MapperError");
    } catch (error) {
      expect(error).toBeInstanceOf(MapperError);
      const err = error as MapperError;
      expect(err.api).toBe("card/list");
      expect(err.issues.map((issue) => issue.path)).toEqual(["id", "sn"]);
      expect(err.message).toContain("[api:card/list]");
    }
  });

  it("任一候选命中即满足 required", () => {
    const card = Mapper.define({
      id: Mapper.string().keys("notice_id", "noticeId").required(),
    });
    expect(card.parse({ notice_id: "n1" })).toEqual({ id: "n1" });
    expect(card.parse({ noticeId: "n2" })).toEqual({ id: "n2" });
  });

  it("声明 keys 后字段名不再作为候选", () => {
    const card = Mapper.define({
      id: Mapper.string().keys("notice_id").required(),
    });
    expect(card.parse({ id: "field-name", notice_id: "n1" })).toEqual({
      id: "n1",
    });
  });

  it("类型不符与缺失在错误信息中可区分", () => {
    const card = Mapper.define({ id: Mapper.integer().required() });
    try {
      card.parse({ id: "abc" });
      expect.unreachable();
    } catch (error) {
      expect((error as MapperError).issues[0]?.message).toContain("类型不符");
    }
    try {
      card.parse({});
      expect.unreachable();
    } catch (error) {
      expect((error as MapperError).issues[0]?.message).toContain("字段缺失");
    }
  });
});

describe("default 与 optional", () => {
  it("default 覆盖构造器默认值，optional 缺失为 undefined", () => {
    const shape = Mapper.define({
      a: Mapper.string().default("x"),
      b: Mapper.string().optional(),
    });
    expect(shape.parse({})).toEqual({ a: "x", b: undefined });
  });

  it("optional 字段存在时正常解析", () => {
    const shape = Mapper.define({ path: Mapper.string().optional() });
    expect(shape.parse({ path: "/home" })).toEqual({ path: "/home" });
  });
});

describe("字段转换", () => {
  it("coerce 通过构造器选项开启，接受数字字符串", () => {
    const shape = Mapper.define({
      n: Mapper.integer(0, { coerce: true }).required(),
    });
    expect(shape.parse({ n: "18" })).toEqual({ n: 18 });
    expect(shape.parse({ n: "18.5" })).toEqual({ n: 18 });
  });

  it("bool 直接按宽松规则转换 0/1 与布尔", () => {
    const shape = Mapper.define({ flag: Mapper.bool() });
    expect(shape.parse({ flag: 1 })).toEqual({ flag: true });
    expect(shape.parse({ flag: 0 })).toEqual({ flag: false });
    expect(shape.parse({ flag: "1" })).toEqual({ flag: true });
    expect(shape.parse({ flag: 2 })).toEqual({ flag: true });
  });

  it("map 对命中值与默认值都生效", () => {
    const shape = Mapper.define({
      at: Mapper.string("abc").map((v) => v.toUpperCase()),
    });
    expect(shape.parse({ at: "hi" })).toEqual({ at: "HI" });
    expect(shape.parse({})).toEqual({ at: "ABC" });
  });
});

describe("嵌套与数组", () => {
  it("record 按字段表解析嵌套对象", () => {
    const shape = Mapper.define({
      banner: Mapper.record({
        title: Mapper.string(),
        tag: Mapper.string("T"),
      }),
    });
    expect(shape.parse({ banner: { title: "hi" } })).toEqual({
      banner: { title: "hi", tag: "T" },
    });
  });

  it("array 逐项解析并保留顺序", () => {
    const shape = Mapper.define({
      list: Mapper.array(Mapper.record({ id: Mapper.integer().required() })),
    });
    expect(shape.parse({ list: [{ id: 1 }, { id: 2 }] })).toEqual({
      list: [{ id: 1 }, { id: 2 }],
    });
  });

  it("数组元素错误路径带下标", () => {
    const shape = Mapper.define({
      list: Mapper.array(Mapper.record({ id: Mapper.integer().required() })),
    });
    try {
      shape.parse({ list: [{}, { id: 2 }] });
      expect.unreachable();
    } catch (error) {
      expect((error as MapperError).issues[0]?.path).toBe("list[0].id");
    }
  });

  it("嵌套必填错误路径带层级", () => {
    const shape = Mapper.define({
      banner: Mapper.record({ title: Mapper.string().required() }),
    });
    try {
      shape.parse({ banner: {} });
      expect.unreachable();
    } catch (error) {
      expect((error as MapperError).issues[0]?.path).toBe("banner.title");
    }
  });
});

describe("oneOf", () => {
  it("命中白名单或回退默认值", () => {
    const shape = Mapper.define({ s: Mapper.oneOf(["a", "b"] as const, "a") });
    expect(shape.parse({ s: "b" })).toEqual({ s: "b" });
    expect(shape.parse({ s: "c" })).toEqual({ s: "a" });
  });
});

describe("无参 array / record / raw", () => {
  it("array 无参只校验是数组", () => {
    const shape = Mapper.define({ list: Mapper.array() });
    expect(shape.parse({ list: [1, "a"] })).toEqual({ list: [1, "a"] });
    expect(shape.parse({ list: "x" })).toEqual({ list: [] });
  });

  it("record 无参只校验是普通对象", () => {
    const shape = Mapper.define({ obj: Mapper.record() });
    expect(shape.parse({ obj: { a: 1 } })).toEqual({ obj: { a: 1 } });
    expect(shape.parse({ obj: [1] })).toEqual({ obj: {} });
  });

  it("raw 保留原值，缺失为 undefined", () => {
    const shape = Mapper.define({ v: Mapper.raw() });
    expect(shape.parse({ v: { x: 1 } })).toEqual({ v: { x: 1 } });
    expect(shape.parse({})).toEqual({ v: undefined });
  });
});

describe("字段版多候选", () => {
  it("第一个候选类型不符时继续尝试下一个", () => {
    const shape = Mapper.define({
      age: Mapper.integer().keys("ageStr", "ageNum").required(),
    });
    expect(shape.parse({ ageStr: "18", ageNum: 20 })).toEqual({ age: 20 });
  });

  it("keys 与 map 组合按声明顺序解析后转换", () => {
    const shape = Mapper.define({
      n: Mapper.string().keys("a", "b").map((v) => v.length),
    });
    expect(shape.parse({ b: "abc" })).toEqual({ n: 3 });
  });
});
describe("字段名与原型安全", () => {
  it("字段名为 __proto__ / constructor / prototype 时仍输出普通自有属性", () => {
    const shape = Mapper.define({
      ["__proto__"]: Mapper.record({ id: Mapper.integer() }),
      constructor: Mapper.string("c"),
      prototype: Mapper.string("p"),
    });

    const parsed = shape.parse({
      ["__proto__"]: { id: 7 },
      constructor: "cc",
      prototype: "pp",
    });

    // 原型不能被字段值改写
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype);
    expect(Object.prototype.hasOwnProperty.call(parsed, "__proto__")).toBe(true);
    // 路径访问层禁止读取 __proto__ / constructor / prototype，
    // 因此都取不到源数据，回退各自默认值；但输出仍保留普通自有属性
    expect(
      Object.getOwnPropertyDescriptor(parsed, "__proto__")?.value,
    ).toEqual({});
    expect(parsed.constructor).toBe("c");
    expect(parsed.prototype).toBe("p");
    // 字段名不会被当成路径去读原型链
    expect(shape.parse({})).toEqual({
      ["__proto__"]: {},
      constructor: "c",
      prototype: "p",
    });
  });
});
