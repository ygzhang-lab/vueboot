# @vueboot/mapper 声明式实体映射（Mapper.define / Schema）

← [VueBoot](../../../README.md) · [Mapper 使用指南（README）](../README.md) · [Mapper 接口参考（API）](./API.md)

`Mapper.define(fields)` 是 `@vueboot/mapper`（零依赖纯函数取值与实体映射）的声明式入口：一次定义整个对象的字段表，返回可反复调用的 `Schema`；`schema.parse(source, { api })` 产出按字段表推导的实体，并在单次遍历中聚合全部字段错误后一次性抛出 `MapperError`。适合 Vue 3 项目的 API 适配层（实体、列表项、嵌套对象与数组）。

## 工作流程

```text
Mapper.define(fields)            构造阶段校验字段表，归一化默认值
  → 可选字段修饰器 .keys/.required/.optional/.default/.map（返回新字段）
  → schema.parse(source, options)  单次遍历：
      1. 校验 source 是普通对象（否则一条顶层 issue）
      2. 按字段表遍历每个字段：候选路径取值 → core 解析 → transforms
      3. 失败时按 required 记录 issue，否则 optional / default 兜底
      4. issues 非空则抛 MapperError(api, issues)；否则返回新对象
```

- `Schema` 可反复调用 `parse()`，每次返回新对象（字段属性通过 `Object.defineProperty` 写入）；
- 字段表在构造时校验；`Schema` 持有传入 `fields` 对象的引用而不复制，**构造后不要修改原 `fields` 对象**（否则后续 `parse()` 会读取修改后的字段表，绕开构造期校验）。自 `1.1.0` 起解析期会再次校验字段表与字段描述符：`Object.keys(fields)` 抛错记录 `invalid field map`，字段读取抛错 / 非字段记录 `invalid field descriptor`；循环 schema 记录 `circular schema reference`，嵌套超过 128 层记录 `schema nesting too deep`（转为 `MapperError`，不会栈溢出）；
- `Mapper.define(fields)` / `new Schema(fields)` 要求字段表是普通对象（原型为 `Object.prototype` 或 `null`），且每项都是 `Mapper.string()` 等构造器创建的字段描述符，否则抛 `TypeError`。字段表里 Symbol 键会被 `Object.keys()` 忽略。

## 字段构造器

基础类型构造器与链式终结器签名一致：`Mapper.xxx(defaultVal?, options?)`；`array` / `record` / `oneOf` 按各自语义定义参数。

| 构造器 | 参数与默认 | 说明 |
| --- | --- | --- |
| `Mapper.string(defaultVal?, options?)` | 默认 `""`；`trim` 默认 `true`；`emptyAsInvalid` 默认 `false` | 非字符串 / 非法默认值回退 `""`；默认值**不做** `trim` |
| `Mapper.integer(defaultVal?, options?)` | 默认 `0`；`options` 可为 `boolean` 简写（等价 `{ coerce: true }`）；`roundMode` 默认 `trunc` | 任意有限数字按策略取整；兜底值同样取整 |
| `Mapper.int(...)` | 同 `integer` | **废弃别名**，自 `0.8.0` 起标记废弃；`1.0.0` 仍保留，后续版本移除 |
| `Mapper.float(defaultVal?, options?)` | 默认 `0`；`precision` 省略不舍入，`roundMode` 默认 `round` | 支持 `coerce` 与精度舍入；兜底值同样舍入 |
| `Mapper.number(defaultVal?, options?)` | 默认 `0`；`options` 可为 `boolean` 简写 | 任意有限数字；不支持 `precision` / `roundMode` |
| `Mapper.bool(defaultVal?, options?)` | 默认 `false`；`trueStrings` / `falseStrings` 覆盖默认集合 | 宽松布尔；非布尔默认值回退 `false` |
| `Mapper.array(item?)` | `item` 省略或传 `null` 时只校验数组；默认 `[]` | 传 `item` 时逐项解析且错误路径带 `[i]`；`item` 非字段抛 `TypeError` |
| `Mapper.record(fields?)` | `fields` 省略或传 `null` 时只校验普通对象；默认 `{}` | 传 `fields` 时递归解析字段表；非法字段表在构造时抛 `TypeError` |
| `Mapper.oneOf(allowed, defaultVal)` | 无默认零值；`allowed` 只能含字符串 / 数字 | `allowed` 非数组 / 含非法项 / `defaultVal` 不在白名单内时构造即抛 `TypeError` |
| `Mapper.raw(defaultVal?)` | 默认 `undefined` | 只要求非 `null` / 非 `undefined`，不做类型校验；显式 `defaultVal: null` 原样返回 |

