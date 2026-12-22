# @vueboot/mapper 链式取值（MapperQuery）

← [VueBoot](../../../README.md) · [Mapper 使用指南（README）](../README.md) · [Mapper 接口参考（API）](./API.md)

`MapperQuery(source)` 是 `@vueboot/mapper`（零依赖纯函数取值与实体映射）的链式入口，用于从任意结构里按候选路径取**单个值**：token、配置、局部字段、可选嵌套值。它与声明式 `Mapper.define` 共用 `internal.ts` 的候选解析与类型转换规则，差别只在聚合方式：链式遇到第一个「可达且类型匹配」的候选立即返回，声明式逐字段解析并聚合全部错误。

## 工作流程

```text
MapperQuery(source)
  → .keys(...) 声明一个或多个候选（可多次累积）
  → 可选 .required() 标记必填
  → 终结器 string / integer / float / number / abs / bool / array / record / oneOf / raw
  → 也可调用 exists() 只判断可达性
```

- `MapperQuery` 与 `.keys()` / `.required()` 都返回新实例，**不可变**，可安全缓存复用；
- 终结器调用时才解析源数据，同一查询对象可反复终结；
- `source` 任意值（对象、数组、`null`、原始值）都不会抛错，不可达即视为缺失。

## 候选键与路径

```ts
MapperQuery(api).keys("nickname", "name", ["user", "displayName"]).string("匿名");
```

- `string` 是一级**字面键**：`.keys("data.name")` 查名为 `"data.name"` 的属性；`string[]` 是**多级路径**：`.keys(["data", "name"])` 依次下钻。
- 多个候选可并排传入，也可多次调用 `.keys()` 累积（先调用的先尝试）；`.keys()` 无参数或传入空数组抛 `Error`。
- 候选不是字符串 / 字符串数组，或路径段不是字符串 / 非负整数时抛 `TypeError`。运行时路径段接受非负整数（测试 / 内部用法），公开类型 `KeysInput = string | string[]` 只声明字符串。
- 传入的路径数组会被复制，调用后修改原数组不影响查询。
- 自 `1.1.0` 起候选与路径数组按显式索引单次遍历校验并快照，不依赖自定义 `Symbol.iterator`（防二次遍历 TOCTOU）；`length` / 索引读取抛错或路径段非字符串 / 非负整数统一抛 `TypeError`；非字符串段不会经 `ToPropertyKey` 绕过 `__proto__` / `constructor` / `prototype` 守卫。
- 候选按声明顺序尝试，`null` / `undefined` 视为缺失继续下一候选；第一个可达且类型匹配的胜出，全部失败返回 `defaultVal`（或在 `required()` 时抛错）。
- 未调用 `.keys()` 时没有候选路径：普通终结器直接返回 `defaultVal`；标记 `required()` 后因无候选抛 `MapperError`。

一个值在源对象里存在但读取抛错（getter 抛错 / Proxy / revoked Proxy），按**不可达**处理并继续下一候选。

### 数组下标硬化

数组下标写成字符串，如 `["notices", "0", "id"]`；下标规则：

- 接受非负整数（`0`、`1`、…）或纯数字字符串（`"0"`、`"10"`，不允许前导零 `"01"`、负数、小数、`"1.0"`）；
- `"length"` 等数组自有属性不属于 JSON 数据，判为不可达；
- 越界下标判为不可达，回退下一候选或默认值；
- 函数不能作为容器下钻（`["fn", "meta"]` 不可达），但可作为 `raw()` 的最终值返回。

## 终结器

所有终结方法都按候选顺序遍历，返回第一个「可达且类型匹配」的值；全部失败时返回 `defaultVal`（省略时按类型取零值 `""` / `0` / `false` / `[]` / `{}`，`raw()` 为 `undefined`；`oneOf` 的 `defaultVal` 必填）。未声明任何候选时，普通终结器直接返回 `defaultVal`，`exists()` 返回 `false`，`required()` 在终结调用时抛 `MapperError`（`path = "<query>"`、`message = "field missing (no candidate keys declared)"`）。

