/**
 * mapper 内部工具：链式与声明式两套入口共用，保证候选解析与类型转换行为完全一致。
 *
 * 这些符号不对外暴露，不要从业务代码 import。
 */
import type {
  KeysInput,
  MapperFloatOptions,
  MapperIntegerOptions,
  MapperMapFn,
  RoundMode,
  Segment,
} from "./types";

/** 一条完整路径的段序列 */
export type PathSegments = readonly Segment[];

/**
 * 内部哨兵：区分"候选不匹配"与"匹配到了 undefined/null"。
 * 不用 `undefined` 做哨兵，是因为 `undefined` 也可能是合法数据。
 */
export const INVALID: unique symbol = Symbol("INVALID");

/** 禁止访问的原型相关 key，防止原型链污染 */
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

/**
 * 安全深取值：任一层缺失 / 类型不符 / 命中危险 key / 数组非下标访问都返回 `undefined`。
 * 只读取对象自有属性，不触碰原型链；只把对象与数组当容器，函数与原始值不参与下钻。
 */
export function resolvePath(
  source: unknown,
  segments: PathSegments,
): unknown {
  let current: unknown = source;

  for (const segment of segments) {
    if (current === null || current === undefined) return undefined;
    try {
      if (typeof current !== "object") return undefined;
      // 只接受 string / number 段：非字符串段不得经 ToPropertyKey 绕过危险 key 守卫（1.1.0）
      if (typeof segment !== "string" && typeof segment !== "number") {
        return undefined;
      }
      if (typeof segment === "string" && FORBIDDEN_KEYS.has(segment))
        return undefined;
      if (typeof segment === "number" && (!Number.isInteger(segment) || segment < 0)) {
        return undefined;
      }
      if (isArrayValue(current) && !isIndexSegment(segment)) return undefined;
      const container = current as Record<Segment, unknown>;
      if (!Object.prototype.hasOwnProperty.call(container, segment))
        return undefined;
      current = container[segment];
    } catch {
      // Proxy / 抛错 getter / revoked Proxy 一律按不可达处理
      return undefined;
    }
  }

  return current;
}

/**
 * 异常安全的数组判断：revoked Proxy 会让 `Array.isArray` 抛 `TypeError`，
 * 这里统一按「不是数组」处理，避免校验器自身抛原生异常。
 */
