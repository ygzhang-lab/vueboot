import { describe, expect, it } from "vitest";
import {
  assertArray,
  assertInteger,
  assertNumber,
  assertPrecision,
  assertRangeNumber,
  assertRecord,
  assertRecordArray,
  assertScope,
  assertString,
  assertToArray,
  assertToInteger,
  assertToNumber,
  assertToPrecision,
  assertToRangeNumber,
  assertToRecord,
  assertToRecordArray,
  assertToScope,
  assertToString,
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
  it("有限 number 通过；NaN / ±Infinity 抛 RangeError；其它类型抛 TypeError", () => {
    expect(() => assertNumber(1)).not.toThrow();
    expect(() => assertNumber(0)).not.toThrow();
    expect(() => assertNumber(-1.5)).not.toThrow();
    expect(() => assertNumber(Number.NaN)).toThrow(RangeError);
    expect(() => assertNumber(Number.NaN)).toThrow("[helper] 必须是有限数字");
    expect(() => assertNumber(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => assertNumber(Number.NEGATIVE_INFINITY)).toThrow(RangeError);
    expect(() => assertNumber("1")).toThrow(TypeError);
    expect(() => assertNumber(1n)).toThrow(TypeError);
  });

  it("默认严格模式不转字符串，coerce: true 仅接受严格 JSON 数字字符串", () => {
    expect(() => assertNumber("18")).toThrow(TypeError);
    expect(() => assertNumber("18", { coerce: false })).toThrow(TypeError);
    expect(() => assertNumber("18", { coerce: true })).not.toThrow();
    expect(() => assertNumber("3.14", { coerce: true })).not.toThrow();
    expect(() => assertNumber("-1e3", { coerce: true })).not.toThrow();
    expect(() => assertNumber("-0", { coerce: true })).not.toThrow();
    expect(() => assertNumber("1E+3", { coerce: true })).not.toThrow();

    // 只认 JSON 数字文法，且结果必须有限
    const rejected = [
      "0x10",
      "0b101",
      "Infinity",
      "-Infinity",
      "NaN",
      "1_000",
      "+1",
      ".5",
      "5.",
      "",
      " ",
      " 18",
      "18 ",
      "01",
      "-01",
      "1e999",
    ];
    for (const value of rejected) {
      expect(() => assertNumber(value, { coerce: true })).toThrow();
    }
    expect(() => assertNumber("1e999", { coerce: true })).toThrow(RangeError);
    expect(() => assertNumber("04", { coerce: true, from: "age" })).toThrow(
      "[helper] age: 必须是数字",
    );

    // coerce 只有布尔 true 生效，非布尔按严格模式处理
    expect(() =>
      assertNumber("18", { coerce: "true" as unknown as boolean }),
    ).toThrow(TypeError);
    expect(() =>
      assertNumber("18", { coerce: 1 as unknown as boolean }),
    ).toThrow(TypeError);

    // options 为抛错 getter / 已撤销 Proxy 时 coerce 按 false 处理
    const throwingCoerce = Object.defineProperty({}, "coerce", {
      get() {
        throw new Error("coerce boom");
      },
    });
    expect(() => assertNumber("18", throwingCoerce)).toThrow(TypeError);
    const revoked = Proxy.revocable({ coerce: true }, {});
    revoked.revoke();
    expect(() =>
      assertNumber("18", revoked.proxy as { coerce?: boolean }),
    ).toThrow(TypeError);
  });
});

