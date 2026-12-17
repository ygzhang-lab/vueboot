# @vueboot/mapper — 接口参考

← [VueBoot](../../README.md) · [Mapper 使用指南（README）](./README.md)

本文件是**接口参考**：完整签名、候选规则、转换规则表、错误形状与边界条件。只想快速上手看 [README](./README.md)。

零依赖、纯函数；同一输入永远同一输出。包入口为 `@vueboot/mapper`。

## 版本约定

`0.3.0` 是本包第一个公开版本；更早的版本号（初始发布 / 预发布线）在 npm 上已标记为弃用，不再作为可用版本出现。

除特别标注外，本文件中的接口都自 `0.3.0` 起提供，表格的「版本」列即引入版本；
`0.4.1` 新增的链式 `required()` 与终结器 `map` 选项、`0.5.0` 的入参兜底、
`0.6.1` 的 `.default()` 归一化与 `options` 数组拒绝、`0.8.0` 的 `integer()` 重命名与
`float` 精度选项在对应位置单独标注。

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
  /** @deprecated 自 0.8.0 起改用 integer()；int() 将在 0.9.0 移除 */
  int(
    defaultVal?: number,
    options?: (MapperIntegerOptions & MapperMapOption<number>) | boolean,
  ): number; // integer 的废弃别名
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

以上方法自 `0.3.0` 起提供；`required()` 与 `map` 选项自 `0.4.1` 起提供（见下文两节）。
`integer()` 自 `0.8.0` 起提供，`int()` 自同一版本起为待移除的别名。

所有终结方法都会按候选顺序遍历，返回第一个「可达且类型匹配」的值；全部失败时返回 `defaultVal`。

| 终结方法           | 匹配条件                                          | 说明                                                                                  | 版本  |
| ------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------- | ----- |
| `string`           | `typeof raw === "string"`                         | 默认 `trim`；`emptyAsInvalid` 时空白串视为不匹配，继续下一候选                        | 0.3.0 |
| `integer`          | 有限数字（浮点按 `roundMode` 取整）               | 默认 `trunc` 向零截断；兜底值同样取整；`roundMode` 自 0.8.0                           | 0.8.0 |
| `int`              | 同 `integer`                                      | `integer` 的废弃别名，行为自 0.8.0 起一致；**将在 0.9.0 移除**                         | 0.3.0 / 0.8.0 |
| `float`            | `typeof raw === "number" && Number.isFinite(raw)` | 支持 `precision` / `roundMode` 精度处理（0.8.0）；省略 `precision` 时保留全部小数    | 0.3.0 |
| `number`           | 同 `float`                                        | `float` 的语义别名；**不支持** `precision` / `roundMode`，始终保留全部小数            | 0.3.0 |
| `abs`              | 同 `float`                                        | 返回 `Math.abs(值)`；`defaultVal` **原样返回**，不会再取绝对值                        | 0.3.0 |
| `bool`             | 宽松转换（见下表）                                | 只有 `null` / `undefined` 不匹配，其余值都能落到 `true` / `false`                     | 0.3.0 |
| `array`            | `Array.isArray(raw)`                              | 链式只校验数组，不逐项解析（逐项解析用 `Mapper.array(item)`）；返回源数组本身，不复制 | 0.3.0 |
| `record`           | 普通对象                                          | 原型必须是 `Object.prototype` 或 `null`；返回源对象本身，不复制                       | 0.3.0 |
| `oneOf`            | `allowed.includes(raw)`                           | `defaultVal` 必须在白名单内，否则构造时 `TypeError`                                   | 0.3.0 |
| `raw`              | 非 `null` 且非 `undefined`                        | 不做类型校验，`undefined` / `null` 继续下一候选                                       | 0.3.0 |
| `exists`           | 路径可达且值非 `null` / 非 `undefined`            | 只判断可达性，**不判断类型**；任一候选成立即为 `true`                                 | 0.3.0 |

注意 `oneOf` 的 `defaultVal` 是唯一必填参数（返回类型不能为空）；其余省略时按类型取默认：`''` / `0` / `false` / `[]` / `{}`，`raw` 为 `undefined`。