- `array(item)` / `record(fields)` 的缺失兜底 `[]` / `{}` 是构造时原值，**不会**再用元素字段 / 字段表二次解析；多次解析缺失返回同一个兜底引用。自 `1.1.0` 起文档明确：数组元素缺省（如 `Mapper.array(Mapper.record())` 解析 `[null, null]`）同样共享元素字段的同一默认引用，且跨多次 `parse()` 共享；SSR 多请求复用同一 Schema 时若不希望共享，请不要原地修改返回值，或改用 `optional()` 并在消费处判空。
- `array()` / `record()` 不传元素字段 / 字段表且命中源值时直接返回源引用，不复制。
- `Mapper.array(null)` / `Mapper.record(null)` 的类型签名明确接受 `null`，与省略等价。

## 字段描述符 `Field` 与修饰器

```ts
interface Field<T> {
  keys(...keys: KeysInput[]): Field<T>;
  required(): Field<T>;
  optional(): Field<T | undefined>;
  default(value: T): Field<T>;
  map<U>(fn: (value: T) => U): Field<U>;
}
```

`Field` 仅为**类型导出**（`import type { Field }`），运行时字段由 `Mapper.xxx()` 构造。所有修饰器都返回新实例，可缓存复用：

| 修饰器 | 行为 |
| --- | --- |
| `.keys(...)` | 追加候选键 / 多级路径；未调用时以**字段名**为唯一候选，调用后**不再**包含字段名；多次调用累积；参数校验同链式 `.keys()` |
| `.required()` | 所有候选缺失或类型不符时记录一条 issue（不中断解析）；错误文案带候选列表 |
| `.optional()` | 缺失时结果为 `undefined`（结果键存在），类型变为 `T \| undefined` |
| `.default(v)` | 设置缺失兜底值；按当前输出域归一化器处理，与构造器 `defaultVal` 同规则 |
| `.map(fn)` | 追加转换函数，按声明顺序在 core 解析后执行；输出类型变为 `U`；`fn` 非函数抛 `TypeError` |

- `required` / `optional` / `default` 三者互斥，**最后一个生效**。
- `.default(v)` 归一化：基础类型字段非法值回退零值（`""` / `0` / `false` / `[]` / `{}`）；`oneOf` 的默认值必须在白名单内，否则抛 `TypeError`；`raw` 不归一化。`.map()` 改变输出域后会清除归一化器，之后的 `.default(v)` 按新输出类型原样接受。
- `.map(fn)` 立即对**当时的**默认值执行一次，因此转换函数不应有副作用；之后解析命中值时按声明顺序执行 transforms，缺失时直接返回已转换过的默认值，不重复执行。`.default(v)` 之后传入的是当前输出域的值，不会再被 transforms 处理。
- `oneOf().optional().default(undefined)` 类型层允许（`T | undefined`），但 `oneOf` 归一化器仍要求默认值在白名单内，运行时会抛 `TypeError`；不要用 `undefined` 作为 `optional()` 之后的默认值。

## 嵌套 `record` 与 `array`

```ts
const schema = Mapper.define({
  banner: Mapper.record({
    title: Mapper.string("未命名"),
    tag: Mapper.string("T"),
  }),
  notices: Mapper.array(
    Mapper.record({
      id: Mapper.string().keys("notice_id", "noticeId").required(),
      level: Mapper.oneOf(["info", "warn"] as const, "info"),
    }),
  ),
});
```

