import { describe, expect, it } from "vitest";
import { DEFAULT_FALSE_STRINGS, DEFAULT_TRUE_STRINGS, MapperQuery } from "../index";

const FLOAT_ACCEPTS: ReadonlyArray<readonly [unknown, number]> = [
  ["18", 18],
  [" 3.14 ", 3.14],
  ["-0.5", -0.5],
  ["1e3", 1000],
  [18, 18],
  [3.5, 3.5],
  [0, 0],
];

const FLOAT_REJECTS: readonly unknown[] = [
  "0x10",
  "0b101",
  "0o17",
  "Infinity",
  "NaN",
  "1e400",
  "-1e400",
  "1_000",
  "+1",
  ".5",
  "5.",
  "",
  "   ",
  true,
  false,
  null,
  undefined,
  [],
  {},
  // number 分支同样只接受有限数字
  Number.NaN,
  Number.POSITIVE_INFINITY,
];

describe("数字 coerce 只认 JSON 数字字面量", () => {
  it("接受合法写法", () => {
    for (const [raw, expected] of FLOAT_ACCEPTS) {
      expect(MapperQuery({ v: raw }).keys("v").float(-1, { coerce: true })).toBe(
        expected,
      );
    }
  });

  it("指数写法按数值比较", () => {
    expect(
      MapperQuery({ v: "1.5E-3" }).keys("v").float(-1, { coerce: true }),
    ).toBeCloseTo(0.0015, 10);
  });

  it("拒绝非 JSON 数字字面量", () => {
    for (const raw of FLOAT_REJECTS) {
      expect(MapperQuery({ v: raw }).keys("v").float(-1, { coerce: true })).toBe(
        -1,
      );
      expect(MapperQuery({ v: raw }).keys("v").integer(-1, { coerce: true })).toBe(
        -1,
      );
      expect(
        MapperQuery({ v: raw }).keys("v").number(-1, { coerce: true }),
      ).toBe(-1);
    }
  });

  it("integer() 对小数按默认 trunc 取整，int() 别名行为一致", () => {
    expect(
      MapperQuery({ v: "3.5" }).keys("v").integer(-1, { coerce: true }),
    ).toBe(3);
    expect(
      MapperQuery({ v: "3.0" }).keys("v").integer(-1, { coerce: true }),
    ).toBe(3);
    expect(MapperQuery({ v: "3.5" }).keys("v").int(-1, { coerce: true })).toBe(
      3,
    );
  });

  it("选项对象省略 coerce 时按严格模式处理", () => {
    expect(MapperQuery({ v: "1.5" }).keys("v").float(-1, {})).toBe(-1);
    expect(MapperQuery({ v: 1.5 }).keys("v").float(-1, {})).toBe(1.5);
  });

  it("未开 coerce 时数字字符串一律回退，数字仍命中", () => {
    expect(MapperQuery({ v: "18" }).keys("v").integer(7)).toBe(7);
    expect(MapperQuery({ v: 18 }).keys("v").integer(7)).toBe(18);
    expect(MapperQuery({ v: "3.14" }).keys("v").float(7)).toBe(7);
    expect(MapperQuery({ v: Number.NaN }).keys("v").float(7)).toBe(7);
    expect(MapperQuery({ v: Number.POSITIVE_INFINITY }).keys("v").float(7)).toBe(
      7,
    );
  });
});

const BOOL_TRUE_STRINGS: readonly unknown[] = [
  "true",
  "1",
  "t",
  "on",
  "yes",
  "y",
  " TRUE ",
  "Yes",
  "ON",
];

const BOOL_FALSE_STRINGS: readonly unknown[] = [
  "false",
  "0",
  "f",
  "off",
  "no",
  "n",
  " FALSE ",
  "No",
  "OFF",
];