### keys 候选

```ts
MapperQuery(api).keys("nickname", ["user", "displayName"]).string("匿名");
```

以下候选规则自 `0.3.0` 起适用。

- `string` 是一级**字面键**：`.keys("data.name")` 查的是名为 `"data.name"` 的键，不是嵌套路径。
- `string[]` 是**多级路径**：`.keys(["data", "name"])` 依次下钻；数组下标写成字符串 `["notices", "0", "id"]`。
- 候选按声明顺序尝试，第一个「可达且类型匹配」的胜出；`null` / `undefined` 视为缺失，继续下一候选。
- 多次 `.keys()` 累积（先调用的先尝试）；`.keys()` 不传参数或传入空数组会抛 `Error`。
- 未调用 `.keys()` 时没有候选路径：普通终结方法直接返回 `defaultVal`；标记 `required()` 后
  因无候选而抛 `MapperError`（声明式则用**字段名**作为唯一候选）。
- 自 `0.5.0` 起，候选不是 `string` / `string[]`（如 `null`、数字、对象），或路径段不是
  `string` / 非负整数时抛显式 `TypeError`；空参数 / 空数组仍抛原有 `Error`。

### 链式 required

自 `0.4.1` 起提供。

```ts
MapperQuery(api).keys("id", ["data", "id"]).required().integer();
```

- 所有候选都缺失或类型不符时，**终结调用**抛 `MapperError`；`api` 为 `undefined`，恰好一条 issue。
- issue 的 `path` 是首个候选路径（如 `id`），未声明候选时为 `<query>`；
  `message` 为 `字段缺失（尝试 ...）` / `类型不符（尝试 ...）`，候选列表只出现在 `message`。
- 候选无法解析时，若候选只有空白字符串则归类为「字段缺失」，否则为「类型不符」。
  空白串是否算有效值仍由终结器决定：`string()` 默认接受空白串（除非 `emptyAsInvalid`），
  该归类只在终结器解析失败时生效。
- 终结器带默认值时依然抛错：`required` 优先，默认值不能掩盖必填。
- `exists()` 是谓词，不受 `required` 影响。
- 链式一次只取一个值，不做跨字段聚合；需要聚合全部错误时用 `Mapper.define().parse()`。

