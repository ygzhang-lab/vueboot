/**
 * 链式查询：从任意结构里按候选路径取单个值。
 *
 * 与声明式映射共用同一套候选规则与类型转换（`internal.ts`）。
 */
import {
  DEFAULT_FALSE_STRINGS,
  DEFAULT_TRUE_STRINGS,
  MapperError,
  type KeysInput,
  type MapperBoolOptions,
  type MapperIssue,
  type MapperMap,
  type MapperMapOption,
  type MapperNumberOptions,
  type MapperStringOptions,
} from "./types";
import {
  INVALID,
  describePaths,
  isPlainRecord,
  normalizeKeys,
  resolvePath,
  toBoolLoose,
  toFiniteNumber,
  type PathSegments,
} from "./internal";

type NumberKind = "int" | "float";

/** 数字终结器共用解析；返回 INVALID 表示当前候选不匹配 */
function parseNumber(
  raw: unknown,
  kind: NumberKind,
  options: MapperNumberOptions | boolean,
): number | typeof INVALID {
  if (kind === "int") {
    if (Number.isInteger(raw)) return raw as number;
  } else if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw;
  }
  const coerce =
    typeof options === "boolean" ? options : options.coerce ?? false;
  if (coerce) {
    const n = toFiniteNumber(raw);
    if (n !== undefined && (kind === "float" || Number.isInteger(n))) return n;
  }
  return INVALID;
}

/**
 * 链式查询对象：由 {@link MapperQuery} 创建。
 *
 * ### 设计契约
 * - **不可变**：每次 `.keys()` 都返回**新实例**，中途对象可安全缓存与复用。
 * - **多候选回退**：每次 `.keys()` 追加候选；终结函数按添加顺序依次尝试，
 *   **第一个"存在且类型匹配"的候选胜出**。
 * - **默认值可选**：所有终结函数的 `defaultVal` 均可省略，
 *   省略时使用该类型的零值（`''` / `0` / `false` / `[]` / `{}`）。
 *
 * ### 快速示例
 * ```ts
 * MapperQuery(api)
 *   .keys(["data", "user", "nickname"], ["data", "user", "name"])
 *   .string("匿名", { emptyAsInvalid: true });
 * ```
 */
export interface MapperQuery {
  /**
   * 追加一组**候选键**。
   *
   * 每个参数是一个候选：
   * - `string`：一级键名，如 `'title'`
   * - `string[]`：多级路径，如 `['data', 'user', 'name']`
   *
   * 候选按参数顺序尝试，可多次调用累积。数组空或调用无参数时抛错。
   *
   * @example
   * ```ts
   * MapperQuery(api).keys('nickname', 'name', ['user', 'displayName']).string('匿名');
   * ```
   */
  keys(...keys: KeysInput[]): MapperQuery;

  /**
   * 标记必填：所有候选缺失或类型不符时，终结调用抛 {@link MapperError}。
   *
   * 链式一次只取一个值，不做跨字段聚合；`path` 为首个候选路径
   * （如 `id`），未声明候选时为 `<query>`；候选列表只出现在 `message`。
   */
  required(): MapperQuery;

  /** **终结**：取字符串。 */
  string(
    defaultVal?: string,
    options?: MapperStringOptions & MapperMapOption<string>,
  ): string;

  /**
   * **终结**：取绝对值（取值规则同 {@link number}）。
   * `defaultVal` 是缺失时的兜底值，原样返回，不会被再次取绝对值。
   */
  abs(
    defaultVal?: number,
    options?: (MapperNumberOptions & MapperMapOption<number>) | boolean,
  ): number;

  /** **终结**：取整数。 */
  int(
    defaultVal?: number,
    options?: (MapperNumberOptions & MapperMapOption<number>) | boolean,
  ): number;

  /** **终结**：取浮点数（任意有限数字）。 */
  float(
    defaultVal?: number,
    options?: (MapperNumberOptions & MapperMapOption<number>) | boolean,
  ): number;

