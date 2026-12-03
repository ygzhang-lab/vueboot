/**
 * 断言工具：参数类型与范围的防御性检查，失败时抛错。
 *
 * 消息统一以 `[helper]` 开头；`funcName` / `valName` 用于补充调用位置。
 */

/**
 * 安全拼接调用位置信息。
 *
 * 运行期可能收到非字符串（如 `Symbol`）；这里只接受字符串，避免模板字符串
 * 在拼接时抛出额外的 `TypeError`、丢失 `[helper]` 前缀。
 */
function context(funcName: unknown, valName?: unknown): string {
  const func = typeof funcName === "string" && funcName ? `${funcName}: ` : "";
  const val = typeof valName === "string" && valName ? `${valName}: ` : "";
  return func + val;
}

/**
 * 断言值必须是字符串，否则抛 `TypeError`。
 */
export function assertString(
  val: unknown,
  funcName: string = "",
  valName: string = "",
): void {
  if (typeof val !== "string") {
    throw new TypeError(`[helper]${context(funcName, valName)} 必须是字符串类型`);
  }
}

/**
 * 断言值必须是 `number` 类型（不排除 `NaN` / `±Infinity`），否则抛 `TypeError`。
 */
export function assertNumber(
  val: unknown,
  funcName: string = "",
  valName: string = "",
): void {
  if (typeof val !== "number") {
    throw new TypeError(`[helper]${context(funcName, valName)} 必须是数字`);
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
  funcName: string = "",
): void {
  if (typeof min !== "number" || typeof max !== "number") {
    throw new TypeError(
      `[helper] ${context(funcName)}min 与 max 必须是数字`,
    );
  }
  if (Number.isNaN(min) || Number.isNaN(max) || min > max) {
    throw new RangeError(`[helper] ${context(funcName)}min 不能大于 max`);
  }
}

/**
 * 断言精度是 `0` 到 `100` 的整数，否则抛 `RangeError`。
 */
export function assertPrecision(precision: number): void {
  if (!Number.isInteger(precision) || precision < 0 || precision > 100) {
    throw new RangeError("[helper] precision 必须是 0 到 100 之间的整数");
  }
}

/**
 * 断言值必须是数组，否则抛 `TypeError`。
 */
export function assertArray(
  val: unknown,
  funcName: string = "",
  valName: string = "",
): void {
  if (!Array.isArray(val)) {
    throw new TypeError(`[helper]${context(funcName, valName)} 必须是数组`);
  }
}
