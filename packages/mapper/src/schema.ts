/**
 * 声明式实体映射：字段表 → Schema → 解析结果。
 *
 * 解析一次遍历、聚合全部错误后抛 {@link MapperError}，不在第一个错误处中断。
 */
import { MapperError, type MapperIssue } from "./types";
import {
  describePaths,
  isArrayValue,
  isPlainRecord,
  optionObject,
  resolvePath,
  INVALID,
  type PathSegments,
} from "./internal";
import {
  isField,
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
 *   cardId: Mapper.integer().required(),
 *   title: Mapper.string(),
 * });
 * type Card = Infer<typeof card>;
 * ```
 */
export class Schema<S extends FieldMap> {
  private readonly fields: S;

  /**
   * @throws {TypeError} `fields` 不是普通对象，或含非字段描述符的条目
   */
  constructor(fields: S) {
    assertFieldMap(fields, "fields");
    this.fields = fields;
  }

  /**
   * 解析数据源。单次遍历，收集全部字段错误后一次性抛 {@link MapperError}。
   *
   * @param source 待解析的原始数据（通常是接口返回的对象）；
   *   非普通对象会聚合一条顶层错误
   * @param options 见 {@link ParseOptions}；`null` / 非对象按空选项处理，
   *   数组抛 `TypeError`
   * @returns 按字段表推导出的新对象
   * @throws {TypeError} `options` 是数组
   * @throws {MapperError} 任一字段缺失 / 类型不符 / 嵌套结构非法
   *
   * @example
   * ```ts
   * const card = Mapper.define({ id: Mapper.integer().required() });
   * card.parse({ id: 1 }, { api: "card/detail" });
   * ```
   */
  parse(source: unknown, options: ParseOptions = {}): ShapeOutput<S> {
    const opts = optionObject<ParseOptions>(options);
    const api = typeof opts.api === "string" ? opts.api : undefined;
    const issues: MapperIssue[] = [];
    const result = parseShape(this.fields, source, "", issues);
    if (issues.length > 0) throw new MapperError(api, issues);
    return result;
  }
}

/**
 * 校验字段表：必须是普通对象，且每个条目都是字段描述符。
 *
 * @throws {TypeError} 校验失败
 */
function assertFieldMap(
  value: unknown,
  name: string,
): asserts value is FieldMap {
  if (!isPlainRecord(value)) {
    throw new TypeError(`[mapper] ${name} must be a plain object field map`);
  }
  let keys: string[];
  try {
    keys = Object.keys(value);
  } catch {
    // Proxy 的 ownKeys / getOwnPropertyDescriptor trap 抛错按非法字段表处理
    throw new TypeError(`[mapper] ${name} must be a plain object field map`);
  }
  for (const key of keys) {
    let field: unknown;
    try {
      field = value[key];
    } catch {
      // 字段读取抛错（Proxy / 抛错 getter）按非法字段描述符处理
      field = undefined;
    }
    if (!isField(field)) {
      throw new TypeError(
        `[mapper] field "${key}" of ${name} must be created by a Mapper field builder`,
      );
    }
  }
}

/* ---------- 解析执行 ---------- */

/** 单次 parse 允许的最大 schema 嵌套深度（循环 schema / 过深嵌套防护） */
const MAX_SCHEMA_DEPTH = 128;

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
      message: missing ? "field missing" : "type mismatch",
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
  depth: number,
  activeFields: Set<object>,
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
    // 这里只用于把 required 的错误归类成 "field missing" 而不是 "type mismatch"
    if (!(typeof raw === "string" && raw.trim() === "")) sawValue = true;
    const ctx: ParseContext = {
      path: displayPath,
      issues,
      depth,
      activeFields,
    };
    const parsed = core.parse(raw, ctx);
    if (parsed === INVALID) continue;
    let value: unknown = parsed;
    for (const transform of config.transforms) value = transform(value);
    return value as T;
  }

  if (config.mode === "required") {
    issues.push({
      path: displayPath,
      message: `${sawValue ? "type mismatch" : "field missing"} (tried ${describePaths(paths)})`,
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
  depth = 0,
  activeFields: Set<object> = new Set<object>(),
): ShapeOutput<S> {
  const issuePath = parentPath || "<root>";
  if (depth > MAX_SCHEMA_DEPTH) {
    issues.push({ path: issuePath, message: "schema nesting too deep" });
    return {} as ShapeOutput<S>;
  }
  if (activeFields.has(fields)) {
    issues.push({ path: issuePath, message: "circular schema reference" });
    return {} as ShapeOutput<S>;
  }
  if (!isPlainRecord(source)) {
    issues.push({
      path: issuePath,
      message: "not a plain object",
    });
    return {} as ShapeOutput<S>;
  }

  activeFields.add(fields);
  try {
    let keys: string[];
    try {
      keys = Object.keys(fields);
    } catch {
      // 字段表在构造后被改写为抛错 Proxy：转为可控 issue，不抛原生异常（1.1.0）
      issues.push({ path: issuePath, message: "invalid field map" });
      return {} as ShapeOutput<S>;
    }
    const output: Record<string, unknown> = {};
    for (const key of keys) {
      // 解析期再次读取并校验字段：构造后字段表被改写 / getter 行为变化时
      // 记录 issue 而不是透出原生 TypeError（1.1.0）
      let field: unknown;
      try {
        field = fields[key];
      } catch {
        field = undefined;
      }
      const displayPath = parentPath ? `${parentPath}.${key}` : key;
      if (!isField(field)) {
        issues.push({ path: displayPath, message: "invalid field descriptor" });
        Object.defineProperty(output, key, {
          value: undefined,
          enumerable: true,
          configurable: true,
          writable: true,
        });
        continue;
      }
      const value = resolveField(
        field as Field<unknown>,
        key,
        source,
        parentPath,
        issues,
        depth,
        activeFields,
      );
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
  } finally {
    activeFields.delete(fields);
  }
}

/* ---------- 数组 / 对象字段的核心 ---------- */

/**
 * 数组字段核心。
 *
 * @param item 元素字段；省略 / `null` 时只校验数组类型
 * @throws {TypeError} `item` 既不是省略 / `null`，也不是字段描述符
 */
export function arrayCore(
  item?: Field<unknown> | null,
): FieldCore<unknown[]> {
  if (item !== undefined && item !== null && !isField(item)) {
    throw new TypeError("[mapper] array() item must be a Mapper field");
  }
  return {
    parse(raw, ctx) {
      if (!isArrayValue(raw)) return INVALID;
      if (!item) return raw;
      let length: number;
      try {
        length = raw.length;
      } catch {
        return INVALID;
      }
      if (typeof length !== "number" || !Number.isInteger(length) || length < 0) {
        return INVALID;
      }
      // 显式索引遍历 0..length-1：稀疏空洞也执行 parseDirect（按缺失处理），
      // 元素读取抛错按 type mismatch 记录 issue 并继续聚合（1.1.0）
      const result: unknown[] = [];
      for (let index = 0; index < length; index += 1) {
        const itemPath = `${ctx.path}[${index}]`;
        let entry: unknown;
        try {
          entry = raw[index];
        } catch {
          ctx.issues.push({ path: itemPath, message: "type mismatch" });
          result.push(undefined);
          continue;
        }
        result.push(
          parseDirect(item, entry, {
            path: itemPath,
            issues: ctx.issues,
            depth: ctx.depth,
            activeFields: ctx.activeFields,
          }),
        );
      }
      return result;
    },
  };
}

/**
 * 对象字段核心。
 *
 * @param fields 嵌套字段表；省略 / `null` 时只校验普通对象
 * @throws {TypeError} `fields` 既不是省略 / `null`，也不是合法字段表
 */
export function recordCore(
  fields?: FieldMap | null,
): FieldCore<Record<string, unknown>> {
  if (fields !== undefined && fields !== null) {
    assertFieldMap(fields, "record()");
  }
  return {
    parse(raw, ctx) {
      if (!isPlainRecord(raw)) return INVALID;
      if (!fields) return raw;
      return parseShape(
        fields,
        raw,
        ctx.path,
        ctx.issues,
        (ctx.depth ?? 0) + 1,
        ctx.activeFields ?? new Set<object>(),
      );
    },
  };
}
