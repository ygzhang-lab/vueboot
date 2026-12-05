/**
 * mapper 内部工具：链式与声明式两套入口共用，保证候选解析与类型转换行为完全一致。
 *
 * 这些符号不对外暴露，不要从业务代码 import。
 */
import type {
  KeysInput,
  MapperMapFn,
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
    if (typeof current !== "object") return undefined;
    if (typeof segment === "string" && FORBIDDEN_KEYS.has(segment))
      return undefined;
    if (Array.isArray(current) && !isIndexSegment(segment)) return undefined;
    const container = current as Record<Segment, unknown>;
    if (!Object.prototype.hasOwnProperty.call(container, segment))
      return undefined;
    current = container[segment];
  }

  return current;
}

/** 数组下标段：非负整数，或纯数字字符串（`"length"` 之类不属于 JSON 数据） */
function isIndexSegment(segment: Segment): boolean {
  if (typeof segment === "number") {
    return Number.isInteger(segment) && segment >= 0;
  }
  return /^(?:0|[1-9]\d*)$/.test(segment);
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
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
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
  if (!Array.isArray(candidates) || candidates.length === 0) {
    throw new Error("keys() 至少需要一个候选键或路径");
  }
  return candidates.map((candidate) => {
    if (typeof candidate === "string") return [candidate];
    if (!Array.isArray(candidate)) {
      throw new TypeError(
        "[mapper] keys() 的候选必须是字符串或字符串数组",
      );
    }
    if (candidate.length === 0) {
      throw new Error("keys() 不接受空数组候选");
    }
    for (const segment of candidate) {
      if (typeof segment === "string") continue;
      // 数组下标在公开签名里写成字符串，但内部允许直接用非负整数段。
      if (
        typeof segment === "number" &&
        Number.isInteger(segment) &&
        segment >= 0
      ) {
        continue;
      }
      throw new TypeError(
        "[mapper] keys() 的路径段必须是字符串或非负整数",
      );
    }
    return [...candidate];
  });
}

/**
 * 把可能为 `null` / `undefined` / 错误类型的选项归一化为可安全读取的对象。
 * 非对象（含原始值、函数）一律视为「未传选项」；数组不是选项对象，显式拒绝。
 *
 * @throws {TypeError} 传入数组
 */
export function optionObject<T extends object>(value: unknown): Partial<T> {
  if (Array.isArray(value)) {
    throw new TypeError("[mapper] options 必须是普通对象");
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
  return Array.isArray(value) ? (value as readonly string[]) : fallback;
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
  if (Array.isArray(map)) {
    for (const item of map) {
      if (typeof item !== "function") {
        throw new TypeError(
          "[mapper] map 选项必须是转换函数或转换函数数组",
        );
      }
    }
    return map as readonly MapperMapFn<T>[];
  }
  throw new TypeError("[mapper] map 选项必须是转换函数或转换函数数组");
}

/** 字符串终结器 / 字段的兜底值：非字符串回退空串 */
export function normalizeStringDefault(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** 数字终结器 / 字段的兜底值：非有限数字（含 `NaN` / `Infinity`）回退 0 */
export function normalizeNumberDefault(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** 布尔终结器 / 字段的兜底值：非布尔回退 false */
export function normalizeBooleanDefault(value: unknown): boolean {
  return typeof value === "boolean" ? value : false;
}

/** 数组终结器的兜底值：非数组回退空数组（保留原数组引用） */
export function normalizeArrayDefault<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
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
): void {
  if (!Array.isArray(allowed)) {
    throw new TypeError("[mapper] oneOf() 的 allowed 必须是数组");
  }
  for (const value of allowed) {
    if (typeof value !== "string" && typeof value !== "number") {
      throw new TypeError(
        "[mapper] oneOf() 的 allowed 只能包含字符串或数字",
      );
    }
  }
  if (!(allowed as readonly unknown[]).includes(defaultVal)) {
    throw new TypeError(
      "[mapper] oneOf() 的 defaultVal 必须位于 allowed 白名单内",
    );
  }
}

/** 供错误信息展示的候选描述 */
export function describePaths(paths: readonly PathSegments[]): string {
  return paths.map((path) => path.join(".")).join(" / ");
}
