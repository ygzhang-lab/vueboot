/**
 * 快速安全的 API 数据取值与实体映射工具。
 *
 * 两套入口，共用同一套候选解析规则与终结语义：
 * - {@link MapperQuery}：链式取值，适合从深层结构里取单个值（token / 配置 / 局部字段）。
 * - {@link Mapper.define}：声明式实体映射，一次定义整个对象形状并解析（mapper 适配层主用）。
 *
 * 模块结构：
 * - `types.ts`   公共类型、选项、错误
 * - `internal.ts` 候选归一化与安全取值（两套入口共用）
 * - `query.ts`   链式实现
 * - `field.ts`   字段描述符与基础类型解析
 * - `schema.ts`  字段表解析与错误聚合
 */

import {
  boolCore,
  createField,
  integerCore,
  numberCore,
  oneOfCore,
  rawCore,
  resolveNumberCoerce,
  stringCore,
  type Field,
  type FieldCore,
} from "./field";
import {
  assertOneOfAllowed,
  normalizeArrayDefault,
  normalizeBooleanDefault,
  normalizeNumberDefault,
  normalizeRecordDefault,
  normalizeStringDefault,
  resolveFloatRounding,
  resolveIntegerRoundMode,
  roundToInteger,
  roundToPrecision,
} from "./internal";
import {
  arrayCore,
  recordCore,
  Schema,
  type FieldMap,
  type ShapeOutput,
} from "./schema";
import type {
  MapperBoolOptions,
  MapperFloatOptions,
  MapperIntegerOptions,
  MapperNumberOptions,
  MapperStringOptions,
} from "./types";

export * from "./query";
export * from "./schema";
export * from "./types";
export type { Field } from "./field";

/** `oneOf` 字段 `.default()` 的归一化器：默认值必须留在白名单内 */
function oneOfDefaultNormalizer<T extends string | number>(
  allowed: readonly T[],
): (value: unknown) => T {
  return (value) => {
    assertOneOfAllowed(allowed, value as T);
    return value as T;
  };
}

/**
 * 映射工具主入口。
 *
 * 基础类型字段（`string` / `integer` / `float` / `number` / `bool`）的签名与
 * 链式终结器一致：`defaultVal` 在前、`options` 在后。
 * `array` / `record` / `oneOf` 按各自语义定义参数，不套用该顺序。
 */
export class Mapper {
  private constructor() {}

  /**
   * 声明式映射入口：用字段表定义实体形状。
   *
   * @param fields 字段名 → 字段描述符；必须是普通对象，且每项都由
   *   `Mapper.string()` 等构造器创建
   * @returns 可反复调用的 {@link Schema}
   * @throws {TypeError} `fields` 不是普通对象，或含非字段描述符条目
   *
   * @example
   * ```ts
   * const card = Mapper.define({
   *   cardId: Mapper.integer().required(),
   *   title: Mapper.string(),
   * });
   * const entity = card.parse(raw, { api: 'card/list' });
   * ```
   */
  static define<S extends FieldMap>(fields: S): Schema<S> {
    return new Schema(fields);
  }

  /**
   * 字符串字段（签名与链式 `.string()` 一致）。
   *
   * @param defaultVal 缺失时的兜底值，默认 `""`；非字符串回退 `""`
   * @param options 见 {@link MapperStringOptions}；`null` / 非对象按默认选项，
   *   数组抛 `TypeError`
   * @returns 字符串字段描述符
   * @throws {TypeError} `options` 是数组
   *
   * @example
   * ```ts
   * Mapper.string("匿名", { emptyAsInvalid: true });
   * ```
   */
  static string(
    defaultVal = "",
    options: MapperStringOptions = {},
  ): Field<string> {
    return createField(
      stringCore(options),
      normalizeStringDefault(defaultVal),
      normalizeStringDefault,
    );
  }