```ts
try {
  MapperQuery(payload).keys("cardId", ["data", "cardId"]).required().integer();
} catch (error) {
  if (error instanceof MapperError) {
    error.issues; // [{ path: "cardId", message: "字段缺失（尝试 cardId / data.cardId）" }]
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

- 单个函数执行一次；函数数组按声明顺序依次执行；空数组原样返回。
- 在终结器解析后执行，**兜底值也执行**；`required` 抛错时不执行；函数自身异常原样抛出。
- `abs` 先取绝对值再执行 `map`；兜底值不取绝对值，但仍过 `map`。
- `float` 的 `precision` 舍入在 `map` 之前执行，兜底值同样先舍入再 `map`（0.8.0）。
- 返回类型仍由终结器决定，转换函数必须保持同类型。
- 数字终结器的 `boolean` 简写（`integer(0, true)`）不携带 `map`；需要 `map` 时传对象选项。
- 自 `0.5.0` 起，`map` 不是函数 / 函数数组，或数组含非函数项时抛 `TypeError`；
  `null` 视为不转换，空数组原样返回。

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
  /** @deprecated 自 0.8.0 起改用 integer()；int() 将在 0.9.0 移除 */
  static int(
    defaultVal?: number,
    options?: MapperIntegerOptions | boolean,
  ): Field<number>; // integer 的废弃别名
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
`Mapper.int` 自 `0.8.0` 起为待移除的废弃别名。

- `array(item)`：逐项用 `item` 解析，错误路径带下标；不传 `item`（或传 `null`）时只校验是数组。
- `record(fields)`：按字段表递归解析；不传字段表（或传 `null`）时只校验是普通对象。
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

以上修饰器自 `0.3.0` 起提供。

| 修饰器        | 行为                                                          | 版本  |
| ------------- | ------------------------------------------------------------- | ----- |
| `.keys(...)`  | 追加候选；声明后**不再**包含字段名；多次调用累积              | 0.3.0 |
| `.required()` | 所有候选缺失或类型不符时记录一条 issue；不中断执行            | 0.3.0 |
| `.optional()` | 缺失时结果为 `undefined`（键存在），类型变为 `T \| undefined` | 0.3.0 |
| `.default(v)` | 缺失时用 `v`，等价于构造器的 `defaultVal`；按同一规则归一化    | 0.3.0 / 0.6.1 |
| `.map(fn)`    | 追加转换函数，按声明顺序在 core 解析后执行；输出类型变为 `U`  | 0.3.0 |

- `required` / `optional` / `default` 互斥，**最后一个生效**；所有修饰器返回新实例。
- 自 `0.6.1` 起，`.default(v)` 使用构造器同款归一化：`string` / 数字 / `bool` /
  `array` / `record` 的非法值回退零值；`oneOf` 的默认值不在白名单内时抛 `TypeError`。
  `.map()` 改变输出域后会清除归一化器，之后的 `.default(v)` 按新输出类型原样接受。
- `map` 会立即对**当时的**默认值执行一次，之后 `.default(v)` 传入的是当前输出域的值，不会再被 transforms 处理。
- `Field` 是**类型导出**（`import type { Field }`）；运行时用 `Mapper.xxx()` 构造。

## 类型转换规则

| 构造器             | 接受                                                                            | 拒绝 / 边界                                                 | 版本  |
| ------------------ | ------------------------------------------------------------------------------- | ----------------------------------------------------------- | ----- |
| `string`           | 字符串                                                                          | 非字符串一律不匹配；默认 `trim()`（`trim: false` 保留原文） | 0.3.0 |
| `integer`          | 有限数字（浮点按 `roundMode` 取整）                                             | `NaN` / `Infinity` / 非数字；结果超出安全整数范围时原样返回 | 0.8.0 |
| `int`              | 同 `integer`                                                                    | `integer` 的废弃别名；将在 `0.9.0` 移除                     | 0.3.0 / 0.8.0 |
| `float`            | 有限数字                                                                        | `NaN` / `Infinity` / 非数字                                 | 0.3.0 |
| `number`           | 有限数字                                                                        | `NaN` / `Infinity` / 非数字；不支持精度选项                 | 0.3.0 |
| `bool`             | 布尔、数字（`0` / `NaN` 为 `false`，其余为 `true`）、`bigint`、字符串、包装对象 | `null` / `undefined` 不匹配                                 | 0.3.0 |
| `array`            | 数组                                                                            | 类数组、字符串、普通对象                                    | 0.3.0 |
| `record`           | 原型为 `Object.prototype` 或 `null` 的对象                                      | 数组、`Date`、`Map`、`Set`、class 实例                      | 0.3.0 |
| `oneOf`            | 命中 `allowed` 的字符串 / 数字                                                  | 其它值；构造时校验默认值                                    | 0.3.0 |
| `raw`              | 任意非 `null` / 非 `undefined` 值                                               | `null` / `undefined`（视为缺失，回退下一候选）              | 0.3.0 |

`string` 选项：`trim?: boolean`（默认 `true`）、`emptyAsInvalid?: boolean`（默认 `false`；为 `true` 时 `""` 与纯空白串视为无效，继续下一候选 / 默认值）。

### 数字字符串：`coerce`

`coerce` 选项自 `0.3.0` 起提供。

严格模式只接受 JS 数字。显式开启 `coerce` 后**额外**接受字符串形式的 JSON 数字字面量：

`MapperQuery(api).keys("count").integer(0, { coerce: true })` 把 `"18"` 转成 `18`；`Mapper.integer(0, true)` 是 boolean 简写，等价。

- 只认 JSON 数字文法：`"18"`、`"-3.14"`、`"1e3"`、`" 42 "`（先 `trim`）均可；拒绝 `0x10` / `0b101` / `1_000` / `+1` / `.5` / `5.` / `Infinity` / `NaN` / 空串。
- `coerce` 只负责把字符串还原为数字；取整规则由 `roundMode` 决定：`"3.14"` 在 `integer(0, true)` 下按默认 `trunc` 得 `3`。

### 整数取整：`roundMode`

自 `0.8.0` 起提供，作用于链式 `.integer()` 与声明式 `Mapper.integer()`。
`int()` / `Mapper.int()` 作为**废弃别名**保留相同行为，将在 `0.9.0` 移除。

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
- 未知 `roundMode` 在终结调用 / 构造字段时立即抛 `TypeError`；布尔简写（`integer(0, true)`）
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
- 非法 `precision` 在终结调用 / 构造字段时**立即抛错**：非数字抛 `TypeError`，
  非 `0..100` 整数（含 `NaN` / `Infinity`）抛 `RangeError`；未知 `roundMode` 抛 `TypeError`。
- 布尔简写（`float(0, true)`）只开启 `coerce`，不携带精度选项。

### 布尔宽松转换

- 布尔直接返回；数字 `0` / `NaN` → `false`，其余数字 → `true`；`0n` → `false`。
- 字符串先 `trim()` 再转小写，**先判假集合**（`falseStrings`），再判真集合（`trueStrings`）；两者都没命中的非空字符串按 `true`。
- 默认真集合 `DEFAULT_TRUE_STRINGS`：`true` / `1` / `t` / `on` / `yes` / `y`；默认假集合 `DEFAULT_FALSE_STRINGS`：`false` / `0` / `f` / `off` / `no` / `n`。
- `trueStrings` / `falseStrings` 传入时**整体覆盖**默认集合（不是追加）；对象走 `valueOf()` 取原始值递归，取不到原始值时按 `true`。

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

- `source` 不是普通对象时，只产生一条 issue：`path = "<root>"`、`message = "不是普通对象"`。
- 解析**单次遍历**，`required` 字段失败只记录 issue 不中断，最后一次性抛出。
- `required` 失败文案：`字段缺失（尝试 a / b）` 或 `类型不符（尝试 ...）`；嵌套数组元素为 `字段缺失` / `类型不符`。
- `optional` 缺失的结果键**存在**，值为 `undefined`。
- 输出对象用 `Object.defineProperty` 写入字段，字段名是 `__proto__` 时仍作为普通自有属性保存。
- 自 `0.5.0` 起：`Mapper.define(fields)` / `new Schema(fields)` 要求字段表是普通对象且每项
  是字段描述符，`Mapper.array(item)` / `Mapper.record(fields)` 的非法元素字段 / 字段表在
  构造阶段抛 `TypeError`（`null` / `undefined` 按未传处理）；`parse(source, null)` 按空选项
  处理，`api` 非字符串忽略。

## 错误

`new MapperError(api, issues)` 自 `0.5.0` 起对脏入参归一：`issues` 非数组按 `[]`、
`api` 非字符串按 `undefined`；条目含 `null` 时也能安全格式化。
自 `0.6.1` 起，`issues` 中的每个条目都会归一化为 `{ path: string, message: string }`，
非对象条目或非字符串字段变为空串，`issues` 的类型与运行时一致。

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
    error.issues; // [{ path: "notices[0].id", message: "字段缺失（尝试 notice_id / noticeId）" }]
  }
}
```

