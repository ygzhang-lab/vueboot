import { describe, expect, it } from "vitest";
import {
  assertArray,
  assertNumber,
  assertPrecision,
  assertRangeNumber,
  assertRecord,
  assertRecordArray,
  assertString,
} from "../index";

describe("assertString", () => {
  it("字符串通过，非字符串抛 TypeError", () => {
    expect(() => assertString("a")).not.toThrow();
    expect(() => assertString(1)).toThrow(TypeError);
    expect(() => assertString(null)).toThrow(TypeError);
  });

  it("默认允许空字符串，allowEmpty 为 false 时抛 RangeError", () => {
    expect(() => assertString("")).not.toThrow();
    expect(() => assertString("", { allowEmpty: false })).toThrow(RangeError);
    // 空白字符串长度大于 0，不算空
    expect(() => assertString(" ", { allowEmpty: false })).not.toThrow();
  });

  it("消息包含来源路径", () => {
    expect(() =>
      assertString(1, { from: "createUser.name" }),
    ).toThrow("[helper] createUser.name: 必须是字符串");
  });

  it("message 覆盖消息正文，前缀与来源保留", () => {
    expect(() =>
      assertString(1, { from: "createUser.name", message: "必须是名称字符串" }),
    ).toThrow("[helper] createUser.name: 必须是名称字符串");
    expect(() => assertString(1, { message: "自定义消息" })).toThrow(
      "[helper] 自定义消息",
    );
  });
});

describe("assertNumber", () => {
  it("number 通过（含 NaN / Infinity），其它类型抛 TypeError", () => {
    expect(() => assertNumber(1)).not.toThrow();
    expect(() => assertNumber(Number.NaN)).not.toThrow();
    expect(() => assertNumber(Number.POSITIVE_INFINITY)).not.toThrow();
    expect(() => assertNumber("1")).toThrow(TypeError);
  });
});

describe("assertRangeNumber", () => {
  it("合法区间通过，min > max 抛 RangeError", () => {
    expect(() => assertRangeNumber(1, 2)).not.toThrow();
    expect(() => assertRangeNumber(1, 1)).not.toThrow();
    expect(() => assertRangeNumber(2, 1)).toThrow(RangeError);
    expect(() => assertRangeNumber(2, 1, { from: "range" })).toThrow(
      "[helper] range: min 不能大于 max",
    );
  });

  it("NaN 边界抛 RangeError，消息与 min > max 区分", () => {
    expect(() => assertRangeNumber(Number.NaN, 1)).toThrow(
      "[helper] min 和 max 必须是有效数字",
    );
    expect(() => assertRangeNumber(1, Number.NaN)).toThrow(
      "[helper] min 和 max 必须是有效数字",
    );
  });
});

describe("assertPrecision", () => {
  it("0 到 100 的整数通过，否则抛 RangeError", () => {
    expect(() => assertPrecision(0)).not.toThrow();
    expect(() => assertPrecision(100)).not.toThrow();
    expect(() => assertPrecision(-1)).toThrow(RangeError);
    expect(() => assertPrecision(1.5)).toThrow(RangeError);
    expect(() => assertPrecision(101)).toThrow(RangeError);
    expect(() => assertPrecision(Number.NaN)).toThrow(RangeError);
  });

  it("非数字类型抛 TypeError", () => {
    expect(() => assertPrecision("2" as unknown as number)).toThrow(TypeError);
    expect(() => assertPrecision(null as unknown as number)).toThrow(TypeError);
  });
});

describe("assertArray", () => {
  it("数组通过，其它值抛 TypeError", () => {
    expect(() => assertArray([])).not.toThrow();
    expect(() => assertArray([1])).not.toThrow();
    expect(() => assertArray(null)).toThrow(TypeError);
    expect(() => assertArray({})).toThrow(TypeError);
  });

  it("allowEmpty 为 false 时空数组抛 RangeError", () => {
    expect(() => assertArray([], { allowEmpty: false })).toThrow(RangeError);
    expect(() => assertArray([1], { allowEmpty: false })).not.toThrow();
    // 稀疏数组按 length 判断，不算空
    expect(() => assertArray(new Array(3), { allowEmpty: false })).not.toThrow();
  });
});

