/**
 * 断言工具：参数类型与范围的防御性检查，失败时抛错。
 *
 * 消息统一以 `[helper]` 开头；`from` 用于补充调用位置，`message` 可覆盖消息正文。
 * 类型不符抛 `TypeError`，长度 / 范围 / 精度不符抛 `RangeError`。
 *
 * 断言函数均声明为 `asserts val is T`，调用后 TypeScript 会按声明收窄类型；
 * 运行时仅做文档描述的结构检查，不校验泛型 `T` 的具体字段。
 */
import { isPlainObject } from "./object";

/**
 * 断言选项：诊断信息。
 */
export interface AssertOptions {
  /** 调用来源，用于消息定位，如 `"createUser.payload"`；默认为空 */
  from?: string;
  /** 消息正文覆盖，默认使用各断言的内置文案 */
  message?: string;
}

/**
 * 允许空值的断言选项。
 */
export interface AllowEmptyOptions extends AssertOptions {
  /** 是否允许为空（空字符串 / 空数组 / 空对象），默认 `true` */
  allowEmpty?: boolean;
}

/**
 * 安全拼接调用位置与消息正文。
 *
 * 运行期可能收到非字符串（如 `Symbol`）；这里只接受字符串，避免模板字符串
 * 在拼接时抛出额外的 `TypeError`、丢失 `[helper]` 前缀。
 */
function context(msg: string, options?: AssertOptions | null): string {
  const from = typeof options?.from === "string" ? options.from.trim() : "";
  const text =
    typeof options?.message === "string" && options.message.trim()
      ? options.message.trim()
      : msg;
  return from ? `[helper] ${from}: ${text}` : `[helper] ${text}`;
}

/** 是否允许为空；非对象选项与未传字段按默认 `true` 处理。 */
function allowsEmpty(options?: AllowEmptyOptions | null): boolean {
  return options?.allowEmpty ?? true;
}

/**
 * 断言值必须是字符串，否则抛 `TypeError`。
 *
 * `options.allowEmpty` 默认 `true`（允许空字符串）；显式传 `false` 时，
 * 空字符串抛 `RangeError`。空白字符串（长度大于 0）不算空。
 */
export function assertString(
  val: unknown,
  options: AllowEmptyOptions = {},
): asserts val is string {
  if (typeof val !== "string") {
    throw new TypeError(context("必须是字符串", options));
  }
  if (!allowsEmpty(options) && val.length === 0) {
    throw new RangeError(context("字符串不能为空", options));
  }
}

/**
 * 断言值必须是 `number` 类型（不排除 `NaN` / `±Infinity`），否则抛 `TypeError`。
 */
export function assertNumber(
  val: unknown,
  options: AssertOptions = {},
): asserts val is number {
  if (typeof val !== "number") {
    throw new TypeError(context("必须是数字", options));
  }
}

/**
 * 断言区间合法：`min` / `max` 必须是数字，且不是 `NaN`、`min <= max`。
 *
 * 类型不符抛 `TypeError`；`NaN` 或 `min > max` 抛 `RangeError`。
 */
export function assertRangeNumber(
  min: number,
  max: number,
  options: AssertOptions = {},
): void {
  if (typeof min !== "number" || typeof max !== "number") {
    throw new TypeError(context("min 和 max 必须是数字", options));
  }
  if (Number.isNaN(min) || Number.isNaN(max)) {
    throw new RangeError(context("min 和 max 必须是有效数字", options));
  }
  if (min > max) {
    throw new RangeError(context("min 不能大于 max", options));
  }
}

/**
 * 断言精度是 `0` 到 `100` 的整数。
 *
 * 类型不符抛 `TypeError`；不是整数或超出范围抛 `RangeError`。
 */
export function assertPrecision(
  precision: number,
  options: AssertOptions = {},
): void {
  if (typeof precision !== "number") {
    throw new TypeError(context("precision 必须是数字", options));
  }
  if (!Number.isInteger(precision) || precision < 0 || precision > 100) {
    throw new RangeError(
      context("precision 必须是 0 到 100 之间的整数", options),
    );
  }
}

/**
 * 断言值必须是数组，否则抛 `TypeError`。
 *
 * `options.allowEmpty` 默认 `true`（允许空数组）；显式传 `false` 时，空数组抛 `RangeError`。
 * 稀疏数组按 `length` 判断。
 */
export function assertArray(
  val: unknown,
  options: AllowEmptyOptions = {},
): asserts val is unknown[] {
  if (!Array.isArray(val)) {
    throw new TypeError(context("必须是数组", options));
  }
  if (!allowsEmpty(options) && val.length === 0) {
    throw new RangeError(context("数组不能为空", options));
  }
}

/**
 * 断言目标是一个 `Record<string, unknown>` 普通对象，否则抛 `TypeError`。
 *
 * `options.allowEmpty` 默认 `true`（允许空对象）；显式传 `false` 时，无自有可枚举
 * 字符串键的对象抛 `RangeError`。
 */
export function assertRecord<T = Record<string, unknown>>(
  val: unknown,
  options: AllowEmptyOptions = {},
): asserts val is T {
  if (!isPlainObject(val)) {
    throw new TypeError(context("必须是普通对象", options));
  }
  if (!allowsEmpty(options) && Object.keys(val).length === 0) {
    throw new RangeError(context("对象不能为空", options));
  }
}

/**
 * 断言对象是一个 `Array<Record<string, unknown>>` 数组。
 *
 * 不是数组抛 `TypeError`；数组元素不是普通对象时抛 `TypeError`。
 * `options.allowEmpty` 默认 `true`（允许空数组）；显式传 `false` 时，空数组抛 `RangeError`。
 * 传入 `options.from` 时，元素错误消息会带上下标（如 `list[1]`）。
 */
export function assertRecordArray<T = Record<string, unknown>>(
  val: unknown,
  options: AllowEmptyOptions = {},
): asserts val is T[] {
  if (!Array.isArray(val)) {
    throw new TypeError(context("必须是数组", options));
  }
  if (val.length === 0) {
    if (allowsEmpty(options)) return;
    throw new RangeError(context("数组不能为空", options));
  }
  const from = typeof options?.from === "string" ? options.from.trim() : "";
  const message = options?.message;
  for (let i = 0; i < val.length; i++) {
    assertRecord<T>(val[i], { from: from ? `${from}[${i}]` : "", message });
  }
}