export function isArrayValue(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

/** 数组下标段：非负整数，或纯数字字符串（`"length"` 之类不属于 JSON 数据） */
function isIndexSegment(segment: Segment): boolean {
  if (typeof segment === "number") {
    return Number.isInteger(segment) && segment >= 0;
  }
  return typeof segment === "string" && /^(?:0|[1-9]\d*)$/.test(segment);
}

/** JSON 数字字面量：不接受前导零、前导 `+`、`.5`、`5.`、下划线分隔与 0x/0b/0o 进制 */
const JSON_NUMBER_LITERAL = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;

/** 把字符串形式的 JSON 数字字面量转成有限数字；失败返回 `undefined` */
export function toFiniteNumber(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  if (!JSON_NUMBER_LITERAL.test(text)) return undefined;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** JSON 语义的普通对象：原型为 `Object.prototype` 或 `null`（排除 Date / Map / Set / class 实例 / 数组） */
export function isPlainRecord(
  value: unknown,
): value is Record<string, unknown> {
  if (
    value === null ||
    typeof value !== "object" ||
    isArrayValue(value)
  ) {
    return false;
  }
  try {
    const proto: unknown = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    // Proxy 的 getPrototypeOf trap 抛错时按非普通对象处理
    return false;
  }
}

/**
 * 宽松布尔转换；返回 `undefined` 表示「值缺失」，交由候选回退 / 默认值处理。
 *
 * 字符串先 `trim()` 再转小写；`falseStrings` 优先于 `trueStrings`；
 * 两个集合都未命中的非空字符串为 `true`；对象用 `valueOf()` 取原始值递归。
 */
export function toBoolLoose(
  value: unknown,
  trueStrings: readonly string[],
  falseStrings: readonly string[],
): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (value === null || value === undefined) return undefined;
  if (typeof value === "number") return !Number.isNaN(value) && value !== 0;
  if (typeof value === "bigint") return value !== 0n;
  if (typeof value === "string") {
    const text = value.trim().toLowerCase();
    if (falseStrings.includes(text)) return false;
    if (trueStrings.includes(text)) return true;
    return text !== "";
  }
  if (typeof value === "object") {
    let primitive: unknown;
    try {
      primitive = (value as { valueOf(): unknown }).valueOf();
    } catch {
      return true;
    }
    if (primitive === value || typeof primitive === "object") return true;
    return toBoolLoose(primitive, trueStrings, falseStrings) ?? true;
  }
  return true;
}

/**
 * 归一化候选键。两套入口共用，保证签名与校验完全一致。
 * `string` → 一级键；`string[]` → 多级路径。
 *
 * @throws {Error} 没有候选项，或某个候选是空数组（文档化契约）
 * @throws {TypeError} 候选不是字符串 / 字符串数组，或路径段不是字符串 / 非负整数
 */
export function normalizeKeys(
  candidates: readonly KeysInput[],
): PathSegments[] {
  if (!isArrayValue(candidates)) {
    throw new Error("keys() requires at least one candidate key or path");
  }
  let length: number;
  try {
    length = candidates.length;
  } catch {
    throw new TypeError(
      "[mapper] keys() candidates must be a string or an array of strings",
    );
  }
  if (typeof length !== "number" || !Number.isInteger(length) || length < 0) {
    throw new TypeError(
      "[mapper] keys() candidates must be a string or an array of strings",
    );
  }
  if (length === 0) {
    throw new Error("keys() requires at least one candidate key or path");
  }
  // 单次显式索引遍历完成校验与快照：防止自定义 iterator / Proxy 在两次遍历间
  // 返回不同内容（TOCTOU），并把异常形状统一转为文档化 TypeError（1.1.0）
  const result: PathSegments[] = [];
  for (let i = 0; i < length; i += 1) {
    let candidate: unknown;
    try {
      candidate = candidates[i];
    } catch {
      throw new TypeError(
        "[mapper] keys() candidates must be a string or an array of strings",
      );
    }
    if (typeof candidate === "string") {
      result.push([candidate]);
      continue;
    }
    if (!isArrayValue(candidate)) {
      throw new TypeError(
        "[mapper] keys() candidates must be a string or an array of strings",
      );
    }
    let candidateLength: number;
    try {
      candidateLength = candidate.length;
    } catch {
      throw new TypeError(
        "[mapper] keys() candidates must be a string or an array of strings",
      );
    }
    if (
      typeof candidateLength !== "number" ||
      !Number.isInteger(candidateLength) ||
      candidateLength < 0
    ) {
      throw new TypeError(
        "[mapper] keys() candidates must be a string or an array of strings",
      );
    }
    if (candidateLength === 0) {
      throw new Error("keys() does not accept empty array candidates");
    }
    const segments: Segment[] = [];
    for (let j = 0; j < candidateLength; j += 1) {
      let segment: unknown;
      try {
        segment = candidate[j];
      } catch {
        throw new TypeError(
          "[mapper] keys() path segments must be strings or non-negative integers",
        );
      }
      if (typeof segment === "string") {
        segments.push(segment);
        continue;
      }
      // 数组下标在公开签名里写成字符串，但内部允许直接用非负整数段。
      if (
        typeof segment === "number" &&
        Number.isInteger(segment) &&
        segment >= 0
      ) {
        segments.push(segment);
        continue;
      }
      throw new TypeError(
        "[mapper] keys() path segments must be strings or non-negative integers",
      );
    }
    result.push(segments);
  }
  return result;
}

/**
 * 把可能为 `null` / `undefined` / 错误类型的选项归一化为可安全读取的对象。
 * 非对象（含原始值、函数）一律视为「未传选项」；数组不是选项对象，显式拒绝。
 *
 * @throws {TypeError} 传入数组
 */
export function optionObject<T extends object>(value: unknown): Partial<T> {
  if (isArrayValue(value)) {
    throw new TypeError("[mapper] options must be a plain object");
  }
  if (value === null || typeof value !== "object") return {};
  // 浅拷贝到无原型对象：Proxy / 抛错 getter 在读取阶段一次性消化，
  // 后续 `opts.trim` / `opts.coerce` 不会再穿透。
  // 用 null 原型 + 跳过危险键，避免 `__proto__` 自有键改写副本原型；
  // 用 for...in 保留继承来的可枚举选项（既有语义）。
  const result: Record<string, unknown> = Object.create(null);
  try {
    for (const key in value as Record<string, unknown>) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") {
        continue;
      }
      result[key] = (value as Record<string, unknown>)[key];
    }
    return result as Partial<T>;
  } catch {
    return {};
  }
}

