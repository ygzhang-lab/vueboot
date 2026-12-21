/**
 * 断言工具：参数类型与范围的防御性检查，失败时抛错。
 *
 * 消息统一以 `[helper]` 开头；`from` 用于补充调用位置，`message` 可覆盖消息正文。
 * 类型不符抛 `TypeError`，长度 / 范围 / 精度不符抛 `RangeError`。
 *
 * 断言函数多数声明为 `asserts val is T`（`assertRangeNumber` / `assertPrecision` 与
 * `coerce: true` 时的 `assertNumber` 返回 `void`）；数值断言只接受有限数字，
 * `NumberAssertOptions.coerce` 可选接受严格 JSON 数字字符串。
 * 同名 `assertTo*` 包装函数在断言通过后直接返回目标类型值，便于链式赋值。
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
 * 数值断言选项：在诊断信息之外支持把 JSON 数字字符串转为数字。
 */
export interface NumberAssertOptions extends AssertOptions {
  /**
   * 是否允许把字符串形式的 JSON 数字字面量（如 `"18"`、`"3.14"`）转为数字。
   * 默认 `false`（严格模式，类型不符即抛错）。
   *
   * 只认 JSON 数字文法：拒绝 `0x10` / `0b101` / `Infinity` / `NaN` /
   * `1_000` / `+1` / `.5` / `5.` / 空串与前后空白；`"1e3"` 是合法 JSON 数字，接受。
   * 非布尔值按 `false` 处理。
   */
  coerce?: boolean;
}

/**
 * 安全读取选项字段。
 *
 * 运行期可能收到非对象、已撤销的 Proxy 或抛错 getter；读取失败按未传处理，
 * 避免透出原生 `TypeError` 而丢失 `[helper]` 前缀。
 */
function readOption(options: unknown, key: string): unknown {
  if (options === null || options === undefined) return undefined;
  try {
    return (options as Record<string, unknown>)[key];
  } catch {
    return undefined;
  }
}

/**
 * 安全拼接调用位置与消息正文。
 *
 * 运行期可能收到非字符串（如 `Symbol`）；这里只接受字符串，避免模板字符串
 * 在拼接时抛出额外的 `TypeError`、丢失 `[helper]` 前缀。
 */
function context(msg: string, options?: AssertOptions | null): string {
  const rawFrom = readOption(options, "from");
  const from = typeof rawFrom === "string" ? rawFrom.trim() : "";
  const rawMessage = readOption(options, "message");
  const text =
    typeof rawMessage === "string" && rawMessage.trim()
      ? rawMessage.trim()
      : msg;
  return from ? `[helper] ${from}: ${text}` : `[helper] ${text}`;
}

/** 是否允许为空；非布尔或缺失时按默认 `true` 处理。 */
function allowsEmpty(options?: AllowEmptyOptions | null): boolean {
  const value = readOption(options, "allowEmpty");
  return typeof value === "boolean" ? value : true;
}

/**
 * 异常安全读取数组 / scope 的 `length`：读取抛错或非非负安全整数时统一抛文档化 TypeError
 * （1.1.0 加固，避免 Proxy 数组的 length getter / Symbol / 负数 / 小数透出原生异常或绕过校验）。
 */
function readSafeArrayLength(
  value: unknown,
  message: string,
  options?: AssertOptions | null,
): number {
  let length: unknown;
  try {
    length = (value as { length?: unknown }).length;
  } catch {
    throw new TypeError(context(message, options));
  }
  if (
    typeof length !== "number" ||
    !Number.isSafeInteger(length) ||
    length < 0
  ) {
    throw new TypeError(context(message, options));
  }
  return length;
}

/** 异常安全的 `Array.isArray`：已撤销的 Proxy 按非数组处理。 */
function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

/** JSON 数字字面量文法：可选负号、无前导零整数、可选小数与指数；不接受空白。 */
const JSON_NUMBER_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;

type NumberParseResult =
  | { ok: true; value: number }
  | { ok: false; kind: "type" | "non-finite" };

