/**
 * 断言工具：参数类型与范围的防御性检查，失败时抛错。
 *
 * 消息统一以 `[helper]` 开头；`funcName` / `valName` 用于补充调用位置。
 */
import { isPlainObject } from "./object";
/**
 * 断言选项
 */
export interface AssertOptions {
  /** 是否允许为空， 默认true */
  empty?: boolean;
  /** 函数名，默认为空 */
  funcName?: string;
  /** 参数名，默认为空 */
  valName?: string;
}
/**
 * 安全拼接调用位置信息。
 *
 * 运行期可能收到非字符串（如 `Symbol`）；这里只接受字符串，避免模板字符串
 * 在拼接时抛出额外的 `TypeError`、丢失 `[helper]` 前缀。
 */
function context(
  msg: string,
  options: AssertOptions = {
    funcName: "",
    valName: "",
  },
): string {
  const func =
    typeof options?.funcName === "string" ? options.funcName.trim() : "";
  const val =
    typeof options?.valName === "string" ? options.valName.trim() : "";
  return `[helper]${func ? func + ":" : ""} + ${val} ${msg}`;
}

/**
 * 断言值必须是字符串，否则抛 `TypeError`。
 */
export function assertString(val: unknown, options: AssertOptions = {}): void {
  if (typeof val !== "string") {
    throw new TypeError(context("必须是字符串", options));
  }
}

/**
 * 断言值必须是 `number` 类型（不排除 `NaN` / `±Infinity`），否则抛 `TypeError`。
 */
export function assertNumber(val: unknown, options: AssertOptions = {}): void {
  if (typeof val !== "number") {
    throw new TypeError(context("必须是数字", options));
  }
}

/**
 * 断言区间合法：`min` / `max` 必须是数字，且不是 `NaN`、`min <= max`。
 *
 * 类型不符抛 `TypeError`，`min > max` 或 `NaN` 抛 `RangeError`。
 */
export function assertRangeNumber(
  min: number,
  max: number,
  options: AssertOptions = {},
): void {
  if (typeof min !== "number" || typeof max !== "number") {
    throw new TypeError(context("min 和 max 必须是数字", options));
  }
  if (Number.isNaN(min) || Number.isNaN(max) || min > max) {
    throw new RangeError(context("min 不能大于 max", options));
  }
}

/**
 * 断言精度是 `0` 到 `100` 的整数，否则抛 `RangeError`。
 */
export function assertPrecision(
  precision: number,
  options: AssertOptions = {},
): void {
  if (!Number.isInteger(precision) || precision < 0 || precision > 100) {
    throw new RangeError(context("必须是 0 到 100 之间的整数", options));
  }
}

/**
 * 断言值必须是数组，否则抛 `TypeError`。
 */
export function assertArray(
  val: unknown,
  options: AssertOptions = {
    empty: true,
  },
): void {
  if (!Array.isArray(val)) {
    throw new TypeError(context("必须是数组", options));
  }
  if (!(options.empty ?? true) && Object.keys(val).length === 0) {
    throw new Error(context("数组不能为空", options));
  }
}

/**
 * 断言目标是一个 Record<string, unknown> 普通对象
 * @param value 断言对象
 * @param apiPath API 路径或名称
 * @param options 断言选项
 * @throws ApiMappingError 断言失败时抛出
 */
export function assertRecord(
  val: unknown,
  options: AssertOptions = {
    empty: true,
  },
): void {
  if (!isPlainObject(val)) {
    throw new TypeError(context("必须是普通对象", options));
  }
  if (!(options.empty ?? true) && Object.keys(val).length === 0) {
    throw new Error(context("对象不能为空", options));
  }
}
/**
 * 断言对象是一个 Array<Record<string, unknown>> 数组
 * @param val 断言对象
 * @param options 断言选项
 * @throws {TypeError|Error} 断言失败时抛出
 */
export function assertRecordArray(
  val: unknown,
  options: AssertOptions = {
    empty: true,
  },
): void {
  if (!Array.isArray(val)) {
    throw new TypeError(context("必须是数组对象", options));
  }
  if (val.length === 0) {
    if (options?.empty) return;
    throw new Error(context("数组对象不能为空", options));
  }
  for (const item of val) {
    assertRecord(item, options);
  }
}
