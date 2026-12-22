/**
 * 随机工具：随机字符串、指定长度随机整数与区间随机数。
 *
 * 优先使用 `globalThis.crypto.getRandomValues` 生成均匀分布随机值；
 * 运行环境不提供时退回 `Math.random`。注意：本模块与包内其它函数不同，
 * 同一输入不保证同一输出，且 `Math.random` 路径不是密码学安全的。
 */

import { assertPrecision } from "./assert";

/** 2^32，单个 uint32 的取值个数。 */
const UINT32_RANGE = 0x100000000;
/** 2^53，可安全表示的最大随机值上界。 */
const MAX_RANDOM = 2 ** 53;

const DEFAULT_RANDOM_CHARS =
  "abacdefghjklmnopqrstuvwxyzABCDEFGHJKLMNOPQRSTUVWXYZ0123456789";

interface RandomSource {
  /** 返回 `[0, size)` 内的均匀随机整数。 */
  index(size: number): number;
  /** 返回 `[0, 1)` 内的均匀随机小数。 */
  fraction(): number;
}

/**
 * 创建随机源。
 *
 * 有 Web Crypto 时使用拒绝采样消除取模偏差，区间超过 2^32 时组合两个
 * uint32 得到 53 位随机值；没有时退回 `Math.random`。
 */
function createRandomSource(): RandomSource {
  let cryptoApi: Crypto | undefined;
  try {
    cryptoApi = globalThis.crypto;
  } catch {
    // 宿主把 crypto 定义为抛错 getter：按不可用处理，走 Math.random 回退（1.1.0）
    cryptoApi = undefined;
  }
  if (typeof cryptoApi?.getRandomValues !== "function") {
    return {
      index: (size) => Math.floor(Math.random() * size),
      fraction: () => Math.random(),
    };
  }

  const buffer = new Uint32Array(1);
  const uint32 = (): number => {
    cryptoApi.getRandomValues(buffer);
    return buffer[0]!;
  };
  const uint53 = (): number => (uint32() & 0x1fffff) * UINT32_RANGE + uint32();

  return {
    index(size) {
      if (size <= UINT32_RANGE) {
        // 只接受能被 size 整除的区间，避免 value % size 的分布偏差
        const limit = Math.floor(UINT32_RANGE / size) * size;
        let value = uint32();
        while (value >= limit) value = uint32();
        return value % size;
      }
      const limit = Math.floor(MAX_RANDOM / size) * size;
      let value = uint53();
      while (value >= limit) value = uint53();
      return value % size;
    },
    fraction() {
      return uint53() / MAX_RANDOM;
    },
  };
}

/**
 * 生成指定长度的随机字符串。
 *
 * 首字符不会取 ASCII 数字（除非 `chars` 中全部是数字）；其余字符从
 * `chars` 中等概率抽取。字符集默认包含大小写字母与数字。
 *
 * @param length 生成长度，必须是正整数，默认 16
 * @param chars 可选字符集，至少 2 个 Unicode 字符（按码点计）
 * @returns 随机字符串
 * @throws {RangeError} `length` 不是正整数，或 `chars` 少于 2 个码点
 * @throws {TypeError} `chars` 不是字符串
 *
 * @example
 * randomString(); // 例如 "aB3dE9fG2hJ5kL7m"
 * randomString(4, "01"); // 例如 "0101"
 */
export function randomString(
  length = 16,
  chars = DEFAULT_RANDOM_CHARS,
): string {
  if (!Number.isInteger(length) || length < 1) {
    throw new RangeError("[helper] randomString: length must be a positive integer");
  }
  if (typeof chars !== "string") {
    throw new TypeError("[helper] randomString: chars must be a string");
  }
  // 按 Unicode 码点切分，避免从代理对中间取到半个字符
  const charsArray = Array.from(chars);
  if (charsArray.length < 2) {
    throw new RangeError("[helper] randomString: chars must contain at least 2 characters");
  }

  const source = createRandomSource();
  // 首字符跳过 ASCII 数字；字符集全是数字时保持原字符集
  const firstChars = charsArray.filter((char) => !/[0-9]/.test(char));
  const firstPool = firstChars.length > 0 ? firstChars : charsArray;

  let result = firstPool[source.index(firstPool.length)]!;
  for (let index = 1; index < length; index += 1) {
    result += charsArray[source.index(charsArray.length)];
  }
  return result;
}

