# @vueboot/mapper — 接口参考

← [VueBoot](../../../README.md) · [Mapper 使用指南（README）](../README.md) · [CHANGELOG](./CHANGELOG.md)

`@vueboot/mapper — 零依赖纯函数取值与实体映射`。本文件是**接口参考**：入口元数据、完整导出、签名、候选规则、转换规则表、执行顺序、入参兜底、错误形状与边界条件。只想快速上手看 [README](../README.md)。

按主题拆分的深入说明：

- [设计说明](./design.md)（设计取舍、约束、依赖、适用与不适用场景、职责边界）
- [链式取值](./query.md)（`MapperQuery` 候选键、数组下标、`required`、`map`、`exists`、不可变性）
- [声明式实体映射](./schema.md)（`Mapper.define` / `Schema` 字段表、修饰器、嵌套 `array` / `record`、错误聚合、原型安全）
- [类型转换与精度](./conversions.md)（字符串 / 数字 / 布尔 / 枚举 / 数组 / 对象、`coerce`、`roundMode`、`precision`、默认值归一化）

零依赖、纯函数；同一输入永远同一输出。包入口为 `@vueboot/mapper`。

## 入口与导出

入口元数据（`package.json`）：

| 字段 | 值 | 说明 |
| --- | --- | --- |
| `main` | `./dist/index.js` | 供忽略 `exports` 的旧解析器落到的确定入口 |
| `types` | `./dist/index.d.ts` | 类型声明入口 |
| `exports` | `.`（`types` / `import` / `default`）与 `./package.json` | 单一包入口，无子路径；ESM only，不产出 CJS |
| `files` | `dist`、`docs`、`README.md` | `API.md`、`CHANGELOG.md` 与专题文档统一位于 `docs/`，随 npm 产物发布 |
| `sideEffects` | `false` | 可安全 tree-shake |

值导出（运行时）：

| 导出 | 种类 | 说明 | 版本 |
| --- | --- | --- | --- |
| `Mapper` | 类 | 声明式字段构造器与 `Mapper.define()` 入口（私有构造器，不可 `new`） | 0.3.0 |
| `MapperQuery` | 函数（兼接口） | 链式取值入口；同名接口描述返回对象的方法 | 0.3.0 |
| `Schema` | 类 | `.define()` 返回的实体映射对象；`new Schema(fields)` 也可直接构造 | 0.3.0 |
| `MapperError` | 类 | `.parse()` / 链式 `required()` 抛出的聚合错误 | 0.3.0（入参归一 0.5.0 / 0.6.1；异常条目归一为 `1.0.0`） |
| `DEFAULT_TRUE_STRINGS` | 只读数组（冻结） | `bool()` 默认真字符串集合 | 0.3.0 |
| `DEFAULT_FALSE_STRINGS` | 只读数组（冻结） | `bool()` 默认假字符串集合 | 0.3.0 |