  /**
   * 整数字段（签名与链式 `.integer()` 一致）。
   *
   * 浮点数按 `options.roundMode` 取整，默认 `"trunc"`（向零截断）；
   * 兜底值同样取整。`coerce` 开启时字符串小数也先转数字再取整。
   *
   * @param defaultVal 缺失时的兜底值，默认 `0`；非有限数字回退 `0`
   * @param options `boolean` 简写或 {@link MapperIntegerOptions}；
   *   `true` 等价于 `{ coerce: true }`；`null` / 非对象按默认选项，数组抛 `TypeError`
   * @returns 整数字段描述符
   * @throws {TypeError} `options` 是数组，或 `roundMode` 不是四种策略之一
   *
   * @example
   * ```ts
   * Mapper.integer(0, { coerce: true, roundMode: "ceil" });
   * ```
   */
  static integer(
    defaultVal = 0,
    options: MapperIntegerOptions | boolean = false,
  ): Field<number> {
    const roundMode = resolveIntegerRoundMode(options);
    const normalizeDefault = (value: unknown): number =>
      roundToInteger(normalizeNumberDefault(value), roundMode);
    return createField(
      integerCore(resolveNumberCoerce(options), roundMode),
      normalizeDefault(defaultVal),
      normalizeDefault,
    );
  }

  /**
   * {@link integer} 的别名（签名、默认值与抛错行为完全一致）。
   *
   * @param defaultVal 缺失时的兜底值，默认 `0`；非有限数字回退 `0`，并按 `roundMode` 取整
   * @param options `boolean` 简写或 {@link MapperIntegerOptions}；
   *   `true` 等价于 `{ coerce: true }`，数组抛 `TypeError`
   * @returns 整数字段描述符
   * @throws {TypeError} `options` 是数组，或 `roundMode` 不是四种策略之一
   * @deprecated 自 `0.8.0` 起改用 {@link integer}；原计划在 `0.9.0` 移除，当前 `0.9.0`
   *   仍保留该别名，后续版本再移除。
   */
  // TODO(后续版本): 移除 int 别名（原计划 0.9.0，未执行以免破坏性变更），同步更新文档与测试。
  static int(
    defaultVal = 0,
    options: MapperIntegerOptions | boolean = false,
  ): Field<number> {
    return Mapper.integer(defaultVal, options);
  }

  /**
   * 浮点 / 任意有限数字字段（签名与链式 `.float()` 一致）。
   *
   * @param defaultVal 缺失时的兜底值，默认 `0`；非有限数字回退 `0`，
   *   并同样按 `options.precision` / `options.roundMode` 舍入
   * @param options `boolean` 简写或 {@link MapperFloatOptions}
   * @returns 数字字段描述符
   * @throws {TypeError} `options` 是数组，`precision` 不是数字，或 `roundMode` 不是四种策略之一
   * @throws {RangeError} `precision` 不是 `0..100` 的整数
   */
  static float(
    defaultVal = 0,
    options: MapperFloatOptions | boolean = false,
  ): Field<number> {
    const rounding = resolveFloatRounding(options);
    const normalizeDefault = (value: unknown): number => {
      const n = normalizeNumberDefault(value);
      return rounding.precision === undefined
        ? n
        : roundToPrecision(n, rounding.precision, rounding.roundMode);
    };
    return createField(
      numberCore(resolveNumberCoerce(options), rounding),
      normalizeDefault(defaultVal),
      normalizeDefault,
    );
  }

  /**
   * 任意有限数字字段（{@link float} 的语义别名）。
   *
   * 与 {@link float} 的区别：不接受 `precision` / `roundMode`，始终保留全部小数。
   *
   * @param defaultVal 缺失时的兜底值，默认 `0`；非有限数字回退 `0`
   * @param options `boolean` 简写或 {@link MapperNumberOptions}；`null` / 非对象按默认选项，
   *   数组抛 `TypeError`
   * @returns 数字字段描述符
   * @throws {TypeError} `options` 是数组
   */
  static number(
    defaultVal = 0,
    options: MapperNumberOptions | boolean = false,
  ): Field<number> {
    return createField(
      numberCore(resolveNumberCoerce(options)),
      normalizeNumberDefault(defaultVal),
      normalizeNumberDefault,
    );
  }