/** 字符串集合选项：非数组（含 `null` / `undefined`）时回退默认集合 */
export function resolveStringList(
  value: unknown,
  fallback: readonly string[],
): readonly string[] {
  if (!isArrayValue(value)) return fallback;
  // 显式索引快照：不依赖可被覆盖的 includes / iterator，读取异常回退默认集合（1.1.0）
  let length: number;
  try {
    length = value.length;
  } catch {
    return fallback;
  }
  if (typeof length !== "number" || !Number.isInteger(length) || length < 0) {
    return fallback;
  }
  const result: unknown[] = [];
  for (let i = 0; i < length; i += 1) {
    try {
      result.push(value[i]);
    } catch {
      // 单个索引读取抛错：跳过该条目，不中断其余集合项
    }
  }
  return result as readonly string[];
}

/**
 * 归一化 `map` 选项：`undefined` / `null` 视为不转换；单个函数包成数组；
 * 数组内每项都必须是函数。
 *
 * @throws {TypeError} `map` 既不是函数也不是函数数组，或数组含非函数项
 */
export function normalizeMap<T>(map: unknown): readonly MapperMapFn<T>[] {
  if (map === undefined || map === null) return [];
  if (typeof map === "function") return [map as MapperMapFn<T>];
  if (isArrayValue(map)) {
    // 单次索引遍历并复制新数组：避免自定义 iterator / 二次遍历在校验与执行间返回不同函数（1.1.0）
    let length: number;
    try {
      length = map.length;
    } catch {
      throw new TypeError(
        "[mapper] map option must be a transform function or an array of transform functions",
      );
    }
    if (typeof length !== "number" || !Number.isInteger(length) || length < 0) {
      throw new TypeError(
        "[mapper] map option must be a transform function or an array of transform functions",
      );
    }
    const result: MapperMapFn<T>[] = [];
    for (let i = 0; i < length; i += 1) {
      let item: unknown;
      try {
        item = map[i];
      } catch {
        throw new TypeError(
          "[mapper] map option must be a transform function or an array of transform functions",
        );
      }
      if (typeof item !== "function") {
        throw new TypeError(
          "[mapper] map option must be a transform function or an array of transform functions",
        );
      }
      result.push(item as MapperMapFn<T>);
    }
    return result;
  }
  throw new TypeError(
    "[mapper] map option must be a transform function or an array of transform functions",
  );
}

