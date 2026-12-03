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
  numberCore,
  oneOfCore,
  rawCore,
  resolveNumberCoerce,
  stringCore,
  type Field,
} from "./field";
import {
  assertOneOfAllowed,
  normalizeBooleanDefault,
  normalizeNumberDefault,
  normalizeStringDefault,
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
  MapperNumberOptions,
  MapperStringOptions,
} from "./types";

export * from "./query";
export * from "./schema";
export * from "./types";
export type { Field } from "./field";

/**
 * 映射工具主入口。
 *
 * 字段构造器的签名与链式终结器保持一致（`defaultVal` 在前、`options` 在后），
 * 便于两套入口之间迁移。
 */
export class Mapper {
  private constructor() {}

  /**
   * 声明式映射入口：用字段表定义实体形状。
   *
   * @example
   * ```ts
   * const card = Mapper.define({
   *   cardId: Mapper.int().required(),
   *   title: Mapper.string(),
   * });
   * const entity = card.parse(raw, { api: 'card/list' });
   * ```
   */
  static define<S extends FieldMap>(fields: S): Schema<S> {
    return new Schema(fields);
  }

  /** 字符串字段（签名与链式 `.string()` 一致；非字符串 `defaultVal` 回退 `""`） */
  static string(
    defaultVal = "",
    options: MapperStringOptions = {},
  ): Field<string> {
    return createField(stringCore(options), normalizeStringDefault(defaultVal));
  }

  /** 整数字段（签名与链式 `.int()` 一致；非有限数字 `defaultVal` 回退 `0`） */
  static int(
    defaultVal = 0,
    options: MapperNumberOptions | boolean = false,
  ): Field<number> {
    return createField(
      numberCore("int", resolveNumberCoerce(options)),
      normalizeNumberDefault(defaultVal),
    );
  }

  /** 浮点/任意数字字段（签名与链式 `.float()` 一致；非有限数字 `defaultVal` 回退 `0`） */
  static float(
    defaultVal = 0,
    options: MapperNumberOptions | boolean = false,
  ): Field<number> {
    return createField(
      numberCore("float", resolveNumberCoerce(options)),
      normalizeNumberDefault(defaultVal),
    );
  }

  /** 任意数字字段（`float` 的语义别名） */
  static number(
    defaultVal = 0,
    options: MapperNumberOptions | boolean = false,
  ): Field<number> {
    return createField(
      numberCore("float", resolveNumberCoerce(options)),
      normalizeNumberDefault(defaultVal),
    );
  }

  /** 布尔字段（签名与链式 `.bool()` 一致；非布尔 `defaultVal` 回退 `false`） */
  static bool(
    defaultVal = false,
    options: MapperBoolOptions = {},
  ): Field<boolean> {
    return createField(boolCore(options), normalizeBooleanDefault(defaultVal));
  }

  /**
   * 数组字段：传入元素字段则逐项解析，不传则只校验是数组。
   * 缺失时默认 `[]`。
   */
  static array<T>(item: Field<T>): Field<T[]>;
  static array(): Field<unknown[]>;
  static array<T>(item?: Field<T>): Field<T[]> {
    return createField(
      arrayCore(item as Field<unknown> | undefined),
      [],
    ) as Field<T[]>;
  }

  /**
   * 对象字段：传入字段表则按表解析，不传则只校验是普通对象。
   * 缺失时默认 `{}`。
   */
  static record<S extends FieldMap>(fields: S): Field<ShapeOutput<S>>;
  static record(): Field<Record<string, unknown>>;
  static record<S extends FieldMap>(
    fields?: S,
  ): Field<ShapeOutput<S> | Record<string, unknown>> {
    return createField(recordCore(fields), {}) as Field<
      ShapeOutput<S> | Record<string, unknown>
    >;
  }

  /**
   * 枚举字段：值必须命中白名单，默认值必须位于白名单内。
   *
   * @throws {TypeError} `allowed` 不是数组 / 含非法项，或 `defaultVal` 不在白名单内
   */
  static oneOf<T extends string | number>(
    allowed: readonly T[],
    defaultVal: T,
  ): Field<T> {
    assertOneOfAllowed(allowed, defaultVal);
    return createField(oneOfCore(allowed), defaultVal);
  }

  /** 原样字段：只要求非 `null` / 非 `undefined`，不做类型校验 */
  static raw<T = unknown>(defaultVal?: T): Field<T | undefined> {
    return createField(rawCore<T>(), defaultVal);
  }
}
