import { describe, expect, it } from "vitest";
import { Mapper, MapperError, MapperQuery, Schema } from "../index";
import type { Field } from "../index";
import { mapperErrorOf, revokedProxy } from "./helpers";

describe("MapperQuery source 任意值", () => {
  it("null / undefined / 原始值作为 source 时按不可达处理", () => {
    const sources: readonly unknown[] = [
      null,
      undefined,
      0,
      "x",
      false,
      Symbol("s"),
      1n,
    ];
    for (const source of sources) {
      expect(MapperQuery(source).keys("a").string("兜底")).toBe("兜底");
      expect(MapperQuery(source).keys("a").exists()).toBe(false);
    }
  });
});

describe("keys 入参校验", () => {
  it("非字符串 / 非数组候选抛 TypeError", () => {
    const invalid: readonly unknown[] = [null, undefined, 1, true, {}, () => 1];
    for (const candidate of invalid) {
      expect(() => MapperQuery({}).keys(candidate as never)).toThrow(TypeError);
    }
  });

  it("路径段非字符串 / 非负整数时抛 TypeError", () => {
    const invalidSegments: readonly unknown[] = [
      null,
      undefined,
      true,
      {},
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ];
    for (const segment of invalidSegments) {
      expect(() =>
        MapperQuery({}).keys(["a", segment] as never),
      ).toThrow(TypeError);
    }
    expect(() => MapperQuery({}).keys([{}] as never)).toThrow(TypeError);
  });

  it("空参数 / 空数组候选仍抛文档化的 Error", () => {
    expect(() => MapperQuery({}).keys()).toThrow(Error);
    expect(() => MapperQuery({}).keys([] as never)).toThrow(Error);
    expect(() => MapperQuery({}).keys([] as never)).not.toThrow(TypeError);
  });

  it("非负整数路径段可用于数组下标", () => {
    expect(
      MapperQuery({ list: ["zero", "one"] })
        .keys(["list", 1] as never)
        .string("兜底"),
    ).toBe("one");
  });

  it("字段版 keys 使用同一套校验", () => {
    expect(() => Mapper.string().keys(null as never)).toThrow(TypeError);
    expect(() => Mapper.string().keys(["a", -1] as never)).toThrow(TypeError);
  });
});

describe("options 为 null / 错误类型时的兜底", () => {
  it("string 选项为 null / 非对象时按默认选项处理", () => {
    expect(MapperQuery({ v: "  a  " }).keys("v").string("", null as never)).toBe(
      "a",
    );
    expect(MapperQuery({ v: "  a  " }).keys("v").string("", 42 as never)).toBe(
      "a",
    );
  });

  it("数字终结器选项为 null / 非对象时按严格模式处理", () => {
    expect(MapperQuery({ v: "18" }).keys("v").int(5, null as never)).toBe(5);
    expect(MapperQuery({ v: "18" }).keys("v").int(0, 42 as never)).toBe(0);
    expect(MapperQuery({ v: 1.5 }).keys("v").float(0, null as never)).toBe(1.5);
    expect(MapperQuery({}).keys("missing").abs(-2, null as never)).toBe(-2);
  });

  it("数字选项缺少 coerce 时仍按严格模式", () => {
    expect(MapperQuery({ v: "18" }).keys("v").int(7, {} as never)).toBe(7);
    // `coerce` 按真值判断，保持既有宽松语义
    expect(MapperQuery({ v: "18" }).keys("v").int(7, { coerce: 1 } as never)).toBe(
      18,
    );
    expect(MapperQuery({ v: "18" }).keys("v").int(7, true)).toBe(18);
    expect(
      MapperQuery({ v: "18" }).keys("v").int(7, { coerce: true }),
    ).toBe(18);
  });

  it("bool 选项为 null / 集合非数组时回退默认集合", () => {
    expect(MapperQuery({ v: "no" }).keys("v").bool(true, null as never)).toBe(
      false,
    );
    expect(
      MapperQuery({ v: "yes" }).keys("v").bool(false, {
        trueStrings: null,
        falseStrings: null,
      } as never),
    ).toBe(true);
    // 字符串不是集合，整体按默认集合处理
    expect(
      MapperQuery({ v: "no" }).keys("v").bool(true, {
        trueStrings: "on",
        falseStrings: "off",
      } as never),
    ).toBe(false);
  });

  it("array / record / oneOf / raw 的 null 选项不抛错", () => {
    expect(MapperQuery({}).keys("missing").array([], null as never)).toEqual([]);
    expect(MapperQuery({}).keys("missing").record({}, null as never)).toEqual(
      {},
    );
    expect(
      MapperQuery({ v: "a" })
        .keys("v")
        .oneOf(["a", "b"] as const, "a", null as never),
    ).toBe("a");
    expect(
      MapperQuery({ v: 0 }).keys("v").raw<number>(undefined, null as never),
    ).toBe(0);
  });
});