- `record(fields)` 只接受普通对象（原型 `Object.prototype` 或 `null`）；数组、`Date`、`Map`、`Set`、class 实例视为类型不符，源字段按 `required` 报错或回退默认值。
- `array(item)` 只接受数组，不校验类数组 / 字符串 / 普通对象；逐项用 `item` 解析（`parseDirect`），错误路径为 `字段名[下标]`，嵌套字段为 `字段名[下标].子字段`。
- 数组元素字段的 `required` 失败文案只有 `field missing` / `type mismatch`（不带 `tried ...` 候选列表）；字段表里的 `required` 失败文案带候选列表。
- 数组元素支持 `optional()`（缺失为 `undefined`，保留位置）、`default()`（使用元素字段默认值）与 `map()`（命中值与默认值遵循字段 `map` 规则）。自 `1.1.0` 起数组按显式索引遍历 `0..length-1`：稀疏数组空洞按缺失处理（`required` 报 `field missing`，可选 / 默认取对应值），输出为稠密数组；元素读取抛错按 `type mismatch` 记录 issue 并继续聚合，不再透出原生异常。
- 嵌套 `record` 的源字段类型不符时，若 `record` 字段本身非必填则回退默认值 `{}`，`required` 则记录一条 issue（`type mismatch`）；`record` 内部的字段错误路径带外层字段前缀（如 `banner.title`）。

## 错误聚合与 `MapperError`

```ts
import { MapperError } from "@vueboot/mapper";

try {
  schema.parse(raw, { api: "card/list" });
} catch (error) {
  if (error instanceof MapperError) {
    error.api; // "card/list"
    error.issues; // 全部失败项
    error.message; // "[api:card/list] notices[0].id: field missing (tried notice_id / noticeId)"
  }
}
```