  /**
   * 布尔字段（签名与链式 `.bool()` 一致）。
   *
   * @param defaultVal 缺失时的兜底值，默认 `false`；非布尔回退 `false`
   * @param options 自定义真假字符串集合，见 {@link MapperBoolOptions}；`null` / 非对象
   *   按默认集合，数组抛 `TypeError`
   * @returns 布尔字段描述符
   * @throws {TypeError} `options` 是数组
   */
  static bool(
    defaultVal = false,
    options: MapperBoolOptions = {},
  ): Field<boolean> {
    return createField(
      boolCore(options),
      normalizeBooleanDefault(defaultVal),
      normalizeBooleanDefault,
    );
  }

  /**
   * 数组字段：传入元素字段则逐项解析，不传（或传 `null`）则只校验是数组。
   * 缺失时默认 `[]`；`.default()` 的非数组值同样回退 `[]`。
   *
   * @param item 可选的元素字段；省略 / `null` 时只校验数组类型
   * @returns 数组字段描述符
   * @throws {TypeError} `item` 既不是省略 / `null`，也不是字段描述符
   */
  static array<T>(item: Field<T>): Field<T[]>;
  static array(item: null): Field<unknown[]>;
  static array(): Field<unknown[]>;
  static array<T>(item?: Field<T> | null): Field<T[]> {
    return createField<T[]>(
      arrayCore(item as Field<unknown> | null | undefined) as FieldCore<T[]>,
      [],
      (value) => normalizeArrayDefault<T>(value),
    );
  }

  /**
   * 对象字段：传入字段表则按表解析，不传（或传 `null`）则只校验是普通对象。
   * 缺失时默认 `{}`；`.default()` 的非普通对象值同样回退 `{}`。
   *
   * @param fields 可选的嵌套字段表；省略 / `null` 时只校验普通对象
   * @returns 对象字段描述符
   * @throws {TypeError} `fields` 不是合法字段表
   */
  static record<S extends FieldMap>(fields: S): Field<ShapeOutput<S>>;
  static record(fields: null): Field<Record<string, unknown>>;
  static record(): Field<Record<string, unknown>>;
  static record<S extends FieldMap>(
    fields?: S | null,
  ): Field<ShapeOutput<S> | Record<string, unknown>> {
    type Output = ShapeOutput<S> | Record<string, unknown>;
    return createField<Output>(
      recordCore(fields) as FieldCore<Output>,
      {},
      (value) => normalizeRecordDefault<Record<string, unknown>>(value),
    );
  }

  /**
   * 枚举字段：值必须命中白名单，默认值必须位于白名单内。
   * `.default()` 传入白名单外的值同样抛错。
   *
   * @throws {TypeError} `allowed` 不是数组 / 含非法项，或 `defaultVal` 不在白名单内
   *
   * @example
   * ```ts
   * Mapper.oneOf(["draft", "published"] as const, "draft");
   * ```
   */
  static oneOf<T extends string | number>(
    allowed: readonly T[],
    defaultVal: T,
  ): Field<T> {
    // 先快照安全副本：后续解析与 .default() 校验都不再触碰调用方数组（1.1.0）
    const allowedSnapshot = assertOneOfAllowed(allowed, defaultVal);
    return createField(
      oneOfCore(allowedSnapshot),
      defaultVal,
      oneOfDefaultNormalizer(allowedSnapshot),
    );
  }

  /**
   * 原样字段：只要求非 `null` / 非 `undefined`，不做类型校验。
   *
   * @param defaultVal 缺失时的兜底值，默认 `undefined`。
   *   注意：显式传 `null` 会原样作为兜底值返回（当前已知限制，见 API.md）
   * @returns 原样字段描述符
   */
  static raw<T = unknown>(defaultVal?: T): Field<T | undefined> {
    return createField(rawCore<T>(), defaultVal);
  }
}
