/**
 * 字段描述符：`Mapper.string()` 等构造，用 `.keys()` / `.required()` 等修饰。
 *
 * 字段的运行时状态（`core` / `config`）只对同包的解析器可见，
 * 业务代码只应通过 {@link Field} 接口使用。
 */
import {
  DEFAULT_FALSE_STRINGS,
  DEFAULT_TRUE_STRINGS,
  type KeysInput,
  type MapperBoolOptions,
  type MapperIssue,
  type MapperNumberOptions,
  type MapperStringOptions,
} from "./types";
import {
  INVALID,
  normalizeKeys,
  toBoolLoose,
  toFiniteNumber,
  type PathSegments,
} from "./internal";

/** 解析上下文：把当前字段路径与错误收集器传给字段解析器 */
export interface ParseContext {
  /** 当前字段的完整路径，如 `banner.title` */
  path: string;
  /** 错误收集器 */
  issues: MapperIssue[];
}

/** 字段类型核心：负责把原始值转成目标类型，或返回 `INVALID` */
export interface FieldCore<T> {
  parse(raw: unknown, ctx: ParseContext): T | typeof INVALID;
}

/** 字段运行时配置 */
export interface FieldConfig<T> {
  /** 候选路径；为空时使用字段名本身 */
  readonly paths: readonly PathSegments[];
  /** 缺失时的处理方式 */
  readonly mode: "default" | "required" | "optional";
  /** `mode` 为 `default` 时使用的兜底值 */
  readonly defaultVal: T;
  /** 命中值后依次应用的转换函数 */
  readonly transforms: readonly ((value: unknown) => unknown)[];
}

/**
 * 字段描述符：由 `Mapper.string()` 等构造。
 *
 * 所有方法都返回**新实例**（不可变），便于组合与复用。
 */
export interface Field<T> {
  /**
   * 追加候选键：`string` 为一级键，`string[]` 为多级路径。
   * 未调用时使用字段名本身作为唯一候选；调用后**不再**包含字段名。
   */
  keys(...keys: KeysInput[]): Field<T>;

  /** 标记必填：所有候选缺失或类型不符时记录错误，由 `.parse()` 统一抛出 */
  required(): Field<T>;

  /** 标记可缺省：缺失时结果为 `undefined`（类型变为 `T | undefined`） */
  optional(): Field<T | undefined>;

  /** 设置缺失时的兜底值（等价于构造器的 `defaultVal` 参数） */
  default(value: T): Field<T>;

  /** 对解析结果做转换，返回新类型的字段 */
  map<U>(fn: (value: T) => U): Field<U>;
}

/** {@link Field} 的内部实现，仅同包解析器可见 */
export class FieldImpl<T> implements Field<T> {
  readonly core: FieldCore<T>;
  readonly config: FieldConfig<T>;

  constructor(core: FieldCore<T>, config: FieldConfig<T>) {
    this.core = core;
    this.config = config;
  }

  keys(...candidates: KeysInput[]): Field<T> {
    const next = normalizeKeys(candidates);
    return new FieldImpl(this.core, {
      ...this.config,
      paths: [...this.config.paths, ...next],
    });
  }

  required(): Field<T> {
    return new FieldImpl(this.core, { ...this.config, mode: "required" });
  }

  optional(): Field<T | undefined> {
    return new FieldImpl(
      this.core as unknown as FieldCore<T | undefined>,
      { ...this.config, mode: "optional" } as FieldConfig<T | undefined>,
    ) as unknown as Field<T | undefined>;
  }

  default(value: T): Field<T> {
    return new FieldImpl(this.core, {
      ...this.config,
      mode: "default",
      defaultVal: value,
    });
  }

  map<U>(fn: (value: T) => U): Field<U> {
    const transforms = [
      ...this.config.transforms,
      fn as (value: unknown) => unknown,
    ];
    return new FieldImpl(
      this.core as unknown as FieldCore<U>,
      {
        ...this.config,
        defaultVal: fn(this.config.defaultVal),
        transforms,
      } as FieldConfig<U>,
    );
  }
}

/** 用核心与默认值创建字段 */
export function createField<T>(core: FieldCore<T>, defaultVal: T): Field<T> {
  return new FieldImpl<T>(core, {
    paths: [],
    mode: "default",
    defaultVal,
    transforms: [],
  });
}

/* ---------- 基础类型字段的核心 ---------- */

export function stringCore(options: MapperStringOptions): FieldCore<string> {
  const trim = options.trim ?? true;
  return {
    parse(raw) {
      if (typeof raw !== "string") return INVALID;
      if (options.emptyAsInvalid && raw.trim() === "") return INVALID;
      return trim ? raw.trim() : raw;
    },
  };
}

export function numberCore(
  kind: "int" | "float",
  coerce: boolean,
): FieldCore<number> {
  return {
    parse(raw) {
      if (kind === "int") {
        if (Number.isInteger(raw)) return raw as number;
      } else if (typeof raw === "number" && Number.isFinite(raw)) {
        return raw;
      }
      if (coerce) {
        const n = toFiniteNumber(raw);
        if (n !== undefined && (kind === "float" || Number.isInteger(n))) {
          return n;
        }
      }
      return INVALID;
    },
  };
}

export function boolCore(options: MapperBoolOptions): FieldCore<boolean> {
  const trueStrings = options.trueStrings ?? DEFAULT_TRUE_STRINGS;
  const falseStrings = options.falseStrings ?? DEFAULT_FALSE_STRINGS;
  return {
    parse(raw) {
      const parsed = toBoolLoose(raw, trueStrings, falseStrings);
      return parsed === undefined ? INVALID : parsed;
    },
  };
}

export function oneOfCore<T extends string | number>(
  allowed: readonly T[],
): FieldCore<T> {
  return {
    parse(raw) {
      return (allowed as readonly unknown[]).includes(raw)
        ? (raw as T)
        : INVALID;
    },
  };
}

export function rawCore<T>(): FieldCore<T> {
  return {
    parse(raw) {
      return raw === undefined || raw === null ? INVALID : (raw as T);
    },
  };
}

/** 数字选项归一化：兼容链式的 `boolean` 简写 */
export function resolveNumberCoerce(
  options: MapperNumberOptions | boolean,
): boolean {
  return typeof options === "boolean" ? options : options.coerce ?? false;
}
