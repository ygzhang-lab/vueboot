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
  type RoundMode,
} from "./types";
import {
  INVALID,
  normalizeKeys,
  optionObject,
  resolveStringList,
  roundToInteger,
  roundToPrecision,
  toBoolLoose,
  toFiniteNumber,
  type FloatRounding,
  type PathSegments,
} from "./internal";

/** 解析上下文：把当前字段路径与错误收集器传给字段解析器 */
export interface ParseContext {
  /** 当前字段的完整路径，如 `banner.title` */
  path: string;
  /** 错误收集器 */
  issues: MapperIssue[];
  /** 内部：当前 schema 递归深度（循环 schema / 过深嵌套防护，1.1.0） */
  depth?: number;
  /** 内部：当前解析链路正在使用的字段表集合（循环 schema 检测，1.1.0） */
  activeFields?: Set<object>;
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
  /**
   * `.default(value)` 的运行时归一化器；由基础类型构造器注入。
   * `.map()` 改变输出域后会清除，避免把旧域规则套到新域默认值上。
   */
  readonly normalizeDefault?: (value: unknown) => T;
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
   *
   * @throws {Error} 没有候选项，或某个候选是空数组（文档化契约）
   * @throws {TypeError} 候选或路径段类型非法
   */
  keys(...keys: KeysInput[]): Field<T>;

  /** 标记必填：所有候选缺失或类型不符时记录错误，由 `.parse()` 统一抛出 */
  required(): Field<T>;

  /** 标记可缺省：缺失时结果为 `undefined`（类型变为 `T | undefined`） */
  optional(): Field<T | undefined>;

  /**
   * 设置缺失时的兜底值（等价于构造器的 `defaultVal` 参数）。
   *
   * 基础类型字段会按构造器相同的规则归一化：非法值回退零值
   * （`""` / `0` / `false` / `[]` / `{}`）；`oneOf` 默认值必须在白名单内。
   *
   * @throws {TypeError} `oneOf` 字段的默认值不在白名单内
   */
  default(value: T): Field<T>;

  /**
   * 对解析结果做转换，返回新类型的字段。
   *
   * @throws {TypeError} `fn` 不是函数
   */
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
    const normalized = this.config.normalizeDefault
      ? this.config.normalizeDefault(value)
      : value;
    return new FieldImpl(this.core, {
      ...this.config,
      mode: "default",
      defaultVal: normalized,
    });
  }

  map<U>(fn: (value: T) => U): Field<U> {
    if (typeof fn !== "function") {
      throw new TypeError("[mapper] map() requires a transform function");
    }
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
        // 输出域已改变，旧域的归一化规则不再适用。
        normalizeDefault: undefined,
      } as FieldConfig<U>,
    );
  }
}

/**
 * 运行时判断一个值是否是本包创建的字段描述符。
 * revoked Proxy 会让 `instanceof` 抛原生 `TypeError`，这里按非字段处理。
 */
export function isField(value: unknown): value is Field<unknown> {
  try {
    return value instanceof FieldImpl;
  } catch {
    return false;
  }
}

/**
 * 用核心与默认值创建字段。
 *
 * @param core 字段解析核心
 * @param defaultVal 已归一化的默认值
 * @param normalizeDefault `.default(value)` 使用的归一化器；省略时原样接受
 */
export function createField<T>(
  core: FieldCore<T>,
  defaultVal: T,
  normalizeDefault?: (value: unknown) => T,
): Field<T> {
  return new FieldImpl<T>(core, {
    paths: [],
    mode: "default",
    defaultVal,
    transforms: [],
    normalizeDefault,
  });
}

/* ---------- 基础类型字段的核心 ---------- */

export function stringCore(options: MapperStringOptions): FieldCore<string> {
  const opts = optionObject<MapperStringOptions>(options);
  const trim = opts.trim ?? true;
  return {
    parse(raw) {
      if (typeof raw !== "string") return INVALID;
      if (opts.emptyAsInvalid && raw.trim() === "") return INVALID;
      return trim ? raw.trim() : raw;
    },
  };
}

export function numberCore(
  coerce: boolean,
  rounding?: FloatRounding,
): FieldCore<number> {
  const finish = (value: number): number =>
    rounding?.precision === undefined
      ? value
      : roundToPrecision(value, rounding.precision, rounding.roundMode);
  return {
    parse(raw) {
      if (typeof raw === "number" && Number.isFinite(raw)) return finish(raw);
      if (coerce) {
        const n = toFiniteNumber(raw);
        if (n !== undefined) return finish(n);
      }
      return INVALID;
    },
  };
}

export function integerCore(
  coerce: boolean,
  roundMode: RoundMode,
): FieldCore<number> {
  return {
    parse(raw) {
      if (typeof raw === "number" && Number.isFinite(raw)) {
        return roundToInteger(raw, roundMode);
      }
      if (coerce) {
        const n = toFiniteNumber(raw);
        if (n !== undefined) return roundToInteger(n, roundMode);
      }
      return INVALID;
    },
  };
}

export function boolCore(options: MapperBoolOptions): FieldCore<boolean> {
  const opts = optionObject<MapperBoolOptions>(options);
  const trueStrings = resolveStringList(
    opts.trueStrings,
    DEFAULT_TRUE_STRINGS,
  );
  const falseStrings = resolveStringList(
    opts.falseStrings,
    DEFAULT_FALSE_STRINGS,
  );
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
  // 调用方（Mapper.oneOf / MapperQuery.oneOf）已通过 assertOneOfAllowed 校验并传入安全快照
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

/**
 * 数字选项归一化：兼容链式的 `boolean` 简写。
 * `null` / `undefined` / 非对象一律按严格模式处理；`coerce` 按真值判断。
 */
export function resolveNumberCoerce(
  options: MapperNumberOptions | boolean,
): boolean {
  if (typeof options === "boolean") return options;
  return Boolean(optionObject<MapperNumberOptions>(options).coerce);
}
