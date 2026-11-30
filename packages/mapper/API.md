# @vueboot/mapper — 接口参考

← [项目根 README](../../README.md) · [使用指南（README）](./README.md)

本文件是**接口参考**：完整签名、候选规则、转换规则表、错误形状与边界条件。只想快速上手看 [README](./README.md)。

零依赖、纯函数；同一输入永远同一输出。包入口为 `@vueboot/mapper`。

## 两套入口

| 入口 | 形态 | 返回 | 适用场景 |
| --- | --- | --- | --- |
| `MapperQuery(source)` | 链式 | 单个值 | 从任意结构取 token、配置、局部字段 |
| `Mapper.define(fields)` | 声明式 | `Schema`（`.parse()` 出实体） | mapper 适配层，一次定义整个实体形状 |

两者共用 `src/internal.ts`，`.keys()` 语义、数字/布尔/字符串规则、原型安全完全一致；差别只在聚合方式：链式遇到第一个匹配即返回，声明式逐字段解析并聚合全部错误。

## MapperQuery

```ts
function MapperQuery(source: unknown): MapperQuery;
```

`source` 可以是任意值（对象、数组、`null`、原始值）；不可达即视为缺失，不会抛错。

### 链式方法

```ts
interface MapperQuery {
  keys(...keys: KeysInput[]): MapperQuery;                       // KeysInput = string | string[]
  string(defaultVal?: string, options?: MapperStringOptions): string;      // 默认 ""
  int(defaultVal?: number, options?: MapperNumberOptions | boolean): number;   // 默认 0
  float(defaultVal?: number, options?: MapperNumberOptions | boolean): number; // 默认 0
  number(defaultVal?: number, options?: MapperNumberOptions | boolean): number; // float 别名，默认 0
  abs(defaultVal?: number, options?: MapperNumberOptions | boolean): number;    // 默认 0
  bool(defaultVal?: boolean, options?: MapperBoolOptions): boolean;        // 默认 false
  array<T = unknown>(defaultVal?: T[]): T[];                              // 默认 []
  record<T extends Record<string, unknown> = Record<string, unknown>>(defaultVal?: T): T; // 默认 {}
  oneOf<T extends string | number>(allowed: readonly T[], defaultVal: T): T; // 无默认值
  raw<T = unknown>(defaultVal?: T): T | undefined;                        // 默认 undefined
  exists(): boolean;
}
```

所有终结方法都会按候选顺序遍历，返回第一个「可达且类型匹配」的值；全部失败时返回 `defaultVal`。

| 终结方法 | 匹配条件 | 说明 |
| --- | --- | --- |
| `string` | `typeof raw === "string"` | 默认 `trim`；`emptyAsInvalid` 时空白串视为不匹配，继续下一候选 |
| `int` | `Number.isInteger(raw)` | 默认值可为任意数字，不做整数校验 |
| `float` / `number` | `typeof raw === "number" && Number.isFinite(raw)` | `number` 是 `float` 的语义别名 |
| `abs` | 同 `float` | 返回 `Math.abs(值)`；`defaultVal` **原样返回**，不会再取绝对值 |
| `bool` | 宽松转换（见下表） | 只有 `null` / `undefined` 不匹配，其余值都能落到 `true` / `false` |
| `array` | `Array.isArray(raw)` | 链式只校验数组，不逐项解析（逐项解析用 `Mapper.array(item)`） |
| `record` | 普通对象 | 原型必须是 `Object.prototype` 或 `null` |
| `oneOf` | `allowed.includes(raw)` | `defaultVal` 必须在白名单内，否则构造时 `TypeError` |
| `raw` | 非 `null` 且非 `undefined` | 不做类型校验，`undefined` / `null` 继续下一候选 |
| `exists` | 路径可达且值非 `null` / 非 `undefined` | 只判断可达性，**不判断类型**；任一候选成立即为 `true` |

注意 `oneOf` 的 `defaultVal` 是唯一必填参数（返回类型不能为空）；其余省略时按类型取默认：`''` / `0` / `false` / `[]` / `{}`，`raw` 为 `undefined`。

### keys 候选

```ts
MapperQuery(api).keys("nickname", ["user", "displayName"]).string("匿名");
```