/** 字符串终结器 / 字段的兜底值：非字符串回退空串 */
export function normalizeStringDefault(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** 数字终结器 / 字段的兜底值：非有限数字（含 `NaN` / `Infinity`）回退 0 */
export function normalizeNumberDefault(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

const ROUND_MODES: ReadonlySet<RoundMode> = new Set<RoundMode>([
  "trunc",
  "floor",
  "ceil",
  "round",
]);

const ROUND_FNS: Readonly<Record<RoundMode, (value: number) => number>> = {
  trunc: Math.trunc,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
};

/**
 * 校验舍入策略；`undefined` 回退默认值，未知取值抛 `TypeError`。
 *
 * @throws {TypeError} 不是四种策略之一
 */
function resolveRoundMode(
  value: unknown,
  fallback: RoundMode,
): RoundMode {
  if (value === undefined) return fallback;
  if (!ROUND_MODES.has(value as RoundMode)) {
    throw new TypeError(
      "[mapper] roundMode must be one of \"trunc\", \"floor\", \"ceil\", \"round\"",
    );
  }
  return value as RoundMode;
}

/** `float()` 精度选项的归一化结果；`precision` 为 `undefined` 表示不舍入 */
export interface FloatRounding {
  /** 保留的小数位数；`undefined` 表示不处理 */
  readonly precision: number | undefined;
  /** 舍入策略，默认 `"round"` */
  readonly roundMode: RoundMode;
}

/**
 * 归一化 `float()` 的精度选项。
 *
 * `options` 为 `boolean` 简写 / `null` / 非对象时按省略处理（不舍入）；
 * 数组按非法 options 抛 `TypeError`（沿用 `optionObject` 契约）。
 *
 * @throws {TypeError} `precision` 不是数字，或 `roundMode` 不是四种策略之一
 * @throws {RangeError} `precision` 不是 `0..100` 的整数
 */
export function resolveFloatRounding(options: unknown): FloatRounding {
  const opts = optionObject<MapperFloatOptions>(options);
  const { precision } = opts;
  const mode = resolveRoundMode(opts.roundMode, "round");

  if (precision === undefined) {
    return { precision: undefined, roundMode: mode };
  }
  if (typeof precision !== "number") {
    throw new TypeError("[mapper] precision must be a number");
  }
  if (!Number.isInteger(precision) || precision < 0 || precision > 100) {
    throw new RangeError(
      "[mapper] precision must be an integer between 0 and 100",
    );
  }
  return { precision, roundMode: mode };
}

/**
 * 把计算结果钳制到安全整数范围内；溢出（含 `±Infinity`）按方向取最大 / 最小值。
 * `-0` 归一为 `0`。
 */
function clampToSafeRange(value: number): number {
  if (Number.isNaN(value)) return Number.NaN;
  if (!Number.isFinite(value)) {
    return value > 0 ? Number.MAX_SAFE_INTEGER : Number.MIN_SAFE_INTEGER;
  }
  if (value > Number.MAX_SAFE_INTEGER) return Number.MAX_SAFE_INTEGER;
  if (value < Number.MIN_SAFE_INTEGER) return Number.MIN_SAFE_INTEGER;
  return Object.is(value, -0) ? 0 : value;
}

/**
 * 按精度与策略舍入有限数字；语义与 `@vueboot/helper` 的数字函数一致。
 *
 * 安全整数无需舍入，直接返回，避免 `value * factor` 超过 `2^53` 后丢失低位；
 * 其余结果超出安全整数范围时按方向钳制。
 *
 * @param value 已确认的有限数字
 * @param precision `0..100` 的整数
 * @param roundMode 舍入策略
 */
export function roundToPrecision(
  value: number,
  precision: number,
  roundMode: RoundMode,
): number {
  if (Number.isSafeInteger(value)) return value === 0 ? 0 : value;
  const factor = 10 ** precision;
  return clampToSafeRange(ROUND_FNS[roundMode](value * factor) / factor);
}

/**
 * 归一化 `integer()` 的取整选项。
 *
 * `options` 为 `boolean` 简写 / `null` / 非对象时按省略处理（默认 `"trunc"`）；
 * 数组按非法 options 抛 `TypeError`（沿用 `optionObject` 契约）。
 *
 * @returns 取整策略，默认 `"trunc"`
 * @throws {TypeError} `roundMode` 不是四种策略之一
 */
export function resolveIntegerRoundMode(options: unknown): RoundMode {
  return resolveRoundMode(
    optionObject<MapperIntegerOptions>(options).roundMode,
    "trunc",
  );
}

/**
 * 按策略把有限数字转为整数；结果贴近零的负数（如 `-0`）归一为 `0`。
 * 不做安全整数范围钳制：安全整数以上的整数结果原样返回。
 */
export function roundToInteger(value: number, roundMode: RoundMode): number {
  const result = ROUND_FNS[roundMode](value);
  return Object.is(result, -0) ? 0 : result;
}

/** 布尔终结器 / 字段的兜底值：非布尔回退 false */
export function normalizeBooleanDefault(value: unknown): boolean {
  return typeof value === "boolean" ? value : false;
}

/** 数组终结器的兜底值：非数组回退空数组（保留原数组引用） */
export function normalizeArrayDefault<T>(value: unknown): T[] {
  return isArrayValue(value) ? (value as T[]) : [];
}

/** 对象终结器 / 字段的兜底值：非普通对象回退空对象（保留原对象引用） */
export function normalizeRecordDefault<T extends Record<string, unknown>>(
  value: unknown,
): T {
  return isPlainRecord(value) ? (value as T) : ({} as T);
}

/**
 * 校验 `oneOf` 白名单与默认值。
 *
 * @throws {TypeError} 白名单不是数组、包含非字符串 / 数字项，或默认值不在白名单内
 */
export function assertOneOfAllowed<T extends string | number>(
  allowed: readonly T[],
  defaultVal: T,
): readonly T[] {
  if (!isArrayValue(allowed)) {
    throw new TypeError("[mapper] oneOf() allowed must be an array");
  }
  let length: number;
  try {
    length = allowed.length;
  } catch {
    throw new TypeError("[mapper] oneOf() allowed must be an array");
  }
  if (typeof length !== "number" || !Number.isInteger(length) || length < 0) {
    throw new TypeError("[mapper] oneOf() allowed must be an array");
  }
  const snapshot: T[] = [];
  for (let i = 0; i < length; i += 1) {
    let value: unknown;
    try {
      value = allowed[i];
    } catch {
      throw new TypeError(
        "[mapper] oneOf() allowed must contain only strings or numbers",
      );
    }
    if (typeof value !== "string" && typeof value !== "number") {
      throw new TypeError(
        "[mapper] oneOf() allowed must contain only strings or numbers",
      );
    }
    snapshot.push(value as T);
  }
  let matched = false;
  for (const value of snapshot) {
    if (value === defaultVal) {
      matched = true;
      break;
    }
  }
  if (!matched) {
    throw new TypeError(
      "[mapper] oneOf() defaultVal must be included in allowed",
    );
  }
  return snapshot;
}

/** 供错误信息展示的候选描述 */
export function describePaths(paths: readonly PathSegments[]): string {
  return paths.map((path) => path.join(".")).join(" / ");
}