| 终结方法 | 匹配条件 | 默认 / 说明 |
| --- | --- | --- |
| `string(defaultVal?, options?)` | `typeof raw === "string"` | 默认 `trim()`；`emptyAsInvalid: true` 时空白串视为不匹配继续回退；非字符串默认值回退 `""` |
| `integer(defaultVal?, options?)` | 有限数字（含浮点） | 按 `roundMode` 取整，默认 `trunc`；兜底值同样取整；`-0` 归一为 `0` |
| `int(...)` | 同 `integer` | **废弃别名**，自 `0.8.0` 起标记废弃；`1.0.0` 仍保留，后续版本移除 |
| `float(defaultVal?, options?)` | 有限数字 | 支持 `precision` / `roundMode`（默认 `round`）；省略 `precision` 保留全部小数 |
| `number(defaultVal?, options?)` | 有限数字 | `float` 的语义别名；不支持 `precision` / `roundMode`，始终保留全部小数 |
| `abs(defaultVal?, options?)` | 有限数字 | 返回 `Math.abs(值)`；合法有限 `defaultVal` **原样返回**，不会再取绝对值（非有限 / 非数字回退 `0`） |
| `bool(defaultVal?, options?)` | 宽松转换（见下） | `null` / `undefined` 不匹配；其余值落到 `true` / `false`；默认 `false` |
| `array(defaultVal?, options?)` | `Array.isArray(raw)` | 只校验数组，不逐项解析；返回源数组本身（不复制）；默认 `[]` |
| `record(defaultVal?, options?)` | 普通对象 | 原型必须是 `Object.prototype` 或 `null`；返回源对象本身（不复制）；默认 `{}` |
| `oneOf(allowed, defaultVal, options?)` | `allowed.includes(raw)` | `defaultVal` 必须在白名单内，否则构造时抛 `TypeError`；白名单只能含字符串 / 数字 |
| `raw(defaultVal?, options?)` | 非 `null` 且非 `undefined` | 不做类型校验；显式 `defaultVal: null` 会原样返回（已知限制） |
| `exists()` | 路径可达且值非 `null` / 非 `undefined` | 只判断可达性，**不判断类型**；任一候选成立即 `true`；不受 `required()` 影响 |

