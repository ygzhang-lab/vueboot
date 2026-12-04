/**
 * 数字工具：范围限制、按精度舍入与区间判断。
 */

import { assertPrecision, assertRangeNumber } from "./assert";
import { isNumeric } from "./validation";

/**
 * 把计算结果钳制到安全整数范围内；溢出（含 `±Infinity`）按方向取最大 / 最小值。
 * 结果 `-0` 归一为 `0`，避免调用方因 `Object.is(-0, 0) === false` 出现意外分支。
 */
function clampToSafeRange(value: number): number {
  if (!Number.isFinite(value)) {
    return value > 0 ? Number.MAX_SAFE_INTEGER : Number.MIN_SAFE_INTEGER;
  }
  if (value > Number.MAX_SAFE_INTEGER) return Number.MAX_SAFE_INTEGER;
  if (value < Number.MIN_SAFE_INTEGER) return Number.MIN_SAFE_INTEGER;
  return Object.is(value, -0) ? 0 : value;
}

/**
 * 把数字限制在 `[min, max]` 闭区间内；`min > max` 抛 `RangeError`。
 *
 * `value` 为 `NaN` 时按 `Math.max` / `Math.min` 语义返回 `NaN`；
 * 非 `number` 的 `value` 同样返回 `NaN`，不做隐式类型转换。
 */
export function rangeClamp(value: number, min: number, max: number): number {
  assertRangeNumber(min, max, { from: "rangeClamp" });
  if (typeof value !== "number") return Number.NaN;
  return Math.min(Math.max(value, min), max);
}

/**
 * 按指定小数位数四舍五入。
 *
 * 精度必须是 0 到 100 的整数，否则抛 `RangeError`；`.5` 按 `Math.round`
 * 语义向正无穷方向舍入（`-2.5` → `-2`）。受 IEEE-754 浮点表示影响，
 * `1.005` 这类值可能舍入到 `1`。
 *
 * `value` 接受数字或数字字符串；`NaN`、`±Infinity`、非数字字符串等
 * 无法参与运算的值一律返回 `0`。结果超出安全整数范围时按方向返回
 * `Number.MAX_SAFE_INTEGER` / `Number.MIN_SAFE_INTEGER`。
 */
export function toRound(value: number | string, precision = 0): number {
  assertPrecision(precision);
  if (!isNumeric(value)) return 0;
  const factor = 10 ** precision;
  return clampToSafeRange(Math.round(Number(value) * factor) / factor);
}

/**
 * 按指定小数位数向下舍入（`Math.floor` 语义）。
 *
 * 精度必须是 0 到 100 的整数，否则抛 `RangeError`。
 * 与 `toRound` 相同，受 IEEE-754 浮点表示影响，非数字输入返回 `0`；
 * 结果超出安全整数范围时按方向钳制。
 */
export function toFloor(value: number | string, precision = 0): number {
  assertPrecision(precision);
  if (!isNumeric(value)) return 0;
  const factor = 10 ** precision;
  return clampToSafeRange(Math.floor(Number(value) * factor) / factor);
}

/**
 * 按指定小数位数向上舍入（`Math.ceil` 语义）。
 *
 * 精度必须是 0 到 100 的整数，否则抛 `RangeError`。
 * 与 `toRound` 相同，受 IEEE-754 浮点表示影响，非数字输入返回 `0`；
 * 结果超出安全整数范围时按方向钳制。
 */
export function toCeil(value: number | string, precision = 0): number {
  assertPrecision(precision);
  if (!isNumeric(value)) return 0;
  const factor = 10 ** precision;
  return clampToSafeRange(Math.ceil(Number(value) * factor) / factor);
}

/**
 * 判断数字是否落在 `[min, max]` 闭区间内；`min > max` 抛 `RangeError`，
 * `NaN` 与非 `number` 的 `value` 永远返回 `false`。
 */
export function inRange(value: number, min: number, max: number): boolean {
  assertRangeNumber(min, max, { from: "inRange" });
  if (typeof value !== "number") return false;
  return value >= min && value <= max;
}

/**
 * 将数字或数字字符串格式化为固定小数位数的字符串，不足补 0、超出四舍五入。
 *
 * `precision` 必须是 0 到 100 的整数，否则抛 `RangeError`；非数字输入
 * 原样转成字符串返回（如 `"abc"` → `"abc"`）。无法安全转字符串的极端值
 * （如 `Object.create(null)`）返回空串，不抛错。
 */
export function toFixed(value: number | string, precision = 2): string {
  assertPrecision(precision);
  if (!isNumeric(value)) {
    try {
      return String(value);
    } catch {
      return "";
    }
  }
  const result = Number(value).toFixed(precision);
  // 舍入到负零时去掉符号，返回 "0" / "0.0"，而不是 "-0" / "-0.0"
  return result.startsWith("-") && Number(result) === 0
    ? result.slice(1)
    : result;
}

/** 取整策略：向零 / 向下 / 向上 / 四舍五入 */
export type RoundMode = "trunc" | "floor" | "ceil" | "round";

/**
 * 将数字或数字字符串转为整数（返回值仍为 `number`）。
 *
 * - `value` 先经 `isNumeric` 校验，只接受有限 `number` 或可完整转换为有限数字的字符串
 * - 默认向零截断（`Math.trunc`），可通过 `mode` 选择 `"floor"` / `"ceil"` / `"round"`
 * - `NaN`、`±Infinity`、非数字字符串或未知 `mode` 返回 `0`
 * - 取整后超出安全整数范围时按方向返回 `Number.MAX_SAFE_INTEGER` 或
 *   `Number.MIN_SAFE_INTEGER`，不抛错
 */
export function toInteger(
  value: number | string,
  mode: RoundMode = "trunc",
): number {
  if (!isNumeric(value)) {
    return 0;
  }
  const num = Number(value);

  let result: number;
  switch (mode) {
    case "trunc":
      result = Math.trunc(num);
      break;
    case "floor":
      result = Math.floor(num);
      break;
    case "ceil":
      result = Math.ceil(num);
      break;
    case "round":
      result = Math.round(num);
      break;
    default:
      return 0;
  }

  return clampToSafeRange(result);
}