/** 是否启用字符串数值转数字；仅布尔 `true` 生效，默认严格模式 `false`。 */
function isCoerce(options?: unknown): boolean {
  return readOption(options, "coerce") === true;
}

/**
 * 解析断言目标为有限数字。
 *
 * 严格模式只接受有限 `number`；`coerce: true` 时额外接受严格 JSON 数字字符串，
 * 转换结果同样必须是有限数字（如 `"1e999"` 转为 `Infinity` 按非有限处理）。
 */
function parseNumberInput(value: unknown, coerce: boolean): NumberParseResult {
  if (typeof value === "number") {
    return Number.isFinite(value)
      ? { ok: true, value }
      : { ok: false, kind: "non-finite" };
  }
  if (coerce && typeof value === "string" && JSON_NUMBER_RE.test(value)) {
    const parsed = Number(value);
    return Number.isFinite(parsed)
      ? { ok: true, value: parsed }
      : { ok: false, kind: "non-finite" };
  }
  return { ok: false, kind: "type" };
}

/**
 * 按统一错误契约解析有限数字：
 * 类型 / 格式不符抛 `TypeError`，非有限值（`NaN` / `±Infinity` / `"1e999"`）抛 `RangeError`。
 */
function parseFiniteNumber(
  value: unknown,
  options: AssertOptions | null | undefined,
  typeMessage: string,
  finiteMessage: string,
): number {
  const parsed = parseNumberInput(value, isCoerce(options));
  if (!parsed.ok) {
    if (parsed.kind === "non-finite") {
      throw new RangeError(context(finiteMessage, options));
    }
    throw new TypeError(context(typeMessage, options));
  }
  return parsed.value;
}

/** 解析并校验区间边界：返回转换后的有限数字边界。 */
function parseRangeBounds(
  min: unknown,
  max: unknown,
  options: AssertOptions | null | undefined,
): { min: number; max: number } {
  const coerce = isCoerce(options);
  const minParsed = parseNumberInput(min, coerce);
  const maxParsed = parseNumberInput(max, coerce);
  if (
    (!minParsed.ok && minParsed.kind === "type") ||
    (!maxParsed.ok && maxParsed.kind === "type")
  ) {
    throw new TypeError(context("min and max must be numbers", options));
  }
  if (!minParsed.ok || !maxParsed.ok) {
    throw new RangeError(context("min and max must be finite numbers", options));
  }
  if (minParsed.value > maxParsed.value) {
    throw new RangeError(context("min must not be greater than max", options));
  }
  return { min: minParsed.value, max: maxParsed.value };
}

/**
 * 解析并校验有限整数：类型 / 格式不符抛 `TypeError`，非有限或非整数抛 `RangeError`。
 *
 * 按 `Number.isInteger` 判定（不要求安全整数范围）。
 */
function parseIntegerInput(
  value: unknown,
  options: AssertOptions | null | undefined,
): number {
  const parsed = parseNumberInput(value, isCoerce(options));
  if (!parsed.ok) {
    if (parsed.kind === "non-finite") {
      throw new RangeError(context("must be a finite number", options));
    }
    throw new TypeError(context("must be an integer", options));
  }
  if (!Number.isInteger(parsed.value)) {
    throw new RangeError(context("must be an integer", options));
  }
  return parsed.value;
}

/** 归一化 scope 成员或待断言值：严格模式保持原类型，`coerce` 时有限 JSON 数字字符串转数字。 */
function normalizeScopeValue(
  value: unknown,
  options: AssertOptions | null | undefined,
  typeMessage: string,
  finiteMessage: string,
): number | string {
  if (typeof value === "string") {
    if (isCoerce(options) && JSON_NUMBER_RE.test(value)) {
      const parsed = Number(value);
      if (!Number.isFinite(parsed)) {
        throw new RangeError(context(finiteMessage, options));
      }
      return parsed;
    }
    return value;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new RangeError(context(finiteMessage, options));
    }
    return value;
  }
  throw new TypeError(context(typeMessage, options));
}

