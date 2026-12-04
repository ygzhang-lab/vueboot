/**
 * 数字工具：范围限制、按精度舍入与区间判断。
 */

import { assertPrecision, assertRangeNumber } from "./assert";
import { isNumeric } from "./validation";

/**
 * 把数字限制在 `[min, max]` 闭区间内；`min > max` 抛 `RangeError`。
 *
 * `value` 为 `NaN` 时按 `Math.max` / `Math.min` 语义返回 `NaN`；
 * 非 `number` 的 `value` 同样返回 `NaN`，不做隐式类型转换。
 */
export function rangeClamp(value: number, min: number, max: number): number {
  assertRangeNumber(min, max, { funcName: "rangeClamp" });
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
 * 无法参与运算的值一律返回 `0`。
 */
export function toRound(value: number | string, precision = 0): number {
  assertPrecision(precision);
  if (!isNumeric(value)) return 0;
  const factor = 10 ** precision;
  return Math.round(Number(value) * factor) / factor;
}

/**
 * 按指定小数位数向下舍入（`Math.floor` 语义）。
 *
 * 精度必须是 0 到 100 的整数，否则抛 `RangeError`。
 * 与 `toRound` 相同，受 IEEE-754 浮点表示影响，非数字输入返回 `0`。
 */
export function toFloor(value: number | string, precision = 0): number {
  assertPrecision(precision);
  if (!isNumeric(value)) return 0;
  const factor = 10 ** precision;
  return Math.floor(Number(value) * factor) / factor;
}

/**
 * 按指定小数位数向上舍入（`Math.ceil` 语义）。
 *
 * 精度必须是 0 到 100 的整数，否则抛 `RangeError`。
 * 与 `toRound` 相同，受 IEEE-754 浮点表示影响，非数字输入返回 `0`。
 */
export function toCeil(value: number | string, precision = 0): number {
  assertPrecision(precision);
  if (!isNumeric(value)) return 0;
  const factor = 10 ** precision;
  return Math.ceil(Number(value) * factor) / factor;
}

/**
 * 判断数字是否落在 `[min, max]` 闭区间内；`min > max` 抛 `RangeError`，
 * `NaN` 与非 `number` 的 `value` 永远返回 `false`。
 */
export function inRange(value: number, min: number, max: number): boolean {
  assertRangeNumber(min, max, { funcName: "inRange" });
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
  return Number(value).toFixed(precision);
}

/** 取整策略：向零 / 向下 / 向上 / 四舍五入 */
export type RoundMode = "trunc" | "floor" | "ceil" | "round";

export interface ToIntegerOptions {
  /** 取整方式，默认 "trunc"（向零截断） */
  mode?: RoundMode;
  /** 越界（NaN / Infinity / 超出安全整数）时返回什么，默认抛错；传 null 则返回 null */
  onInvalid?: "throw" | null;
}

/**
 * 将 number 转为整数（仍返回 number 类型）。
 *
 * - 默认向零截断（Math.trunc）
 * - NaN / ±Infinity / 超出 Number.MAX_SAFE_INTEGER 视为非法，默认抛 RangeError
 * - 传 `onInvalid: null` 时非法返回 null，便于调用方处理
 */
export function toInteger(
  value: number,
  { mode = "trunc", onInvalid = "throw" }: ToIntegerOptions = {},
): number {
  if (!Number.isFinite(value) || !Number.isSafeInteger(Math.trunc(value))) {
    if (onInvalid === "throw") {
      throw new RangeError(`Cannot convert to integer: ${value}`);
    }
    return null as unknown as number; // 见下方说明
  }
  switch (mode) {
    case "trunc":
      return Math.trunc(value);
    case "floor":
      return Math.floor(value);
    case "ceil":
      return Math.ceil(value);
    case "round":
      return Math.round(value);
  }
}