- `string` 是一级**字面键**：`.keys("data.name")` 查的是名为 `"data.name"` 的键，不是嵌套路径。
- `string[]` 是**多级路径**：`.keys(["data", "name"])` 依次下钻；数组下标写成字符串 `["notices", "0", "id"]`。
- 候选按声明顺序尝试，第一个「可达且类型匹配」的胜出；`null` / `undefined` 视为缺失，继续下一候选。
- 多次 `.keys()` 累积（先调用的先尝试）；`.keys()` 不传参数或传入空数组会抛 `Error`。
- 未调用 `.keys()` 时没有候选路径，任何终结方法都直接返回 `defaultVal`（声明式则用**字段名**作为唯一候选）。

## Mapper 字段构造器

签名与链式终结器一致：`Mapper.xxx(defaultVal?, options?)`。

```ts
class Mapper {
  static define<S extends FieldMap>(fields: S): Schema<S>;
  static string(defaultVal?: string, options?: MapperStringOptions): Field<string>;   // 默认 ""
  static int(defaultVal?: number, options?: MapperNumberOptions | boolean): Field<number>;   // 默认 0
  static float(defaultVal?: number, options?: MapperNumberOptions | boolean): Field<number>; // 默认 0
  static number(defaultVal?: number, options?: MapperNumberOptions | boolean): Field<number>; // 默认 0
  static bool(defaultVal?: boolean, options?: MapperBoolOptions): Field<boolean>;     // 默认 false
  static array<T>(item: Field<T>): Field<T[]>;      // 默认 []
  static array(): Field<unknown[]>;                 // 默认 []
  static record<S extends FieldMap>(fields: S): Field<ShapeOutput<S>>;  // 默认 {}
  static record(): Field<Record<string, unknown>>;                      // 默认 {}
  static oneOf<T extends string | number>(allowed: readonly T[], defaultVal: T): Field<T>; // 无默认值
  static raw<T = unknown>(defaultVal?: T): Field<T | undefined>;      // 默认 undefined
}
```

- `array(item)`：逐项用 `item` 解析，错误路径带下标；不传 `item` 时只校验是数组。
- `record(fields)`：按字段表递归解析；不传字段表时只校验是普通对象。
- `oneOf` 的 `defaultVal` 不在 `allowed` 内时，构造阶段直接抛 `TypeError`。
- `array()` / `record()` 的缺失兜底 `[]` / `{}` 是构造时原值，**不会**再用元素字段 / 字段表二次解析。

### Field 修饰器

```ts
interface Field<T> {
  keys(...keys: KeysInput[]): Field<T>;
  required(): Field<T>;
  optional(): Field<T | undefined>;
  default(value: T): Field<T>;
  map<U>(fn: (value: T) => U): Field<U>;
}
```

| 修饰器 | 行为 |
| --- | --- |
| `.keys(...)` | 追加候选；声明后**不再**包含字段名；多次调用累积 |
| `.required()` | 所有候选缺失或类型不符时记录一条 issue；不中断执行 |
| `.optional()` | 缺失时结果为 `undefined`（键存在），类型变为 `T \| undefined` |
| `.default(v)` | 缺失时用 `v`，等价于构造器的 `defaultVal` |
| `.map(fn)` | 追加转换函数，按声明顺序在 core 解析后执行；输出类型变为 `U` |

- `required` / `optional` / `default` 互斥，**最后一个生效**；所有修饰器返回新实例。
- `map` 会立即对**当时的**默认值执行一次，之后 `.default(v)` 传入的是当前输出域的值，不会再被 transforms 处理。
- `Field` 是**类型导出**（`import type { Field }`）；运行时用 `Mapper.xxx()` 构造。

## 类型转换规则