数字终结器默认严格只认 JS 有限数字，`NaN` / `Infinity` 视为不匹配；开启 `{ coerce: true }`（或 `boolean` 简写 `true`）后额外接受字符串形式的 JSON 数字字面量（`abs` 同样接受 `boolean` 简写开启 `coerce`）。布尔终结器宽松规则见 [conversions.md](./conversions.md#布尔-bool)。

## 必填：`required()`

```ts
MapperQuery(api).keys("id", ["data", "id"]).required().integer();
```

- 所有候选都缺失或类型不符时，**终结调用**抛 `MapperError`；`api` 为 `undefined`，恰好一条 issue。
- issue 的 `path` 是首个候选路径（如 `id`），未声明候选时为 `<query>`；`message` 为 `field missing (tried ...)` / `type mismatch (tried ...)`，候选列表只出现在 `message`；未声明任何候选时 `message` 为 `field missing (no candidate keys declared)`。数字下标在 `path` 中同样以点号连接，如 `list.0.id`。
- 候选无法解析时，若所有候选都缺失或只有空白字符串，归类为 `field missing`；存在非空白但不匹配的值归类为 `type mismatch`。空白串是否算有效值仍由终结器决定：`string()` 默认接受空白串（除非 `emptyAsInvalid`），该归类只在终结器解析失败时生效。
- 终结器带默认值时依然抛错：`required` 优先，默认值不能掩盖必填。
- `exists()` 是谓词，不受 `required()` 影响。
- 链式一次只取一个值，不做跨字段聚合；需要聚合全部错误时使用声明式 [`Mapper.define()`](./schema.md)。

```ts
import { MapperError } from "@vueboot/mapper";

try {
  MapperQuery(payload).keys("cardId", ["data", "cardId"]).required().integer();
} catch (error) {
  if (error instanceof MapperError) {
    error.issues; // [{ path: "cardId", message: "field missing (tried cardId / data.cardId)" }]
  }
}
```

## 终结器 `map` 选项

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

- 单个函数执行一次；函数数组按声明顺序依次执行；空数组原样返回；`null` / `undefined` 视为不转换。
- 在终结器解析后执行，**兜底值也执行**；`required` 抛错时不执行；转换函数自身异常原样抛出。
- 执行顺序：`abs` 先取绝对值再 `map`（兜底值不取绝对值但仍过 `map`）；`integer` 先取整再 `map`；`float` 先按 `precision` / `roundMode` 舍入再 `map`；兜底值同样先经过终结器再 `map`。
- 返回类型仍由终结器决定，转换函数必须保持同类型。
- 数字终结器的 `boolean` 简写（`integer(0, true)`）只开启 `coerce`，不携带 `map`；需要 `map` 时传对象选项。
- `map` 不是函数 / 函数数组，或数组含非函数项时抛 `TypeError`；自 `1.1.0` 起 `map` 数组按显式索引单次遍历并复制快照后执行，`length` / 索引读取抛错统一抛 `TypeError`，校验与执行不会再二次遍历原数组。

## 不可变性与复用

```ts
const base = MapperQuery(api).keys(["data", "profile"]);
const name = base.keys("displayName", "name").string("匿名");
const avatar = base.keys("avatarUrl", "avatar").string("");
```

- `keys()` / `required()` 每次返回新实例，互不影响；同一基础查询可以被多个函数 / 组件复用。
- 终结器不修改查询对象，也不修改 `source`；但返回值如果是源数组 / 源对象本身，修改返回值会写回源数据，需要隔离时自行拷贝。

## 边界与易错点

- **`raw(null)` 兜底**：显式传 `null` 时缺失会返回 `null`；`null` / `undefined` 作为**数据源值**仍视为缺失继续下一候选，两者规则不同。
- **空白字符串**：`string()` 默认 `trim()` 后返回，`exists()` 对 `"   "` 返回 `true`；只有 `emptyAsInvalid: true` 才把空白串视为不匹配，两者判定不等价。
- **数字字符串**：严格模式 `"18"` 不匹配；开启 `coerce` 后 `"18"`、`"-3.14"`、`"1e3"` 可解析，`0x10` / `1_000` / `+1` / `.5` / `5.` / `1e400` 等拒绝。
- **兜底值不参与绝对值**：`abs(-5)` 在缺失时返回 `-5`（非有限 / 非数字兜底值仍回退 `0`）；`abs()` 只对解析出的值取绝对值。
- **默认值归一化**：`string(null)` / `string(42)` 回退 `""`；数字 `NaN` / `Infinity` 回退 `0`；`bool(1)` 回退 `false`；`array("x")` 回退 `[]`；`record([])` 回退 `{}`；合法值与引用原样保留。
- **options 入参**：`null` / 非对象按默认选项；真正的数组抛 `TypeError`；Proxy / 抛错 getter / revoked Proxy 整份按未传选项处理（revoked Proxy 即使目标原本是数组也按未传选项）。
- **类型签名边界**：运行时接受 `null` options 与非负整数路径段，但 TypeScript 签名仍声明为对象 options 与 `string | string[]` 候选，留待后续 minor 放宽。
- **`oneOf`**：白名单非数组 / 含非字符串或数字项 / 默认值不在白名单内都在构造时抛 `TypeError`；自 `1.1.0` 起白名单按显式索引校验并快照，解析期使用快照，不依赖可被覆盖的 `includes` 属性。
- **`map` 默认值**：`required` 抛错时 `map` 不执行；`map` 数组含非函数项时在终结调用时抛 `TypeError`。

完整签名、版本标注与边界见 [API.md 的 MapperQuery 一节](./API.md#mapperquery)。