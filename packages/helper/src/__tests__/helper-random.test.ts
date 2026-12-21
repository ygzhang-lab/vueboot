import { afterEach, describe, expect, it, vi } from "vitest";
import * as helper from "../index";
import { randomFloatWith, randomIntegerWith, randomInteger, randomString } from "../index";

const DEFAULT_CHARS =
  "abacdefghjklmnopqrstuvwxyzABCDEFGHJKLMNOPQRSTUVWXYZ0123456789";

/** 让 crypto 恒返回 0，得到可预测的「最小值」结果。 */
function stubZeroCrypto(): void {
  vi.stubGlobal("crypto", {
    getRandomValues: (buffer: Uint32Array) => {
      buffer[0] = 0;
      return buffer;
    },
  });
}

/** 让 crypto 依次返回给定值（循环使用），用于构造可预测序列。 */
function stubCryptoSequence(values: number[]): void {
  let cursor = 0;
  vi.stubGlobal("crypto", {
    getRandomValues: (buffer: Uint32Array) => {
      buffer[0] = values[cursor % values.length]!;
      cursor += 1;
      return buffer;
    },
  });
}

/** 移除 crypto 并返回 Math.random 的 spy，测试回退路径与端点。 */
function stubMathRandom(): ReturnType<typeof vi.spyOn> {
  vi.stubGlobal("crypto", undefined);
  return vi.spyOn(Math, "random");
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("随机函数导出", () => {
  it("导出新名称并移除旧名称 randomInt / randomFloat", () => {
    expect(typeof helper.randomIntegerWith).toBe("function");
    expect(typeof helper.randomFloatWith).toBe("function");
    expect("randomInt" in helper).toBe(false);
    expect("randomFloat" in helper).toBe(false);
  });
});

describe("非法入参兜底", () => {
  it("长度 / 边界为 Symbol 或对象时抛 RangeError，而不是转换 TypeError", () => {
    expect(() => randomString(Symbol("n") as unknown as number)).toThrow(
      RangeError,
    );
    expect(() => randomInteger(Symbol("n") as unknown as number)).toThrow(
      RangeError,
    );
    expect(() =>
      randomIntegerWith(Symbol("min") as unknown as number, 1),
    ).toThrow(RangeError);
    expect(() =>
      randomFloatWith(0, null as unknown as number),
    ).toThrow(RangeError);
  });

  it("chars 为包装字符串等非原始字符串时抛 TypeError", () => {
    expect(() =>
      randomString(4, new String("ab") as unknown as string),
    ).toThrow(TypeError);
  });
});

describe("randomString", () => {
  it("默认生成 16 位，字符均来自默认字符集", () => {
    const value = randomString();
    expect(value).toHaveLength(16);
    for (const char of value) {
      expect(DEFAULT_CHARS).toContain(char);
    }
  });

  it("支持自定义长度与字符集", () => {
    const value = randomString(64, "ab");
    expect(value).toHaveLength(64);
    expect(value).toMatch(/^[ab]+$/);
  });

  it("首字符不是数字", () => {
    for (let index = 0; index < 50; index += 1) {
      expect(randomString(8).charAt(0)).not.toMatch(/[0-9]/);
    }
  });

  it("字符集全为数字时允许数字开头", () => {
    expect(randomString(32, "01")).toMatch(/^[01]+$/);
  });

  it("允许重复字符，不做去重", () => {
    expect(randomString(5, "aa")).toBe("aaaaa");

    const random = stubMathRandom();
    random.mockReturnValue(0);
    expect(randomString(5, "ab")).toBe("aaaaa");
  });

  it("字符集边界：长度 2 且两端都可取到", () => {
    stubCryptoSequence([0]);
    expect(randomString(1, "ab")).toBe("a");
    stubCryptoSequence([1]);
    expect(randomString(1, "ab")).toBe("b");
  });

  it("重复字符集条目按出现次数加权", () => {
    stubCryptoSequence([0, 1, 2]);
    expect(randomString(3, "aab")).toBe("aab");
    stubCryptoSequence([1]);
    expect(randomString(2, "aab")).toBe("aa");
    stubCryptoSequence([2]);
    expect(randomString(1, "aab")).toBe("b");
  });

  it("优先使用 crypto.getRandomValues", () => {
    const getRandomValues = vi.fn((buffer: Uint32Array) => {
      buffer[0] = 65;
      return buffer;
    });
    vi.stubGlobal("crypto", { getRandomValues });

    expect(randomString(4, "abc")).toBe("cccc"); // 65 % 3 = 2
    expect(getRandomValues).toHaveBeenCalledTimes(4);
  });

  it("crypto 不可用时退回 Math.random", () => {
    vi.stubGlobal("crypto", undefined);
    vi.spyOn(Math, "random").mockReturnValue(0);

    expect(randomString(3, "abc")).toBe("aaa");
  });

  it("拒绝非法长度与字符集", () => {
    expect(() => randomString(0)).toThrow(RangeError);
    expect(() => randomString(-1)).toThrow(RangeError);
    expect(() => randomString(1.5)).toThrow(RangeError);
    expect(() => randomString(Number.NaN)).toThrow(RangeError);

    expect(() => randomString(5, "")).toThrow(RangeError);
    expect(() => randomString(5, "a")).toThrow(RangeError);
    expect(() => randomString(5, null as unknown as string)).toThrow(TypeError);
  });

  it("按 Unicode 码点抽样，不拆分代理对", () => {
    const value = randomString(8, "😀😁");
    expect(Array.from(value)).toHaveLength(8);
    expect(/^[😀😁]+$/.test(value)).toBe(true);
    // 码点数不足 2（code unit 是 2）同样拒绝
    expect(() => randomString(1, "😀")).toThrow(RangeError);
  });
});

describe("randomInteger", () => {
  it("生成指定位数且首位不为 0 的整数", () => {
    for (let index = 0; index < 50; index += 1) {
      const value = randomInteger(4);
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(1000);
      expect(value).toBeLessThanOrEqual(9999);
    }
  });

  it("支持 1 位与 15 位边界", () => {
    expect(randomInteger(1)).toBeGreaterThanOrEqual(1);
    expect(randomInteger(1)).toBeLessThanOrEqual(9);

    const value = randomInteger(15);
    expect(value).toBeGreaterThanOrEqual(10 ** 14);
    expect(value).toBeLessThan(10 ** 15);
    expect(Number.isSafeInteger(value)).toBe(true);
  });

  it("按 crypto 返回值生成确定结果", () => {
    stubZeroCrypto();
    expect(randomInteger(3)).toBe(100);
    expect(randomInteger(1)).toBe(1);
  });

  it("允许重复数字与跨调用重复结果", () => {
    stubCryptoSequence([0]);
    expect(randomInteger(5)).toBe(10000);
    expect(randomInteger(5)).toBe(10000);
  });

  it("首位可取 1 / 9，15 位可取上下界", () => {
    stubCryptoSequence([0]);
    expect(randomInteger(1)).toBe(1);
    stubCryptoSequence([8]);
    expect(randomInteger(1)).toBe(9);

    stubCryptoSequence([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(randomInteger(15)).toBe(10 ** 14);

    stubCryptoSequence([8, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9]);
    expect(randomInteger(15)).toBe(10 ** 15 - 1);
  });

  it("拒绝非法长度", () => {
    expect(() => randomInteger(0)).toThrow(RangeError);
    expect(() => randomInteger(-1)).toThrow(RangeError);
    expect(() => randomInteger(1.5)).toThrow(RangeError);
    expect(() => randomInteger(16)).toThrow(RangeError);
    expect(() => randomInteger(Number.NaN)).toThrow(RangeError);
  });
});

describe("randomIntegerWith", () => {
  it("结果落在闭区间内且为整数", () => {
    for (let index = 0; index < 100; index += 1) {
      const value = randomIntegerWith(1, 10);
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(1);
      expect(value).toBeLessThanOrEqual(10);
    }
  });

  it("支持负数与单点区间", () => {
    for (let index = 0; index < 50; index += 1) {
      const value = randomIntegerWith(-5, -1);
      expect(value).toBeGreaterThanOrEqual(-5);
      expect(value).toBeLessThanOrEqual(-1);
    }
    expect(randomIntegerWith(3, 3)).toBe(3);
  });

  it("按 crypto 返回值生成确定结果", () => {
    stubZeroCrypto();
    expect(randomIntegerWith(5, 10)).toBe(5);
    expect(randomIntegerWith(-5, 5)).toBe(-5);
    expect(randomIntegerWith(0, 4294967296)).toBe(0); // 超过 2^32 的区间
  });

  it("可命中闭区间两端点", () => {
    const random = stubMathRandom();
    random.mockReturnValue(0);
    expect(randomIntegerWith(1, 10)).toBe(1);
    expect(randomIntegerWith(-5, -1)).toBe(-5);

    random.mockReturnValue(0.999999);
    expect(randomIntegerWith(1, 10)).toBe(10);
    expect(randomIntegerWith(-5, -1)).toBe(-1);
  });

  it("2^32 边界与超过 2^32 的区间均能命中两端", () => {
    stubCryptoSequence([0]);
    expect(randomIntegerWith(0, 4294967295)).toBe(0);
    stubCryptoSequence([4294967295]);
    expect(randomIntegerWith(0, 4294967295)).toBe(4294967295);

    stubCryptoSequence([0, 0]);
    expect(randomIntegerWith(0, 4294967296)).toBe(0);
    stubCryptoSequence([1, 0]);
    expect(randomIntegerWith(0, 4294967296)).toBe(4294967296);
  });

  it("拒绝采样会丢弃越界值并重新取数", () => {
    // size = 3，limit = 4294967295；首个值恰好越界，应丢弃后取第二个值
    stubCryptoSequence([4294967295, 1]);
    expect(randomIntegerWith(0, 2)).toBe(1);
  });

  it("允许跨调用返回相同结果", () => {
    stubCryptoSequence([0]);
    expect(randomIntegerWith(5, 10)).toBe(5);
    expect(randomIntegerWith(5, 10)).toBe(5);
  });

  it("拒绝非法边界与过大区间", () => {
    expect(() => randomIntegerWith(10, 1)).toThrow(RangeError);
    expect(() => randomIntegerWith(10, 1)).toThrow(
      "[helper] randomIntegerWith: min must not be greater than max",
    );
    expect(() => randomIntegerWith(1.5, 3)).toThrow(RangeError);
    expect(() => randomIntegerWith(Number.NaN, 3)).toThrow(RangeError);
    expect(() => randomIntegerWith(Number.POSITIVE_INFINITY, 3)).toThrow(RangeError);
    expect(() =>
      randomIntegerWith(Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER),
    ).toThrow(RangeError);
  });
});

describe("randomFloatWith", () => {
  it("结果落在闭区间内", () => {
    for (let index = 0; index < 100; index += 1) {
      const value = randomFloatWith(0, 5);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(5);
    }
  });

  it("按 crypto 返回值与 precision 舍入", () => {
    stubZeroCrypto();
    expect(randomFloatWith(1, 2, 2)).toBe(1);
    expect(randomFloatWith(1, 2, 0)).toBe(1);
  });

  it("crypto 不可用时退回 Math.random", () => {
    vi.stubGlobal("crypto", undefined);
    vi.spyOn(Math, "random").mockReturnValue(0.5);

    expect(randomFloatWith(0, 10, 2)).toBe(5);
    expect(randomFloatWith(-2, -1, 2)).toBe(-1.5);
  });

  it("单点区间直接返回该值", () => {
    expect(randomFloatWith(1.25, 1.25)).toBe(1.25);
  });

  it("可命中闭区间两端点（上界由舍入到达）", () => {
    const random = stubMathRandom();
    random.mockReturnValue(0);
    expect(randomFloatWith(0, 10)).toBe(0);
    expect(randomFloatWith(-2, -1)).toBe(-2);

    random.mockReturnValue(0.999999);
    expect(randomFloatWith(0, 10)).toBe(10);
    expect(randomFloatWith(-2, -1)).toBe(-1);
  });

  it("precision 边界 0 与 100 可用", () => {
    stubCryptoSequence([0]);
    expect(randomFloatWith(0, 1, 0)).toBe(0);
    expect(randomFloatWith(0, 1, 100)).toBe(0);
  });

  it("允许跨调用返回相同结果，极小区间不越界", () => {
    stubCryptoSequence([0]);
    expect(randomFloatWith(1, 2)).toBe(1);
    expect(randomFloatWith(1, 2)).toBe(1);
    expect(randomFloatWith(1, 1 + Number.EPSILON, 2)).toBe(1);
  });

  it("拒绝非法边界、过大区间与非法精度", () => {
    expect(() => randomFloatWith(2, 1)).toThrow(RangeError);
    expect(() => randomFloatWith(2, 1)).toThrow(
      "[helper] randomFloatWith: min must not be greater than max",
    );
    expect(() => randomFloatWith(Number.NaN, 1)).toThrow(RangeError);
    expect(() => randomFloatWith(0, Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() =>
      randomFloatWith(-Number.MAX_VALUE, Number.MAX_VALUE),
    ).toThrow(RangeError);
    expect(() => randomFloatWith(0, 1, 1.5)).toThrow(RangeError);
    expect(() => randomFloatWith(0, 1, 101)).toThrow(RangeError);
    expect(() => randomFloatWith(0, 1, "2" as unknown as number)).toThrow(TypeError);
  });

  it("大数值区间不会被安全整数钳制固定到边界", () => {
    const min = 1e15;
    const max = 1e15 + 1000;
    const results = new Set<number>();
    for (let index = 0; index < 100; index += 1) {
      const value = randomFloatWith(min, max, 2);
      expect(value).toBeGreaterThanOrEqual(min);
      expect(value).toBeLessThanOrEqual(max);
      results.add(value);
    }
    expect(results.size).toBeGreaterThan(1);
  });
});

describe("随机源与浮点边界加固（1.1.0）", () => {
  it("globalThis.crypto 读取抛错时回退 Math.random 而不透出原生异常", () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      get() {
        throw new Error("crypto getter boom");
      },
    });
    try {
      vi.spyOn(Math, "random").mockReturnValue(0.5);
      expect(randomString(6)).toHaveLength(6);
      expect(randomInteger(4)).toBeGreaterThanOrEqual(1000);
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "crypto", descriptor);
      else delete (globalThis as { crypto?: unknown }).crypto;
    }
  });

  it("极大有限区间的 randomFloatWith 保留随机分布而不是固定端点", () => {
    vi.stubGlobal("crypto", undefined);
    vi.spyOn(Math, "random").mockReturnValue(0.25);
    const min = 1e308;
    const max = 1.1e308;
    const value = randomFloatWith(min, max, 2);
    expect(value).toBeGreaterThan(min);
    expect(value).toBeLessThan(max);

    vi.spyOn(Math, "random").mockReturnValue(0.75);
    const negative = randomFloatWith(-1e308, -9e307, 2);
    expect(negative).toBeGreaterThan(-1e308);
    expect(negative).toBeLessThan(-9e307);
  });
});
