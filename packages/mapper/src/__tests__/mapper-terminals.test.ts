import { describe, expect, it } from "vitest";
import { MapperQuery } from "../index";

class Box {
  value = 1;
}

describe("record 只认 plain object", () => {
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
    expect(empty.keys("missing").int()).toBe(0);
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
    expect(
      MapperQuery({ a: "not-a-number", b: -2 }).keys("a", "b").abs(-9),
    ).toBe(2);
  });
});
