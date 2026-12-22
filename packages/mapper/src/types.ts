/**
 * mapper 公共类型、选项与错误。
 */

/** 路径段：对象字段名或数组下标 */
export type Segment = string | number;

/** 候选键：`string` 为一级键，`string[]` 为多级路径 */
export type KeysInput = string | string[];

/** `string()` 终结器 / 字段构造器的选项 */
export interface MapperStringOptions {
  /** 是否对结果做 `trim()`，默认 `true` */
  trim?: boolean;
  /**
   * 是否把「空字符串或纯空白」视为无效，从而回退到下一候选/默认值。
   * 默认 `false`（即空串是合法字符串）。
   */
  emptyAsInvalid?: boolean;
}

/** `integer()` / `float()` / `number()` 的基础选项 */
export interface MapperNumberOptions {
  /**
   * 是否允许把字符串形式的 JSON 数字字面量（如 `"18"`、`"3.14"`）转为数字。
   * 默认 `false`（严格模式，类型不符即回退）。
   *
   * 只认 JSON 数字文法：拒绝 `0x10` / `0b101` / `Infinity` / `NaN` /
   * `1_000` / `+1` / `.5` / `5.` / 空串；`"1e3"` 是合法 JSON 数字，接受。
   */
  coerce?: boolean;
}

/** 取整策略与 helper 包数字函数同步：向零 / 向下 / 向上 / 四舍五入 */
export type RoundMode = "trunc" | "floor" | "ceil" | "round";

/** `integer()` 的选项：在 {@link MapperNumberOptions} 基础上增加取整策略 */
export interface MapperIntegerOptions extends MapperNumberOptions {
  /**
   * 浮点数转整数的策略，默认 `"trunc"`（向零截断）。
   * 支持 `"trunc"` / `"floor"` / `"ceil"` / `"round"`；未知取值抛 `TypeError`。
   */
  roundMode?: RoundMode;
}

/** `float()` 的选项：在 {@link MapperNumberOptions} 基础上增加精度控制 */
export interface MapperFloatOptions extends MapperNumberOptions {
  /**
   * 保留的小数位数，必须是 `0` 到 `100` 的整数。
   * 省略时不做任何舍入（保留全部小数）。
   *
   * 非数字抛 `TypeError`；非整数 / 越界抛 `RangeError`。
   */
  precision?: number;
  /**
   * 舍入策略，默认 `"round"`（四舍五入，`.5` 向正无穷）。
   * 仅在指定 `precision` 时生效；未知取值抛 `TypeError`。
   */
  roundMode?: RoundMode;
}

/** `bool()` 的选项：自定义「真 / 假」字符串集合 */
export interface MapperBoolOptions {
  /**
   * 视为 `true` 的字符串集合（先 `trim()` 再转小写后比对）。
   * 默认 {@link DEFAULT_TRUE_STRINGS}：`"true"` / `"1"` / `"t"` / `"on"` / `"yes"` / `"y"`。
   *
   * 传入时**整体覆盖**默认集合（不是追加）；两个集合都未命中的非空字符串仍按 `true` 处理。
   */
  trueStrings?: readonly string[];
  /**
   * 视为 `false` 的字符串集合（先 `trim()` 再转小写后比对）。
   * 默认 {@link DEFAULT_FALSE_STRINGS}：`"false"` / `"0"` / `"f"` / `"off"` / `"no"` / `"n"`。
   *
   * 传入时**整体覆盖**默认集合；与 `trueStrings` 同时命中时以本集合为准（先判 `false`）。
   */
  falseStrings?: readonly string[];
}

/** `bool()` 视为 `true` 的默认字符串集合（比对前会 `trim()` 并转小写） */
export const DEFAULT_TRUE_STRINGS: readonly string[] = Object.freeze([
  "true",
  "1",
  "t",
  "on",
  "yes",
  "y",
]);

/** `bool()` 视为 `false` 的默认字符串集合（比对前会 `trim()` 并转小写） */
export const DEFAULT_FALSE_STRINGS: readonly string[] = Object.freeze([
  "false",
  "0",
  "f",
  "off",
  "no",
  "n",
]);

/** 单个转换函数：输入输出同类型 */
export type MapperMapFn<T> = (value: T) => T;

/** 一个或多个转换函数；数组按声明顺序依次执行 */
export type MapperMap<T> = MapperMapFn<T> | readonly MapperMapFn<T>[];

/** 链式终结器的 `map` 选项 */
export interface MapperMapOption<T> {
  /**
   * 解析出最终值（含兜底值）后执行的转换；数组按声明顺序依次执行。
   * 返回类型仍由终结器决定，转换函数必须保持同类型。
   */
  map?: MapperMap<T>;
}

/** 单条映射错误 */
export interface MapperIssue {
  /**
   * 字段路径，如 `banner.title` / `notices[0].id`；
   * 链式 `required` 取首个候选路径，未声明候选时为 `<query>`。
   */
  path: string;
  /** 失败原因 */
  message: string;
}

/** 异常安全的条目字段读取：非对象 / 抛错 getter / Proxy 一律按空串处理 */
function readIssueText(entry: unknown, key: "path" | "message"): string {
  if (entry === null || typeof entry !== "object") return "";
  try {
    const value = (entry as Partial<MapperIssue>)[key];
    return typeof value === "string" ? value : "";
  } catch {
    return "";
  }
}

/** 异常安全的 issues 归一化：非数组（含 revoked Proxy）按空列表处理，非法条目格式化为空串 */
function readIssues(issues: unknown): MapperIssue[] {
  const result: MapperIssue[] = [];
  let source: unknown;
  try {
    source = Array.isArray(issues) ? issues : null;
  } catch {
    source = null;
  }
  if (source === null) return result;
  let length: number;
  try {
    const rawLength = (source as unknown[]).length;
    length =
      typeof rawLength === "number" && Number.isInteger(rawLength) && rawLength > 0
        ? rawLength
        : 0;
  } catch {
    return result;
  }
  // 显式索引遍历：不依赖可被覆盖的 map / 自定义 iterator，单条读取抛错按空串条目处理（1.1.0）
  for (let i = 0; i < length; i += 1) {
    let entry: unknown;
    try {
      entry = (source as unknown[])[i];
    } catch {
      entry = undefined;
    }
    result.push({
      path: readIssueText(entry, "path"),
      message: readIssueText(entry, "message"),
    });
  }
  return result;
}

/**
 * 映射错误：`.parse()` 聚合全部问题后一次性抛出。
 * 业务层可捕获后转成自己的错误类型（如 `ApiMappingError`）。
 */
export class MapperError extends Error {
  /** 接口标识（`.parse()` 的 `api` 选项），可选 */
  readonly api: string | undefined;
  /** 全部失败项 */
  readonly issues: readonly MapperIssue[];

  /**
   * @param api 接口标识；非字符串（含 `null`）按未提供处理
   * @param issues 失败项列表；非数组（含 `null`）按空列表处理，非法条目格式化为空串
   */
  constructor(api: string | undefined, issues: readonly MapperIssue[]) {
    const normalizedApi = typeof api === "string" ? api : undefined;
    const list: readonly MapperIssue[] = readIssues(issues);
    const head = normalizedApi ? `[api:${normalizedApi}] ` : "";
    super(
      head + list.map((issue) => `${issue.path}: ${issue.message}`).join("; "),
    );
    this.name = "MapperError";
    this.api = normalizedApi;
    this.issues = list;
  }
}
