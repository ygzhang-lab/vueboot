import { describe, expect, it } from "vitest";
import { MapperQuery } from "../index";

class Box {
  value = 1;
}

describe("record 只接受普通对象", () => {
  const fallback = { fallback: true };

  it("接受 JSON.parse 结果与 null 原型对象", () => {
    const parsed = JSON.parse('{"a":1}') as Record<string, unknown>;
    expect(
      MapperQuery({ v: parsed }).keys("v").record<Record<string, unknown>>(fallback),
    ).toBe(parsed);
    const bare: Record<string, unknown> = Object.create(null);
    bare.a = 1;
    expect(
      MapperQuery({ v: bare }).keys("v").record<Record<string, unknown>>(fallback),
    ).toBe(bare);
  });

  it("Date / Map / Set / class 实例 / 数组 / null / 函数均回退", () => {
    const values: readonly unknown[] = [
      new Date(),
      new Map(),
      new Set(),
      new Box(),
      [],
      null,
      () => 1,
      "obj",
      1,
    ];
    for (const value of values) {
      expect(MapperQuery({ v: value }).keys("v").record(fallback)).toBe(fallback);
    }
  });
});

describe("array 与默认零值", () => {
  it("只校验是数组，不校验元素类型", () => {
    expect(
      MapperQuery({ v: [1, "a", null] })
        .keys("v")
        .array(),
    ).toEqual([1, "a", null]);
    expect(MapperQuery({ v: "not-array" }).keys("v").array()).toEqual([]);
  });

  it("省略默认值时使用各类型零值", () => {
    const empty = MapperQuery({});
    expect(empty.keys("missing").string()).toBe("");
    expect(empty.keys("missing").integer()).toBe(0);
    expect(empty.keys("missing").float()).toBe(0);
    expect(empty.keys("missing").number()).toBe(0);
    expect(empty.keys("missing").bool()).toBe(false);
    expect(empty.keys("missing").array()).toEqual([]);
    expect(empty.keys("missing").record()).toEqual({});
    expect(empty.keys("missing").raw()).toBeUndefined();
  });
});

describe("oneOf", () => {
  it("命中白名单", () => {
    expect(
      MapperQuery({ v: "b" })
        .keys("v")
        .oneOf(["a", "b"] as const, "a"),
    ).toBe("b");
    expect(
      MapperQuery({ v: 2 })
        .keys("v")
        .oneOf([1, 2, 3] as const, 1),
    ).toBe(2);
  });

  it("非白名单值回退 defaultVal", () => {
    expect(
      MapperQuery({ v: "c" })
        .keys("v")
        .oneOf(["a", "b"] as const, "a"),
    ).toBe("a");
    expect(
      MapperQuery({})
        .keys("missing")
        .oneOf(["a", "b"] as const, "b"),
    ).toBe("b");
  });

  it("defaultVal 不在白名单内时抛 TypeError", () => {
    expect(() =>
      MapperQuery({ v: "a" }).keys("v").oneOf<"a" | "b">(["a"], "b"),
    ).toThrow(TypeError);
  });

  it("允许列表为空且给了 defaultVal 时抛 TypeError", () => {
    expect(() => MapperQuery({ v: "a" }).keys("v").oneOf([], "a")).toThrow(TypeError);
  });
});

describe("raw 与 exists", () => {
  it("raw 把 null / undefined 都视为缺失", () => {
    expect(MapperQuery({ v: null }).keys("v").raw<unknown>("兜底")).toBe("兜底");
    expect(MapperQuery({ v: undefined }).keys("v").raw<unknown>("兜底")).toBe("兜底");
    expect(MapperQuery({}).keys("missing").raw<unknown>("兜底")).toBe("兜底");
    expect(MapperQuery({ v: 0 }).keys("v").raw<unknown>("兜底")).toBe(0);
    expect(MapperQuery({ v: false }).keys("v").raw<unknown>("兜底")).toBe(false);
  });

  it("exists 不校验类型，0 / false / 空串都算存在", () => {
    expect(MapperQuery({ v: 0 }).keys("v").exists()).toBe(true);
    expect(MapperQuery({ v: false }).keys("v").exists()).toBe(true);
    expect(MapperQuery({ v: "" }).keys("v").exists()).toBe(true);
    expect(MapperQuery({}).keys("missing").exists()).toBe(false);
    expect(MapperQuery({ v: null }).keys("v").exists()).toBe(false);
  });

  it("exists 与终结函数的回退判定不等价", () => {
    const query = MapperQuery({ v: "   " }).keys("v");
    expect(query.exists()).toBe(true);
    expect(query.string("兜底", { emptyAsInvalid: true })).toBe("兜底");
  });
});