describe("bool 宽松转换", () => {
  it("默认字符串集合按 trim + 小写命中", () => {
    for (const raw of BOOL_TRUE_STRINGS) {
      expect(MapperQuery({ v: raw }).keys("v").bool(false)).toBe(true);
    }
    for (const raw of BOOL_FALSE_STRINGS) {
      expect(MapperQuery({ v: raw }).keys("v").bool(true)).toBe(false);
    }
  });

  it("未命中的非空字符串按 true，空串与纯空白为 false", () => {
    expect(MapperQuery({ v: "maybe" }).keys("v").bool(false)).toBe(true);
    expect(MapperQuery({ v: "2" }).keys("v").bool(false)).toBe(true);
    expect(MapperQuery({ v: "" }).keys("v").bool(true)).toBe(false);
    expect(MapperQuery({ v: "   " }).keys("v").bool(true)).toBe(false);
  });

  it("布尔值原样返回", () => {
    expect(MapperQuery({ v: true }).keys("v").bool(false)).toBe(true);
    expect(MapperQuery({ v: false }).keys("v").bool(true)).toBe(false);
  });

  it("数字非零为 true，0 / -0 / NaN 为 false", () => {
    expect(MapperQuery({ v: 1 }).keys("v").bool(false)).toBe(true);
    expect(MapperQuery({ v: -1 }).keys("v").bool(false)).toBe(true);
    expect(MapperQuery({ v: 2.5 }).keys("v").bool(false)).toBe(true);
    expect(MapperQuery({ v: 0 }).keys("v").bool(true)).toBe(false);
    expect(MapperQuery({ v: -0 }).keys("v").bool(true)).toBe(false);
    expect(MapperQuery({ v: Number.NaN }).keys("v").bool(true)).toBe(false);
  });

  it("null / undefined / 缺失回退 defaultVal，而不是 false", () => {
    expect(MapperQuery({ v: null }).keys("v").bool(true)).toBe(true);
    expect(MapperQuery({ v: undefined }).keys("v").bool(true)).toBe(true);
    expect(MapperQuery({}).keys("missing").bool(true)).toBe(true);
    expect(MapperQuery({}).keys("missing").bool()).toBe(false);
  });

  it("多候选：前一个缺失时回退到下一个候选", () => {
    expect(MapperQuery({ a: null, b: "no" }).keys("a", "b").bool(true)).toBe(
      false,
    );
    expect(MapperQuery({ a: null, b: "yes" }).keys("a", "b").bool(false)).toBe(
      true,
    );
  });

  it("对象与包装对象走 valueOf", () => {
    expect(MapperQuery({ v: new Boolean(false) }).keys("v").bool(true)).toBe(
      false,
    );
    expect(MapperQuery({ v: new String("no") }).keys("v").bool(true)).toBe(false);
    expect(MapperQuery({ v: new Number(0) }).keys("v").bool(true)).toBe(false);
    expect(MapperQuery({ v: new Number(5) }).keys("v").bool(false)).toBe(true);
    expect(MapperQuery({ v: {} }).keys("v").bool(false)).toBe(true);
    expect(MapperQuery({ v: [] }).keys("v").bool(false)).toBe(true);
  });

  it("valueOf 返回 null / undefined 时按 true 处理", () => {
    const nullObject = { valueOf: () => null };
    const undefinedObject = { valueOf: () => undefined };
    expect(MapperQuery({ v: nullObject }).keys("v").bool(false)).toBe(true);
    expect(MapperQuery({ v: undefinedObject }).keys("v").bool(false)).toBe(true);
  });

  it("bigint 非零为 true、0n 为 false", () => {
    expect(MapperQuery({ v: 1n }).keys("v").bool(false)).toBe(true);
    expect(MapperQuery({ v: 0n }).keys("v").bool(true)).toBe(false);
  });

  it("函数 / symbol 等无法归一的非空值按 true 处理", () => {
    const fn = (): number => 1;
    expect(MapperQuery({ v: fn }).keys("v").bool(false)).toBe(true);
    expect(MapperQuery({ v: Symbol("x") }).keys("v").bool(false)).toBe(true);
  });

  it("valueOf 抛错时按 true 处理", () => {
    const hostile = {
      valueOf(): unknown {
        throw new Error("boom");
      },
    };
    expect(MapperQuery({ v: hostile }).keys("v").bool(false)).toBe(true);
  });

  it("自定义集合整体覆盖默认集合", () => {
    const options = {
      trueStrings: ["ok", "open"],
      falseStrings: ["ko", "closed"],
    };
    expect(MapperQuery({ v: " OK " }).keys("v").bool(false, options)).toBe(true);
    expect(MapperQuery({ v: "closed" }).keys("v").bool(true, options)).toBe(
      false,
    );
    // 默认 false 集合被覆盖："no" 不再命中，按未知非空字符串处理 → true
    expect(MapperQuery({ v: "no" }).keys("v").bool(false, options)).toBe(true);
  });

  it("默认集合常量可复用，未覆盖的一侧仍按默认值", () => {
    expect(DEFAULT_TRUE_STRINGS).toContain("on");
    expect(DEFAULT_FALSE_STRINGS).toContain("off");
    const options = { falseStrings: [...DEFAULT_FALSE_STRINGS, "nein"] };
    expect(MapperQuery({ v: "nein" }).keys("v").bool(true, options)).toBe(false);
    expect(MapperQuery({ v: "on" }).keys("v").bool(false, options)).toBe(true);
  });

  it("真假集合同时命中时以假集合为准", () => {
    expect(
      MapperQuery({ v: "both" })
        .keys("v")
        .bool(true, { trueStrings: ["both"], falseStrings: ["both"] }),
    ).toBe(false);
  });

  it("自定义集合元素不做 trim / 小写归一化，按原值比对", () => {
    expect(
      MapperQuery({ v: "ko" })
        .keys("v")
        .bool(true, { trueStrings: [], falseStrings: ["KO"] }),
    ).toBe(true);
  });
});

describe("string 选项", () => {
  it("trim 返回裁剪后的值", () => {
    expect(
      MapperQuery({ v: "  a  " }).keys("v").string("", { trim: true }),
    ).toBe("a");
  });

  it("只传 emptyAsInvalid 时 trim 仍默认为 true", () => {
    expect(
      MapperQuery({ v: "  a  " })
        .keys("v")
        .string("", { emptyAsInvalid: true }),
    ).toBe("a");
  });

  it("emptyAsInvalid 按 trim 后判空，并回退下一候选", () => {
    expect(
      MapperQuery({ a: "   ", b: "B" })
        .keys("a", "b")
        .string("", { emptyAsInvalid: true }),
    ).toBe("B");
    expect(
      MapperQuery({ a: "   " })
        .keys("a")
        .string("兜底", { emptyAsInvalid: true }),
    ).toBe("兜底");
  });

  it("trim 关闭时返回原文，但仍按空白判无效", () => {
    expect(
      MapperQuery({ v: "  a  " }).keys("v").string("", { trim: false }),
    ).toBe("  a  ");
    expect(
      MapperQuery({ v: "   " })
        .keys("v")
        .string("兜底", { trim: false, emptyAsInvalid: true }),
    ).toBe("兜底");
  });

  it("空串在默认选项下是合法值", () => {
    expect(MapperQuery({ v: "" }).keys("v").string("兜底")).toBe("");
  });
});