/** 解析并校验 scope 数组成员，返回归一化后的允许值列表。 */
function parseScopeValues(
  scope: unknown,
  options: AssertOptions | null | undefined,
): (number | string)[] {
  if (!isArraySafe(scope)) {
    throw new TypeError(context("scope must be an array", options));
  }
  const length = readSafeArrayLength(scope, "scope must be an array", options);
  const result: (number | string)[] = [];
  for (let i = 0; i < length; i += 1) {
    let item: unknown;
    try {
      item = scope[i];
    } catch {
      // 元素读取抛错的数组代理：按非法 scope 元素处理
      throw new TypeError(context("scope elements must be numbers or strings", options));
    }
    result.push(
      normalizeScopeValue(
        item,
        options,
        "scope elements must be numbers or strings",
        "scope elements must be finite numbers",
      ),
    );
  }
  return result;
}

/** 校验 val 是否属于 scope，返回归一化后的值。 */
function assertScopeValue(
  val: unknown,
  scope: unknown,
  options: AssertOptions | null | undefined,
): number | string {
  const normalizedScope = parseScopeValues(scope, options);
  const normalizedVal = normalizeScopeValue(
    val,
    options,
    "must be a number or string",
    "must be a finite number",
  );
  if (!normalizedScope.includes(normalizedVal)) {
    throw new RangeError(context("value must be in scope", options));
  }
  return normalizedVal;
}

/** 解析并校验精度：非数字 `TypeError`，非 `0..100` 整数（含非有限值）`RangeError`。 */
function parsePrecisionInput(
  precision: unknown,
  options: AssertOptions | null | undefined,
): number {
  const parsed = parseNumberInput(precision, isCoerce(options));
  if (!parsed.ok && parsed.kind === "type") {
    throw new TypeError(context("precision must be a number", options));
  }
  if (
    !parsed.ok ||
    !Number.isInteger(parsed.value) ||
    parsed.value < 0 ||
    parsed.value > 100
  ) {
    throw new RangeError(
      context("precision must be an integer between 0 and 100", options),
    );
  }
  return parsed.value;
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
    throw new TypeError(context("must be a string", options));
  }
  if (!allowsEmpty(options) && val.length === 0) {
    throw new RangeError(context("string must not be empty", options));
  }
}

/**
 * 断言值是有限 `number`（排除 `NaN` / `±Infinity`）。
 *
 * 默认严格模式：非 `number` 抛 `TypeError`，`NaN` / `±Infinity` 抛 `RangeError`
 * （消息 `must be a finite number`）。`options.coerce: true` 时额外接受严格 JSON 数字
 * 字符串（如 `"18"`、`"3.14"`、`"-1e3"`）：只校验不修改原变量，需要转换后的
 * 数字请使用 `assertToNumber`；此时函数不把变量收窄为 `number`。
 *
 * @param val 待断言的值
 * @param options 断言选项（`from` / `message` / `coerce`）
 * @throws {TypeError} 非 `number`（严格模式）或非合法 JSON 数字字符串（`coerce: true`）
 * @throws {RangeError} 数值不是有限数字（`NaN` / `±Infinity` / 溢出字符串）
 */
export function assertNumber(
  val: unknown,
  options: NumberAssertOptions & { coerce: true },
): void;
export function assertNumber(
  val: unknown,
  options?: NumberAssertOptions & { coerce?: false },
): asserts val is number;
export function assertNumber(
  val: unknown,
  options?: NumberAssertOptions,
): void;
export function assertNumber(
  val: unknown,
  options: NumberAssertOptions = {},
): void {
  parseFiniteNumber(val, options, "must be a number", "must be a finite number");
}

