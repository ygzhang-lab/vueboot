import { describe, expect, it } from "vitest";
import { Mapper, MapperError, MapperQuery, Schema } from "../index";
import type { Field } from "../index";
import { mapperErrorOf, revokedProxy } from "./helpers";
import { normalizeKeys, resolvePath } from "../internal";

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

describe("安全加固：路径归一、issues、数组解析与字段表（1.1.0）", () => {
  it("候选数组的自定义 iterator 二次遍历无法绕过危险 key 守卫", () => {
    const weird: unknown[] = ["a"];
    let turn = 0;
    (weird as unknown as Record<PropertyKey, unknown>)[Symbol.iterator] = function* () {
      turn += 1;
      if (turn === 1) {
        yield "a";
        yield { toString: () => "__proto__" };
      } else {
        yield { toString: () => "__proto__" };
      }
    };
    const source = JSON.parse('{"__proto__":{"polluted":true}}') as Record<
      string,
      unknown
    >;

    expect(
      MapperQuery(source)
        .keys(weird as never)
        .string("fallback"),
    ).toBe("fallback");
  });

  it("候选数组索引 / 长度读取抛错时统一抛文档化 TypeError", () => {
    const badIndex: unknown[] = ["a"];
    Object.defineProperty(badIndex, 0, {
      enumerable: true,
      get() {
        throw new Error("idx boom");
      },
    });
    expect(() => MapperQuery({}).keys(badIndex as never)).toThrow(TypeError);

    const badLength = new Proxy(["a"], {
      get(target, prop, receiver) {
        if (prop === "length") throw new Error("len boom");
        return Reflect.get(target, prop, receiver);
      },
    });
    expect(() => MapperQuery({}).keys(badLength as never)).toThrow(TypeError);

    const badSegment: unknown[] = ["a"];
    Object.defineProperty(badSegment, 0, {
      enumerable: true,
      get() {
        throw new Error("seg boom");
      },
    });
    expect(() =>
      MapperQuery({}).keys([badSegment] as never),
    ).toThrow(TypeError);
  });

  it("MapperError.issues 遇到抛错索引 / 覆盖 map / Proxy trap 时正常归一", () => {
    const badIndex = new Array(1);
    Object.defineProperty(badIndex, 0, {
      enumerable: true,
      get() {
        throw new Error("issue idx boom");
      },
    });
    expect(new MapperError("api", badIndex as never).issues).toEqual([
      { path: "", message: "" },
    ]);

    const noMap = [{ path: "a", message: "b" }];
    (noMap as unknown as { map: unknown }).map = 123;
    expect(new MapperError(undefined, noMap as never).message).toBe("a: b");

    const proxyIssues = new Proxy([{ path: "p", message: "m" }], {
      get(target, prop, receiver) {
        if (prop === "map") throw new Error("trap map");
        return Reflect.get(target, prop, receiver);
      },
    });
    expect(new MapperError(undefined, proxyIssues as never).issues).toEqual([
      { path: "p", message: "m" },
    ]);

    const badLength = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === "length") throw new Error("length boom");
        return Reflect.get(target, prop, receiver);
      },
    });
    expect(new MapperError(undefined, badLength as never).issues).toEqual([]);
  });

  it("array 对稀疏数组空洞执行元素校验，元素 getter 抛错按 type mismatch 聚合", () => {
    const sparse = new Array(2);
    sparse[1] = 5;
    const required = Mapper.define({
      items: Mapper.array(Mapper.integer().required()),
    });
    const err = mapperErrorOf(() => required.parse({ items: sparse }));
    expect(err.issues.map((issue) => issue.path)).toEqual(["items[0]"]);
    expect(err.issues[0]?.message).toBe("field missing");

    const optional = Mapper.define({
      items: Mapper.array(Mapper.integer()),
    });
    const result = optional.parse({ items: sparse });
    expect(0 in result.items).toBe(true);
    expect(result.items).toEqual([0, 5]);

    const throwing = [1, 2];
    Object.defineProperty(throwing, 0, {
      enumerable: true,
      get() {
        throw new Error("element boom");
      },
    });
    const err2 = mapperErrorOf(() =>
      optional.parse({ items: throwing }),
    );
    expect(err2.issues[0]).toEqual({
      path: "items[0]",
      message: "type mismatch",
    });
  });

  it("array 忽略被覆盖的 map 属性与 length 抛错时降级", () => {
    const overridden = [1, 2];
    (overridden as unknown as { map: unknown }).map = () => {
      throw new Error("map boom");
    };
    expect(
      Mapper.define({ items: Mapper.array(Mapper.integer()) }).parse({
        items: overridden,
      }),
    ).toEqual({ items: [1, 2] });

    const badLength = new Proxy([1], {
      get(target, prop, receiver) {
        if (prop === "length") throw new Error("length boom");
        return Reflect.get(target, prop, receiver);
      },
    });
    expect(
      Mapper.define({ items: Mapper.array(Mapper.integer()).optional() }).parse({
        items: badLength,
      }),
    ).toEqual({ items: undefined });
  });

  it("循环 schema 与过深嵌套 schema 转为 MapperError 而不是栈溢出", () => {
    const fieldMap: Record<string, unknown> = {};
    const rec = Mapper.record(fieldMap as never);
    fieldMap.self = rec;
    const root = Mapper.define({ root: rec });
    const err = mapperErrorOf(() =>
      root.parse({ root: { self: {} } }),
    );
    expect(
      err.issues.some((issue) => issue.message.includes("circular schema reference")),
    ).toBe(true);

    let inner = Mapper.string();
    for (let i = 0; i < 130; i += 1) {
      inner = Mapper.record({ x: inner }) as never;
    }
    const deepSchema = Mapper.define({ r: inner });
    let source: Record<string, unknown> = {};
    let cursor = source;
    for (let i = 0; i < 130; i += 1) {
      const next: Record<string, unknown> = {};
      cursor.x = next;
      cursor = next;
    }
    const deepErr = mapperErrorOf(() => deepSchema.parse({ r: source }));
    expect(
      deepErr.issues.some((issue) => issue.message.includes("schema nesting too deep")),
    ).toBe(true);
  });

  it("字段表构造后被改写为 getter 抛错或 ownKeys 抛错时记录 issue", () => {
    let reads = 0;
    const fieldMap: Record<string, unknown> = {};
    Object.defineProperty(fieldMap, "a", {
      enumerable: true,
      get() {
        reads += 1;
        return reads === 1 ? Mapper.string() : null;
      },
    });
    const schema = Mapper.define(fieldMap as never);
    const err = mapperErrorOf(() => schema.parse({ a: "x" }));
    expect(err.issues[0]).toEqual({
      path: "a",
      message: "invalid field descriptor",
    });

    let shouldThrow = false;
    const target = { a: Mapper.string() };
    const proxyFields = new Proxy(target, {
      ownKeys(target) {
        if (shouldThrow) throw new Error("ownKeys boom");
        return Reflect.ownKeys(target);
      },
    });
    const proxySchema = Mapper.define(proxyFields as never);
    shouldThrow = true;
    const proxyErr = mapperErrorOf(() => proxySchema.parse({ a: "x" }));
    expect(proxyErr.issues[0]).toEqual({
      path: "<root>",
      message: "invalid field map",
    });
  });

  it("bool 集合数组与 map 数组的形状异常被安全归一", () => {
    const badFalse: unknown[] = ["no"];
    Object.defineProperty(badFalse, 0, {
      enumerable: true,
      get() {
        throw new Error("fs boom");
      },
    });
    expect(() =>
      MapperQuery({ v: "no" })
        .keys("v")
        .bool(true, { falseStrings: badFalse as never }),
    ).not.toThrow();
    expect(() =>
      Mapper.define({
        b: Mapper.bool(false, { trueStrings: badFalse as never }),
      }).parse({ b: "yes" }),
    ).not.toThrow();

    const badMap: unknown[] = [() => 1];
    Object.defineProperty(badMap, 0, {
      enumerable: true,
      get() {
        throw new Error("map idx boom");
      },
    });
    expect(() =>
      MapperQuery({ v: 1 }).keys("v").int(0, { map: badMap as never }),
    ).toThrow(TypeError);

    const customMap: Array<(v: number) => number> = [(v) => v + 1];
    (customMap as unknown as Record<PropertyKey, unknown>)[Symbol.iterator] =
      function* () {
        yield "not-a-function";
      };
    expect(
      MapperQuery({ v: 1 }).keys("v").int(0, { map: customMap }),
    ).toBe(2);
  });

  it("oneOf 白名单索引 getter 抛错或 includes 被劫持时安全处理", () => {
    const badAllowed: unknown[] = ["a"];
    Object.defineProperty(badAllowed, 0, {
      enumerable: true,
      get() {
        throw new Error("allowed idx boom");
      },
    });
    expect(() =>
      Mapper.oneOf(badAllowed as never, "a" as never),
    ).toThrow(TypeError);
    expect(() =>
      MapperQuery({}).keys("v").oneOf(badAllowed as never, "a" as never),
    ).toThrow(TypeError);

    const hijacked = ["a", "b"];
    (hijacked as unknown as { includes: unknown }).includes = () => {
      throw new Error("includes boom");
    };
    expect(
      MapperQuery({ v: "a" }).keys("v").oneOf(hijacked as never, "a"),
    ).toBe("a");
    expect(
      Mapper.define({ v: Mapper.oneOf(hijacked as never, "a") }).parse({
        v: "a",
      }),
    ).toEqual({ v: "a" });
  });
});

