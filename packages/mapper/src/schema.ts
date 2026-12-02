/**
 * 声明式实体映射：字段表 → Schema → 解析结果。
 *
 * 解析一次遍历、聚合全部错误后抛 {@link MapperError}，不在第一个错误处中断。
 */
import { MapperError, type MapperIssue } from "./types";
import {
  describePaths,
  isPlainRecord,
  resolvePath,
  INVALID,
  type PathSegments,
} from "./internal";
import {
  type Field,
  type FieldCore,
  type FieldImpl,
  type ParseContext,
} from "./field";

/** 字段表：字段名 → 字段描述符 */
export type FieldMap = Record<string, Field<any>>;

/** 从字段表推导输出对象类型 */
export type ShapeOutput<S extends FieldMap> = {
  [K in keyof S]: S[K] extends Field<infer T> ? T : never;
};

/** 从 `.define()` 返回的 Schema 推导实体类型 */
export type Infer<S> = S extends Schema<infer F extends FieldMap>
  ? ShapeOutput<F>
  : never;

/** `.parse()` 选项 */
export interface ParseOptions {
  /** 接口标识，用于错误信息前缀，如 `'card/list'` */
  api?: string;
}

/**
 * 实体映射 Schema：由 `Mapper.define` 创建。
 *
 * ```ts
 * const card = Mapper.define({
 *   cardId: Mapper.int().required(),
 *   title: Mapper.string(),
 * });
 * type Card = Infer<typeof card>;
 * ```
 */
export class Schema<S extends FieldMap> {
  private readonly fields: S;

  constructor(fields: S) {
    this.fields = fields;
  }

  /**
   * 解析数据源。单次遍历，收集全部字段错误后一次性抛 {@link MapperError}。
   *
   * @param source 待解析的原始数据（通常是接口返回的对象）
   * @param options 见 {@link ParseOptions}
   */
  parse(source: unknown, options: ParseOptions = {}): ShapeOutput<S> {
    const issues: MapperIssue[] = [];
    const result = parseShape(this.fields, source, "", issues);
    if (issues.length > 0) throw new MapperError(options.api, issues);
    return result;
  }
}

/* ---------- 解析执行 ---------- */

/**
 * 对「已经按路径取到的值」直接解析（数组元素等无需再取路径的场景）。
 */
function parseDirect<T>(
  field: Field<T>,
  raw: unknown,
  ctx: ParseContext,
): T | undefined {
  const { core, config } = field as FieldImpl<T>;

  if (raw !== undefined && raw !== null) {
    const parsed = core.parse(raw, ctx);
    if (parsed !== INVALID) {
      let value: unknown = parsed;
      for (const transform of config.transforms) value = transform(value);
      return value as T;
    }
  }

  if (config.mode === "required") {
    const missing =
      raw === undefined ||
      raw === null ||
      (typeof raw === "string" && raw.trim() === "");
    ctx.issues.push({
      path: ctx.path,
      message: missing ? "字段缺失" : "类型不符",
    });
    return undefined;
  }
  return config.mode === "optional" ? undefined : config.defaultVal;
}

/**
 * 从对象按候选路径取值后解析；候选全部失败才报错或回退默认值。
 */
function resolveField<T>(
  field: Field<T>,
  fieldName: string,
  source: unknown,
  parentPath: string,
  issues: MapperIssue[],
): T | undefined {
  const { core, config } = field as FieldImpl<T>;
  const paths: readonly PathSegments[] =
    config.paths.length > 0 ? config.paths : [[fieldName]];
  const displayPath = parentPath ? `${parentPath}.${fieldName}` : fieldName;

  let sawValue = false;
  for (const path of paths) {
    const raw = resolvePath(source, path);
    if (raw === undefined || raw === null) continue;
    // 空白字符串仍是合法值（是否判定为空由字段的 emptyAsInvalid 决定），
    // 这里只用于把 required 的错误归类成「字段缺失」而不是「类型不符」
    if (!(typeof raw === "string" && raw.trim() === "")) sawValue = true;
    const ctx: ParseContext = { path: displayPath, issues };
    const parsed = core.parse(raw, ctx);
    if (parsed === INVALID) continue;
    let value: unknown = parsed;
    for (const transform of config.transforms) value = transform(value);
    return value as T;
  }

  if (config.mode === "required") {
    issues.push({
      path: displayPath,
      message: `${sawValue ? "类型不符" : "字段缺失"}（尝试 ${describePaths(paths)}）`,
    });
    return undefined;
  }
  return config.mode === "optional" ? undefined : config.defaultVal;
}

/** 解析整张字段表；非普通对象时只报一条顶层错误 */
function parseShape<S extends FieldMap>(
  fields: S,
  source: unknown,
  parentPath: string,
  issues: MapperIssue[],
): ShapeOutput<S> {
  if (!isPlainRecord(source)) {
    issues.push({
      path: parentPath || "<root>",
      message: "不是普通对象",
    });
    return {} as ShapeOutput<S>;
  }

  const output: Record<string, unknown> = {};
  for (const key of Object.keys(fields)) {
    const field = fields[key] as Field<unknown>;
    const value = resolveField(field, key, source, parentPath, issues);
    // 用 defineProperty 而不是赋值：字段名为 "__proto__" 时，
    // 普通赋值会改写原型（对象值）或直接丢失字段（原始值）。
    Object.defineProperty(output, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return output as ShapeOutput<S>;
}

/* ---------- 数组 / 对象字段的核心 ---------- */

export function arrayCore(item?: Field<unknown>): FieldCore<unknown[]> {
  return {
    parse(raw, ctx) {
      if (!Array.isArray(raw)) return INVALID;
      if (!item) return raw;
      return raw.map((entry, index) =>
        parseDirect(item, entry, {
          path: `${ctx.path}[${index}]`,
          issues: ctx.issues,
        }),
      );
    },
  };
}

export function recordCore(fields?: FieldMap): FieldCore<Record<string, unknown>> {
  return {
    parse(raw, ctx) {
      if (!isPlainRecord(raw)) return INVALID;
      if (!fields) return raw;
      return parseShape(fields, raw, ctx.path, ctx.issues);
    },
  };
}