- **单次遍历聚合**：`required` 字段失败只记录 issue 不中断，所有字段解析完后若有 issue 一次性抛 `MapperError`。
- **issue 形状**：`{ path: string, message: string }`；`path` 用点号连接字段，数组元素带下标（如 `notices[0].id`）；`issues` 顺序按字段表 `Object.keys(fields)` 顺序（普通属性声明顺序，整数键按数值升序），数组元素按元素顺序。
- **失败归类**：字段路径缺失、值为 `null` / `undefined`、以及只有空白字符串时归类为 `field missing`；存在非空白值但 core 解析失败归类为 `type mismatch`。顶层 `source` 不是普通对象时单独报 `not a plain object`（见下条）。字段表错误文案带 `(tried a / b)`，数组元素错误文案不带。
- **顶层源校验**：`source` 不是普通对象（含数组、`Date`、class 实例、Proxy 读取原型抛错或 revoked Proxy）时只产生一条 issue：`path = "<root>"`、`message = "not a plain object"`，不再逐个字段报缺失；空字段表在对象源上返回 `{}`，在非对象源上仍报顶层错误。
- **`MapperError` 入参归一**：`api` 非字符串（含 `null`）按 `undefined`；`api` 为空串时 `error.api === ""` 且不加 `[api:...]` 前缀；`issues` 非数组按 `[]`；每个条目归一化为 `{ path: string, message: string }`，非对象条目 / 非字符串属性 / 属性读取抛错 getter / revoked Proxy 条目按属性归一为 `""`（另一属性若可读仍保留）。
- **职责边界**：本包不导出 `ApiMappingError`、`safeParse`、`parseList`，也不认识业务错误类型。应用层捕获 `MapperError` 后转成自己的错误类型与文案，列表守卫与 `parseEntity` / `parseList` 桥接放在应用层（示例见 [README 3.2.3](../README.md#323-错误聚合与业务层桥接)）。

## 原型安全与输出对象

- 路径段命中 `__proto__` / `constructor` / `prototype` 时不可达，字段按缺失回退默认值 / 报必填错误。
- 深取值只读自有属性，不触碰原型链；只有对象与数组可作为容器下钻。
- 输出对象用 `Object.defineProperty` 写入字段（`enumerable` / `writable` / `configurable` 均为 `true`），因此字段名本身是 `__proto__` 时仍作为普通自有属性保存，不会改写原型；字段名 `constructor` / `prototype` 同样按普通自有属性输出。
- 输出对象是**新对象**（字段表里有嵌套 `record(fields)` / `array(item)` 时内部也生成新对象 / 新数组），但不传元素字段 / 字段表的 `array()` / `record()` 以及 `raw()` 直接返回源值引用；需要深隔离时使用方自行拷贝。

## 与 Vue 3 项目集成

```ts
// src/api/schemas.ts
import { Mapper, type Infer } from "@vueboot/mapper";

export const cardSchema = Mapper.define({
  cardId: Mapper.integer().required(),
  title: Mapper.string("未命名"),
  items: Mapper.array(
    Mapper.record({ id: Mapper.integer().required() }),
  ),
});
export type Card = Infer<typeof cardSchema>;
```

```ts
// src/api/card.ts
import { cardSchema, type Card } from "./schemas";

export async function fetchCard(id: number): Promise<Card> {
  const raw = await request(`/card/${id}`);
  return cardSchema.parse(raw, { api: "card/detail" });
}
```

- 在 API 适配层集中定义 Schema 与 `Infer` 类型，组件 / Pinia store 只消费解析后的实体。
- 把 `MapperError` 转成业务错误或表单逐字段提示时，在 API 层统一桥接；组件层只处理已归一化实体与业务错误。
- `schema.parse` 自带 `api` 前缀能力；需要业务前缀 / 中文话术时在应用层包装（见 README 3.2.3）。

## 边界与易错点

- **默认值不做 trim**：`Mapper.string("  x  ")` 与 `.default("  y  ")` 缺失时返回原文；`trim` / `emptyAsInvalid` 只作用于解析到的源值。
- **Symbol 键字段**：字段表按 `Object.keys()` 遍历，Symbol 键字段被忽略。
- **`raw(defaultVal)` 的 `null`**：显式传 `null` 时缺失返回 `null`（当前已知限制）。
- **`int()` 仍存在**：原计划 `0.9.0` 移除，但 `1.0.0` 仍保留废弃别名，新代码用 `integer()`。
- **`dist/index.d.ts` 中的内部导出**：`arrayCore` / `recordCore` 由 `schema.ts` 的 `export *` 带出，不属于公共 API，不要 import 或依赖其签名。
- **错误文本渲染（`1.1.0`）**：`MapperError.message` / `issues[].path` 是纯文本且不转义 HTML；字段名 / `api` 来自外部输入时先白名单校验，渲染用 `{{ }}` / `v-text`，不要交给 `v-html` / `innerHTML`。
- **Proxy / 抛错 getter / revoked Proxy**：`fields` 字段表本身是 revoked Proxy，或其 `Object.keys` / 字段属性读取抛错时，`Mapper.define()` / `new Schema()` / `Mapper.record()` 抛 `TypeError`；字段描述符本身（含 `Mapper.array(item)` 的 `item`）是 revoked Proxy 或非字段时同样抛文档化 `TypeError`（`isField` 异常安全）；源对象路径读取抛错按不可达处理；源字段值本身是 revoked Proxy 时按类型不符处理（回退默认值或 `required` 报错）。
- **类型签名边界**：`Schema.parse(source, options)` 运行时接受 `null` / 非对象 options（按空选项）与数组 options（抛 `TypeError`），但 TypeScript 签名 `options?: ParseOptions` 尚未声明 `null`；留待后续 minor。
- **`Field.map` 副作用**：调用 `.map(fn)` 时立即对默认值执行一次；如果 `fn` 抛错会在字段定义阶段抛出。

完整字段表、错误形状与版本标注见 [API.md](./API.md#schema-与解析)。