describe("assertRecord", () => {
  it("普通对象通过，非普通对象抛 TypeError", () => {
    expect(() => assertRecord({})).not.toThrow();
    expect(() => assertRecord({ a: 1 })).not.toThrow();
    expect(() => assertRecord(Object.create(null))).not.toThrow();
    expect(() => assertRecord([])).toThrow(TypeError);
    expect(() => assertRecord(null)).toThrow(TypeError);
    expect(() => assertRecord(new Date())).toThrow(TypeError);
  });

  it("allowEmpty 为 false 时空对象抛 RangeError", () => {
    expect(() => assertRecord({}, { allowEmpty: false })).toThrow(RangeError);
    expect(() => assertRecord({ a: 1 }, { allowEmpty: false })).not.toThrow();
    expect(() =>
      assertRecord(Object.create(null), { allowEmpty: false }),
    ).toThrow(RangeError);
  });
});

describe("assertRecordArray", () => {
  it("普通对象数组通过", () => {
    expect(() => assertRecordArray([])).not.toThrow();
    expect(() => assertRecordArray([{ a: 1 }, { b: 2 }])).not.toThrow();
  });

  it("非数组或含非普通对象元素抛 TypeError", () => {
    expect(() => assertRecordArray(null)).toThrow(TypeError);
    expect(() => assertRecordArray({})).toThrow(TypeError);
    expect(() => assertRecordArray([{ a: 1 }, 1])).toThrow(TypeError);
    expect(() => assertRecordArray([new Date()])).toThrow(TypeError);
  });

  it("allowEmpty 默认允许空数组，显式 false 时抛 RangeError", () => {
    expect(() => assertRecordArray([], { allowEmpty: true })).not.toThrow();
    expect(() => assertRecordArray([], {})).not.toThrow();
    expect(() => assertRecordArray([], { allowEmpty: false })).toThrow(
      RangeError,
    );
  });

  it("allowEmpty 只约束数组本身，不下传到元素", () => {
    expect(() =>
      assertRecordArray([{}], { allowEmpty: false }),
    ).not.toThrow();
  });

  it("元素错误消息带下标", () => {
    expect(() => assertRecordArray([{ a: 1 }, 1], { from: "list" })).toThrow(
      "[helper] list[1]: 必须是普通对象",
    );
    expect(() => assertRecordArray([1], { from: "createUser.list" })).toThrow(
      "[helper] createUser.list[0]: 必须是普通对象",
    );
  });

  it("message 覆盖元素错误正文", () => {
    expect(() =>
      assertRecordArray([1], { from: "list", message: "列表格式错误" }),
    ).toThrow("[helper] list[0]: 列表格式错误");
  });
});

describe("类型收窄", () => {
  it("断言通过后 TypeScript 收窄参数类型", () => {
    const str: unknown = "a";
    assertString(str);
    const asString: string = str;

    const num: unknown = 1;
    assertNumber(num);
    const asNumber: number = num;

    const list: unknown = [1];
    assertArray(list);
    const asArray: unknown[] = list;

    const record: unknown = { a: 1 };
    assertRecord(record);
    const asRecord: Record<string, unknown> = record;

    const records: unknown = [{ a: 1 }];
    assertRecordArray(records);
    const asRecords: Array<Record<string, unknown>> = records;

    expect([asString, asNumber, asArray, asRecord, asRecords]).toHaveLength(5);
  });
});

describe("入参兜底", () => {
  it("assertRangeNumber 对非数字边界抛 TypeError", () => {
    expect(() =>
      assertRangeNumber(Symbol("min") as unknown as number, 1),
    ).toThrow(TypeError);
    expect(() => assertRangeNumber(1, null as unknown as number)).toThrow(
      TypeError,
    );
    expect(() => assertRangeNumber("1" as unknown as number, 2)).toThrow(
      TypeError,
    );
    expect(() =>
      assertRangeNumber(Symbol("min") as unknown as number, 1),
    ).toThrow("[helper] min 和 max 必须是数字");
  });

  it("options 传入非对象时仍保持 TypeError 与 [helper] 前缀", () => {
    for (const run of [
      () => assertString(1, Symbol("fn") as unknown as { from?: string }),
      () => assertNumber("1", null as unknown as { from?: string }),
      () =>
        assertArray(null, Symbol("fn") as unknown as { allowEmpty?: boolean }),
      () =>
        assertRecord(1, Symbol("fn") as unknown as { allowEmpty?: boolean }),
    ]) {
      expect(run).toThrow(TypeError);
      expect(run).toThrow(/^\[helper\]/);
    }
  });

  it("allowEmpty 传入非布尔值时按默认允许为空处理", () => {
    expect(() =>
      assertArray([], { allowEmpty: undefined }),
    ).not.toThrow();
    expect(() =>
      assertArray([], { allowEmpty: null as unknown as boolean }),
    ).not.toThrow();
  });
});