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

/** `int()` / `float()` / `number()` 的选项 */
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
    const list: readonly MapperIssue[] = Array.isArray(issues) ? issues : [];
    const head = normalizedApi ? `[api:${normalizedApi}] ` : "";
    super(
      head +
        list
          .map((issue) => {
            const path =
              typeof (issue as MapperIssue | null)?.path === "string"
                ? (issue as MapperIssue).path
                : "";
            const message =
              typeof (issue as MapperIssue | null)?.message === "string"
                ? (issue as MapperIssue).message
                : "";
            return `${path}: ${message}`;
          })
          .join("; "),
    );
    this.name = "MapperError";
    this.api = normalizedApi;
    this.issues = list;
  }
}