/**
 * 断言值是有限整数（`Number.isInteger` 为 `true`，自 `1.0.0` 新增）。
 *
 * 默认严格模式：非 `number` 抛 `TypeError`（`must be an integer`），`NaN` / `±Infinity`
 * 抛 `RangeError`（`must be a finite number`），带小数的数字抛 `RangeError`（`must be an integer`）。
 * `options.coerce: true` 时接受严格 JSON 数字字符串并按其转换后的数值判断是否为整数
 * （`"42"`、`"1e2"`、`"3.0"` 通过，`"3.5"` 抛 `RangeError`，`"0x10"` 抛 `TypeError`）；
 * 此时不修改原变量，需要转换后的数字请使用 `assertToInteger`。
 *
 * 只要求「是整数」，不要求落在安全整数范围内（`1e20` 按 JS 语义同样通过）。
 *
 * @param val 待断言的值
 * @param options 断言选项（`from` / `message` / `coerce`）
 * @throws {TypeError} 非 `number`（严格模式）或非合法 JSON 数字字符串（`coerce: true`）
 * @throws {RangeError} 非有限数值，或有限数值不是整数
 */
export function assertInteger(
  val: unknown,
  options: NumberAssertOptions & { coerce: true },
): void;
export function assertInteger(
  val: unknown,
  options?: NumberAssertOptions & { coerce?: false },
): asserts val is number;
export function assertInteger(
  val: unknown,
  options?: NumberAssertOptions,
): void;
export function assertInteger(
  val: unknown,
  options: NumberAssertOptions = {},
): void {
  parseIntegerInput(val, options);
}

/**
 * 断言区间合法：`min` / `max` 必须是有限数字（或 `coerce: true` 时的严格 JSON
 * 数字字符串），且 `min <= max`。
 *
 * 类型 / 格式不符抛 `TypeError`；非有限值（`NaN` / `±Infinity` / 溢出字符串）或
 * `min > max` 抛 `RangeError`。
 */
export function assertRangeNumber(
  min: number | string,
  max: number | string,
  options: NumberAssertOptions = {},
): void {
  parseRangeBounds(min, max, options);
}

/**
 * 断言精度是 `0` 到 `100` 的整数。
 *
 * 类型 / 格式不符抛 `TypeError`；不是整数、超出范围或非有限值抛 `RangeError`。
 * `options.coerce: true` 时接受严格 JSON 数字字符串（如 `"2"`、`"0"`）。
 */
export function assertPrecision(
  precision: number | string,
  options: NumberAssertOptions = {},
): void {
  parsePrecisionInput(precision, options);
}

/**
 * 断言 `val` 属于 `scope` 允许值数组（自 `1.0.0` 新增）。
 *
 * 严格模式（默认 `coerce: false`）：`val` 与 `scope` 成员必须是有限数字或字符串，
 * 按原始类型与值比较（`1` 只匹配数字 `1`，`"1"` 只匹配字符串 `"1"`）。
 * `coerce: true` 时，`val` 与 `scope` 中符合严格 JSON 数字文法且转换后有限的字符串
 * 先归一化为数字再比较（`"18"` 可匹配 `18` / `"18"`），非 JSON 字符串按原字符串比较，
 * 转换后非有限（如 `"1e999"`）抛 `RangeError`。
 *
 * @param val 待断言的值
 * @param scope 允许值数组，元素必须是有限数字或字符串
 * @param options 断言选项（`from` / `message` / `coerce`）
 * @throws {TypeError} `val` 或 `scope` 元素不是数字 / 字符串，或 `scope` 不是数组（含数组代理读取抛错）
 * @throws {RangeError} 数值非有限，或 `val` 不在 `scope` 中（消息 `value must be in scope`）
 */
