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
  type MapperFloatOptions,
  type MapperIntegerOptions,
  type MapperIssue,
  type MapperMap,
  type MapperMapOption,
  type MapperNumberOptions,
  type MapperStringOptions,
} from "./types";
import {
  INVALID,
  assertOneOfAllowed,
  describePaths,
  isArrayValue,
  isPlainRecord,
  normalizeArrayDefault,
  normalizeBooleanDefault,
  normalizeKeys,
  normalizeMap,
  normalizeNumberDefault,
  normalizeRecordDefault,
  normalizeStringDefault,
  optionObject,
  resolveFloatRounding,
  resolveIntegerRoundMode,
  resolvePath,
  resolveStringList,
  roundToInteger,
  roundToPrecision,
  toBoolLoose,
  toFiniteNumber,
  type PathSegments,
} from "./internal";
import { resolveNumberCoerce } from "./field";

/** 数字终结器共用的有限数字解析；返回 INVALID 表示当前候选不匹配 */
function parseFiniteNumber(
  raw: unknown,
  options: MapperNumberOptions | boolean,
): number | typeof INVALID {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  const coerce = resolveNumberCoerce(options);
  if (coerce) {
    const n = toFiniteNumber(raw);
    if (n !== undefined) return n;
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
   * 候选按参数顺序尝试，可多次调用累积。数组空或调用无参数时抛 `Error`；
   * 候选或路径段类型非法时抛 `TypeError`。
   *
   * @param keys 一个或多个候选键 / 多级路径
   * @returns 追加候选后的新查询对象（不可变）
   * @throws {Error} 没有候选项，或某个候选是空数组
   * @throws {TypeError} 候选不是字符串 / 字符串数组，或路径段非法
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
   *
   * @returns 标记为必填的新查询对象
   */
  required(): MapperQuery;

  /**
   * **终结**：取字符串。非字符串 `defaultVal` 回退为 `""`。
   *
   * @param defaultVal 缺失时的兜底值，默认 `""`
   * @param options 字符串选项与 `map` 选项；`null` / 非对象按默认选项
   * @returns 解析结果或兜底值
   * @throws {TypeError} `options` 是数组，或 `options.map` 不是函数 / 函数数组
   */
  string(
    defaultVal?: string,
    options?: MapperStringOptions & MapperMapOption<string>,
  ): string;

  /**
   * **终结**：取绝对值（取值规则同 {@link number}）。
   * `defaultVal` 是缺失时的兜底值，原样返回，不会被再次取绝对值；
   * 非有限数字 `defaultVal` 回退为 `0`。
   *
   * @param defaultVal 缺失时的兜底值，默认 `0`；不会被再次取绝对值
   * @param options `boolean` 简写或数字 / `map` 选项
   * @returns 非负数字或兜底值
   * @throws {TypeError} `options` 是数组，或 `options.map` 非法
   */
  abs(
    defaultVal?: number,
    options?: (MapperNumberOptions & MapperMapOption<number>) | boolean,
  ): number;

  /**
   * **终结**：取整数。非有限数字 `defaultVal` 回退为 `0`。
   *
   * 浮点数按 {@link MapperIntegerOptions.roundMode} 取整，默认 `"trunc"`
   * （向零截断）；兜底值同样取整。`map` 在取整之后执行。
   *
   * @param defaultVal 缺失时的兜底值，默认 `0`
   * @param options `boolean` 简写或整数 / `map` 选项
   * @returns 整数或兜底值
   * @throws {TypeError} `options` 是数组，`options.map` 非法，
   *   或 `roundMode` 不是四种策略之一
   */
  integer(
    defaultVal?: number,
    options?: (MapperIntegerOptions & MapperMapOption<number>) | boolean,
  ): number;

  /**
   * {@link integer} 的别名（签名、默认值与抛错行为完全一致）。
   *
   * @param defaultVal 缺失时的兜底值，默认 `0`；非有限数字回退 `0`，并按 `roundMode` 取整
   * @param options `boolean` 简写或整数 / `map` 选项；数组抛 `TypeError`
   * @returns 整数或兜底值
   * @throws {TypeError} `options` 是数组，`options.map` 非法，或 `roundMode` 不是四种策略之一
   * @deprecated 自 `0.8.0` 起改用 {@link integer}；原计划在 `0.9.0` 移除，当前 `0.9.0`
   *   仍保留该别名，后续版本再移除。
   */
  // TODO(后续版本): 移除 int 别名（原计划 0.9.0，未执行以免破坏性变更），同步更新文档与测试。
  int(
    defaultVal?: number,
    options?: (MapperIntegerOptions & MapperMapOption<number>) | boolean,
  ): number;

  /**
   * **终结**：取浮点数（任意有限数字）。非有限数字 `defaultVal` 回退为 `0`。
   *
   * 可通过 {@link MapperFloatOptions.precision} / {@link MapperFloatOptions.roundMode}
   * 舍入；未指定 `precision` 时保留全部小数。兜底值同样参与舍入，
   * `map` 在舍入之后执行。
   *
   * @param defaultVal 缺失时的兜底值，默认 `0`
   * @param options `boolean` 简写或浮点数字 / `map` 选项
   * @returns 有限数字或兜底值
   * @throws {TypeError} `options` 是数组，`options.map` 非法，`precision` 不是数字，
   *   或 `roundMode` 不是四种策略之一
   * @throws {RangeError} `precision` 不是 `0..100` 的整数
   */
  float(
    defaultVal?: number,
    options?: (MapperFloatOptions & MapperMapOption<number>) | boolean,
  ): number;

  /**
   * **终结**：取任意有限数字（{@link float} 的语义别名）。
   *
   * 与 {@link float} 的区别：不接受 `precision` / `roundMode`，始终保留全部小数。
   *
   * @param defaultVal 缺失时的兜底值，默认 `0`
   * @param options `boolean` 简写或数字 / `map` 选项
   * @returns 有限数字或兜底值
   */
  number(
    defaultVal?: number,
    options?: (MapperNumberOptions & MapperMapOption<number>) | boolean,
  ): number;

  /**
   * **终结**：取布尔值（宽松转换）。非布尔 `defaultVal` 回退为 `false`。
   *
   * @param defaultVal 缺失时的兜底值，默认 `false`
   * @param options 真假字符串集合与 `map` 选项
   * @returns 布尔值或兜底值
   * @throws {TypeError} `options` 是数组，或 `options.map` 非法
   */
  bool(
    defaultVal?: boolean,
    options?: MapperBoolOptions & MapperMapOption<boolean>,
  ): boolean;

  /**
   * **终结**：取数组。非数组 `defaultVal` 回退为 `[]`。
   *
   * @param defaultVal 缺失时的兜底值，默认 `[]`；合法数组保留原引用
   * @param options `map` 选项
   * @returns 数组或兜底值
   * @throws {TypeError} `options` 是数组，或 `options.map` 非法
   */
  array<T = unknown>(
    defaultVal?: T[],
    options?: MapperMapOption<T[]>,
  ): T[];

  /**
   * **终结**：取普通对象（JSON object）。非普通对象 `defaultVal` 回退为 `{}`。
   *
   * @param defaultVal 缺失时的兜底值，默认 `{}`；合法普通对象保留原引用
   * @param options `map` 选项
   * @returns 普通对象或兜底值
   * @throws {TypeError} `options` 是数组，或 `options.map` 非法
   */
  record<T extends Record<string, unknown> = Record<string, unknown>>(
    defaultVal?: T,
    options?: MapperMapOption<T>,
  ): T;

  /**
   * **终结**：取枚举值。
   *
   * @param allowed 字符串 / 数字白名单
   * @param defaultVal 缺失时的兜底值，必须位于白名单内
   * @param options `map` 选项
   * @returns 命中的枚举值或兜底值
   * @throws {TypeError} `allowed` 不是数组 / 含非法项，或 `defaultVal` 不在白名单内
   */
  oneOf<T extends string | number>(
    allowed: readonly T[],
    defaultVal: T,
    options?: MapperMapOption<T>,
  ): T;

  /**
   * **终结**：取任意非 `null` / 非 `undefined` 的值。
   *
   * @param defaultVal 缺失时的兜底值，默认 `undefined`；
   *   显式传 `null` 会原样返回（当前已知限制，见 API.md）
   * @param options `map` 选项
   * @returns 原始值或兜底值
   * @throws {TypeError} `options` 是数组，或 `options.map` 非法
   */
  raw<T = unknown>(
    defaultVal?: T,
    options?: MapperMapOption<T | undefined>,
  ): T | undefined;

  /**
   * 是否存在**任一**候选：路径能走通，且结果非 `null` / 非 `undefined`。
   *
   * @returns 至少一个候选可达且值非空时为 `true`
   */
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

  private requiredError(kind: "field missing" | "type mismatch"): MapperError {
    const firstPath = this.paths[0];
    const issue: MapperIssue =
      firstPath === undefined
        ? { path: "<query>", message: "field missing (no candidate keys declared)" }
        : {
            path: firstPath.join("."),
            message: `${kind} (tried ${describePaths(this.paths)})`,
          };
    return new MapperError(undefined, [issue]);
  }

  private applyMap<T>(value: T, map?: MapperMap<T>): T {
    let result = value;
    for (const fn of normalizeMap<T>(map)) result = fn(result);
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
      // 归类为 "field missing" 而不是 "type mismatch"，与声明式字段保持一致。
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
      throw this.requiredError(sawValue ? "type mismatch" : "field missing");
    }
    return this.applyMap(defaultVal, map);
  }

  string(
    defaultVal = "",
    options: MapperStringOptions & MapperMapOption<string> = {},
  ): string {
    const opts = optionObject<
      MapperStringOptions & MapperMapOption<string>
    >(options);
    const trim = opts.trim ?? true;
    return this.resolve<string>(
      (raw) => {
        if (typeof raw !== "string") return INVALID;
        if (opts.emptyAsInvalid && raw.trim() === "") return INVALID;
        return trim ? raw.trim() : raw;
      },
      normalizeStringDefault(defaultVal),
      opts.map,
    );
  }

  /**
   * 取绝对值。`defaultVal` 是缺失时的兜底值，原样返回（不会再取绝对值）。
   */
  abs(
    defaultVal = 0,
    options: (MapperNumberOptions & MapperMapOption<number>) | boolean = false,
  ): number {
    const map =
      typeof options === "boolean"
        ? undefined
        : optionObject<MapperMapOption<number>>(options).map;
    return this.resolve<number>(
      (raw) => {
        const parsed = parseFiniteNumber(raw, options);
        return parsed === INVALID ? INVALID : Math.abs(parsed);
      },
      normalizeNumberDefault(defaultVal),
      map,
    );
  }

  integer(
    defaultVal = 0,
    options: (MapperIntegerOptions & MapperMapOption<number>) | boolean = false,
  ): number {
    const map =
      typeof options === "boolean"
        ? undefined
        : optionObject<MapperMapOption<number>>(options).map;
    const roundMode = resolveIntegerRoundMode(options);
    const finish = (value: number): number =>
      roundToInteger(value, roundMode);
    return this.resolve<number>(
      (raw) => {
        const parsed = parseFiniteNumber(raw, options);
        return parsed === INVALID ? INVALID : finish(parsed);
      },
      finish(normalizeNumberDefault(defaultVal)),
      map,
    );
  }

  /**
   * `integer` 的别名（签名、默认值与抛错行为完全一致）。
   *
   * @param defaultVal 缺失时的兜底值，默认 `0`；非有限数字回退 `0`，并按 `roundMode` 取整
   * @param options `boolean` 简写或整数 / `map` 选项；数组抛 `TypeError`
   * @returns 整数或兜底值
   * @throws {TypeError} `options` 是数组，`options.map` 非法，或 `roundMode` 不是四种策略之一
   * @deprecated 自 `0.8.0` 起改用 `integer`；原计划在 `0.9.0` 移除，当前 `0.9.0`
   *   仍保留该别名，后续版本再移除。
   */
  int(
    defaultVal = 0,
    options: (MapperIntegerOptions & MapperMapOption<number>) | boolean = false,
  ): number {
    return this.integer(defaultVal, options);
  }

  float(
    defaultVal = 0,
    options: (MapperFloatOptions & MapperMapOption<number>) | boolean = false,
  ): number {
    const map =
      typeof options === "boolean"
        ? undefined
        : optionObject<MapperMapOption<number>>(options).map;
    const rounding = resolveFloatRounding(options);
    const finish = (value: number): number =>
      rounding.precision === undefined
        ? value
        : roundToPrecision(value, rounding.precision, rounding.roundMode);
    return this.resolve<number>(
      (raw) => {
        const parsed = parseFiniteNumber(raw, options);
        return parsed === INVALID ? INVALID : finish(parsed);
      },
      finish(normalizeNumberDefault(defaultVal)),
      map,
    );
  }

  number(
    defaultVal = 0,
    options: (MapperNumberOptions & MapperMapOption<number>) | boolean = false,
  ): number {
    const map =
      typeof options === "boolean"
        ? undefined
        : optionObject<MapperMapOption<number>>(options).map;
    return this.resolve<number>(
      (raw) => parseFiniteNumber(raw, options),
      normalizeNumberDefault(defaultVal),
      map,
    );
  }

  bool(
    defaultVal = false,
    options: MapperBoolOptions & MapperMapOption<boolean> = {},
  ): boolean {
    const opts = optionObject<
      MapperBoolOptions & MapperMapOption<boolean>
    >(options);
    const trueStrings = resolveStringList(
      opts.trueStrings,
      DEFAULT_TRUE_STRINGS,
    );
    const falseStrings = resolveStringList(
      opts.falseStrings,
      DEFAULT_FALSE_STRINGS,
    );
    return this.resolve<boolean>(
      (raw) => {
        const parsed = toBoolLoose(raw, trueStrings, falseStrings);
        return parsed === undefined ? INVALID : parsed;
      },
      normalizeBooleanDefault(defaultVal),
      opts.map,
    );
  }

  array<T = unknown>(
    defaultVal: T[] = [],
    options: MapperMapOption<T[]> = {},
  ): T[] {
    const opts = optionObject<MapperMapOption<T[]>>(options);
    return this.resolve<T[]>(
      (raw) => (isArrayValue(raw) ? (raw as T[]) : INVALID),
      normalizeArrayDefault<T>(defaultVal),
      opts.map,
    );
  }

  record<T extends Record<string, unknown> = Record<string, unknown>>(
    defaultVal: T = {} as T,
    options: MapperMapOption<T> = {},
  ): T {
    const opts = optionObject<MapperMapOption<T>>(options);
    return this.resolve<T>(
      (raw) => (isPlainRecord(raw) ? (raw as T) : INVALID),
      normalizeRecordDefault<T>(defaultVal),
      opts.map,
    );
  }

  oneOf<T extends string | number>(
    allowed: readonly T[],
    defaultVal: T,
    options: MapperMapOption<T> = {},
  ): T {
    // 快照白名单：解析期不再触碰调用方可能被代理 / 改写的数组（1.1.0）
    const allowedSnapshot = assertOneOfAllowed(allowed, defaultVal);
    const opts = optionObject<MapperMapOption<T>>(options);
    return this.resolve<T>(
      (raw) =>
        (allowedSnapshot as readonly unknown[]).includes(raw)
          ? (raw as T)
          : INVALID,
      defaultVal,
      opts.map,
    );
  }

  raw<T = unknown>(
    defaultVal?: T,
    options: MapperMapOption<T | undefined> = {},
  ): T | undefined {
    const opts = optionObject<MapperMapOption<T | undefined>>(options);
    return this.resolve<T | undefined>(
      (raw) => (raw === undefined || raw === null ? INVALID : (raw as T)),
      defaultVal,
      opts.map,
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
 * @param source 任意数据源；`null` / 原始值不会抛错，只是所有候选都判为不可达
 * @returns 空的链式查询对象，需继续调用 `.keys()` 声明候选
 *
 * @example
 * ```ts
 * const name = MapperQuery(api).keys(['data', 'user', 'name']).string('匿名');
 * ```
 */
export function MapperQuery(source: unknown): MapperQuery {
  return new MapperInstance(source, []);
}