| 构造器 | 接受 | 拒绝 / 边界 |
| --- | --- | --- |
| `string` | 字符串 | 非字符串一律不匹配；默认 `trim()`（`trim: false` 保留原文） |
| `int` | `Number.isInteger` 为真的数字 | 非数字、小数（除非 `coerce` 后仍为整数） |
| `float` / `number` | 有限数字 | `NaN` / `Infinity` / 非数字 |
| `bool` | 布尔、数字（`0` / `NaN` 为 `false`，其余为 `true`）、`bigint`、字符串、包装对象 | `null` / `undefined` 不匹配 |
| `array` | 数组 | 类数组、字符串、普通对象 |
| `record` | 原型为 `Object.prototype` 或 `null` 的对象 | 数组、`Date`、`Map`、`Set`、class 实例 |
| `oneOf` | 命中 `allowed` 的字符串 / 数字 | 其它值；构造时校验默认值 |
| `raw` | 任意非 `null` / 非 `undefined` 值 | `null` / `undefined`（视为缺失，回退下一候选） |

`string` 选项：`trim?: boolean`（默认 `true`）、`emptyAsInvalid?: boolean`（默认 `false`；为 `true` 时 `""` 与纯空白串视为无效，继续下一候选 / 默认值）。

### 数字字符串：`coerce`

严格模式只接受 JS 数字。显式开启 `coerce` 后**额外**接受字符串形式的 JSON 数字字面量：

`MapperQuery(api).keys("count").int(0, { coerce: true })` 把 `"18"` 转成 `18`；`Mapper.int(0, true)` 是 boolean 简写，等价。

- 只认 JSON 数字文法：`"18"`、`"-3.14"`、`"1e3"`、`" 42 "`（先 `trim`）均可；拒绝 `0x10` / `0b101` / `1_000` / `+1` / `.5` / `5.` / `Infinity` / `NaN` / 空串。
- `coerce` 不会把小数塞进 `int`：`"3.14"` 在 `int(0, true)` 下仍不匹配。

### 布尔宽松转换

- 布尔直接返回；数字 `0` / `NaN` → `false`，其余数字 → `true`；`0n` → `false`。
- 字符串先 `trim()` 再转小写，**先判假集合**（`falseStrings`），再判真集合（`trueStrings`）；两者都没命中的非空字符串按 `true`。
- 默认真集合 `DEFAULT_TRUE_STRINGS`：`true` / `1` / `t` / `on` / `yes` / `y`；默认假集合 `DEFAULT_FALSE_STRINGS`：`false` / `0` / `f` / `off` / `no` / `n`。
- `trueStrings` / `falseStrings` 传入时**整体覆盖**默认集合（不是追加）；对象走 `valueOf()` 取原始值递归，取不到原始值时按 `true`。

```ts
Mapper.bool(false, { trueStrings: ["ok"], falseStrings: ["ko"] });
MapperQuery(api).keys("vip").bool(false, { falseStrings: ["关闭"] });
```

## Schema 与解析

```ts
class Schema<S extends FieldMap> {
  constructor(fields: S);
  parse(source: unknown, options?: ParseOptions): ShapeOutput<S>;
}

interface ParseOptions {
  /** 接口标识，仅用于错误信息前缀，如 "card/list" */
  api?: string;
}
```

```ts
const card = Mapper.define({
  cardId: Mapper.int().required(),
  title: Mapper.string(),
  notices: Mapper.array(Mapper.record({ id: Mapper.string().required() })),
});
const entity = card.parse(raw, { api: "card/list" });
```

- `source` 不是普通对象时，只产生一条 issue：`path = "<root>"`、`message = "不是普通对象"`。
- 解析**单次遍历**，`required` 字段失败只记录 issue 不中断，最后一次性抛出。
- `required` 失败文案：`字段缺失（尝试 a / b）` 或 `类型不符（尝试 ...）`；嵌套数组元素为 `字段缺失` / `类型不符`。
- `optional` 缺失的结果键**存在**，值为 `undefined`。
- 输出对象用 `Object.defineProperty` 写入字段，字段名是 `__proto__` 时仍作为普通自有属性保存。

## 错误

```ts
class MapperError extends Error {
  readonly api: string | undefined;
  readonly issues: readonly MapperIssue[];
}
interface MapperIssue {
  path: string;    // 如 notices[0].id
  message: string;
}
```

```ts
try {
  card.parse(raw, { api: "card/list" });
} catch (error) {
  if (error instanceof MapperError) {
    error.api;    // "card/list"
    error.issues; // [{ path: "notices[0].id", message: "字段缺失（尝试 notice_id / noticeId）" }]
  }
}
```

