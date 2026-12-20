import { describe, expect, it, vi } from "vitest";
import { MapperError, MapperQuery } from "../index";
import { mapperErrorOf } from "./helpers";

function expectSingleIssue(run: () => unknown): MapperError {
  const err = mapperErrorOf(run);
  expect(err.issues).toHaveLength(1);
  return err;
}

describe("链式 required", () => {
  it("所有候选缺失时抛 MapperError，path 为首个候选路径", () => {
    const err = expectSingleIssue(() =>
      MapperQuery({}).keys("id", ["data", "id"]).required().integer(),
    );
    expect(err.api).toBeUndefined();
    expect(err.issues[0]?.path).toBe("id");
    expect(err.issues[0]?.message).toBe("field missing (tried id / data.id)");
  });

  it("候选存在但类型不符时 message 为类型不符", () => {
    const err = expectSingleIssue(() =>
      MapperQuery({ n: "18" }).keys("n").required().integer(),
    );
    expect(err.issues[0]?.path).toBe("n");
    expect(err.issues[0]?.message).toBe("type mismatch (tried n)");
  });

  it("任一候选命中即满足 required", () => {
    expect(
      MapperQuery({ nickname: undefined, name: "张三" })
        .keys("nickname", "name")
        .required()
        .string(),
    ).toBe("张三");
  });

  it("required 优先于终结器默认值", () => {
    expect(() => MapperQuery({}).keys("n").required().integer(5)).toThrow(
      MapperError,
    );
  });

  it("未声明候选键时 path 为 <query>", () => {
    const err = expectSingleIssue(() => MapperQuery({}).required().integer());
    expect(err.issues[0]?.path).toBe("<query>");
    expect(err.issues[0]?.message).toBe("field missing (no candidate keys declared)");
  });

  it("只有空白字符串候选时归类为字段缺失", () => {
    const err = expectSingleIssue(() =>
      MapperQuery({ id: "   " }).keys("id").required().integer(),
    );
    expect(err.issues[0]?.message).toBe("field missing (tried id)");
  });

  it("空白字符串与非空类型不符同时出现时归类为类型不符", () => {
    const err = expectSingleIssue(() =>
      MapperQuery({ a: "   ", b: "x" }).keys("a", "b").required().integer(),
    );
    expect(err.issues[0]?.message).toBe("type mismatch (tried a / b)");
  });

  it("数字下标路径在 issue 中以点号连接", () => {
    const err = expectSingleIssue(() =>
      MapperQuery({ list: [{}] })
        .keys(["list", 0, "id"] as never)
        .required()
        .string(),
    );
    expect(err.issues[0]?.path).toBe("list.0.id");
  });

  it("exists 不受 required 影响", () => {
    expect(MapperQuery({}).keys("x").required().exists()).toBe(false);
    expect(MapperQuery({ x: 1 }).keys("x").required().exists()).toBe(true);
  });

  it("required 不可变，不影响基础查询", () => {
    const base = MapperQuery({}).keys("n");
    expect(() => base.required().integer()).toThrow(MapperError);
    expect(base.integer(7)).toBe(7);
  });
});

describe("终结器 map 选项", () => {
  it("单个函数作用于解析结果", () => {
    expect(
      MapperQuery({ n: 2 }).keys("n").integer(0, { map: (n) => n * 10 }),
    ).toBe(20);
  });

  it("函数数组按声明顺序执行", () => {
    expect(
      MapperQuery({ s: "a" })
        .keys("s")
        .string("", { map: [(s) => s + "1", (s) => s + "2"] }),
    ).toBe("a12");
  });

  it("空数组原样返回", () => {
    expect(MapperQuery({ s: "a" }).keys("s").string("", { map: [] })).toBe(
      "a",
    );
  });

  it("兜底值也执行 map", () => {
    expect(MapperQuery({}).keys("n").integer(5, { map: (n) => n * 2 })).toBe(10);
  });

  it("required 抛错时不执行 map", () => {
    const fn = vi.fn((n: number) => n * 2);
    expect(() =>
      MapperQuery({}).keys("n").required().integer(0, { map: fn }),
    ).toThrow(MapperError);
    expect(fn).not.toHaveBeenCalled();
  });

  it("map 异常原样抛出", () => {
    const boom = new Error("boom");
    expect(() =>
      MapperQuery({ n: 1 }).keys("n").integer(0, {
        map: () => {
          throw boom;
        },
      }),
    ).toThrow(boom);
  });

  it("abs 先取绝对值再 map，兜底值不取绝对值", () => {
    expect(
      MapperQuery({ n: -3 }).keys("n").abs(0, { map: (n) => n * 10 }),
    ).toBe(30);
    expect(MapperQuery({}).keys("n").abs(-5, { map: (n) => n * 10 })).toBe(
      -50,
    );
  });

  it("覆盖 string / bool / array / record / oneOf / raw", () => {
    expect(
      MapperQuery({ b: "yes" }).keys("b").bool(false, { map: (b) => !b }),
    ).toBe(false);
    expect(
      MapperQuery({ list: [1, 2] })
        .keys("list")
        .array<number>([], { map: (list) => [...list, 3] }),
    ).toEqual([1, 2, 3]);
    expect(
      MapperQuery({ obj: { a: 1 } })
        .keys("obj")
        .record<Record<string, number>>({}, {
          map: (obj) => ({ ...obj, b: 2 }),
        }),
    ).toEqual({ a: 1, b: 2 });
    expect(
      MapperQuery({ v: "a" })
        .keys("v")
        .oneOf(["a", "b"] as const, "a", {
          map: (v) => (v === "a" ? "b" : "a"),
        }),
    ).toBe("b");
    expect(
      MapperQuery({ r: 1 })
        .keys("r")
        .raw<number>(0, { map: (v) => (v ?? 0) + 1 }),
    ).toBe(2);
  });

  it("float 与 number 的 map 选项", () => {
    expect(
      MapperQuery({ n: 1.5 }).keys("n").float(0, { map: (n) => n * 2 }),
    ).toBe(3);
    expect(MapperQuery({}).keys("n").float(1.5, { map: (n) => n * 2 })).toBe(
      3,
    );
    expect(
      MapperQuery({ n: 2.5 }).keys("n").number(0, { map: (n) => n + 1 }),
    ).toBe(3.5);
    expect(MapperQuery({ n: "1.5" }).keys("n").float(0, true)).toBe(1.5);
  });

  it("数字 boolean 简写仍然可用", () => {
    expect(MapperQuery({ n: "18" }).keys("n").integer(0, true)).toBe(18);
  });
});