describe("abs", () => {
  it("对解析值取绝对值，缺失时默认值原样返回", () => {
    expect(MapperQuery({ v: -3 }).keys("v").abs()).toBe(3);
    expect(MapperQuery({ v: -3.5 }).keys("v").abs()).toBe(3.5);
    // 默认值是兜底值，不再二次取绝对值
    expect(MapperQuery({}).keys("missing").abs(-5)).toBe(-5);
    expect(MapperQuery({}).keys("missing").abs()).toBe(0);
  });

  it("支持 coerce 与候选回退", () => {
    expect(MapperQuery({ v: "-8" }).keys("v").abs(0, { coerce: true })).toBe(8);
    expect(MapperQuery({ v: "-8" }).keys("v").abs(0, true)).toBe(8);
    expect(
      MapperQuery({ a: "not-a-number", b: -2 }).keys("a", "b").abs(-9),
    ).toBe(2);
  });
});

describe("integer 取整选项", () => {
  it("默认按 trunc 截断浮点数", () => {
    expect(MapperQuery({ v: 1.9 }).keys("v").integer()).toBe(1);
    expect(MapperQuery({ v: -1.9 }).keys("v").integer()).toBe(-1);
    expect(MapperQuery({ v: 1 }).keys("v").integer()).toBe(1);
  });

  it("支持 floor / ceil / round 策略", () => {
    expect(
      MapperQuery({ v: 1.2 }).keys("v").integer(0, { roundMode: "floor" }),
    ).toBe(1);
    expect(
      MapperQuery({ v: -1.2 }).keys("v").integer(0, { roundMode: "floor" }),
    ).toBe(-2);
    expect(
      MapperQuery({ v: 1.2 }).keys("v").integer(0, { roundMode: "ceil" }),
    ).toBe(2);
    expect(
      MapperQuery({ v: 1.5 }).keys("v").integer(0, { roundMode: "round" }),
    ).toBe(2);
    expect(
      MapperQuery({ v: -1.5 }).keys("v").integer(0, { roundMode: "round" }),
    ).toBe(-1);
  });

  it("coerce 字符串小数同样按 roundMode 取整", () => {
    expect(
      MapperQuery({ v: "1.9" }).keys("v").integer(0, { coerce: true }),
    ).toBe(1);
    expect(
      MapperQuery({ v: "1.2" })
        .keys("v")
        .integer(0, { coerce: true, roundMode: "ceil" }),
    ).toBe(2);
  });

  it("非有限数字仍不匹配，回退默认值", () => {
    expect(
      MapperQuery({ v: Number.NaN }).keys("v").integer(7),
    ).toBe(7);
    expect(
      MapperQuery({ v: Number.POSITIVE_INFINITY }).keys("v").integer(7),
    ).toBe(7);
  });

  it("缺失时的兜底值同样按 roundMode 取整", () => {
    expect(MapperQuery({}).keys("missing").integer(1.9)).toBe(1);
    expect(
      MapperQuery({}).keys("missing").integer(1.2, { roundMode: "ceil" }),
    ).toBe(2);
  });

  it("舍入到 -0 时归一为 0", () => {
    const result = MapperQuery({ v: -0.4 }).keys("v").integer();
    expect(result).toBe(0);
    expect(Object.is(result, -0)).toBe(false);
  });

  it("map 在取整之后执行", () => {
    expect(
      MapperQuery({ v: 1.9 })
        .keys("v")
        .integer(0, { map: (n) => n * 10 }),
    ).toBe(10);
  });

  it("未知 roundMode 抛 TypeError", () => {
    expect(() =>
      MapperQuery({ v: 1 }).keys("v").integer(0, {
        roundMode: "banker" as unknown as "round",
      }),
    ).toThrow(TypeError);
  });

  it("int 是 integer 的废弃别名，行为一致", () => {
    expect(MapperQuery({ v: 1.9 }).keys("v").int()).toBe(1);
    expect(
      MapperQuery({ v: -1.2 }).keys("v").int(0, { roundMode: "floor" }),
    ).toBe(-2);
  });
});