describe("安全加固：防御分支覆盖（1.1.0）", () => {
  function arrayWithLength(read: () => unknown): unknown[] {
    return new Proxy([] as unknown[], {
      get(target, prop, receiver) {
        if (prop === "length") return read();
        return Reflect.get(target, prop, receiver);
      },
    });
  }

  it("resolvePath 直接拒绝非字符串 / 非整数段，normalizeKeys 拒绝非数组候选", () => {
    expect(
      resolvePath({ a: 1 }, [{ toString: () => "a" }] as never),
    ).toBeUndefined();
    expect(resolvePath({ a: 1 }, [1.5] as never)).toBeUndefined();
    expect(resolvePath({ a: 1 }, [-1] as never)).toBeUndefined();
    expect(() => normalizeKeys(null as never)).toThrow(Error);
  });

  it("候选数组 / 路径数组的 length 异常形状统一抛 TypeError", () => {
    expect(() =>
      MapperQuery({}).keys(arrayWithLength(() => "1") as never),
    ).toThrow(TypeError);
    expect(() =>
      MapperQuery({}).keys(arrayWithLength(() => -1) as never),
    ).toThrow(TypeError);
    expect(() =>
      MapperQuery({}).keys([
        arrayWithLength(() => {
          throw new Error("candidate len boom");
        }),
      ] as never),
    ).toThrow(TypeError);
    expect(() =>
      MapperQuery({}).keys([arrayWithLength(() => "2")] as never),
    ).toThrow(TypeError);
  });

  it("选项集合 / map / oneOf 白名单的 length 异常按契约兜底或抛 TypeError", () => {
    expect(
      MapperQuery({ v: "no" })
        .keys("v")
        .bool(false, {
          falseStrings: arrayWithLength(() => {
            throw new Error("list len boom");
          }) as never,
        }),
    ).toBe(false);
    expect(
      MapperQuery({ v: "no" })
        .keys("v")
        .bool(false, {
          falseStrings: arrayWithLength(() => "2") as never,
        }),
    ).toBe(false);

    expect(() =>
      MapperQuery({ v: 1 }).keys("v").int(0, {
        map: arrayWithLength(() => {
          throw new Error("map len boom");
        }) as never,
      }),
    ).toThrow(TypeError);
    expect(() =>
      MapperQuery({ v: 1 }).keys("v").int(0, {
        map: arrayWithLength(() => "2") as never,
      }),
    ).toThrow(TypeError);

    expect(() =>
      Mapper.oneOf(
        arrayWithLength(() => {
          throw new Error("allowed len boom");
        }) as never,
        "a" as never,
      ),
    ).toThrow(TypeError);
    expect(() =>
      Mapper.oneOf(arrayWithLength(() => "2") as never, "a" as never),
    ).toThrow(TypeError);
  });

  it("array 的 length 为非整数 / 负值时按不匹配处理", () => {
    for (const length of ["2", -1, 1.5]) {
      expect(
        Mapper.define({
          items: Mapper.array(Mapper.integer()).optional(),
        }).parse({ items: arrayWithLength(() => length) }),
      ).toEqual({ items: undefined });
    }
  });

  it("字段表 getter 在解析期抛错时记录 invalid field descriptor", () => {
    let reads = 0;
    const fieldMap: Record<string, unknown> = {};
    Object.defineProperty(fieldMap, "a", {
      enumerable: true,
      get() {
        reads += 1;
        if (reads === 1) return Mapper.string();
        throw new Error("field getter boom");
      },
    });
    const schema = Mapper.define(fieldMap as never);
    const err = mapperErrorOf(() => schema.parse({ a: "x" }));
    expect(err.issues[0]).toEqual({
      path: "a",
      message: "invalid field descriptor",
    });
  });
});