- `message` 形如 `[api:card/list] notices[0].id: 字段缺失（尝试 notice_id / noticeId）; ...`；`path` 用点号连接字段，数组元素带下标：`notices[0].id`。
- `issues` 顺序即字段表声明顺序（数组按元素顺序）；空对象不会抛错。

## 类型导出

```ts
import type {
  MapperQuery, KeysInput, Segment, Field, FieldMap, ShapeOutput, Infer, Schema,
  ParseOptions, MapperIssue, MapperStringOptions, MapperNumberOptions, MapperBoolOptions,
} from "@vueboot/mapper";
import { MapperError, DEFAULT_TRUE_STRINGS, DEFAULT_FALSE_STRINGS } from "@vueboot/mapper";
```

| 类型 | 含义 |
| --- | --- |
| `MapperQuery` | 链式查询对象接口，由 `MapperQuery(source)` 返回 |
| `KeysInput` / `Segment` | `string \| string[]` 候选入参 / `string \| number` 单个路径段 |
| `Field<T>` / `FieldMap` | 字段描述符类型（仅类型导出）/ `Record<string, Field<any>>` 字段表 |
| `ShapeOutput<S>` / `Infer<S>` | 由字段表推导的输出类型 / 由 `Schema` 推导实体类型：`type Card = Infer<typeof card>` |
| `Schema<S>` / `ParseOptions` | `.define()` 的返回值 / `.parse()` 选项（当前只有 `api`） |
| `MapperIssue` / `MapperError` | 单条错误 / 聚合错误 |
| `MapperStringOptions` / `MapperNumberOptions` / `MapperBoolOptions` | 各转换器选项 |

## 原型安全与不可变性

- 路径段命中 `__proto__` / `constructor` / `prototype` 时，该路径一律判为**不可达**（返回 `undefined`，回退下一候选 / 默认值）。
- 深取值只读**自有属性**（`Object.prototype.hasOwnProperty`），不触碰原型链；只有对象与数组可作为容器下钻，且数组只接受非负整数或纯数字字符串下标。
- 声明式输出用 `Object.defineProperty` 写入字段，因此字段名本身是 `__proto__` 时作为普通自有属性保存，不会改写原型。
- 纯函数、模块级无状态：同一输入永远同一输出；不 import Vue、axios 或应用层代码，也不访问 DOM。
- `MapperQuery` 与 `Field` 都不可变，每次 `keys()` / `required()` / `optional()` / `default()` / `map()` 返回新实例，可安全缓存复用。
- `array()` / `record()` 的缺失兜底 `[]` / `{}` 是构造时给定原值，不会二次解析。

## 与业务层 `ApiMappingError` 的边界

本包**不导出** `ApiMappingError`，也不提供 `safeParse` / `parseList` 等桥接。`MapperError` 只提供结构化 `api` + `issues`；错误类型、`[api:...]` 前缀文案、中文话术、源字段标注、顶层列表守卫都属于使用方应用层。

| 能力 | `@vueboot/mapper` | 使用方应用层 |
| --- | --- | --- |
| 字段表、候选路径、类型转换、`required` / `optional` / `default` | ✅ | 配置 |
| `emptyAsInvalid` / `coerce` / `trueStrings` 等字段语义 | ✅ | 配置 |
| `MapperError.issues` 结构化错误、`api` 标识 | ✅ | 读取并映射 |
| `ApiMappingError`、接口前缀文案、中文文案、源字段标注 | ❌ | ✅ |
| 顶层列表守卫（“响应不是数组”等接口契约） | ❌ | ✅ |
| `parseEntity` / `parseList` 桥接 | ❌ | ✅ |

```ts
// 应用层桥接示例（不在本包内）
export function parseEntity(schema, source, api) {
  try {
    return schema.parse(source);
  } catch (error) {
    if (error instanceof MapperError) {
      throw new ApiMappingError(api, error.issues.map(formatIssue).join("; "));
    }
    throw error;
  }
}
```

判断口径：**「结构与类型对不对」→ 本包；「这个接口怎么报错 / 怎么展示」→ 应用层。**

