/**
 * mapper 内部工具：链式与声明式两套入口共用，保证候选解析与类型转换行为完全一致。
 *
 * 这些符号不对外暴露，不要从业务代码 import。
 */
import type { KeysInput, Segment } from "./types";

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
 */
export function normalizeKeys(
  candidates: readonly KeysInput[],
): PathSegments[] {
  if (candidates.length === 0) {
    throw new Error("keys() 至少需要一个候选键或路径");
  }
  return candidates.map((candidate) => {
    const segments = typeof candidate === "string" ? [candidate] : candidate;
    if (segments.length === 0) {
      throw new Error("keys() 不接受空数组候选");
    }
    return [...segments];
  });
}

/** 供错误信息展示的候选描述 */
export function describePaths(paths: readonly PathSegments[]): string {
  return paths.map((path) => path.join(".")).join(" / ");
}