describe("map 选项校验", () => {
  it("非函数 / 含非函数项的数组抛 TypeError", () => {
    expect(() =>
      MapperQuery({ v: 1 }).keys("v").int(0, { map: "x" as never }),
    ).toThrow(TypeError);
    expect(() =>
      MapperQuery({}).keys("missing").int(0, {
        map: [() => 1, null] as never,
      }),
    ).toThrow(TypeError);
    expect(() => Mapper.string().map(null as never)).toThrow(TypeError);
  });

  it("map 为 null 时视为不转换", () => {
    expect(
      MapperQuery({ v: 2 }).keys("v").int(0, { map: null } as never),
    ).toBe(2);
    expect(MapperQuery({}).keys("missing").int(5, { map: null } as never)).toBe(
      5,
    );
  });

  it("合法的函数 / 函数数组 / 空数组继续工作", () => {
    expect(
      MapperQuery({ v: 2 }).keys("v").int(0, { map: (n) => n * 3 }),
    ).toBe(6);
    expect(
      MapperQuery({ v: 2 }).keys("v").int(0, { map: [(n) => n + 1, (n) => n * 2] }),
    ).toBe(6);
    expect(MapperQuery({ v: 2 }).keys("v").int(0, { map: [] })).toBe(2);
  });
});

describe("defaultVal 类型兜底", () => {
  it("链式终结器：缺失时非法默认值回退零值", () => {
    const empty = MapperQuery({});
    expect(empty.keys("missing").string(null as never)).toBe("");
    expect(empty.keys("missing").int("x" as never)).toBe(0);
    expect(empty.keys("missing").float(null as never)).toBe(0);
    expect(empty.keys("missing").number(undefined as never)).toBe(0);
    expect(empty.keys("missing").bool(1 as never)).toBe(false);
    expect(empty.keys("missing").array("x" as never)).toEqual([]);
    expect(empty.keys("missing").record([] as never)).toEqual({});
    expect(empty.keys("missing").int(Number.NaN)).toBe(0);
    expect(empty.keys("missing").float(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it("链式终结器：合法默认值（含零值）原样返回", () => {
    const empty = MapperQuery({});
    expect(empty.keys("missing").string("d")).toBe("d");
    expect(empty.keys("missing").int(3)).toBe(3);
    expect(empty.keys("missing").float(-1.5)).toBe(-1.5);
    expect(empty.keys("missing").bool(true)).toBe(true);
    const list = [1, 2];
    expect(empty.keys("missing").array(list)).toBe(list);
    const obj = { a: 1 };
    expect(empty.keys("missing").record(obj)).toBe(obj);
    expect(empty.keys("missing").raw<number>(0)).toBe(0);
  });

  it("Mapper 字段构造器：缺失时非法默认值回退零值", () => {
    const shape = Mapper.define({
      s: Mapper.string(null as never),
      i: Mapper.int("x" as never),
      f: Mapper.float(null as never),
      n: Mapper.number([] as never),
      b: Mapper.bool(1 as never),
    });
    expect(shape.parse({})).toEqual({ s: "", i: 0, f: 0, n: 0, b: false });
  });
});

describe("oneOf 白名单校验", () => {
  it("allowed 非数组时抛 TypeError（链式与声明式一致）", () => {
    expect(() =>
      MapperQuery({ v: "a" }).keys("v").oneOf("ab" as never, "a" as never),
    ).toThrow(TypeError);
    expect(() => Mapper.oneOf(null as never, "a" as never)).toThrow(TypeError);
  });

  it("allowed 含非字符串 / 数字项时抛 TypeError", () => {
    expect(() =>
      Mapper.oneOf([{}, "a"] as never, "a" as never),
    ).toThrow(TypeError);
    expect(() =>
      MapperQuery({ v: "a" }).keys("v").oneOf([true, "a"] as never, "a" as never),
    ).toThrow(TypeError);
  });

  it("合法白名单不受影响", () => {
    expect(
      Mapper.define({ s: Mapper.oneOf(["a", "b"] as const, "a") }).parse({
        s: "b",
      }),
    ).toEqual({ s: "b" });
    expect(
      MapperQuery({ v: 2 }).keys("v").oneOf([1, 2] as const, 1),
    ).toBe(2);
  });
});

describe("字段表与嵌套构造校验", () => {
  it("define 的字段表必须是普通对象且每项都是字段", () => {
    expect(() => Mapper.define(null as never)).toThrow(TypeError);
    expect(() => Mapper.define([] as never)).toThrow(TypeError);
    expect(() => Mapper.define({ x: null } as never)).toThrow(TypeError);
    expect(() => Mapper.define({ x: 1 } as never)).toThrow(TypeError);
    expect(() => new Schema(null as never)).toThrow(TypeError);
  });

  it("record() 字段表校验，array() 元素校验", () => {
    expect(() => Mapper.record(null as never)).not.toThrow();
    expect(() => Mapper.record([] as never)).toThrow(TypeError);
    expect(() => Mapper.record({ x: null } as never)).toThrow(TypeError);
    expect(() => Mapper.array(null as never)).not.toThrow();
    expect(() => Mapper.array({} as never)).toThrow(TypeError);
  });

  it("合法嵌套字段表继续工作", () => {
    const shape = Mapper.define({
      banner: Mapper.record({ title: Mapper.string("T") }),
    });
    expect(shape.parse({ banner: {} })).toEqual({ banner: { title: "T" } });
  });
});

describe("Schema.parse 选项兜底", () => {
  it("options 为 null / 非对象时不抛错", () => {
    const shape = Mapper.define({ id: Mapper.int() });
    expect(shape.parse({}, null as never)).toEqual({ id: 0 });
    expect(shape.parse({}, 42 as never)).toEqual({ id: 0 });
  });

  it("api 非字符串时按未提供处理", () => {
    const shape = Mapper.define({ id: Mapper.int().required() });
    const err = mapperErrorOf(() =>
      shape.parse({}, { api: 123 } as never),
    );
    expect(err.api).toBeUndefined();
  });

  it("合法 api 仍进入错误前缀", () => {
    const shape = Mapper.define({ id: Mapper.int().required() });
    const err = mapperErrorOf(() =>
      shape.parse({}, { api: "card/list" }),
    );
    expect(err.api).toBe("card/list");
    expect(err.message).toContain("[api:card/list]");
  });

  it("空字符串 api 保留为 api 空串但不加错误前缀", () => {
    const shape = Mapper.define({ id: Mapper.int().required() });
    const err = mapperErrorOf(() => shape.parse({}, { api: "" }));
    expect(err.api).toBe("");
    expect(err.message.startsWith("[api:")).toBe(false);
  });
});

describe("MapperError 构造入参兜底", () => {
  it("issues 非数组时按空列表处理", () => {
    const error = new MapperError(undefined, null as never);
    expect(error.issues).toEqual([]);
    expect(error.message).toBe("");
  });

  it("api 非字符串时按未提供处理", () => {
    const error = new MapperError(123 as never, [{ path: "a", message: "b" }]);
    expect(error.api).toBeUndefined();
    expect(error.message).toBe("a: b");
  });

  it("issues 中存在 null 时不抛意外 TypeError", () => {
    const error = new MapperError(undefined, [
      null as never,
      { path: "a", message: "b" },
    ]);
    expect(error.message).toBe(": ; a: b");
  });

  it("issues 中的非法条目被归一化为空字符串字段", () => {
    const error = new MapperError(undefined, [
      null as never,
      { path: 1, message: 2 } as never,
      { path: "a", message: "b" },
    ]);
    expect(error.issues).toEqual([
      { path: "", message: "" },
      { path: "", message: "" },
      { path: "a", message: "b" },
    ]);
    expect(error.message).toBe(": ; : ; a: b");
  });
});

describe("options 属性读取抛错时按缺省处理", () => {
  it("Proxy options 不穿透到 trim / coerce 等读取", () => {
    const options = new Proxy(
      {},
      {
        get() {
          throw new Error("options getter boom");
        },
      },
    );

    expect(() => Mapper.string("x", options as never)).not.toThrow();
    expect(() => Mapper.int(1, options as never)).not.toThrow();
    expect(() => Mapper.integer(1, options as never)).not.toThrow();
    expect(() => Mapper.float(1, options as never)).not.toThrow();
    expect(() =>
      MapperQuery({ v: 1.2345 }).keys("v").float(0, options as never),
    ).not.toThrow();
    expect(() =>
      MapperQuery({ v: "a" }).keys("v").string("", options as never),
    ).not.toThrow();
    expect(() =>
      Mapper.define({ id: Mapper.int() }).parse({}, options as never),
    ).not.toThrow();
  });

  it("自有可枚举 getter 抛错时按缺省选项处理", () => {
    const options = {
      get trim(): never {
        throw new Error("trim getter boom");
      },
    };

    expect(() => Mapper.string("x", options as never)).not.toThrow();
    expect(
      Mapper.define({
        s: Mapper.string("", options as never),
      }).parse({ s: " a " }),
    ).toEqual({ s: "a" });
  });

  it("precision getter 抛错时按未指定精度处理", () => {
    const options = {
      get precision(): never {
        throw new Error("precision getter boom");
      },
    };

    expect(
      Mapper.define({ n: Mapper.float(0, options as never) }).parse({
        n: 1.2345,
      }),
    ).toEqual({ n: 1.2345 });
    expect(
      MapperQuery({ v: 1.2345 }).keys("v").float(0, options as never),
    ).toBe(1.2345);
  });

  it("roundMode getter 抛错时按默认策略处理", () => {
    const options = {
      get roundMode(): never {
        throw new Error("roundMode getter boom");
      },
    };

    expect(
      Mapper.define({ n: Mapper.integer(0, options as never) }).parse({
        n: 1.9,
      }),
    ).toEqual({ n: 1 });
    expect(
      MapperQuery({ v: 1.9 }).keys("v").integer(0, options as never),
    ).toBe(1);
  });

  it("保留继承的选项，且 __proto__ 自有键不污染副本", () => {
    const inherited = Object.create({ trim: false });
    expect(
      Mapper.define({
        s: Mapper.string("", inherited as never),
      }).parse({ s: " a " }),
    ).toEqual({ s: " a " });

    const polluted = JSON.parse('{"__proto__":{"trim":false}}');
    expect(
      Mapper.define({
        s: Mapper.string("", polluted as never),
      }).parse({ s: " a " }),
    ).toEqual({ s: "a" });
  });
});

describe("options 为数组时显式拒绝", () => {
  it("链式终结器 / 字段构造器 / Schema.parse 抛 TypeError", () => {
    expect(() =>
      MapperQuery({ v: "x" }).keys("v").string("", [] as never),
    ).toThrow(TypeError);
    expect(() => Mapper.string("", [] as never)).toThrow(TypeError);
    expect(() => Mapper.int(0, [] as never)).toThrow(TypeError);
    expect(() => Mapper.integer(0, [] as never)).toThrow(TypeError);
    expect(() => Mapper.float(0, [] as never)).toThrow(TypeError);
    expect(() => Mapper.bool(false, [] as never)).toThrow(TypeError);
    expect(() =>
      MapperQuery({ v: 1 }).keys("v").integer(0, [] as never),
    ).toThrow(TypeError);
    expect(() =>
      MapperQuery({ v: 1 }).keys("v").float(0, [] as never),
    ).toThrow(TypeError);
    const schema = Mapper.define({ id: Mapper.int() });
    expect(() => schema.parse({}, [] as never)).toThrow(TypeError);
  });
});

describe("Field.default 运行时归一化", () => {
  it("基础类型字段的非法默认值回退零值", () => {
    const shape = Mapper.define({
      s: Mapper.string().default(null as never),
      i: Mapper.int().default("x" as never),
      f: Mapper.float().default(Number.NaN as never),
      b: Mapper.bool().default(1 as never),
      a: Mapper.array().default("x" as never),
      r: Mapper.record().default([] as never),
    });
    expect(shape.parse({})).toEqual({
      s: "",
      i: 0,
      f: 0,
      b: false,
      a: [],
      r: {},
    });
  });

  it("oneOf 字段的默认值必须在白名单内", () => {
    expect(() =>
      Mapper.oneOf(["a", "b"] as const, "a").default("c" as never),
    ).toThrow(TypeError);
    expect(
      Mapper.define({
        v: Mapper.oneOf(["a", "b"] as const, "a").default("b"),
      }).parse({}),
    ).toEqual({ v: "b" });
  });

  it("map 之后的 default 不再做基础类型归一化", () => {
    expect(
      Mapper.define({
        v: Mapper.string().map((value) => value.length).default(0),
      }).parse({}),
    ).toEqual({ v: 0 });
  });
});

describe("array / record 显式 null 入参", () => {
  it("null 与省略等价，且类型允许直接传入", () => {
    const list: Field<unknown[]> = Mapper.array(null);
    const object: Field<Record<string, unknown>> = Mapper.record(null);
    const shape = Mapper.define({ list, object });
    expect(shape.parse({})).toEqual({ list: [], object: {} });
  });
});

describe("raw 默认值当前语义（暂缓项）", () => {
  it("显式 null 默认值原样返回", () => {
    expect(MapperQuery({}).keys("missing").raw(null)).toBeNull();
    expect(
      Mapper.define({ v: Mapper.raw<number>().default(null as never) }).parse({}),
    ).toEqual({ v: null });
  });
});

describe("Proxy / 抛错 getter 形状异常加固", () => {
  it("源对象为 revoked Proxy 时链式按不可达处理，声明式报顶层错误", () => {
    const source = revokedProxy({ a: 1 });
    expect(MapperQuery(source).keys("a").string("兜底")).toBe("兜底");
    expect(MapperQuery(source).keys("a").exists()).toBe(false);
    const err = mapperErrorOf(() =>
      Mapper.define({ a: Mapper.string() }).parse(source),
    );
    expect(err.issues[0]).toEqual({
      path: "<root>",
      message: "not a plain object",
    });
  });

  it("源对象属性 getter 抛错时声明式按缺失处理", () => {
    const source = {
      get id(): number {
        throw new Error("id getter boom");
      },
    };
    const optionalShape = Mapper.define({ id: Mapper.integer(7) });
    expect(optionalShape.parse(source)).toEqual({ id: 7 });
    const requiredShape = Mapper.define({ id: Mapper.integer().required() });
    expect(
      mapperErrorOf(() => requiredShape.parse(source)).issues[0]?.message,
    ).toContain("field missing");
  });

  it("revoked Proxy 作为 options 时按未传选项处理，不抛原生异常", () => {
    const options = revokedProxy({ trim: false });
    expect(
      Mapper.define({ s: Mapper.string("", options as never) }).parse({
        s: " a ",
      }),
    ).toEqual({ s: "a" });
    expect(
      MapperQuery({ v: "  a  " }).keys("v").string("", options as never),
    ).toBe("a");
    expect(
      MapperQuery({ v: "18" }).keys("v").integer(5, options as never),
    ).toBe(5);
    expect(
      Mapper.define({ id: Mapper.int() }).parse({}, options as never),
    ).toEqual({ id: 0 });
  });

  it("revoked Proxy 作为字段表或字段值读取失败时抛 TypeError", () => {
    expect(() => Mapper.define(revokedProxy({}) as never)).toThrow(TypeError);
    expect(() => Mapper.record(revokedProxy({}) as never)).toThrow(TypeError);
    const fields = Object.defineProperty({}, "id", {
      enumerable: true,
      get(): never {
        throw new Error("field getter boom");
      },
    });
    expect(() => Mapper.define(fields as never)).toThrow(TypeError);
    expect(() =>
      Mapper.define(
        new Proxy(
          {},
          {
            ownKeys(): never {
              throw new Error("ownKeys boom");
            },
          },
        ) as never,
      ),
    ).toThrow(TypeError);
  });

  it("revoked Proxy 作为数组 / 记录字段值时按类型不符兜底", () => {
    const value = revokedProxy([1, 2]);
    expect(MapperQuery({ v: value }).keys("v").array([9])).toEqual([9]);
    expect(MapperQuery({ v: value }).keys("v").record({ a: 1 })).toEqual({
      a: 1,
    });
    expect(
      Mapper.define({ list: Mapper.array(), obj: Mapper.record() }).parse({
        list: value,
        obj: value,
      }),
    ).toEqual({ list: [], obj: {} });
  });

  it("revoked Proxy 作为候选、白名单或字段描述符时抛 TypeError", () => {
    expect(() => MapperQuery({}).keys(revokedProxy(["a"]) as never)).toThrow(
      TypeError,
    );
    expect(() =>
      Mapper.oneOf(revokedProxy(["a"]) as never, "a"),
    ).toThrow(TypeError);
    expect(() =>
      MapperQuery({ v: "a" })
        .keys("v")
        .oneOf(revokedProxy(["a"]) as never, "a"),
    ).toThrow(TypeError);
    expect(() => Mapper.array(revokedProxy({}) as never)).toThrow(TypeError);
    expect(() => Mapper.define({ x: revokedProxy({}) as never })).toThrow(
      TypeError,
    );
    expect(() => Mapper.record({ x: revokedProxy({}) as never })).toThrow(
      TypeError,
    );
  });

  it("MapperError 对抛错 getter / revoked Proxy 的 issues 条目按空串归一", () => {
    const throwing = Object.defineProperties(
      {},
      {
        path: {
          enumerable: true,
          get(): never {
            throw new Error("path getter boom");
          },
        },
        message: { enumerable: true, value: "可读消息" },
      },
    );
    const err = new MapperError(undefined, [
      throwing as never,
      revokedProxy({ path: "a", message: "b" }) as never,
      { path: "ok", message: "ok" },
    ]);
    expect(err.issues).toEqual([
      { path: "", message: "可读消息" },
      { path: "", message: "" },
      { path: "ok", message: "ok" },
    ]);
    expect(new MapperError(undefined, revokedProxy([]) as never).issues).toEqual(
      [],
    );
  });

  it("options 任一属性读取抛错时整份选项按未传处理", () => {
    const options = {
      trim: false,
      get precision(): never {
        throw new Error("precision getter boom");
      },
    };
    expect(
      Mapper.define({ s: Mapper.string("", options as never) }).parse({
        s: " a ",
      }),
    ).toEqual({ s: "a" });
    expect(
      MapperQuery({ v: "  a  " }).keys("v").string("", options as never),
    ).toBe("a");
    expect(
      Mapper.define({ n: Mapper.float(0, options as never) }).parse({
        n: 1.2345,
      }),
    ).toEqual({ n: 1.2345 });
  });
});

describe("oneOf 空白名单", () => {
  it("链式与声明式均因默认值不在白名单内抛 TypeError", () => {
    expect(() => Mapper.oneOf([] as never, "a" as never)).toThrow(TypeError);
    expect(() =>
      MapperQuery({}).keys("v").oneOf([] as never, "a" as never),
    ).toThrow(TypeError);
  });
});

describe("空字段表与特殊源", () => {
  it("空字段表在对象源上返回空对象", () => {
    expect(Mapper.define({}).parse({})).toEqual({});
  });

  it("空字段表在非对象源上仍聚合顶层错误", () => {
    expect(() => Mapper.define({}).parse([])).toThrow(MapperError);
  });

  it("嵌套 record 源类型不符时按字段兜底或报错", () => {
    expect(
      Mapper.define({ r: Mapper.record({ x: Mapper.int() }) }).parse({ r: [] }),
    ).toEqual({ r: {} });
    expect(() =>
      Mapper.define({
        r: Mapper.record({ x: Mapper.int() }).required(),
      }).parse({ r: [] }),
    ).toThrow(MapperError);
  });

  it("Symbol 键不属于字段表，解析时被忽略", () => {
    const symbol = Symbol("s");
    const shape = Mapper.define({
      a: Mapper.string("A"),
      [symbol]: Mapper.string("S"),
    } as never);
    expect(shape.parse({})).toEqual({ a: "A" });
  });
});