describe("assertInteger", () => {
  it("有限整数通过，非整数 / 非有限 / 非数字抛约定错误", () => {
    expect(() => assertInteger(0)).not.toThrow();
    expect(() => assertInteger(42)).not.toThrow();
    expect(() => assertInteger(-7)).not.toThrow();
    expect(() => assertInteger(Number.MAX_SAFE_INTEGER)).not.toThrow();
    // 按 Number.isInteger 判定，不要求安全整数范围
    expect(() => assertInteger(1e20)).not.toThrow();

    expect(() => assertInteger(1.5)).toThrow(RangeError);
    expect(() => assertInteger(1.5)).toThrow("[helper] 必须是整数");
    expect(() => assertInteger(Number.NaN)).toThrow(RangeError);
    expect(() => assertInteger(Number.NaN)).toThrow("[helper] 必须是有限数字");
    expect(() => assertInteger(Number.POSITIVE_INFINITY)).toThrow(
      "[helper] 必须是有限数字",
    );
    expect(() => assertInteger("42")).toThrow(TypeError);
    expect(() => assertInteger("42")).toThrow("[helper] 必须是整数");
    expect(() => assertInteger(null)).toThrow(TypeError);
    expect(() =>
      assertInteger(1.5, { from: "page", message: "必须是整数页码" }),
    ).toThrow("[helper] page: 必须是整数页码");
    expect(() =>
      assertInteger(1.5, { from: "page" }),
    ).toThrow("[helper] page: 必须是整数");
  });

  it("coerce: true 接受 JSON 数字字符串并按其数值判断整数", () => {
    expect(() => assertInteger("42", { coerce: true })).not.toThrow();
    expect(() => assertInteger("-7", { coerce: true })).not.toThrow();
    expect(() => assertInteger("1e2", { coerce: true })).not.toThrow();
    expect(() => assertInteger("3.0", { coerce: true })).not.toThrow();
    expect(() => assertInteger("-0", { coerce: true })).not.toThrow();

    expect(() => assertInteger("3.5", { coerce: true })).toThrow(RangeError);
    expect(() => assertInteger("3.5", { coerce: true })).toThrow(
      "[helper] 必须是整数",
    );
    expect(() => assertInteger("1e999", { coerce: true })).toThrow(
      "[helper] 必须是有限数字",
    );
    for (const value of ["0x10", "0b101", "+1", ".5", "5.", "", " 42", "01"]) {
      expect(() => assertInteger(value, { coerce: true })).toThrow(TypeError);
    }
    // 非布尔 coerce 与抛错 getter 按严格模式处理
    expect(() =>
      assertInteger("42", { coerce: "true" as unknown as boolean }),
    ).toThrow(TypeError);
    const throwingCoerce = Object.defineProperty({}, "coerce", {
      get() {
        throw new Error("coerce boom");
      },
    });
    expect(() => assertInteger("42", throwingCoerce)).toThrow(TypeError);
  });
});