类型导出见 [类型导出](#类型导出)。构建产物 `dist/index.d.ts` 还会带出 `arrayCore` / `recordCore`（详见 [边界条件](#边界条件)），不属于公共 API。本包**无**事件、拦截器、存储或生命周期清理 API（见 [无状态与生命周期](#无状态与生命周期)）。

## 版本约定

`0.3.0` 是本包第一个公开版本；更早的版本号（初始发布 / 预发布线）在 npm 上已标记为弃用，不再作为可用版本出现。

当前版本为 `1.1.2`（随 `fixed` 组同步版本，本包无功能变更）；`1.1.1` 与 `1.1.0`（预防性兜底加固，不新增公开接口、不改函数签名、不收紧已接受入参）及 `1.0.0` 已发布。`1.0.0` 将运行时错误 message 与 `MapperError.issues[].kind` 统一为英文（`field missing` / `type mismatch`），并完成文档、测试与入参兜底加固，公开 API 签名不变；`int()` / `Mapper.int()` 原计划在 `0.9.0` 移除但**实际未移除**，`1.0.0` 仍作为废弃别名保留，后续版本再移除。

除特别标注外，本文件中的接口都自 `0.3.0` 起提供，表格的「版本」列即引入版本；
`0.4.1` 新增的链式 `required()` 与终结器 `map` 选项、`0.5.0` 的入参兜底、
`0.6.1` 的 `.default()` 归一化、`options` 数组拒绝与 `issues` 条目归一、`0.8.0` 的
`integer()` 重命名与 `float` 精度选项在对应位置单独标注。

`1.0.0` 为文档与测试整理、形状异常兜底加固与运行时文案英文化，不改变公开 API 签名与默认行为；新增的非破坏性兜底统一标注为「**`1.0.0`**」：

- `isArrayValue` 用 `try/catch` 包裹 `Array.isArray`：revoked Proxy 作为 `options` / 字段表值 / 数组或 `record` 值 / `keys` 候选 / `oneOf` 白名单 / `MapperError.issues` 时不再透出原生 `TypeError`，按非数组走文档化兜底或 `TypeError`；
- `isPlainRecord` 捕获 `Object.getPrototypeOf` 抛错，按非普通对象处理；
- `resolvePath` 捕获自有属性检查与属性读取抛错（含源对象 getter 抛错 / Proxy / revoked Proxy），按不可达处理；
- `assertFieldMap` 捕获 `Object.keys` 与字段读取抛错，统一抛文档化 `TypeError`；
- `isField` 捕获 `instanceof FieldImpl` 在 revoked Proxy / `getPrototypeOf` trap 抛错时的异常，按非字段描述符处理，由调用方抛文档化 `TypeError`；
- `MapperError` 对 `issues` 条目属性读取抛错（抛错 getter / revoked Proxy）按空串归一。

## 两套入口

| 入口                    | 形态   | 返回                          | 适用场景                            | 版本  |
| ----------------------- | ------ | ----------------------------- | ----------------------------------- | ----- |
| `MapperQuery(source)`   | 链式   | 单个值                        | 从任意结构取 token、配置、局部字段  | 0.3.0 |
| `Mapper.define(fields)` | 声明式 | `Schema`（`.parse()` 出实体） | mapper 适配层，一次定义整个实体形状 | 0.3.0 |

两者共用 `src/internal.ts`，`.keys()` 语义、数字/布尔/字符串规则、原型安全完全一致；差别只在聚合方式：链式遇到第一个匹配即返回，声明式逐字段解析并聚合全部错误。

## MapperQuery

```ts
function MapperQuery(source: unknown): MapperQuery;
```

自 `0.3.0` 起提供。

`source` 可以是任意值（对象、数组、`null`、原始值）；不可达即视为缺失，不会抛错。

### 链式方法

```ts
interface MapperQuery {
  keys(...keys: KeysInput[]): MapperQuery; // KeysInput = string | string[]
  required(): MapperQuery; // 0.4.1
  string(
    defaultVal?: string,
    options?: MapperStringOptions & MapperMapOption<string>,
  ): string; // 默认 ""
  integer(
    defaultVal?: number,
    options?: (MapperIntegerOptions & MapperMapOption<number>) | boolean,
  ): number; // 默认 0；roundMode 自 0.8.0
  /** @deprecated 自 0.8.0 起改用 integer()；原计划 0.9.0 移除，当前 0.9.0 仍保留，后续版本移除 */
  int(
    defaultVal?: number,
    options?: (MapperIntegerOptions & MapperMapOption<number>) | boolean,
  ): number; // integer 的废弃别名（0.9.0 仍保留）
  float(
    defaultVal?: number,
    options?: (MapperFloatOptions & MapperMapOption<number>) | boolean,
  ): number; // 默认 0；precision / roundMode 自 0.8.0
  number(
    defaultVal?: number,
    options?: (MapperNumberOptions & MapperMapOption<number>) | boolean,
  ): number; // float 别名，默认 0；不支持 precision / roundMode
  abs(
    defaultVal?: number,
    options?: (MapperNumberOptions & MapperMapOption<number>) | boolean,
  ): number; // 默认 0
  bool(
    defaultVal?: boolean,
    options?: MapperBoolOptions & MapperMapOption<boolean>,
  ): boolean; // 默认 false
  array<T = unknown>(defaultVal?: T[], options?: MapperMapOption<T[]>): T[]; // 默认 []
  record<T extends Record<string, unknown> = Record<string, unknown>>(
    defaultVal?: T,
    options?: MapperMapOption<T>,
  ): T; // 默认 {}
  oneOf<T extends string | number>(
    allowed: readonly T[],
    defaultVal: T,
    options?: MapperMapOption<T>,
  ): T; // 无默认值
  raw<T = unknown>(
    defaultVal?: T,
    options?: MapperMapOption<T | undefined>,
  ): T | undefined; // 默认 undefined
  exists(): boolean;
}
```

以上方法自 `0.3.0` 起提供（`integer()` 与 `int()` 的 `boolean` 简写 / `coerce` 自 `0.3.0` 起；`integer()` 更名为 `0.8.0`）；`required()` 与 `map` 选项自 `0.4.1` 起提供（见下文两节）。
`integer()` 自 `0.8.0` 起提供，`int()` 自同一版本起为废弃别名：原计划在 `0.9.0` 移除，但当前 `1.0.0` 仍保留，后续版本再移除。

所有终结方法都会按候选顺序遍历，返回第一个「可达且类型匹配」的值；全部失败时返回 `defaultVal`。

| 终结方法           | 匹配条件                                          | 说明                                                                                  | 版本  |
| ------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------- | ----- |
| `string`           | `typeof raw === "string"`                         | 默认 `trim`；`emptyAsInvalid` 时空白串视为不匹配，继续下一候选                        | 0.3.0 |
| `integer`          | 有限数字（浮点按 `roundMode` 取整）               | 默认 `trunc` 向零截断；兜底值同样取整；`roundMode` 自 0.8.0                           | 0.8.0 |
| `int`              | 同 `integer`                                      | `integer` 的废弃别名，行为自 0.8.0 起一致；原计划 0.9.0 移除，**当前 0.9.0 仍保留**，后续版本移除 | 0.3.0 / 0.8.0 |
| `float`            | `typeof raw === "number" && Number.isFinite(raw)` | 支持 `precision` / `roundMode` 精度处理（0.8.0）；省略 `precision` 时保留全部小数    | 0.3.0 / 0.8.0 |
| `number`           | 同 `float`                                        | `float` 的语义别名；**不支持** `precision` / `roundMode`，始终保留全部小数            | 0.3.0 |
| `abs`              | 同 `float`                                        | 返回 `Math.abs(值)`；`defaultVal` **原样返回**，不会再取绝对值；支持 `coerce`           | 0.3.0 |
| `bool`             | 宽松转换（见下表）                                | 只有 `null` / `undefined` 不匹配，其余值都能落到 `true` / `false`                     | 0.3.0 |
| `array`            | 异常安全的数组判断（`Array.isArray`）             | 链式只校验数组，不逐项解析（逐项解析用 `Mapper.array(item)`）；返回源数组本身，不复制 | 0.3.0（revoked Proxy 兜底：`1.0.0`） |
| `record`           | 普通对象                                          | 原型必须是 `Object.prototype` 或 `null`；返回源对象本身，不复制                       | 0.3.0（revoked Proxy 兜底：`1.0.0`） |
| `oneOf`            | `allowed.includes(raw)`                           | `defaultVal` 必须在白名单内，否则构造时 `TypeError`                                   | 0.3.0 |
| `raw`              | 非 `null` 且非 `undefined`                        | 不做类型校验，`undefined` / `null` 继续下一候选                                       | 0.3.0 |
| `exists`           | 路径可达且值非 `null` / 非 `undefined`            | 只判断可达性，**不判断类型**；任一候选成立即为 `true`                                 | 0.3.0 |

注意 `oneOf` 的 `defaultVal` 是唯一必填参数（返回类型不能为空）；其余省略时按类型取默认：`''` / `0` / `false` / `[]` / `{}`，`raw` 为 `undefined`。

### keys 候选

```ts
MapperQuery(api).keys("nickname", ["user", "displayName"]).string("匿名");
```

以下候选规则自 `0.3.0` 起适用。

- `string` 是一级**字面键**：`.keys("data.name")` 查的是名为 `"data.name"` 的键，不是嵌套路径（空字符串 `""` 也作为合法字面键接受）。
- `string[]` 是**多级路径**：`.keys(["data", "name"])` 依次下钻；数组下标写成字符串 `["notices", "0", "id"]`。
  运行时也接受非负整数路径段（如 `["notices", 0, "id"]`），但 TypeScript 签名仍为 `string[]`，需要时只能 `as` 断言（见 [边界条件](#边界条件)）。
- 候选按声明顺序尝试，第一个「可达且类型匹配」的胜出；`null` / `undefined` 视为缺失，继续下一候选。
- 多次 `.keys()` 累积（先调用的先尝试）；`.keys()` 不传参数或传入空数组候选会抛 `Error`（不是 `TypeError`）。
- 未调用 `.keys()` 时没有候选路径：普通终结方法直接返回 `defaultVal`（`map` 仍会执行）；标记 `required()` 后
  因无候选而抛 `MapperError`（声明式则用**字段名**作为唯一候选）。
- 自 `0.5.0` 起，候选不是 `string` / `string[]`（如 `null`、数字、对象），或路径段不是
  `string` / 非负整数（`number` 须为整数且 `>= 0`）时抛显式 `TypeError`；空参数 / 空数组仍抛原有 `Error`。
- 自 `1.0.0` 起，候选或候选数组为 revoked Proxy 时 `isArrayValue` 捕获原生异常，按非数组抛文档化 `TypeError`（不再抛 `Cannot perform 'IsArray' on a proxy that has been revoked`）。
- 自 `1.1.0` 起，候选数组改为**单次显式索引遍历**校验并复制路径段：不依赖可被自定义的 `Symbol.iterator`，避免「校验与返回二次遍历内容不同」的 TOCTOU；候选 / 路径数组的 `length`、索引读取抛错，或路径段为非字符串 / 非负整数时统一抛文档化 `TypeError`。`resolvePath` 同时拒绝非 `string` / `number` 段，非字符串段不再经 `ToPropertyKey` 绕过 `__proto__` / `constructor` / `prototype` 守卫。

### 链式 required

自 `0.4.1` 起提供。

```ts
MapperQuery(api).keys("id", ["data", "id"]).required().integer();
```

- 所有候选都缺失或类型不符时，**终结调用**抛 `MapperError`；`api` 为 `undefined`，恰好一条 issue。
- issue 的 `path` 是首个候选路径用点号连接（如 `id`、`list.0.id`），未声明候选时为 `<query>`；
  声明了候选时 `message` 为 `field missing (tried ...)` / `type mismatch (tried ...)`，候选列表（`a / data.a`）只出现在 `message`；
  未声明候选时 `message` 为 `field missing (no candidate keys declared)`。
- 候选无法解析时，任一候选读到非 `null` / 非 `undefined` 且非纯空白字符串的值即记为「见过值」（`sawValue`）；
  全部失败时 `sawValue` 为真归类为 `type mismatch`，否则为 `field missing`（含未声明候选）。
  空白串是否算有效值仍由终结器决定：`string()` 默认接受空白串（除非 `emptyAsInvalid`），
  该归类只在终结器解析失败时生效。
- 终结器带默认值时依然抛错：`required` 优先，默认值不能掩盖必填；`required` 抛错时跳过 `map`（也不校验 `map` 合法性）。
- `exists()` 是谓词，不受 `required` 影响；空白字符串只要路径可达且非 `null` / `undefined` 即为 `true`。
- 链式一次只取一个值，不做跨字段聚合；需要聚合全部错误时用 `Mapper.define().parse()`。

```ts
try {
  MapperQuery(payload).keys("cardId", ["data", "cardId"]).required().integer();
} catch (error) {
  if (error instanceof MapperError) {
    error.issues; // [{ path: "cardId", message: "field missing (tried cardId / data.cardId)" }]
  }
}
```

### 终结器 map 选项

自 `0.4.1` 起提供。

```ts
type MapperMapFn<T> = (value: T) => T;
type MapperMap<T> = MapperMapFn<T> | readonly MapperMapFn<T>[];

interface MapperMapOption<T> {
  map?: MapperMap<T>;
}
```

```ts
MapperQuery(api)
  .keys("n")
  .integer(0, { map: (n) => n * 2 });
MapperQuery(api)
  .keys("name")
  .string("", {
    map: [(s) => s.trim(), (s) => s.toUpperCase()],
  });
```

- 单个函数执行一次；函数数组按声明顺序依次执行；空数组原样返回（不执行转换）。
- 在终结器解析（含 `abs` / `roundMode` / `precision`）之后执行，**兜底值也执行**；
  `required` 抛错时不执行，也不校验 `map` 合法性（先抛 `MapperError`）；函数自身异常原样抛出。
- `abs` 先取绝对值再执行 `map`；兜底值不取绝对值，但仍过 `map`。
- `float` 的 `precision` 舍入在 `map` 之前执行，兜底值同样先舍入再 `map`（0.8.0）。
- 返回类型仍由终结器决定，转换函数必须保持同类型。
- 数字终结器的 `boolean` 简写（`integer(0, true)`）不携带 `map`；需要 `map` 时传对象选项。
- 自 `1.1.0` 起，`map` 数组按显式索引单次遍历并复制为新数组后再执行（校验与执行不再二次遍历原数组）；`length` / 索引读取抛错或非函数项统一抛文档化 `TypeError`。
- 自 `0.5.0` 起，`map` 不是函数 / 函数数组，或数组含非函数项时抛 `TypeError`；
  `null` / `undefined` 视为不转换，空数组原样返回。
- 自 `1.0.0` 起，`map` 为 revoked Proxy 时按非法 `map` 抛文档化 `TypeError`；`map` 数组中含 revoked Proxy 项同样抛 `TypeError`。

## Mapper 字段构造器

基础类型构造器与链式终结器签名一致：`Mapper.xxx(defaultVal?, options?)`；
`array` / `record` / `oneOf` 按各自语义定义参数，不套用该顺序。

自 `0.5.0` 起，`options` 为 `null` / 非对象按省略处理；`defaultVal` 类型不符时回退零值
（`string` → `""`、`integer` / `float` → 有限数字或 `0`、`bool` → `false`、
`array` → `[]`、`record` → `{}`），合法值与引用保持不变。`oneOf` 的 `allowed`
必须是数组且元素只能是 `string` / `number`，否则抛 `TypeError`。

自 `0.6.1` 起，`options` 传数组抛 `TypeError`（数组不是选项对象）；`options` 属性读取抛错
（Proxy / 抛错 getter）时按未传选项处理；`.default(v)` 与构造器的 `defaultVal` 使用同一套
归一化规则。

```ts
class Mapper {
  static define<S extends FieldMap>(fields: S): Schema<S>;
  static string(
    defaultVal?: string,
    options?: MapperStringOptions,
  ): Field<string>; // 默认 ""
  static integer(
    defaultVal?: number,
    options?: MapperIntegerOptions | boolean,
  ): Field<number>; // 默认 0；roundMode 自 0.8.0
  /** @deprecated 自 0.8.0 起改用 integer()；原计划 0.9.0 移除，当前 0.9.0 仍保留，后续版本移除 */
  static int(
    defaultVal?: number,
    options?: MapperIntegerOptions | boolean,
  ): Field<number>; // integer 的废弃别名（0.9.0 仍保留）
  static float(
    defaultVal?: number,
    options?: MapperFloatOptions | boolean,
  ): Field<number>; // 默认 0；precision / roundMode 自 0.8.0
  static number(
    defaultVal?: number,
    options?: MapperNumberOptions | boolean,
  ): Field<number>; // 默认 0；不支持 precision / roundMode
  static bool(
    defaultVal?: boolean,
    options?: MapperBoolOptions,
  ): Field<boolean>; // 默认 false
  static array<T>(item: Field<T>): Field<T[]>; // 默认 []
  static array(item: null): Field<unknown[]>; // null 等价于省略（0.6.1）
  static array(): Field<unknown[]>; // 默认 []
  static record<S extends FieldMap>(fields: S): Field<ShapeOutput<S>>; // 默认 {}
  static record(fields: null): Field<Record<string, unknown>>; // null 等价于省略（0.6.1）
  static record(): Field<Record<string, unknown>>; // 默认 {}
  static oneOf<T extends string | number>(
    allowed: readonly T[],
    defaultVal: T,
  ): Field<T>; // 无默认值
  static raw<T = unknown>(defaultVal?: T): Field<T | undefined>; // 默认 undefined
}
```

以上构造器自 `0.3.0` 起提供；`Mapper.integer` 与 `Mapper.float` 的精度 / 取整选项自 `0.8.0` 起提供，
`Mapper.int` 自 `0.8.0` 起为废弃别名（原计划 `0.9.0` 移除，当前 `1.0.0` 仍保留，后续版本移除）。
`Mapper.array(null)` / `Mapper.record(null)` 的类型重载自 `0.6.1` 起提供，与省略参数等价。

- `array(item)`：逐项用 `item` 解析，错误路径带下标；不传 `item`（或传 `null`）时只校验是数组。自 `1.1.0` 起改为显式索引遍历 `0..length-1`：稀疏数组空洞也执行元素字段校验（按缺失处理，`required` 报 `field missing`、默认字段取默认值），输出为稠密数组；元素读取抛错按 `type mismatch` 记录 issue 并继续聚合，`length` 读取抛错按数组不匹配处理（`required` 报 `type mismatch` / 可选字段回退默认）。
  `item` 不是本包字段描述符（含 `{}`、函数、数字、revoked Proxy、`getPrototypeOf` 抛错 Proxy 等）时在构造阶段抛 `TypeError`。
- `record(fields)`：按字段表递归解析；不传字段表（或传 `null`）时只校验是普通对象。
  `fields` 不是普通对象字段表（含数组、revoked Proxy、字段表条目不是字段描述符）时在构造阶段抛 `TypeError`。
- `oneOf` 的 `defaultVal` 不在 `allowed` 内时，构造阶段直接抛 `TypeError`。自 `1.1.0` 起 `allowed` 白名单按显式索引校验并快照为新数组（后续解析 / `.default()` 校验不再触碰原数组），白名单 `length` / 索引读取抛错或含非法项统一抛文档化 `TypeError`，不依赖 `includes` 属性查找。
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

以上修饰器自 `0.3.0` 起提供。

| 修饰器        | 行为                                                          | 版本  |
| ------------- | ------------------------------------------------------------- | ----- |
| `.keys(...)`  | 追加候选；声明后**不再**包含字段名；多次调用累积              | 0.3.0（入参校验 0.5.0） |
| `.required()` | 所有候选缺失或类型不符时记录一条 issue；不中断执行            | 0.3.0 |
| `.optional()` | 缺失时结果为 `undefined`（键存在），类型变为 `T \| undefined` | 0.3.0 |
| `.default(v)` | 缺失时用 `v`，等价于构造器的 `defaultVal`；按同一规则归一化    | 0.3.0 / 0.6.1 |
| `.map(fn)`    | 追加转换函数，按声明顺序在 core 解析后执行；输出类型变为 `U`；`fn` 非函数立即抛 `TypeError` | 0.3.0 |

- `required` / `optional` / `default` 互斥，**最后一个生效**；所有修饰器返回新实例。
- 自 `0.6.1` 起，`.default(v)` 使用构造器同款归一化：`string` / 数字 / `bool` /
  `array` / `record` 的非法值回退零值；`oneOf` 的默认值不在白名单内时抛 `TypeError`。
  各类型的默认值归一化规则见 [默认值归一化](#默认值归一化)。
  `.map()` 改变输出域后会清除归一化器，之后的 `.default(v)` 按新输出类型原样接受。
- `map` 会立即对**当时的**默认值执行一次（转换函数抛错会在此刻原样抛出），之后 `.default(v)` 传入的是当前输出域的值，不会再被 transforms 处理。
- `Field` 是**类型导出**（`import type { Field }`）；运行时用 `Mapper.xxx()` 构造。
- 声明式字段的 `required` 失败 issue 的 `path` 是字段名路径（父路径 + 字段名，如 `banner.title`），不是候选路径；
  候选列表只出现在 `message`（`field missing / type mismatch (tried ...)`）。数组元素直接解析、不按 `.keys()` 取路径，详见 [边界条件](#边界条件)。

## 类型转换规则

| 构造器             | 接受                                                                            | 拒绝 / 边界                                                 | 版本  |
| ------------------ | ------------------------------------------------------------------------------- | ----------------------------------------------------------- | ----- |
| `string`           | 字符串                                                                          | 非字符串一律不匹配；默认 `trim()`（`trim: false` 保留原文） | 0.3.0 |
| `integer`          | 有限数字（浮点按 `roundMode` 取整）                                             | `NaN` / `Infinity` / 非数字；结果超出安全整数范围时原样返回 | 0.8.0 |
| `int`              | 同 `integer`                                                                    | `integer` 的废弃别名；原计划 `0.9.0` 移除，**当前 `1.0.0` 仍保留**，后续版本移除 | 0.3.0 / 0.8.0 |
| `float`            | 有限数字                                                                        | `NaN` / `Infinity` / 非数字                                 | 0.3.0 |
| `number`           | 有限数字                                                                        | `NaN` / `Infinity` / 非数字；不支持精度选项                 | 0.3.0 |
| `bool`             | 布尔、数字（`0` / `NaN` 为 `false`，其余为 `true`）、`bigint`、字符串、包装对象；`Symbol` / 函数按 `true` | `null` / `undefined` 不匹配                                 | 0.3.0 |
| `array`            | 数组（异常安全判断）                                                            | 类数组、字符串、普通对象、revoked Proxy                     | 0.3.0（revoked Proxy：`1.0.0`） |
| `record`           | 原型为 `Object.prototype` 或 `null` 的对象                                      | 数组、`Date`、`Map`、`Set`、class 实例、revoked Proxy       | 0.3.0（revoked Proxy / getPrototypeOf 抛错：`1.0.0`） |
| `oneOf`            | 命中 `allowed` 的字符串 / 数字                                                  | 其它值；构造时校验默认值                                    | 0.3.0 |
| `raw`              | 任意非 `null` / 非 `undefined` 值                                               | `null` / `undefined`（视为缺失，回退下一候选）              | 0.3.0 |

`string` 选项：`trim?: boolean`（默认 `true`）、`emptyAsInvalid?: boolean`（默认 `false`；为 `true` 时 `""` 与纯空白串视为无效，继续下一候选 / 默认值）。`emptyAsInvalid` 判定始终用 `raw.trim() === ""`，与 `trim` 是否开启无关。

### 默认值归一化

构造器的 `defaultVal` 与 `Field.default(v)` 共用同一套归一化器；链式终结器省略参数时使用零值，并对传入的 `defaultVal` 应用同一套数字 / 布尔 / 字符串 / 数组 / 对象兜底（`oneOf` 与 `raw` 除外）：

| 类型     | 归一化规则                                                                                   | 版本 |
| -------- | -------------------------------------------------------------------------------------------- | ---- |
| `string` | 只接受字符串，其余回退 `""`；**不做** `trim`，也不套用 `emptyAsInvalid`（默认值 `" a "` 原样保留） | 0.5.0 |
| `integer` | 非有限数字（`NaN` / `Infinity` / 非数字）回退 `0`；合法数字按 `roundMode` 取整（默认值同样取整） | 0.5.0 / 0.8.0 |
| `float`  | 非有限数字回退 `0`；指定 `precision` 时按 `roundMode` 舍入（默认值同样舍入）                 | 0.5.0 / 0.8.0 |
| `number` | 非有限数字回退 `0`；不做精度舍入                                                             | 0.5.0 |
| `bool`   | 只接受布尔（`true` / `false`），其余（含 `1`、`"true"`）回退 `false`                          | 0.5.0 |
| `array`  | 非数组回退 `[]`；合法数组**保留原引用**（不复制）                                             | 0.5.0 |
| `record` | 非普通对象回退 `{}`；合法普通对象**保留原引用**（不复制）                                     | 0.5.0 |
| `oneOf`  | 默认值必须位于 `allowed` 白名单内，否则抛 `TypeError`；`.default(v)` 同样校验                | 0.3.0 / 0.6.1 |
| `raw`    | 不归一化，原样接受 `defaultVal`；省略时为 `undefined`；显式传 `null` 会原样返回（已知限制）   | 0.3.0 |

- 缺失时返回的 `[]` / `{}` 兜底值不会按元素字段 / 字段表二次解析，且多次解析缺失返回同一兜底引用（构造时给定原值）。自 `1.1.0` 起文档补充：数组元素缺失（如 `Mapper.array(Mapper.record())` 解析 `[null, null]`）同样共享元素字段的同一默认引用，且跨多次 `parse()` 共享；SSR / 多请求复用同一 Schema 实例时需在消费前拷贝或改为 `optional()`。
- `.map(fn)` 会立即对当时的默认值执行一次 `fn` 并**清除归一化器**；之后 `.default(v)` 原样接受当前输出域的值，不再做基础类型归一化。
- 显式 `null` / `undefined` 选项或非对象选项按默认选项处理；`Mapper.number()` / 链式 `.number()` / `.integer()` / `.abs()` 不识别 `precision` / `roundMode`，传入会被忽略（只有 `Mapper.float()` / 链式 `.float()` 校验这两个选项）。

### 数字字符串：`coerce`

`coerce` 选项自 `0.3.0` 起提供。

严格模式只接受 JS 数字。显式开启 `coerce` 后**额外**接受字符串形式的 JSON 数字字面量：

`MapperQuery(api).keys("count").integer(0, { coerce: true })` 把 `"18"` 转成 `18`；`Mapper.integer(0, true)` 是 boolean 简写，等价。

- 只认 JSON 数字文法：`"18"`、`"-3.14"`、`"1e3"`、`" 42 "`（先 `trim`）均可；拒绝 `0x10` / `0b101` / `1_000` / `+1` / `.5` / `5.` / `Infinity` / `NaN` / 空串，以及数值溢出为非有限数的写法（如 `"1e309"`）。
- `coerce` 只负责把字符串还原为数字；取整规则由 `roundMode` 决定：`"3.14"` 在 `integer(0, true)` 下按默认 `trunc` 得 `3`。
- `coerce` 运行时按真值判断（`{ coerce: 1 }` 等真值也视为开启），`false` / `0` / 缺省为严格模式；`abs` 同样支持 `coerce`，但不支持 `precision` / `roundMode`。

### 整数取整：`roundMode`

自 `0.8.0` 起提供，作用于链式 `.integer()` 与声明式 `Mapper.integer()`。
`int()` / `Mapper.int()` 作为**废弃别名**保留相同行为：原计划在 `0.9.0` 移除，但当前 `1.0.0` 仍保留，后续版本再移除。

```ts
interface MapperIntegerOptions extends MapperNumberOptions {
  roundMode?: RoundMode;
}
```

| 选项        | 默认值    | 语义                                                                   | 版本  |
| ----------- | --------- | ---------------------------------------------------------------------- | ----- |
| `roundMode` | `"trunc"` | 取整策略：`trunc` 向零 / `floor` 向下 / `ceil` 向上 / `round` 四舍五入 | 0.8.0 |

```ts
MapperQuery(api).keys("age").integer(0, { coerce: true, roundMode: "round" });
Mapper.integer(0, { roundMode: "floor" });
```

- 接受任意有限数字（不再只接受整数）；浮点数按 `roundMode` 取整，默认 `trunc`。
- `roundMode` 同时作用于解析出的值和 `defaultVal`；`map` 在取整之后执行。
- 开启 `coerce` 后，字符串小数先还原为数字再取整：`"1.9"` → `1`（`trunc`）。
- `NaN` / `Infinity` / 非数字仍不匹配，回退下一候选或兜底值。
- 不做安全整数范围钳制：取整结果超出安全整数范围时原样返回。
- 舍入到 `-0`（如 `trunc(-0.4)`）时归一为 `0`。
- 未知 `roundMode`（含显式 `null`；只有 `undefined` 回退默认值）在终结调用 / 构造字段时立即抛 `TypeError`；布尔简写（`integer(0, true)`）
  只开启 `coerce`，不携带取整策略。

### 浮点精度：`precision` / `roundMode`

自 `0.8.0` 起提供，仅作用于链式 `.float()` 与声明式 `Mapper.float()`；
`.number()` / `Mapper.number()` 不支持这两个选项，始终保留全部小数；
`.abs()` 只取绝对值，不做精度处理；
`.integer()` 只支持 `roundMode`，不支持 `precision`（见上一节）。

```ts
type RoundMode = "trunc" | "floor" | "ceil" | "round";

interface MapperFloatOptions extends MapperNumberOptions {
  precision?: number;
  roundMode?: RoundMode;
}
```

| 选项        | 默认值    | 语义                                                                   | 版本  |
| ----------- | --------- | ---------------------------------------------------------------------- | ----- |
| `precision` | 省略      | 保留的小数位数，必须是 `0..100` 的整数；省略时不做任何舍入             | 0.8.0 |
| `roundMode` | `"round"` | 取整策略：`trunc` 向零 / `floor` 向下 / `ceil` 向上 / `round` 四舍五入 | 0.8.0 |

```ts
MapperQuery(api).keys("price").float(0, { coerce: true, precision: 2 });
Mapper.float(0, { precision: 1, roundMode: "ceil" });
```

- `roundMode` 只在指定 `precision` 时生效；只传 `roundMode` 不会改变结果。
- `"round"` 遵循 `Math.round` 语义，`.5` 向正无穷（`-1.25` 保留 1 位 → `-1.2`）。
- 舍入同时作用于解析出的值和 `defaultVal`；`map` 在舍入之后执行。
- 算法与 `@vueboot/helper` 的数字函数一致：安全整数原样返回（避免 `value * 10^precision`
  超过 `2^53` 丢低位）；其余结果超出安全整数范围时按方向钳制为
  `Number.MAX_SAFE_INTEGER` / `Number.MIN_SAFE_INTEGER`；`-0` 归一为 `0`。
- 受 IEEE-754 浮点表示影响，`1.005` 这类值可能舍入到 `1`。
- 非法 `precision` 在终结调用 / 构造字段时**立即抛错**：非数字（含 `null`、字符串）抛 `TypeError`，
  非 `0..100` 整数（含 `NaN` / `Infinity` / 小数 / 负数）抛 `RangeError`；未知 `roundMode`（含显式 `null`）抛 `TypeError`。
- 布尔简写（`float(0, true)`）只开启 `coerce`，不携带精度选项。

### 布尔宽松转换

- 布尔直接返回；数字 `0` / `NaN` → `false`，其余数字（含 `Infinity`） → `true`；`bigint` 的 `0n` → `false`，其余 → `true`。
- 字符串先 `trim()` 再转小写，**先判假集合**（`falseStrings`），再判真集合（`trueStrings`）；两者都没命中的**非空**字符串按 `true`，空字符串（含纯空白）按 `false`。
- 默认真集合 `DEFAULT_TRUE_STRINGS`：`true` / `1` / `t` / `on` / `yes` / `y`；默认假集合 `DEFAULT_FALSE_STRINGS`：`false` / `0` / `f` / `off` / `no` / `n`。
- `trueStrings` / `falseStrings` 传入时**整体覆盖**默认集合（不是追加；空数组也是合法覆盖）；集合元素**不做** `trim` / 小写归一化，调用方应自行传小写值。
- 集合属性不是数组（含 `null` / 字符串 / revoked Proxy）时回退默认集合；`trueStrings` 与 `falseStrings` 同时命中时以假集合为准（先判假）。自 `1.1.0` 起集合数组按显式索引复制快照，不依赖可被覆盖的 `includes` / 自定义 iterator；`length` 读取抛错回退默认集合，单个索引读取抛错跳过该条目，不再透出原生异常。
- 对象走 `valueOf()` 取原始值递归；`valueOf()` 抛错或取不到原始值（返回对象 / `null` / `undefined`）时按 `true`；`Symbol` 与函数按 `true`。

`trueStrings` / `falseStrings` 选项自 `0.3.0` 起提供。

```ts
Mapper.bool(false, { trueStrings: ["ok"], falseStrings: ["ko"] });
MapperQuery(api)
  .keys("vip")
  .bool(false, { falseStrings: ["关闭"] });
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

以上接口自 `0.3.0` 起提供。

```ts
const card = Mapper.define({
  cardId: Mapper.integer().required(),
  title: Mapper.string(),
  notices: Mapper.array(Mapper.record({ id: Mapper.string().required() })),
});
const entity = card.parse(raw, { api: "card/list" });
```

- `source` 不是普通对象时（`null` / 原始值 / 数组 / `Date` / class 实例 / revoked Proxy / `getPrototypeOf` trap 抛错的 Proxy），只产生一条 issue：`path = "<root>"`、`message = "not a plain object"`，并返回 `{}`；即使字段表为空也抛 `MapperError`。
- 解析**单次遍历**，`required` 字段失败只记录 issue 不中断，最后一次性抛出。
- 字段表 `required` 失败文案：`field missing (tried a / b)` 或 `type mismatch (tried ...)`；
  数组元素由 `parseDirect` 直接解析，文案只有 `field missing` / `type mismatch`（无候选列表）。
- `optional` 缺失的结果键**存在**，值为 `undefined`。
- 输出对象用 `Object.defineProperty` 写入字段，字段名是 `__proto__` 时仍作为普通自有属性保存。
- 字段表按 `Object.keys()` 遍历：Symbol 键字段被忽略；`Schema` 持有构造时的 `fields` 引用**不复制**，构造后修改原字段表会绕开构造期校验（请勿在定义后改写）。自 `1.1.0` 起解析期会再次校验：`Object.keys(fields)` 抛错记录 `{ path: parentPath || "<root>", message: "invalid field map" }`；字段读取抛错或非字段描述符记录 `{ path: 字段路径, message: "invalid field descriptor" }`；循环 schema 记录 `circular schema reference`，嵌套深度超过 128 层记录 `schema nesting too deep`（均转为 `MapperError` 而不是原生异常 / 栈溢出）。
- 自 `0.5.0` 起：`Mapper.define(fields)` / `new Schema(fields)` 要求字段表是普通对象且每项
  是字段描述符（由本包字段构造器创建），`Mapper.array(item)` / `Mapper.record(fields)` 的非法元素字段 / 字段表在
  构造阶段抛 `TypeError`（`null` / `undefined` 按未传处理）；`parse(source, null)` 按空选项
  处理，`api` 非字符串忽略。
- 自 `0.6.1` 起：`parse(source, options)` 的 `options` 为数组抛 `TypeError`；`options` 为 Proxy / 抛错 getter 时整份选项按空选项处理。
- 自 `1.0.0` 起：字段表对象为 revoked Proxy、`getPrototypeOf` trap 抛错，或 `Object.keys` / 字段属性读取抛错时，`Mapper.define` / `new Schema` / `Mapper.record` 统一抛文档化 `TypeError`（字段读取抛错；字段值为 revoked Proxy / `getPrototypeOf` trap 抛错 Proxy 时同样按非字段描述符抛 `TypeError`）。
- `api` 为空字符串 `""` 时：`error.api` 保留为 `""`，但错误 message **不加** `[api:...]` 前缀（仅非空字符串加前缀）。
- 嵌套 `record(fields)` 在源值不是普通对象时不进入递归，而是按当前字段的 `required` / `optional` / `default` 处理；`parseShape` 的顶层 `<root>` 错误只在最外层 `Schema.parse` 出现。
- 数组元素字段的 `.keys()` 不生效：数组元素由 `parseDirect` 直接解析元素值，不经过 `resolvePath`；元素字段的 `.required()` / `.optional()` / `.default()` / `.map()` 仍然生效。

## 执行顺序

### 声明式 `Schema.parse(source, options?)`

```text
1. optionObject(options)：数组抛 TypeError；null / 非对象 / Proxy / 抛错 getter / revoked Proxy 按空选项
2. parseShape(fields, source, "")：
   - source 不是普通对象 → 记录一条 issue { path: "<root>", message: "not a plain object" }，返回 {}
   - 按 Object.keys(fields) 顺序逐字段 resolveField：
       候选路径 = config.paths 为空 ? [[字段名]] : config.paths
       对每个候选依次 resolvePath(source, path)（只读自有属性；危险 key / 数组非下标 / 抛错按不可达）
       raw 为 null / undefined → 下一候选
       core.parse(raw, ctx) 返回 INVALID → 下一候选
       命中 → 按声明顺序执行 config.transforms，立即返回
       全部失败 → required 记录 issue；optional 返回 undefined；default 返回 config.defaultVal
     用 Object.defineProperty 写入输出对象（含 "__proto__" 字段名）
3. issues 非空 → 抛 MapperError(api, issues)；否则返回输出对象
```

- 数组元素由 `parseDirect(field, entry, ctx)` 直接解析，不经过 `resolvePath`，路径为 `${ctx.path}[${index}]`：
  `core.parse` 命中后执行 transforms；缺失时 `required` 记录 `field missing` / `type mismatch`（无候选列表），`optional` 返回 `undefined`，`default` 返回默认值。
- 嵌套 `record(fields)` 命中普通对象后递归调用 `parseShape(fields, raw, ctx.path, ctx.issues)`。

### 链式 `MapperQuery`

```text
MapperQuery(source) → 空 paths；.keys(...) 校验并追加候选（不可变）；.required() 标记必填（不可变）
终结器（string / integer / float / number / abs / bool / array / record / oneOf / raw）：
  1. optionObject(options)：数组抛 TypeError；null / 非对象 / Proxy / 抛错 getter / revoked Proxy 按空选项
  2. 立即校验：roundMode / precision / oneOf 白名单（map 合法性在 applyMap 时校验）
  3. resolve(parse, defaultVal, map)：
       依次对 paths 中每个路径 resolvePath(source, path)（与声明式同一套规则）
       命中非空且非纯空白字符串时 sawValue = true
       parse(raw) 命中 → 立即按顺序 applyMap(result, map) 返回
       全部失败 → isRequired ? 抛单条 MapperError : applyMap(defaultVal, map)
.exists()：任一候选 resolvePath 结果非 null / 非 undefined 即 true（不受 required 影响）
```

### `Field.map(fn)` 与默认值

```text
构造器：createField(core, normalizedDefault, normalizeDefault?)
.default(v)：先过 normalizeDefault（若有）再设为 default 值；模式改为 default
.map(fn)：校验 fn 为函数（否则 TypeError）→ 立即执行 fn(当前 defaultVal) 作为新默认值
          → 追加到 transforms 末尾 → 清除 normalizeDefault（输出域已改变）
解析命中：core.parse → 按声明顺序执行 transforms → 返回
解析缺失：required 记录 issue；optional 返回 undefined；default 直接返回 config.defaultVal（不再执行 transforms）
```

### 错误聚合顺序

- 声明式 `issues` 按 `Object.keys(fields)` 顺序遍历字段产生（JavaScript 对象中整数键按数值升序排在最前，其余键保持插入顺序）；同一数组字段内按元素下标升序追加。
- 链式一次只产生一条 issue（`required` 失败），不存在跨字段聚合。
- `MapperError` 的 `issues` 是归一化后的新数组副本，按传入顺序保留。

## 无状态与生命周期

本包是**纯函数、无状态**库：

- **无事件**：不派发任何事件，也没有事件名 / 订阅 / 取消订阅 API。
- **无拦截器**：没有请求 / 响应或解析钩子；唯一的转换能力是字段 `.map(fn)` 与终结器 `options.map`。
- **无存储**：不读写 `localStorage` / `sessionStorage` 或任何持久化；不访问 DOM / `window`。
- **无生命周期清理**：没有 `dispose` / `destroy` / `reset`，无模块级单例或活跃实例指针，无定时器 / 订阅需要清理。
- `Mapper.define()` 返回的 `Schema` 与 `MapperQuery()` 返回的查询对象均为不可变值对象；可安全缓存、跨请求复用。

## 错误

`new MapperError(api, issues)` 只做**结构归一**，不改变错误语义：

- 自 `0.5.0` 起：`issues` 非数组（含 `null` / 原始值）按 `[]`、`api` 非字符串（含 `null` / 数字）按 `undefined`；条目含 `null` 时也能安全格式化。
- 自 `0.6.1` 起：`issues` 中的每个条目都归一化为 `{ path: string, message: string }`，非对象条目或非字符串字段变为空串；`api` 为空字符串 `""` 时保留空串但不加 `[api:...]` 前缀。
- 自 `1.0.0` 起：`issues` 自身为 revoked Proxy 时按 `[]` 处理；条目属性读取抛错（抛错 getter / Proxy / revoked Proxy）时按空串归一，不再透出原生异常；`issues` 是归一化后的新数组副本。
- **不做业务错误映射或敏感信息脱敏**：本包不提供 `ApiMappingError`、错误码、HTTP 状态或日志；`MapperError` 的 `message` 由 `[api:...]` + `path` + `message` 拼接，不做字段脱敏。本包自动产生的 `issues` 只含字段路径与固定英文原因，不包含原始字段值；调用方自行构造 `MapperError` 时，传入 `api` / `issues` 的内容会原样进入 `message`，敏感信息需由调用方自行处理。

```ts
class MapperError extends Error {
  readonly api: string | undefined;
  readonly issues: readonly MapperIssue[];
}
interface MapperIssue {
  path: string; // 如 notices[0].id
  message: string;
}
```

以上接口自 `0.3.0` 起提供。

```ts
try {
  card.parse(raw, { api: "card/list" });
} catch (error) {
  if (error instanceof MapperError) {
    error.api; // "card/list"
    error.issues; // [{ path: "notices[0].id", message: "field missing (tried notice_id / noticeId)" }]
  }
}
```

- `message` 形如 `[api:card/list] notices[0].id: field missing (tried notice_id / noticeId); ...`；`path` 用点号连接字段，数组元素带下标：`notices[0].id`；空 `issues` 时 `message` 为空串（若 `api` 非空则为 `[api:...] `）。
- `issues` 顺序即 `Object.keys(fields)` 遍历顺序（整数键按数值升序，其余按声明顺序；数组元素按下标顺序）；空对象字段表不会抛错，但源不是普通对象时仍会抛 `<root>` 错误。
- issue 文案形状汇总：
  - 字段表 `required`：`field missing (tried a / b)` / `type mismatch (tried a / b)`；
  - 数组元素 `required`：`field missing` / `type mismatch`（无候选列表）；
  - 顶层非普通对象：`path: "<root>"`、`message: "not a plain object"`；
  - 链式 `required`：`path` 为首个候选路径（数字下标用点号连接，如 `list.0.id`）或 `<query>`，`message` 为 `field missing (tried ...)` / `type mismatch (tried ...)`，未声明候选时为 `field missing (no candidate keys declared)`。
- `MapperError` 的构造函数运行时接受脏入参，但 TypeScript 签名仍为 `constructor(api: string | undefined, issues: readonly MapperIssue[])`，未做放宽（见 [边界条件](#边界条件)）。

## 类型导出

```ts
import {
  Mapper,
  MapperError,
  MapperQuery,
  Schema,
  DEFAULT_TRUE_STRINGS,
  DEFAULT_FALSE_STRINGS,
} from "@vueboot/mapper";
import type {
  KeysInput,
  Segment,
  Field,
  FieldMap,
  ShapeOutput,
  Infer,
  ParseOptions,
  MapperIssue,
  MapperStringOptions,
  MapperNumberOptions,
  MapperIntegerOptions,
  MapperFloatOptions,
  RoundMode,
  MapperBoolOptions,
  MapperMapFn,
  MapperMap,
  MapperMapOption,
} from "@vueboot/mapper";
```

除表格中单独标注的版本外，上述类型与常量均自 `0.3.0` 起导出；`MapperMap*` 自 `0.4.1` 起导出。`Mapper`、`MapperQuery`（函数与同名接口）、`Schema`、`MapperError`、`DEFAULT_TRUE_STRINGS`、`DEFAULT_FALSE_STRINGS` 是值导出（其中 `Mapper` / `Schema` / `MapperError` 的类类型可直接作类型使用，`MapperQuery` 的接口类型与函数同名）；值导出列表见 [入口与导出](#入口与导出)。

| 类型                                                                | 含义                                                                                | 版本  |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----- |
| `MapperQuery`                                                       | 链式查询对象接口，由 `MapperQuery(source)` 返回                                     | 0.3.0 |
| `KeysInput` / `Segment`                                             | `string \| string[]` 候选入参 / `string \| number` 单个路径段                       | 0.3.0 |
| `Field<T>` / `FieldMap`                                             | 字段描述符类型（仅类型导出）/ `Record<string, Field<any>>` 字段表                   | 0.3.0 |
| `ShapeOutput<S>` / `Infer<S>`                                       | 由字段表推导的输出类型 / 由 `Schema` 推导实体类型：`type Card = Infer<typeof card>` | 0.3.0 |
| `Schema<S>` / `ParseOptions`                                        | `.define()` 的返回值 / `.parse()` 选项（当前只有 `api`）                            | 0.3.0 |
| `MapperIssue` / `MapperError`                                       | 单条错误 / 聚合错误                                                                 | 0.3.0 |
| `MapperStringOptions` / `MapperNumberOptions` / `MapperBoolOptions` | 各转换器选项                                                                        | 0.3.0 |
| `MapperIntegerOptions` / `MapperFloatOptions` / `RoundMode`         | `integer` 的取整选项 / `float` 的精度选项（均继承 `MapperNumberOptions`）/ 取整策略 | 0.8.0 |
| `MapperMapFn` / `MapperMap` / `MapperMapOption`                     | 单个转换函数 / 函数或函数数组 / 终结器 `map` 选项                                   | 0.4.1 |

> 构建产物 `dist/index.d.ts` 里还能看到 `arrayCore` / `recordCore`：它们属于 `schema.ts` 的内部实现，被 `export *` 带出，不是公共 API，不要在业务代码中 import 或依赖其签名。`FieldCore` / `FieldConfig` / `FieldImpl` / `ParseContext` / `INVALID` 等内部符号不会出现在入口导出中。

## 入参校验与错误契约

公开入口在**装配期**（构造字段 / Schema / 调用终结器时）或**调用期**（`parse()` / `resolvePath()`）校验输入；非法输入按下列契约抛错或回退，不延迟到解析时才因原生异常崩溃：

| 入口 / 场景 | 非法输入 | 行为 | 版本 |
| --- | --- | --- | --- |
| `.keys()` / `Field.keys()` | 无参数 | `Error`（`keys() requires at least one candidate key or path`） | 0.3.0 |
| `.keys()` / `Field.keys()` | 空数组候选 `[]` | `Error`（`keys() does not accept empty array candidates`），不是 `TypeError` | 0.3.0 |
| `.keys()` / `Field.keys()` | 候选非 `string` / `string[]`（`null`、数字、对象、函数、revoked Proxy 等） | `TypeError` | 0.5.0（revoked Proxy：`1.0.0`） |
| `.keys()` / `Field.keys()` | 路径段非 `string` / 非负整数（`-1`、`1.5`、`NaN`、`Infinity`、布尔、对象、`null`） | `TypeError` | 0.5.0 |
| `options`（终结器 / 构造器 / `parse()`） | 数组 | `TypeError` | 0.6.1 |
| `options` | `null` / `undefined` / 原始值 / 函数 | 按省略（默认选项）处理 | 0.5.0 |
| `options` | Proxy / 抛错 getter / revoked Proxy | 读取失败时整份选项按省略处理，不再触碰原对象 | 抛错 getter / Proxy：0.6.1；revoked Proxy：`1.0.0` |
| 终结器 `map` / `Field.map(fn)` | 非函数、函数数组含非函数项、revoked Proxy | `TypeError`（`Field.map` 立即抛；终结器在应用 `map` 时抛） | 0.5.0（revoked Proxy：`1.0.0`） |
| 终结器 `map` | `null` / `undefined` / 空数组 | 视为不转换（`Field.map` 仍要求函数） | 0.5.0 |
| 数字选项 `coerce` | 非布尔真值 | 按真值判断（`1` 等视为开启） | 0.3.0（宽松语义既有） |
| 数字选项 `roundMode` | 非 `trunc` / `floor` / `ceil` / `round`（含 `null`） | `TypeError`（`undefined` 用默认值） | 0.8.0 |
| 浮点选项 `precision` | 非数字（含 `null`） | `TypeError` | 0.8.0 |
| 浮点选项 `precision` | 非 `0..100` 整数（含 `NaN`、`Infinity`、小数、负数） | `RangeError` | 0.8.0 |
| `oneOf` 的 `allowed` | 非数组（含字符串、`null`、revoked Proxy） | `TypeError` | 0.5.0（revoked Proxy：`1.0.0`） |
| `oneOf` 的 `allowed` | 数组含字符串 / 数字以外的项 | `TypeError` | 0.5.0 |
| `oneOf` 的 `defaultVal` | 不在 `allowed` 白名单内（含空白名单） | `TypeError`（构造 / 终结调用 / `.default()` 时） | 0.3.0（`.default()` 统一：0.6.1） |
| `Mapper.define(fields)` / `new Schema(fields)` / `Mapper.record(fields)` | 不是普通对象（数组、`null`、revoked Proxy、`getPrototypeOf` 抛错） | `TypeError` | 0.5.0（revoked Proxy / 形状抛错：`1.0.0`） |
| 字段表 / `record(fields)` 校验 | `Object.keys` 抛错、字段属性读取抛错（getter / Proxy）、条目不是本包字段描述符（含 revoked Proxy / `getPrototypeOf` 抛错 Proxy） | `TypeError` | 0.5.0（读取与 `isField` 异常安全：`1.0.0`） |
| `Mapper.array(item)` | `item` 既非省略 / `null`，也不是本包字段描述符（含 revoked Proxy / `getPrototypeOf` 抛错 Proxy） | `TypeError` | 0.5.0（`isField` 异常安全：`1.0.0`） |
| `Mapper.array(null)` / `Mapper.record(null)` | `null` | 等价于省略（只校验容器类型） | 0.6.1 |
| `MapperError(api, issues)` | `api` 非字符串；`issues` 非数组 / 含非法条目 / 条目读取抛错 / revoked Proxy | 结构归一（见 [错误](#错误)） | 0.5.0 / 0.6.1 / `1.0.0` |
| `Schema.parse` 的 `source` | 非普通对象（含 revoked Proxy / 数组 / `Date`） | 抛 `MapperError`，单条 issue `{ path: "<root>", message: "not a plain object" }` | 0.3.0（revoked Proxy 归入非普通对象：`1.0.0`） |
| `source` 路径取值 | 危险 key / 数组非下标 / 自有属性检查或属性读取抛错（getter / Proxy / revoked Proxy） | 按不可达（`undefined`），继续下一候选 / 兜底 | 0.3.0（读取抛错兜底：`1.0.0`） |
| 必填缺失 / 类型不符 | 声明式字段失败 / 链式 `required()` 失败 | 抛 `MapperError`（声明式聚合全部；链式单条） | 0.3.0（链式 `required`：0.4.1） |
| `defaultVal` / 默认值 | 类型不符 / 非有限数字 / 非数组 / 非普通对象 | 按 [默认值归一化](#默认值归一化) 回退零值；`oneOf` 抛 `TypeError` | 0.5.0 |
| 类型签名边界 | 运行时接受 `null` options、非负整数路径段、`MapperError` 脏入参 | TypeScript 签名未放宽，需要时 `as` 断言或省略参数 | 0.6.1 记录，留待后续 minor |

## 边界条件

以下行为在 `0.6.1` 中明确，并在 `1.0.0` 中补充说明；需要调整签名或公共契约，留待后续 minor 版本处理。

- **`raw(defaultVal)` 的 `null`**：`defaultVal` 显式传 `null` 时，字段缺失会原样返回 `null`；
  契约中的「`null` 视为缺失」只作用于数据源取值，不改变兜底值。要表达“无默认值”请省略参数。
- **`Field.map` 立即对默认值求值**：`.map(fn)` 追加转换时，会立即对**当时的**默认值执行一次，
  因此转换函数不应有副作用（转换函数抛错会在 `.map()` 调用时原样抛出）；`.default(v)` 之后传入的是当前输出域的值，不再过 transforms。
- **`arrayCore` / `recordCore` 出现在类型产物中**：它们是 `schema.ts` 的内部实现，被 `export *`
  带出，不属于公共 API；不要从业务代码 import 或依赖其签名。
- **`options` 必须是对象**：`null` / 原始值 / 函数按省略处理；数组不是选项对象，自 `0.6.1` 起抛 `TypeError`。选项对象按可枚举属性浅拷贝到无原型副本，跳过 `__proto__` / `constructor` / `prototype` 自有键，保留继承的可枚举选项；`optionObject` 读取失败（Proxy / 抛错 getter / revoked Proxy）时整份选项按未提供处理。
- **Symbol 键字段**：字段表按 `Object.keys()` 遍历，Symbol 键不属于 JSON 结构，解析时被忽略。
- **`Schema` 持有字段表引用**：`Mapper.define(fields)` / `new Schema(fields)` / `Mapper.record(fields)` 不复制字段表；构造后修改原字段表会绕开构造期校验并影响后续解析，请把字段表视为只读定义。
- **数组元素字段的 `.keys()` 被忽略**：数组元素由 `parseDirect` 直接解析元素值，不按元素字段的候选路径取值；元素的 `required` / `optional` / `default` / `map` 仍生效，错误路径带 `[index]`。
- **`oneOf().optional().default(undefined)`**：类型层允许（`T | undefined`），但 `oneOf` 的
  归一化器仍要求默认值在白名单内，运行时会抛 `TypeError`。`oneOf` 字段不要用 `undefined`
  作为 `optional()` 之后的默认值。（`.map()` 清除归一化器后 `.default()` 不再校验白名单。）
- **空字符串键 / 路径段**：`.keys("")` 与 `["", "x"]` 中的空字符串作为合法字面键 / 路径段接受；只有无参数或空数组候选抛 `Error`。
- **空字符串 `api`**：`parse(source, { api: "" })` 的 `error.api` 为 `""`，但 `message` 不加 `[api:...]` 前缀；`api` 非字符串按 `undefined` 处理。
- **数字下标链式 issue path**：链式 `required` 的 `path` 用 `path.join(".")`，数字下标表示为 `list.0.id`；声明式路径是 `list[0].id`。
- **布尔空串与集合元素**：空字符串（含纯空白）在布尔宽松转换中按 `false`；自定义 `trueStrings` / `falseStrings` 的元素不做 `trim` / 小写归一化，应按小写传入；集合属性不是数组时回退默认集合。
- **字符串默认值不归一化**：`Mapper.string(" a ")` / `.default(" A ")` 保留原样，不做 `trim`、不套 `emptyAsInvalid`；布尔字符串也不会被转换。
- **类型签名当前边界**：运行时支持 `null` options、非负整数路径段、`MapperError` 脏入参，但 TypeScript 签名仍为对象 options / `string | string[]` / `api: string | undefined`；需要时省略参数或 `as` 断言，留待后续 minor 统一放宽。
- **字段描述符异常安全**：字段表对象本身、`Object.keys` / 字段属性读取抛错，以及字段值位置（`Mapper.array(item)` 的 `item`、`Mapper.define` / `new Schema` / `Mapper.record` 的字段值）为 revoked Proxy 或 `getPrototypeOf` trap 抛错的 Proxy 时，自 `1.0.0` 起均按非法字段表 / 非字段描述符抛文档化 `TypeError`，不再透出原生异常。
- **无事件 / 拦截器 / 存储 / 生命周期**：本包不适用上述概念，无全局状态、无单例、无清理要求，详见 [无状态与生命周期](#无状态与生命周期)。

## 原型安全与不可变性

- 路径段命中 `__proto__` / `constructor` / `prototype` 时，该路径一律判为**不可达**（返回 `undefined`，回退下一候选 / 默认值）。
- 深取值只读**自有属性**（`Object.prototype.hasOwnProperty`），不触碰原型链；只有对象与数组可作为容器下钻（函数与原始值不参与下钻），且数组只接受非负整数或纯数字字符串下标（无前导零，`"length"` 等非数字键不可达）。
- 自 `1.0.0` 起，自有属性检查与属性读取抛错（源 getter / Proxy / revoked Proxy）按不可达返回 `undefined`，不会向调用方透出原生异常。
- 声明式输出用 `Object.defineProperty` 写入字段，因此字段名本身是 `__proto__` 时作为普通自有属性保存，不会改写原型；相应地，源数据里的 `__proto__` 路径不可读，该字段按缺失处理。
- 纯函数、模块级无状态：同一输入永远同一输出；不 import Vue、axios 或应用层代码，也不访问 DOM / 存储。
- `MapperQuery` 与 `Field` 都不可变：链式每次 `keys()` / `required()` 返回新实例，
  声明式每次 `keys()` / `required()` / `optional()` / `default()` / `map()` 返回新实例，可安全缓存复用。
- `array()` / `record()` 的缺失兜底 `[]` / `{}` 是构造时给定原值，不会二次解析，多次缺失返回同一引用。
- 链式 `array()` 返回源数组本身、`record()` 返回源对象本身，声明式 `Mapper.array()` / `Mapper.record()` 在不传元素字段 / 字段表时同样直接返回原值：都是引用而不是副本，修改返回值会影响源数据，需要隔离时由使用方自行拷贝。

## 与业务层 `ApiMappingError` 的边界

本包**不导出** `ApiMappingError`，也不提供 `safeParse` / `parseList` 等桥接。`MapperError` 只提供结构化 `api` + `issues` 与内置固定英文失败原因（`field missing` / `type mismatch` / `not a plain object`，用于结构排错，不可定制）；业务错误类型、业务码、业务文案与国际化、源字段标注、顶层列表守卫都属于使用方应用层。本包同样不做业务错误类型映射与敏感信息脱敏：`MapperError` 仅做结构归一，不包含原始字段值，也不对调用方传入的 `api` / `issues` 内容做脱敏。

| 能力                                                            | `@vueboot/mapper` | 使用方应用层 |
| --------------------------------------------------------------- | ----------------- | ------------ |
| 字段表、候选路径、类型转换、`required` / `optional` / `default` | ✅                | 配置         |
| `emptyAsInvalid` / `coerce` / `trueStrings` 等字段语义          | ✅                | 配置         |
| `MapperError.issues` 结构化错误、`api` 标识                     | ✅                | 读取并映射   |
| `ApiMappingError`、业务错误码 / 业务文案 / 国际化、源字段标注   | ❌                | ✅           |
| 顶层列表守卫（“响应不是数组”等接口契约）                        | ❌                | ✅           |
| `parseEntity` / `parseList` 桥接                                | ❌                | ✅           |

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

## 安全说明（`1.1.0` 补充）

- **错误文本是纯文本**：`MapperError.message` 拼接 `api`、`issues[].path` 与 `issues[].message` 时不做 HTML 转义；自动 issue 不包含源字段值。若字段名 / `api` 可能来自外部输入，展示前请用纯文本插值（Vue 模板 `{{ }}` / `v-text`），不要交给 `v-html` / `innerHTML`，必要时自行做 HTML 转义并校验来源。
- **继承可枚举选项**：`optionObject` 为兼容以原型方式声明的选项对象，使用 `for...in` 复制继承自原型的可枚举属性；若应用存在全局 `Object.prototype` 污染，继承属性可能被当作选项（如 `map`）执行。请在应用层避免原型污染；`2.0.0` 再评估改为仅读取自有已知选项键。
- **共享默认引用**：`array()` / `record()` 的缺失默认 `[]` / `{}`、数组元素默认值以及 `.default(v)` 传入的合法数组 / 对象保留引用并在多次解析间共享；SSR / 跨请求复用 Schema 时，消费方若原地修改返回值会污染后续请求，请先拷贝再修改（`2.0.0` 再评估返回新引用或冻结默认值）。
- **白名单与 `map` 快照**：`oneOf` 白名单与 `map` 数组在构造 / 终结调用时复制为安全快照，之后修改原数组不会影响已创建的字段 / 本次调用（`1.1.0`）。