  /** **终结**：取任意有限数字（{@link float} 的语义别名）。 */
  number(
    defaultVal?: number,
    options?: (MapperNumberOptions & MapperMapOption<number>) | boolean,
  ): number;

  /** **终结**：取布尔值（宽松转换）。 */
  bool(
    defaultVal?: boolean,
    options?: MapperBoolOptions & MapperMapOption<boolean>,
  ): boolean;

  /** **终结**：取数组。 */
  array<T = unknown>(
    defaultVal?: T[],
    options?: MapperMapOption<T[]>,
  ): T[];

  /** **终结**：取普通对象（JSON object）。 */
  record<T extends Record<string, unknown> = Record<string, unknown>>(
    defaultVal?: T,
    options?: MapperMapOption<T>,
  ): T;

  /** **终结**：取枚举值。 */
  oneOf<T extends string | number>(
    allowed: readonly T[],
    defaultVal: T,
    options?: MapperMapOption<T>,
  ): T;

  /** **终结**：取任意非 `null` / 非 `undefined` 的值。 */
  raw<T = unknown>(
    defaultVal?: T,
    options?: MapperMapOption<T | undefined>,
  ): T | undefined;

  /** 是否存在**任一**候选：路径能走通，且结果非 `null` / `非 undefined`。 */
  exists(): boolean;
}

class MapperInstance implements MapperQuery {
  private readonly source: unknown;
  private readonly paths: ReadonlyArray<PathSegments>;
  private readonly isRequired: boolean;

  constructor(
    source: unknown,
    paths: ReadonlyArray<PathSegments>,
    isRequired = false,
  ) {
    this.source = source;
    this.paths = paths;
    this.isRequired = isRequired;
  }

  keys(...candidates: KeysInput[]): MapperQuery {
    const next = normalizeKeys(candidates);
    return new MapperInstance(this.source, [...this.paths, ...next], this.isRequired);
  }

  required(): MapperQuery {
    return new MapperInstance(this.source, this.paths, true);
  }

  private requiredError(kind: "字段缺失" | "类型不符"): MapperError {
    const firstPath = this.paths[0];
    const issue: MapperIssue =
      firstPath === undefined
        ? { path: "<query>", message: "字段缺失（未声明候选键）" }
        : {
            path: firstPath.join("."),
            message: `${kind}（尝试 ${describePaths(this.paths)}）`,
          };
    return new MapperError(undefined, [issue]);
  }

  private applyMap<T>(value: T, map?: MapperMap<T>): T {
    if (map === undefined) return value;
    const fns = typeof map === "function" ? [map] : map;
    let result = value;
    for (const fn of fns) result = fn(result);
    return result;
  }

  private resolve<T>(
    parse: (raw: unknown) => T | typeof INVALID,
    defaultVal: T,
    map?: MapperMap<T>,
  ): T {
    let sawValue = false;
    for (const path of this.paths) {
      const raw = resolvePath(this.source, path);
      // 空白字符串仍参与解析（是否有效由终结器决定），但 required 失败时
      // 归类为「字段缺失」而不是「类型不符」，与声明式字段保持一致。
      if (
        raw !== undefined &&
        raw !== null &&
        !(typeof raw === "string" && raw.trim() === "")
      ) {
        sawValue = true;
      }
      const result = parse(raw);
      if (result !== INVALID) return this.applyMap(result, map);
    }
    if (this.isRequired) {
      throw this.requiredError(sawValue ? "类型不符" : "字段缺失");
    }
    return this.applyMap(defaultVal, map);
  }

  string(
    defaultVal = "",
    options: MapperStringOptions & MapperMapOption<string> = {},
  ): string {
    const trim = options.trim ?? true;
    return this.resolve<string>(
      (raw) => {
        if (typeof raw !== "string") return INVALID;
        if (options.emptyAsInvalid && raw.trim() === "") return INVALID;
        return trim ? raw.trim() : raw;
      },
      defaultVal,
      options.map,
    );
  }