- `message` 形如 `[api:card/list] notices[0].id: 字段缺失（尝试 notice_id / noticeId）; ...`；`path` 用点号连接字段，数组元素带下标：`notices[0].id`。
- `issues` 顺序即字段表声明顺序（数组按元素顺序）；空对象不会抛错。

## 类型导出

```ts
import type {
  MapperQuery,
  KeysInput,
  Segment,
  Field,
  FieldMap,
  ShapeOutput,
  Infer,
  Schema,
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
import {
  MapperError,
  DEFAULT_TRUE_STRINGS,
  DEFAULT_FALSE_STRINGS,
} from "@vueboot/mapper";
```

除表格中单独标注的版本外，上述类型与常量均自 `0.3.0` 起导出；`MapperMap*` 自 `0.4.1` 起导出。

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

> 构建产物 `dist/index.d.ts` 里还能看到 `arrayCore` / `recordCore`：它们属于 `schema.ts` 的内部实现，被 `export *` 带出，不是公共 API，不要在业务代码中 import 或依赖其签名。

## 边界条件

以下行为在 `0.6.1` 中保持现状并在文档中明确；需要调整签名或公共契约，留待后续 minor 版本处理。

- **`raw(defaultVal)` 的 `null`**：`defaultVal` 显式传 `null` 时，字段缺失会原样返回 `null`；
  契约中的「`null` 视为缺失」只作用于数据源取值，不改变兜底值。要表达“无默认值”请省略参数。