describe("float 精度选项", () => {
  it("省略 precision 时保留全部小数", () => {
    expect(MapperQuery({ v: 1.2345 }).keys("v").float()).toBe(1.2345);
    expect(MapperQuery({ v: 1.2345 }).keys("v").float(0, {})).toBe(1.2345);
  });

  it("默认按四舍五入保留指定小数位", () => {
    expect(MapperQuery({ v: 1.24 }).keys("v").float(0, { precision: 1 })).toBe(1.2);
    expect(MapperQuery({ v: 1.25 }).keys("v").float(0, { precision: 1 })).toBe(1.3);
    // Math.round 对 .5 向正无穷
    expect(MapperQuery({ v: -1.25 }).keys("v").float(0, { precision: 1 })).toBe(-1.2);
    expect(MapperQuery({ v: 1.2345 }).keys("v").float(0, { precision: 2 })).toBe(1.23);
  });

  it("支持 trunc / floor / ceil 策略", () => {
    expect(
      MapperQuery({ v: 1.29 }).keys("v").float(0, { precision: 1, roundMode: "trunc" }),
    ).toBe(1.2);
    expect(
      MapperQuery({ v: -1.29 }).keys("v").float(0, { precision: 1, roundMode: "trunc" }),
    ).toBe(-1.2);
    expect(
      MapperQuery({ v: -1.21 }).keys("v").float(0, { precision: 1, roundMode: "floor" }),
    ).toBe(-1.3);
    expect(
      MapperQuery({ v: 1.21 }).keys("v").float(0, { precision: 1, roundMode: "ceil" }),
    ).toBe(1.3);
  });

  it("precision 为 0 时取整", () => {
    expect(MapperQuery({ v: 1.5 }).keys("v").float(0, { precision: 0 })).toBe(2);
    expect(
      MapperQuery({ v: 1.5 }).keys("v").float(0, { precision: 0, roundMode: "floor" }),
    ).toBe(1);
  });

  it("只给 roundMode 不给 precision 时不处理", () => {
    expect(
      MapperQuery({ v: 1.29 }).keys("v").float(0, { roundMode: "ceil" }),
    ).toBe(1.29);
  });

  it("coerce 解析出的值同样按精度处理", () => {
    expect(
      MapperQuery({ v: "1.2345" }).keys("v").float(0, { coerce: true, precision: 2 }),
    ).toBe(1.23);
  });

  it("缺失时的兜底值同样按精度处理", () => {
    expect(
      MapperQuery({}).keys("missing").float(1.236, { precision: 2 }),
    ).toBe(1.24);
  });

  it("安全整数原样返回，溢出时按方向钳制为安全整数边界", () => {
    expect(
      MapperQuery({ v: Number.MAX_SAFE_INTEGER })
        .keys("v")
        .float(0, { precision: 2 }),
    ).toBe(Number.MAX_SAFE_INTEGER);
    expect(
      MapperQuery({ v: 1e308 }).keys("v").float(0, { precision: 2 }),
    ).toBe(Number.MAX_SAFE_INTEGER);
    expect(
      MapperQuery({ v: -1e308 }).keys("v").float(0, { precision: 2 }),
    ).toBe(Number.MIN_SAFE_INTEGER);
    expect(
      MapperQuery({ v: 1e20 }).keys("v").float(0, { precision: 2 }),
    ).toBe(Number.MAX_SAFE_INTEGER);
    expect(
      MapperQuery({ v: -1e20 }).keys("v").float(0, { precision: 2 }),
    ).toBe(Number.MIN_SAFE_INTEGER);
  });

  it("舍入到 -0 时归一为 0", () => {
    const result = MapperQuery({ v: -0.004 }).keys("v").float(0, { precision: 2 });
    expect(result).toBe(0);
    expect(Object.is(result, -0)).toBe(false);
  });

  it("map 在舍入之后执行", () => {
    expect(
      MapperQuery({ v: 1.2345 })
        .keys("v")
        .float(0, { precision: 2, map: (v) => v * 10 }),
    ).toBe(12.3);
  });

  it("precision 非数字抛 TypeError，非 0..100 整数抛 RangeError", () => {
    const query = MapperQuery({ v: 1 });
    expect(() =>
      query.float(0, { precision: "2" as unknown as number }),
    ).toThrow(TypeError);
    expect(() => query.float(0, { precision: -1 })).toThrow(RangeError);
    expect(() => query.float(0, { precision: 1.5 })).toThrow(RangeError);
    expect(() => query.float(0, { precision: 101 })).toThrow(RangeError);
    expect(() => query.float(0, { precision: Number.NaN })).toThrow(RangeError);
    expect(() => query.float(0, { precision: Number.POSITIVE_INFINITY })).toThrow(
      RangeError,
    );
  });

  it("未知 roundMode 抛 TypeError", () => {
    expect(() =>
      MapperQuery({ v: 1 }).keys("v").float(0, {
        precision: 2,
        roundMode: "banker" as unknown as "round",
      }),
    ).toThrow(TypeError);
  });

  it("number 不参与精度处理，integer 走取整而非精度", () => {
    expect(
      MapperQuery({ v: 1.2345 })
        .keys("v")
        .number(0, { precision: 2 } as unknown as { coerce: boolean }),
    ).toBe(1.2345);
    expect(
      MapperQuery({ v: 1.9 })
        .keys("v")
        .integer(0, { coerce: true }),
    ).toBe(1);
  });
});