describe("assertScope / assertToScope", () => {
  it("严格模式按原始类型与值匹配 scope 成员", () => {
    expect(() => assertScope(1, [1, 2, 3])).not.toThrow();
    expect(() => assertScope("a", ["a", "b"])).not.toThrow();
    expect(() => assertScope("1", [1, "1"])).not.toThrow();
    expect(() => assertScope(1, [1, "1"])).not.toThrow();
    expect(assertToScope(2, [1, 2, 3])).toBe(2);
    expect(assertToScope("b", ["a", "b"])).toBe("b");

    // 严格模式不跨类型匹配
    expect(() => assertScope(1, ["1"])).toThrow(RangeError);
    expect(() => assertScope(1, ["1"])).toThrow("[helper] value 必须在 scope 中");
    expect(() => assertScope("1", [1])).toThrow(RangeError);
    expect(() => assertScope("A", ["a"])).toThrow(RangeError);
    expect(() => assertScope("a", [])).toThrow(RangeError);
  });

  it("失败消息支持 from / message 覆盖", () => {
    expect(() =>
      assertScope("c", ["a", "b"], { from: "query.type" }),
    ).toThrow("[helper] query.type: value 必须在 scope 中");
    expect(() =>
      assertScope("c", ["a", "b"], { message: "不支持的取值" }),
    ).toThrow("[helper] 不支持的取值");
  });

  it("非法 val 与 scope 抛出约定 TypeError / RangeError", () => {
    expect(() => assertScope(null, ["a"])).toThrow(TypeError);
    expect(() => assertScope(null, ["a"])).toThrow(
      "[helper] 必须是数字或字符串",
    );
    expect(() => assertScope(true, [1, 2])).toThrow(TypeError);
    expect(() => assertScope({}, ["a"])).toThrow(TypeError);
    expect(() => assertScope(Symbol("x"), ["a"])).toThrow(TypeError);
    expect(() => assertScope(Number.NaN, [1])).toThrow(RangeError);
    expect(() => assertScope(Number.NaN, [1])).toThrow(
      "[helper] 必须是有限数字",
    );
    expect(() => assertScope(Number.POSITIVE_INFINITY, [1])).toThrow(
      "[helper] 必须是有限数字",
    );

    expect(() =>
      assertScope("a", null as unknown as (number | string)[]),
    ).toThrow("[helper] scope 必须是数组");
    expect(() =>
      assertScope("a", "ab" as unknown as (number | string)[]),
    ).toThrow("[helper] scope 必须是数组");
    expect(() =>
      assertScope("a", [null] as unknown as (number | string)[]),
    ).toThrow("[helper] scope 元素必须是数字或字符串");
    expect(() =>
      assertScope("a", [true] as unknown as (number | string)[]),
    ).toThrow("[helper] scope 元素必须是数字或字符串");
    expect(() =>
      assertScope("a", [Number.NaN]),
    ).toThrow("[helper] scope 元素必须是有限数字");
    expect(() =>
      assertScope("a", [Number.NEGATIVE_INFINITY]),
    ).toThrow(RangeError);
  });

  it("scope 数组代理读取抛错与已撤销 Proxy 按非法输入处理", () => {
    const revoked = Proxy.revocable(["a"], {});
    revoked.revoke();
    expect(() => assertScope("a", revoked.proxy as unknown as string[])).toThrow(
      "[helper] scope 必须是数组",
    );

    const lengthThrows = new Proxy(["a"], {
      get(target, key, receiver) {
        if (key === "length") throw new Error("length boom");
        return Reflect.get(target, key, receiver);
      },
    });
    expect(() =>
      assertScope("a", lengthThrows as unknown as string[]),
    ).toThrow("[helper] scope 必须是数组");

    const elementThrows = new Proxy(["a", "b"], {
      get(target, key, receiver) {
        if (key === "1") throw new Error("element boom");
        return Reflect.get(target, key, receiver);
      },
    });
    expect(() =>
      assertScope("a", elementThrows as unknown as string[]),
    ).toThrow("[helper] scope 元素必须是数字或字符串");
  });

  it("coerce: true 把有限 JSON 数字字符串归一化为数字后比较", () => {
    expect(() => assertScope("18", [18], { coerce: true })).not.toThrow();
    expect(() => assertScope(18, ["18"], { coerce: true })).not.toThrow();
    expect(() => assertScope("18", ["18"], { coerce: true })).not.toThrow();
    expect(() => assertScope("3.14", ["3.14", 1], { coerce: true })).not.toThrow();
    expect(() => assertScope("1e3", [1000], { coerce: true })).not.toThrow();

    expect(assertToScope("18", [18], { coerce: true })).toBe(18);
    expect(assertToScope(18, ["18"], { coerce: true })).toBe(18);
    expect(assertToScope("3.14", ["3.14"], { coerce: true })).toBe(3.14);
    expect(assertToScope("1e3", [1000], { coerce: true })).toBe(1000);
    // 非 JSON 字符串保持字符串比较
    expect(assertToScope("0x10", ["0x10", 16], { coerce: true })).toBe("0x10");
    expect(() => assertScope("0x10", [16], { coerce: true })).toThrow(RangeError);
    expect(assertToScope("01", ["01"], { coerce: true })).toBe("01");
    // 非数字字符串保持原字符串返回
    expect(assertToScope("ok", ["ok"], { coerce: true })).toBe("ok");
    // 溢出为 Infinity 的 JSON 数字字符串按非有限值拒绝
    expect(() => assertScope("1e999", [18], { coerce: true })).toThrow(
      "[helper] 必须是有限数字",
    );
    expect(() => assertScope("18", ["1e999"], { coerce: true })).toThrow(
      "[helper] scope 元素必须是有限数字",
    );
  });

  it("coerce 仅布尔 true 生效，非法 options 按严格模式兜底", () => {
    expect(() =>
      assertScope("18", [18], { coerce: "true" as unknown as boolean }),
    ).toThrow(RangeError);
    const throwingCoerce = Object.defineProperty({}, "coerce", {
      get() {
        throw new Error("coerce boom");
      },
    });
    expect(() => assertScope("18", [18], throwingCoerce)).toThrow(RangeError);
    const revoked = Proxy.revocable({ coerce: true }, {});
    revoked.revoke();
    expect(() =>
      assertScope("18", [18], revoked.proxy as { coerce?: boolean }),
    ).toThrow(RangeError);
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

  it("非有限边界抛 RangeError，消息与 min > max 区分", () => {
    expect(() => assertRangeNumber(Number.NaN, 1)).toThrow(
      "[helper] min 和 max 必须是有效数字",
    );
    expect(() => assertRangeNumber(1, Number.NaN)).toThrow(
      "[helper] min 和 max 必须是有效数字",
    );
    expect(() => assertRangeNumber(0, Number.POSITIVE_INFINITY)).toThrow(
      RangeError,
    );
    expect(() =>
      assertRangeNumber(Number.NEGATIVE_INFINITY, 0, { from: "range" }),
    ).toThrow("[helper] range: min 和 max 必须是有效数字");
  });

  it("默认严格模式拒绝字符串边界，coerce: true 接受 JSON 数字字符串", () => {
    expect(() => assertRangeNumber("1", "10")).toThrow(TypeError);
    expect(() =>
      assertRangeNumber("1", "10", { coerce: true }),
    ).not.toThrow();
    expect(() =>
      assertRangeNumber("-1.5", "1e2", { coerce: true }),
    ).not.toThrow();
    expect(() =>
      assertRangeNumber("10", "2", { coerce: true }),
    ).toThrow("[helper] min 不能大于 max");
    expect(() =>
      assertRangeNumber("0x10", "10", { coerce: true }),
    ).toThrow(TypeError);
    expect(() =>
      assertRangeNumber("1e999", "10", { coerce: true }),
    ).toThrow(RangeError);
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
    expect(() => assertPrecision(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it("非数字类型抛 TypeError", () => {
    expect(() => assertPrecision("2" as unknown as number)).toThrow(TypeError);
    expect(() => assertPrecision(null as unknown as number)).toThrow(TypeError);
  });

  it("coerce: true 接受 JSON 数字字符串并按整数范围校验", () => {
    expect(() => assertPrecision("0", { coerce: true })).not.toThrow();
    expect(() => assertPrecision("2", { coerce: true })).not.toThrow();
    expect(() => assertPrecision("100", { coerce: true })).not.toThrow();
    expect(() => assertPrecision("1e2", { coerce: true })).not.toThrow();
    expect(() => assertPrecision("2.5", { coerce: true })).toThrow(RangeError);
    expect(() => assertPrecision("101", { coerce: true })).toThrow(RangeError);
    expect(() => assertPrecision("1e999", { coerce: true })).toThrow(RangeError);
    for (const value of ["0x10", "+2", ".5", "2.", "", " 2 "]) {
      expect(() => assertPrecision(value, { coerce: true })).toThrow(TypeError);
    }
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

    const int: unknown = 1;
    assertInteger(int);
    const asInteger: number = int;

    const scopeValue: unknown = "a";
    assertScope(scopeValue, ["a", "b"]);
    const asScope: number | string = scopeValue;
    const strictScopeString: string = assertToScope("a", ["a", "b"]);

    const list: unknown = [1];
    assertArray(list);
    const asArray: unknown[] = list;

    const record: unknown = { a: 1 };
    assertRecord(record);
    const asRecord: Record<string, unknown> = record;

    const records: unknown = [{ a: 1 }];
    assertRecordArray(records);
    const asRecords: Array<Record<string, unknown>> = records;

    expect([
      asString,
      asNumber,
      asInteger,
      asScope,
      strictScopeString,
      asArray,
      asRecord,
      asRecords,
    ]).toHaveLength(8);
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
    // 非布尔 falsy 值（0 / 空串）也不能被当成 false
    expect(() =>
      assertArray([], { allowEmpty: 0 as unknown as boolean }),
    ).not.toThrow();
    expect(() =>
      assertArray([], { allowEmpty: "" as unknown as boolean }),
    ).not.toThrow();
  });

  it("options 为已撤销 Proxy 或抛错 getter 时按未传处理", () => {
    const revoked = Proxy.revocable({ from: "should-not-leak" }, {});
    revoked.revoke();
    const revokedOptions = revoked.proxy as unknown as { from?: string };

    expect(() => assertString(1, revokedOptions)).toThrow(TypeError);
    expect(() => assertString(1, revokedOptions)).toThrow(
      "[helper] 必须是字符串",
    );
    expect(() => assertString("a", revokedOptions)).not.toThrow();
    expect(() => assertArray([], revokedOptions)).not.toThrow();

    const throwingOptions = Object.defineProperties(
      {},
      {
        from: {
          get() {
            throw new Error("from boom");
          },
        },
        message: {
          get() {
            throw new Error("message boom");
          },
        },
        allowEmpty: {
          get() {
            throw new Error("allowEmpty boom");
          },
        },
      },
    ) as unknown as { from?: string; message?: string; allowEmpty?: boolean };

    expect(() => assertString(1, throwingOptions)).toThrow(
      "[helper] 必须是字符串",
    );
    expect(() => assertArray([], throwingOptions)).not.toThrow();
  });

  it("已撤销 Proxy 作为断言值按类型不符处理", () => {
    const revoked = Proxy.revocable([], {});
    revoked.revoke();
    expect(() =>
      assertArray(revoked.proxy, Symbol("fn") as unknown as { from?: string }),
    ).toThrow(TypeError);
    expect(() => assertArray(revoked.proxy)).toThrow(
      "[helper] 必须是数组",
    );
    expect(() => assertRecordArray(revoked.proxy)).toThrow(
      "[helper] 必须是数组",
    );
    expect(() =>
      assertRecord(revoked.proxy, { allowEmpty: false }),
    ).toThrow("[helper] 必须是普通对象");
  });

  it("无法枚举键的普通对象代理在 allowEmpty:false 时抛 TypeError", () => {
    const proxy = new Proxy(
      { a: 1 },
      {
        ownKeys() {
          throw new Error("ownKeys boom");
        },
      },
    );
    // 默认 allowEmpty 不枚举键，不触发 ownKeys
    expect(() => assertRecord(proxy)).not.toThrow();
    expect(() =>
      assertRecord(proxy, { allowEmpty: false, from: "payload" }),
    ).toThrow("[helper] payload: 必须是普通对象");
    expect(() => assertRecord(proxy, { allowEmpty: false })).toThrow(TypeError);
  });

  it("数组代理读取 length 或元素抛错时返回文档化 TypeError", () => {
    const lengthThrows = new Proxy([{ a: 1 }], {
      get(target, key, receiver) {
        if (key === "length") throw new Error("length boom");
        return Reflect.get(target, key, receiver);
      },
    });
    expect(() => assertRecordArray(lengthThrows)).toThrow(
      "[helper] 必须是数组",
    );

    const elementThrows = new Proxy([{ a: 1 }, { b: 2 }], {
      get(target, key, receiver) {
        if (key === "1") throw new Error("element boom");
        return Reflect.get(target, key, receiver);
      },
    });
    expect(() =>
      assertRecordArray(elementThrows, { from: " list " }),
    ).toThrow("[helper] list[1]: 必须是普通对象");
    expect(() =>
      assertRecordArray(elementThrows, {
        from: "list",
        message: "列表格式错误",
      }),
    ).toThrow("[helper] list[1]: 列表格式错误");
    expect(() =>
      assertRecordArray(elementThrows, {
        message: 123 as unknown as string,
      }),
    ).toThrow("[helper] 必须是普通对象");
  });

  it("assertRecordArray 的 options 为已撤销 Proxy 时仍按未传处理", () => {
    const revoked = Proxy.revocable({ from: "list" }, {});
    revoked.revoke();
    expect(() => assertRecordArray([{}], revoked.proxy)).not.toThrow();
    expect(() =>
      assertRecordArray([1], revoked.proxy as unknown as { from?: string }),
    ).toThrow("[helper] 必须是普通对象");
  });
});
describe("断言返回包装函数 assertTo*", () => {
  it("assertToString 断言成功返回原字符串，失败沿用 assertString 错误", () => {
    expect(assertToString("hello")).toBe("hello");
    expect(assertToString("")).toBe("");
    expect(assertToString(" ", { allowEmpty: false })).toBe(" ");

    expect(() => assertToString(1)).toThrow(TypeError);
    expect(() => assertToString(null, { from: "name" })).toThrow(
      "[helper] name: 必须是字符串",
    );
    expect(() => assertToString("", { allowEmpty: false })).toThrow(RangeError);
    expect(() =>
      assertToString("", { allowEmpty: false, message: "名称不能为空" }),
    ).toThrow("[helper] 名称不能为空");
  });

  it("assertToNumber 断言成功返回有限数字，coerce: true 返回转换后的数字", () => {
    expect(assertToNumber(42)).toBe(42);
    expect(assertToNumber(0)).toBe(0);
    expect(() => assertToNumber(Number.NaN)).toThrow(RangeError);
    expect(() => assertToNumber(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => assertToNumber("1")).toThrow(TypeError);
    expect(() => assertToNumber(null, { from: "age" })).toThrow(
      "[helper] age: 必须是数字",
    );

    expect(assertToNumber("18", { coerce: true })).toBe(18);
    expect(assertToNumber("3.14", { coerce: true })).toBe(3.14);
    expect(assertToNumber("-1e3", { coerce: true })).toBe(-1000);
    expect(() => assertToNumber("1e999", { coerce: true })).toThrow(RangeError);
    expect(() => assertToNumber("0x10", { coerce: true })).toThrow(TypeError);
  });

  it("assertToInteger 断言成功返回整数，coerce: true 返回转换后的整数", () => {
    expect(assertToInteger(42)).toBe(42);
    expect(assertToInteger(-7)).toBe(-7);
    expect(assertToInteger("42", { coerce: true })).toBe(42);
    expect(assertToInteger("-7", { coerce: true })).toBe(-7);
    expect(assertToInteger("1e2", { coerce: true })).toBe(100);
    expect(assertToInteger("3.0", { coerce: true })).toBe(3);
    expect(() => assertToInteger(1.5)).toThrow("[helper] 必须是整数");
    expect(() => assertToInteger(Number.NaN)).toThrow(
      "[helper] 必须是有限数字",
    );
    expect(() => assertToInteger("3.5", { coerce: true })).toThrow(
      "[helper] 必须是整数",
    );
    expect(() => assertToInteger("1e999", { coerce: true })).toThrow(
      "[helper] 必须是有限数字",
    );
    expect(() => assertToInteger("0x10", { coerce: true })).toThrow(TypeError);
    expect(() =>
      assertToInteger("42", { from: "count" }),
    ).toThrow("[helper] count: 必须是整数");
  });

  it("assertToRangeNumber 校验值在闭区间内并返回原数字", () => {
    expect(assertToRangeNumber(5, 1, 10)).toBe(5);
    expect(assertToRangeNumber(1, 1, 10)).toBe(1);
    expect(assertToRangeNumber(10, 1, 10)).toBe(10);
    expect(assertToRangeNumber(3, 3, 3)).toBe(3);
    expect(assertToRangeNumber("5", "1", "10", { coerce: true })).toBe(5);
    expect(assertToRangeNumber(5, "1", "10", { coerce: true })).toBe(5);
  });

  it("assertToRangeNumber 对非法值、越界值与非法区间抛出约定错误", () => {
    expect(() => assertToRangeNumber("5", 1, 10)).toThrow(TypeError);
    expect(() => assertToRangeNumber(null, 1, 10)).toThrow(TypeError);
    expect(() => assertToRangeNumber(0, 1, 10)).toThrow(RangeError);
    expect(() => assertToRangeNumber(11, 1, 10)).toThrow(
      "[helper] value 必须在 min 和 max 之间",
    );
    expect(() => assertToRangeNumber(Number.NaN, 1, 10)).toThrow(
      "[helper] 必须是有限数字",
    );
    expect(() => assertToRangeNumber(Number.POSITIVE_INFINITY, 1, 10)).toThrow(
      "[helper] 必须是有限数字",
    );
    expect(() => assertToRangeNumber("1e999", 1, 10, { coerce: true })).toThrow(
      "[helper] 必须是有限数字",
    );
    expect(() =>
      assertToRangeNumber(11, 1, 10, { from: "pagination.page" }),
    ).toThrow("[helper] pagination.page: value 必须在 min 和 max 之间");
    expect(() =>
      assertToRangeNumber(11, 1, 10, { message: "页码超出范围" }),
    ).toThrow("[helper] 页码超出范围");

    // 区间本身非法时先由区间校验抛错
    expect(() => assertToRangeNumber(5, "1" as unknown as number, 10)).toThrow(
      TypeError,
    );
    expect(() => assertToRangeNumber(5, Number.NaN, 10)).toThrow(
      "[helper] min 和 max 必须是有效数字",
    );
    expect(() => assertToRangeNumber(5, 0, Number.POSITIVE_INFINITY)).toThrow(
      RangeError,
    );
    expect(() => assertToRangeNumber(5, 10, 1)).toThrow(
      "[helper] min 不能大于 max",
    );
    // 区间非法优先于 value 类型错误
    expect(() => assertToRangeNumber("x", 10, 1)).toThrow(
      "[helper] min 不能大于 max",
    );
    expect(() =>
      assertToRangeNumber("5", "10", "1", { coerce: true }),
    ).toThrow("[helper] min 不能大于 max");
  });

  it("assertToPrecision 断言成功返回精度数字，coerce: true 返回转换后的数字", () => {
    expect(assertToPrecision(0)).toBe(0);
    expect(assertToPrecision(100)).toBe(100);
    expect(assertToPrecision("2", { coerce: true })).toBe(2);
    expect(assertToPrecision("1e2", { coerce: true })).toBe(100);
    expect(() => assertToPrecision(1.5)).toThrow(RangeError);
    expect(() => assertToPrecision("2.5", { coerce: true })).toThrow(RangeError);
    expect(() => assertToPrecision("1e999", { coerce: true })).toThrow(
      RangeError,
    );
    expect(() =>
      assertToPrecision("2" as unknown as number, { from: "format" }),
    ).toThrow("[helper] format: precision 必须是数字");
    expect(() =>
      assertToPrecision("0x2" as unknown as number, { coerce: true }),
    ).toThrow("[helper] precision 必须是数字");
  });

  it("assertToArray 断言成功返回原数组与引用，失败沿用 assertArray 错误", () => {
    const list = [1, 2];
    expect(assertToArray(list)).toBe(list);
    expect(() => assertToArray([], { allowEmpty: false })).toThrow(RangeError);
    expect(() => assertToArray({})).toThrow(TypeError);
    expect(() => assertToArray([], { allowEmpty: false, from: "ids" })).toThrow(
      "[helper] ids: 数组不能为空",
    );
  });

  it("assertToRecord 断言成功返回原对象与引用，支持泛型返回", () => {
    const payload = { id: 1 };
    const record = assertToRecord<{ id: number }>(payload);
    expect(record).toBe(payload);
    expect(record.id).toBe(1);
    expect(assertToRecord(Object.create(null))).toEqual({});
    expect(() => assertToRecord([])).toThrow(TypeError);
    expect(() => assertToRecord({}, { allowEmpty: false })).toThrow(RangeError);
    expect(() =>
      assertToRecord(null, { from: "createUser.payload" }),
    ).toThrow("[helper] createUser.payload: 必须是普通对象");
  });

  it("assertToRecordArray 断言成功返回原数组与引用，支持泛型返回", () => {
    const list = [{ id: 1 }, { id: 2 }];
    const records = assertToRecordArray<{ id: number }>(list);
    expect(records).toBe(list);
    expect(records[0]!.id).toBe(1);
    expect(() => assertToRecordArray([1], { from: "list" })).toThrow(
      "[helper] list[0]: 必须是普通对象",
    );
    expect(() => assertToRecordArray([], { allowEmpty: false })).toThrow(
      RangeError,
    );
    expect(() => assertToRecordArray("x")).toThrow(TypeError);
  });

  it("包装函数对已撤销 Proxy 的 options 与断言值保持相同兜底", () => {
    const revoked = Proxy.revocable({ from: "x" }, {});
    revoked.revoke();
    expect(() => assertToString(1, revoked.proxy)).toThrow(
      "[helper] 必须是字符串",
    );
    expect(() =>
      assertToArray(revoked.proxy as unknown as unknown[], {
        from: "items",
      }),
    ).toThrow("[helper] items: 必须是数组");
    expect(() => assertToRecord(revoked.proxy, { allowEmpty: false })).toThrow(
      "[helper] 必须是普通对象",
    );
  });
});