  /**
   * 取绝对值。`defaultVal` 是缺失时的兜底值，原样返回（不会再取绝对值）。
   */
  abs(
    defaultVal = 0,
    options: (MapperNumberOptions & MapperMapOption<number>) | boolean = false,
  ): number {
    const map = typeof options === "boolean" ? undefined : options.map;
    return this.resolve<number>(
      (raw) => {
        const parsed = parseNumber(raw, "float", options);
        return parsed === INVALID ? INVALID : Math.abs(parsed);
      },
      defaultVal,
      map,
    );
  }

  int(
    defaultVal = 0,
    options: (MapperNumberOptions & MapperMapOption<number>) | boolean = false,
  ): number {
    const map = typeof options === "boolean" ? undefined : options.map;
    return this.resolve<number>(
      (raw) => parseNumber(raw, "int", options),
      defaultVal,
      map,
    );
  }

  float(
    defaultVal = 0,
    options: (MapperNumberOptions & MapperMapOption<number>) | boolean = false,
  ): number {
    const map = typeof options === "boolean" ? undefined : options.map;
    return this.resolve<number>(
      (raw) => parseNumber(raw, "float", options),
      defaultVal,
      map,
    );
  }

  number(
    defaultVal = 0,
    options: (MapperNumberOptions & MapperMapOption<number>) | boolean = false,
  ): number {
    return this.float(defaultVal, options);
  }

  bool(
    defaultVal = false,
    options: MapperBoolOptions & MapperMapOption<boolean> = {},
  ): boolean {
    const trueStrings = options.trueStrings ?? DEFAULT_TRUE_STRINGS;
    const falseStrings = options.falseStrings ?? DEFAULT_FALSE_STRINGS;
    return this.resolve<boolean>(
      (raw) => {
        const parsed = toBoolLoose(raw, trueStrings, falseStrings);
        return parsed === undefined ? INVALID : parsed;
      },
      defaultVal,
      options.map,
    );
  }

  array<T = unknown>(
    defaultVal: T[] = [],
    options: MapperMapOption<T[]> = {},
  ): T[] {
    return this.resolve<T[]>(
      (raw) => (Array.isArray(raw) ? (raw as T[]) : INVALID),
      defaultVal,
      options.map,
    );
  }

  record<T extends Record<string, unknown> = Record<string, unknown>>(
    defaultVal: T = {} as T,
    options: MapperMapOption<T> = {},
  ): T {
    return this.resolve<T>(
      (raw) => (isPlainRecord(raw) ? (raw as T) : INVALID),
      defaultVal,
      options.map,
    );
  }

  oneOf<T extends string | number>(
    allowed: readonly T[],
    defaultVal: T,
    options: MapperMapOption<T> = {},
  ): T {
    if (!(allowed as readonly unknown[]).includes(defaultVal)) {
      throw new TypeError(
        "[mapper] oneOf() 的 defaultVal 必须位于 allowed 白名单内",
      );
    }
    return this.resolve<T>(
      (raw) =>
        (allowed as readonly unknown[]).includes(raw) ? (raw as T) : INVALID,
      defaultVal,
      options.map,
    );
  }

  raw<T = unknown>(
    defaultVal?: T,
    options: MapperMapOption<T | undefined> = {},
  ): T | undefined {
    return this.resolve<T | undefined>(
      (raw) => (raw === undefined || raw === null ? INVALID : (raw as T)),
      defaultVal,
      options.map,
    );
  }

  exists(): boolean {
    return this.paths.some((path) => {
      const v = resolvePath(this.source, path);
      return v !== undefined && v !== null;
    });
  }
}

/**
 * 链式查询入口：以任意数据为源构造链式对象。
 *
 * 与 {@link Mapper} 的声明式映射并列，是两套主要入口之一。
 *
 * @example
 * ```ts
 * const name = MapperQuery(api).keys(['data', 'user', 'name']).string('匿名');
 * ```
 */
export function MapperQuery(source: unknown): MapperQuery {
  return new MapperInstance(source, []);
}