/**
 * 生成指定长度的随机整数，首位不为 0。
 *
 * 例如 `length = 4` 时结果落在 `1000`~`9999`。为保证结果是安全整数，
 * 长度上限为 15 位。
 *
 * @param length 位数，必须是 `1` 到 `15` 的整数
 * @returns 指定长度的随机整数
 * @throws {RangeError} `length` 不是 `1..15` 的整数
 *
 * @example
 * randomInteger(4); // 例如 5231
 * randomInteger(1); // 1~9
 */
export function randomInteger(length: number): number {
  if (!Number.isInteger(length) || length < 1 || length > 15) {
    throw new RangeError("[helper] randomInteger: length must be an integer between 1 and 15");
  }

  const source = createRandomSource();
  let result = 1 + source.index(9);
  for (let index = 1; index < length; index += 1) {
    result = result * 10 + source.index(10);
  }
  return result;
}

/**
 * 生成 `[min, max]` 闭区间内的随机整数。
 *
 * `min` / `max` 必须是安全整数，且 `max - min + 1` 也必须是安全整数
 * （即区间不能大到无法在 `number` 中精确表示）。
 *
 * @param min 下界（包含）
 * @param max 上界（包含）
 * @returns `[min, max]` 内的随机整数
 * @throws {RangeError} 边界不是安全整数、`min > max` 或区间过大
 *
 * @example
 * randomIntegerWith(1, 10); // 1~10
 * randomIntegerWith(-5, 5); // -5~5
 */
export function randomIntegerWith(min: number, max: number): number {
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max)) {
    throw new RangeError("[helper] randomIntegerWith: min and max must be safe integers");
  }
  if (min > max) {
    throw new RangeError("[helper] randomIntegerWith: min must not be greater than max");
  }

  const size = max - min + 1;
  if (!Number.isSafeInteger(size) || size < 1) {
    throw new RangeError("[helper] randomIntegerWith: random range is too large");
  }
  return min + createRandomSource().index(size);
}

/**
 * 生成 `[min, max]` 内的随机浮点数。
 *
 * 结果按 `precision` 位小数四舍五入，并限制回 `[min, max]` 闭区间，
 * 因此舍入后仍不会越界。
 *
 * @param min 下界（包含）
 * @param max 上界（包含，舍入后可能取到）
 * @param precision 小数位数，必须是 `0..100` 的整数，默认 2
 * @returns `[min, max]` 内的随机浮点数
 * @throws {RangeError} 边界不是有限数字、`min > max`、区间过大，或 `precision` 不在 `0..100`
 * @throws {TypeError} `precision` 不是数字
 *
 * @example
 * randomFloatWith(0, 1); // 例如 0.42
 * randomFloatWith(1.5, 2.5, 0); // 2
 */
export function randomFloatWith(min: number, max: number, precision = 2): number {
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    throw new RangeError("[helper] randomFloatWith: min and max must be finite numbers");
  }
  if (min > max) {
    throw new RangeError("[helper] randomFloatWith: min must not be greater than max");
  }
  assertPrecision(precision);

  if (min === max) return min;
  const span = max - min;
  if (!Number.isFinite(span)) {
    throw new RangeError("[helper] randomFloatWith: random range is too large");
  }

  const value = min + createRandomSource().fraction() * span;
  // 不使用 toRound：它的安全整数钳制会把大范围内的值截成 MAX_SAFE_INTEGER，
  // 导致结果被 clamp 回边界、失去随机性。这里只做展示所需的精度舍入。
  const factor = 10 ** precision;
  const scaled = value * factor;
  // 极大有限区间下 value * factor 会溢出为 ±Infinity，或被 clamp 到固定端点：
  // 超出安全整数范围时直接返回未缩放的随机值，保持随机分布（1.1.0）
  const scaledRounded = Math.round(scaled);
  const rounded =
    Number.isFinite(scaled) && Number.isSafeInteger(scaledRounded)
      ? scaledRounded / factor
      : value;
  // 四舍五入后可能越过边界，限制回闭区间
  return Math.min(Math.max(rounded, min), max);
}