export function assertScope(
  val: unknown,
  scope: readonly (number | string)[],
  options: NumberAssertOptions = {},
): asserts val is number | string {
  assertScopeValue(val, scope, options);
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
  if (!isArraySafe(val)) {
    throw new TypeError(context("must be an array", options));
  }
  if (!allowsEmpty(options)) {
    const length = readSafeArrayLength(val, "must be an array", options);
    if (length === 0) {
      throw new RangeError(context("array must not be empty", options));
    }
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
    throw new TypeError(context("must be a plain object", options));
  }
  if (!allowsEmpty(options)) {
    let keyCount: number;
    try {
      keyCount = Object.keys(val).length;
    } catch {
      // ownKeys / getOwnPropertyDescriptor 抛错的 Proxy：按非普通对象处理
      throw new TypeError(context("must be a plain object", options));
    }
    if (keyCount === 0) {
      throw new RangeError(context("object must not be empty", options));
    }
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
  if (!isArraySafe(val)) {
    throw new TypeError(context("must be an array", options));
  }
  const length = readSafeArrayLength(val, "must be an array", options);
  if (length === 0) {
    if (allowsEmpty(options)) return;
    throw new RangeError(context("array must not be empty", options));
  }
  const rawFrom = readOption(options, "from");
  const from = typeof rawFrom === "string" ? rawFrom.trim() : "";
  const rawMessage = readOption(options, "message");
  const message = typeof rawMessage === "string" ? rawMessage : undefined;
  for (let i = 0; i < length; i++) {
    const elementFrom = from ? `${from}[${i}]` : "";
    let item: unknown;
    try {
      item = val[i];
    } catch {
      // 元素读取抛错的数组代理：按元素非法处理，不向外抛原生错误
      throw new TypeError(context("must be a plain object", { from: elementFrom, message }));
    }
    assertRecord<T>(item, { from: elementFrom, message });
  }
}

/**
 * 断言值必须是字符串并返回该字符串（自 `1.0.0` 新增）。
 *
 * 等价于调用 `assertString(val, options)` 后返回 `val`；断言失败按
 * `assertString` 的约定抛出 `TypeError` / `RangeError`。
 *
 * @param val 待断言的值
 * @param options 断言选项（`from` / `message` / `allowEmpty`）
 * @returns 通过断言的原字符串
 * @throws {TypeError} `val` 不是字符串
 * @throws {RangeError} `allowEmpty: false` 且 `val` 为空字符串
 *
 * @example
 * assertToString("hello"); // "hello"
 * assertToString(1, { from: "name" }); // TypeError: [helper] name: must be a string
 */
export function assertToString(
  val: unknown,
  options: AllowEmptyOptions = {},
): string {
  assertString(val, options);
  return val;
}

/**
 * 断言值是有限 `number`（或 `coerce: true` 时的严格 JSON 数字字符串）并返回数字（自 `1.0.0` 新增）。
 *
 * 严格模式拒绝非 `number` 与 `NaN` / `±Infinity`；`coerce: true` 时把 JSON 数字
 * 字符串转为数字后返回，转换结果同样必须是有限数字。需要使用原值时请直接用
 * `assertNumber` 严格模式（`coerce` 关闭时 `assertNumber` 会把变量收窄为 `number`）。
 *
 * @param val 待断言的值
 * @param options 断言选项（`from` / `message` / `coerce`）
 * @returns 通过断言的有限数字（开启 `coerce` 时返回转换后的数字）
 * @throws {TypeError} `val` 不是数字或不是合法 JSON 数字字符串
 * @throws {RangeError} 数值不是有限数字（`NaN` / `±Infinity` / 溢出字符串）
 *
 * @example
 * assertToNumber(1); // 1
 * assertToNumber("18", { coerce: true }); // 18
 * assertToNumber("0x10", { coerce: true }); // TypeError: [helper] must be a number
 * assertToNumber(Number.NaN); // RangeError: [helper] must be a finite number
 */
export function assertToNumber(
  val: unknown,
  options: NumberAssertOptions = {},
): number {
  return parseFiniteNumber(val, options, "must be a number", "must be a finite number");
}

/**
 * 断言值是有限整数并返回该整数（自 `1.0.0` 新增）。
 *
 * 校验规则与错误消息同 `assertInteger`：非数字 / 非法 JSON 数字字符串抛 `TypeError`
 * （`must be an integer`），非有限值抛 `RangeError`（`must be a finite number`），非整数抛 `RangeError`
 * （`must be an integer`）。`coerce: true` 时接受严格 JSON 数字字符串并返回转换后的整数。
 *
 * @param val 待断言的值
 * @param options 断言选项（`from` / `message` / `coerce`）
 * @returns 通过断言的有限整数（开启 `coerce` 时返回转换后的整数）
 * @throws {TypeError} `val` 不是整数数字或不是合法 JSON 数字字符串
 * @throws {RangeError} 数值非有限，或数值不是整数
 *
 * @example
 * assertToInteger(42); // 42
 * assertToInteger("42", { coerce: true }); // 42
 * assertToInteger(1.5); // RangeError: [helper] must be an integer
 */
export function assertToInteger(
  val: unknown,
  options: NumberAssertOptions = {},
): number {
  return parseIntegerInput(val, options);
}

/**
 * 断言 `value` 是有限数字且落在 `[min, max]` 闭区间内，并返回该数字（自 `1.0.0` 新增）。
 *
 * 依次校验：`min` / `max` 必须是有限数字（或 `coerce: true` 时的严格 JSON 数字字符串）、
 * `min <= max`；`value` 必须是有限数字（或 `coerce: true` 时的严格 JSON 数字字符串）；
 * `value` 必须满足 `min <= value <= max`。开启 `coerce` 时 `value` 返回转换后的数字。
 *
 * @param value 待断言的值
 * @param min 区间下界（包含）
 * @param max 区间上界（包含）
 * @param options 断言选项（`from` / `message` / `coerce`）
 * @returns 通过断言的有限数字（开启 `coerce` 时返回转换后的数字）
 * @throws {TypeError} `min` / `max` 或 `value` 不是数字 / 不是合法 JSON 数字字符串
 * @throws {RangeError} `min` / `max` 非有限、`min > max`，或 `value` 非有限 / 不在闭区间内
 *
 * @example
 * assertToRangeNumber(5, 1, 10); // 5
 * assertToRangeNumber("5", 1, 10, { coerce: true }); // 5
 * assertToRangeNumber(11, 1, 10); // RangeError: [helper] value must be between min and max
 */
export function assertToRangeNumber(
  value: unknown,
  min: number | string,
  max: number | string,
  options: NumberAssertOptions = {},
): number {
  const bounds = parseRangeBounds(min, max, options);
  const parsedValue = parseFiniteNumber(
    value,
    options,
    "must be a number",
    "must be a finite number",
  );
  if (!(parsedValue >= bounds.min && parsedValue <= bounds.max)) {
    throw new RangeError(context("value must be between min and max", options));
  }
  return parsedValue;
}

/**
 * 断言精度是 `0..100` 的整数并返回该精度（自 `1.0.0` 新增）。
 *
 * 类型 / 格式不符抛 `TypeError`；不是整数、超出范围或非有限值抛 `RangeError`。
 * `coerce: true` 时接受严格 JSON 数字字符串并返回转换后的数字。
 *
 * @param precision 待断言的精度
 * @param options 断言选项（`from` / `message` / `coerce`）
 * @returns 通过断言的精度数字（开启 `coerce` 时返回转换后的数字）
 * @throws {TypeError} `precision` 不是数字或不是合法 JSON 数字字符串
 * @throws {RangeError} `precision` 不是 `0..100` 的整数或非有限
 *
 * @example
 * assertToPrecision(2); // 2
 * assertToPrecision("2", { coerce: true }); // 2
 * assertToPrecision(101); // RangeError
 */
export function assertToPrecision(
  precision: number | string,
  options: NumberAssertOptions = {},
): number {
  return parsePrecisionInput(precision, options);
}

/**
 * 断言 `val` 属于 `scope` 允许值数组并返回该值（自 `1.0.0` 新增）。
 *
 * 校验规则与错误消息同 `assertScope`：严格模式返回原值（数字或字符串），
 * `coerce: true` 时返回归一化后的值（有限 JSON 数字字符串转为 `number`）。
 *
 * @param val 待断言的值
 * @param scope 允许值数组，元素必须是有限数字或字符串
 * @param options 断言选项（`from` / `message` / `coerce`）
 * @returns 通过断言的 value（严格模式为原值；`coerce: true` 时为归一化后的值）
 * @throws {TypeError} `val` 或 `scope` 元素不是数字 / 字符串，或 `scope` 不是数组（含数组代理读取抛错）
 * @throws {RangeError} 数值非有限，或 `val` 不在 `scope` 中（消息 `value must be in scope`）
 *
 * @example
 * assertToScope("a", ["a", "b"]); // "a"
 * assertToScope("18", [18], { coerce: true }); // 18
 * assertToScope("c", ["a", "b"]); // RangeError: [helper] value must be in scope
 */
export function assertToScope<T extends number | string>(
  val: T,
  scope: readonly (number | string)[],
  options?: NumberAssertOptions & { coerce?: false },
): T;
export function assertToScope(
  val: unknown,
  scope: readonly (number | string)[],
  options?: NumberAssertOptions,
): number | string;
export function assertToScope(
  val: unknown,
  scope: readonly (number | string)[],
  options: NumberAssertOptions = {},
): number | string {
  return assertScopeValue(val, scope, options);
}

/**
 * 断言值是数组并返回该数组（自 `1.0.0` 新增）。
 *
 * 等价于调用 `assertArray(val, options)` 后返回 `val`。
 *
 * @param val 待断言的值
 * @param options 断言选项（`from` / `message` / `allowEmpty`）
 * @returns 通过断言的原数组
 * @throws {TypeError} `val` 不是数组（含已撤销 Proxy / `length` 读取抛错的代理）
 * @throws {RangeError} `allowEmpty: false` 且数组为空
 *
 * @example
 * assertToArray([1, 2]); // [1, 2]
 * assertToArray({}); // TypeError: [helper] must be an array
 */
export function assertToArray(
  val: unknown,
  options: AllowEmptyOptions = {},
): unknown[] {
  assertArray(val, options);
  return val;
}

/**
 * 断言值是普通对象并返回该对象（自 `1.0.0` 新增）。
 *
 * 等价于调用 `assertRecord<T>(val, options)` 后返回 `val`；泛型 `T` 只影响
 * 返回值的类型，运行时不校验 `T` 的具体字段。
 *
 * @param val 待断言的值
 * @param options 断言选项（`from` / `message` / `allowEmpty`）
 * @returns 通过断言的原对象
 * @throws {TypeError} `val` 不是普通对象
 * @throws {RangeError} `allowEmpty: false` 且对象无自有可枚举字符串键
 * @throws {TypeError} `allowEmpty: false` 时 `Object.keys` 因代理抛错而无法枚举
 *
 * @example
 * assertToRecord<{ id: number }>({ id: 1 }).id; // 1
 */
export function assertToRecord<T = Record<string, unknown>>(
  val: unknown,
  options: AllowEmptyOptions = {},
): T {
  assertRecord<T>(val, options);
  return val;
}

/**
 * 断言值是普通对象数组并返回该数组（自 `1.0.0` 新增）。
 *
 * 等价于调用 `assertRecordArray<T>(val, options)` 后返回 `val`；`allowEmpty`
 * 只约束数组本身，元素错误用 `from[index]` 定位。
 *
 * @param val 待断言的值
 * @param options 断言选项（`from` / `message` / `allowEmpty`）
 * @returns 通过断言的原数组
 * @throws {TypeError} `val` 不是数组、读取 `length` / 元素抛错，或任一元素不是普通对象
 * @throws {RangeError} `allowEmpty: false` 且数组为空
 *
 * @example
 * assertToRecordArray([{ id: 1 }], { from: "list" }); // [{ id: 1 }]
 */
export function assertToRecordArray<T = Record<string, unknown>>(
  val: unknown,
  options: AllowEmptyOptions = {},
): T[] {
  assertRecordArray<T>(val, options);
  return val;
}