- **`Field.map` 立即对默认值求值**：`.map(fn)` 追加转换时，会立即对**当时的**默认值执行一次，
  因此转换函数不应有副作用；`.default(v)` 之后传入的是当前输出域的值，不再过 transforms。
- **`arrayCore` / `recordCore` 出现在类型产物中**：它们是 `schema.ts` 的内部实现，被 `export *`
  带出，不属于公共 API；不要从业务代码 import 或依赖其签名。
- **`options` 必须是对象**：`null` / 原始值按省略处理；数组不是选项对象，自 `0.6.1` 起抛 `TypeError`。
- **Symbol 键字段**：字段表按 `Object.keys()` 遍历，Symbol 键不属于 JSON 结构，解析时被忽略。
- **`oneOf().optional().default(undefined)`**：类型层允许（`T | undefined`），但 `oneOf` 的
  归一化器仍要求默认值在白名单内，运行时会抛 `TypeError`。`oneOf` 字段不要用 `undefined`
  作为 `optional()` 之后的默认值。

## 原型安全与不可变性

- 路径段命中 `__proto__` / `constructor` / `prototype` 时，该路径一律判为**不可达**（返回 `undefined`，回退下一候选 / 默认值）。
- 深取值只读**自有属性**（`Object.prototype.hasOwnProperty`），不触碰原型链；只有对象与数组可作为容器下钻，且数组只接受非负整数或纯数字字符串下标。
- 声明式输出用 `Object.defineProperty` 写入字段，因此字段名本身是 `__proto__` 时作为普通自有属性保存，不会改写原型。
- 纯函数、模块级无状态：同一输入永远同一输出；不 import Vue、axios 或应用层代码，也不访问 DOM。
- `MapperQuery` 与 `Field` 都不可变：链式每次 `keys()` / `required()` 返回新实例，
  声明式每次 `keys()` / `required()` / `optional()` / `default()` / `map()` 返回新实例，可安全缓存复用。
- `array()` / `record()` 的缺失兜底 `[]` / `{}` 是构造时给定原值，不会二次解析。
- 链式 `array()` 返回源数组本身、`record()` 返回源对象本身，声明式 `Mapper.array()` / `Mapper.record()` 在不传元素字段 / 字段表时同样直接返回原值：都是引用而不是副本，修改返回值会影响源数据，需要隔离时由使用方自行拷贝。

## 与业务层 `ApiMappingError` 的边界

本包**不导出** `ApiMappingError`，也不提供 `safeParse` / `parseList` 等桥接。`MapperError` 只提供结构化 `api` + `issues`；错误类型、`[api:...]` 前缀文案、中文话术、源字段标注、顶层列表守卫都属于使用方应用层。

| 能力                                                            | `@vueboot/mapper` | 使用方应用层 |
| --------------------------------------------------------------- | ----------------- | ------------ |
| 字段表、候选路径、类型转换、`required` / `optional` / `default` | ✅                | 配置         |
| `emptyAsInvalid` / `coerce` / `trueStrings` 等字段语义          | ✅                | 配置         |
| `MapperError.issues` 结构化错误、`api` 标识                     | ✅                | 读取并映射   |
| `ApiMappingError`、接口前缀文案、中文文案、源字段标注           | ❌                | ✅           |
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
