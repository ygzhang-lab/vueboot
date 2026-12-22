# @vueboot/helper — 断言与验证专题

← [VueBoot](../../../README.md) · [@vueboot/helper 使用指南（README）](../README.md) · [接口参考（API）](./API.md)

本文讲断言（`src/assert.ts`）与验证（`src/validation.ts`）的设计语义与业务用法；完整签名与错误文案见 [API](./API.md#断言函数)。

## 断言：边界检查与类型收窄

断言函数用于入口参数校验，失败时抛带 `[helper]` 前缀的错误，供调用方定位问题：

| 函数 | 通过条件 | 失败错误 |
| --- | --- | --- |
| `assertString` | `typeof val === "string"`；`allowEmpty: false` 时拒绝空串 | 非字符串 `TypeError`；空串 `RangeError` |
| `assertNumber` | 有限 `number`（或 `coerce: true` 时的严格 JSON 数字字符串） | 非数字 / 非法字符串 `TypeError`；`NaN` / `±Infinity` / 溢出字符串 `RangeError` |
| `assertInteger` | 有限整数（`Number.isInteger`，不要求安全整数范围；`coerce: true` 时按 JSON 数字字符串转换后判断） | 非数字 / 非法字符串 `TypeError`（`must be an integer`）；非有限 `RangeError`（`must be a finite number`）；有限非整数 `RangeError`（`must be an integer`） |
| `assertScope` | `val` 属于 `scope` 允许值数组（元素为有限数字或字符串；`coerce: true` 时有限 JSON 数字字符串归一化为数字后比较） | `val` / `scope` 元素类型不符或 `scope` 非数组 `TypeError`；非有限 `RangeError`；不在范围内 `RangeError`（`value must be in scope`） |
| `assertRangeNumber(min, max)` | 两侧都是有限数字（或 `coerce: true` 时的严格 JSON 数字字符串）且 `min <= max` | 非数字 / 非法字符串 `TypeError`；非有限或 `min > max` `RangeError` |
| `assertPrecision` | `0..100` 的整数（`coerce: true` 时接受严格 JSON 数字字符串） | 非数字 / 非法字符串 `TypeError`；越界 / 小数 / 非有限 `RangeError` |
| `assertArray` | `Array.isArray(val)`；`allowEmpty: false` 时安全读取 `length` 并拒绝空数组（`1.1.0`：`length` 读取抛错 / 非非负安全整数统一抛 `TypeError`） | 非数组 `TypeError`；空数组 `RangeError` |
| `assertRecord` | `isPlainObject(val)`；`allowEmpty: false` 时拒绝无自有可枚举字符串键 | 非普通对象 `TypeError`；空对象 `RangeError` |
| `assertRecordArray` | 数组且每个元素都是普通对象；`allowEmpty: false` 时拒绝空数组 | 非数组 / 元素非法 `TypeError`；空数组 `RangeError` |

### 数值断言收紧与 `coerce`（`1.0.0` 新增）

- **有限数值与整数**：`assertNumber` / `assertToNumber` 只接受有限 `number`，`NaN` / `±Infinity` 抛 `RangeError`（`must be a finite number`）；`assertInteger` / `assertToInteger` 在其基础上要求 `Number.isInteger` 为 `true`（`1.5` 抛 `RangeError must be an integer`；不要求安全整数范围，`1e20` 按 JS 语义通过）；`assertRangeNumber` / `assertToRangeNumber` 的区间边界也必须是有限数字（`NaN` / `±Infinity` 抛 `RangeError`，消息 `min and max must be finite numbers`）。`rangeClamp` / `inRange` 复用 `assertRangeNumber`，因此非有限边界同样抛 `RangeError`。
- **`coerce` 选项**（`NumberAssertOptions`）：默认 `false` 严格模式，字符串数值抛 `TypeError`；仅布尔 `true` 生效，按严格 JSON 数字文法接受字符串：接受 `"18"` / `"3.14"` / `"-1e3"` / `"1e3"` / `"-0"`；拒绝 `0x10` / `0b101` / `Infinity` / `NaN` / `1_000` / `+1` / `.5` / `5.` / 空串 / 前后空白 / `01`。转换结果必须是有限数字，`"1e999"` 抛 `RangeError`。
- `assertNumber("18", { coerce: true })` 只校验不改变原变量，且明确传 `{ coerce: true }` 时返回 `void`（不收窄类型）；`assertInteger("42", { coerce: true })` 同理。需要转换后的数字请使用 `assertToNumber` / `assertToInteger` / `assertToRangeNumber` / `assertToPrecision`。`coerce: true` 的整数断言按转换后数值判断：`"42"` / `"1e2"` / `"3.0"` 通过，`"3.5"` 抛 `RangeError`，`"1e999"` 抛 `RangeError must be a finite number`。

### `assertScope` / `assertToScope`（`1.0.0` 新增）

判断 `val: number | string` 是否在 `scope: (number | string)[]` 允许值数组内：

```ts
import { assertScope, assertToScope } from "@vueboot/helper";

assertScope("a", ["a", "b"]); // 通过
assertScope(1, ["1"]); // RangeError: [helper] value must be in scope（严格模式不跨类型匹配）
assertScope("18", [18], { coerce: true }); // 通过（有限 JSON 数字字符串归一化为数字比较）
assertToScope("18", [18], { coerce: true }); // 18 —— 返回归一化后的值
assertToScope("a", ["a", "b"]); // "a"
assertToScope("ok", ["ok"], { coerce: true }); // "ok" —— 非 JSON 字符串保持原字符串
```

- 严格模式（默认 `coerce: false`）按原始类型与值匹配：`1` 只匹配数字 `1`，`"1"` 只匹配字符串 `"1"`；
- `coerce: true` 时 `val` 与 `scope` 中符合严格 JSON 数字文法的有限字符串先归一化为数字再比较（`"18"` / `18`、`"3.14"` / `3.14`、`"1e3"` / `1000` 互通）；`"0x10"` / `"01"` 等非 JSON 字符串保持字符串比较；`"1e999"` 溢出抛 `RangeError`（`must be a finite number` / `scope elements must be finite numbers`）；
- `val` 或 `scope` 元素类型不符（非数字 / 字符串）抛 `TypeError`；`scope` 非数组（含已撤销 Proxy / 数组代理读取 `length` 抛错或 `length` 非非负安全整数，`1.1.0`）抛 `TypeError scope must be an array`；元素读取抛错按非法 scope 元素抛 `TypeError`；数值非有限抛 `RangeError`；
- `assertToScope` 严格模式返回原值（保持 `T` 类型），`coerce: true` 时返回归一化后的 `number | string`；`assertScope` 通过后把 `val` 收窄为 `number | string`。

### 断言并返回目标值：`assertTo*` 包装函数（`1.0.0` 新增）

9 个包装函数在内部复用同源断言：失败时错误类型、消息与选项处理完全一致，成功时直接返回断言目标类型的数据（非数值断言返回原值 / 原引用；数值断言在 `coerce: true` 时返回转换后的 `number`）：

| 包装函数 | 对应断言 | 返回值 | 说明 |
| --- | --- | --- | --- |
| `assertToString(val, options?)` | `assertString` | `string` | `allowEmpty` 规则同 `assertString` |
| `assertToNumber(val, options?)` | `assertNumber` | `number` | 有限数字；`coerce: true` 时返回转换后的数字 |
| `assertToInteger(val, options?)` | `assertInteger` | `number` | 有限整数；`coerce: true` 时返回转换后的整数 |
| `assertToScope(val, scope, options?)` | `assertScope` | `number \| string` | 严格模式返回原值；`coerce: true` 时返回归一化后的值（有限 JSON 数字字符串转数字） |
| `assertToRangeNumber(value, min, max, options?)` | `assertRangeNumber` + 数值校验 | `number` | 先校验区间合法与 `value` 为有限数字，再校验 `min <= value <= max`；非有限抛 `RangeError must be a finite number`，越界抛 `RangeError value must be between min and max`；`coerce: true` 时返回转换后的数字 |
| `assertToPrecision(precision, options?)` | `assertPrecision` | `number` | 校验 `0..100` 整数；`coerce: true` 时返回转换后的数字 |
| `assertToArray(val, options?)` | `assertArray` | `unknown[]` | `allowEmpty` 规则同 `assertArray` |
| `assertToRecord<T>(val, options?)` | `assertRecord` | `T` | 运行时只校验普通对象，不校验 `T` 字段 |
| `assertToRecordArray<T>(val, options?)` | `assertRecordArray` | `T[]` | 元素错误带 `from[index]`，`message` 同时作用于数组级与元素级 |

```ts
import {
  assertToRangeNumber,
  assertToInteger,
  assertToRecord,
  assertToString,
} from "@vueboot/helper";

const name = assertToString(payload.name, { from: "user.name" });
const count = assertToInteger(payload.count, { from: "user.count", coerce: true });
const page = assertToRangeNumber(query.page, 1, 100, { from: "query.page", coerce: true });
const user = assertToRecord<{ id: number }>(payload.data);

assertToRangeNumber(101, 1, 100); // RangeError: [helper] value must be between min and max
assertToRangeNumber(Number.NaN, 1, 100); // RangeError: [helper] must be a finite number
assertToInteger(1.5); // RangeError: [helper] must be an integer
```

`assertToRangeNumber` 的失败消息：非数字 / 非法 JSON 数字字符串 `value` → `[helper] … must be a number`；非有限 `value` → `[helper] … must be a finite number`；越界 → `[helper] … value must be between min and max`；`min` / `max` 非法沿用 `assertRangeNumber` 的消息。`options` 支持 `from` / `message`（`assertTo*` 均与对应断言一致），`allowEmpty` 仅布尔 `false` 生效，`coerce` 仅布尔 `true` 生效。

### 选项 `{ from, message, allowEmpty, coerce }`

- `from`：调用来源路径，例如 `"createUser.payload"`；非空时拼进消息 `[helper] createUser.payload: must be a plain object`。
- `message`：覆盖正文，前缀 `[helper]` 与 `from` 保留。
- `allowEmpty`：默认 `true`；只有布尔 `false` 才拒绝空值。非布尔值（`null`、`0`、`""` 等）按 `true` 处理。
- `coerce`（数值断言专用，`NumberAssertOptions`，`1.0.0` 新增）：默认 `false` 严格模式，仅布尔 `true` 生效；开启后允许把严格 JSON 数字字面量字符串转为数字，文法规则见下文「数值断言收紧与 `coerce`」。
- `options` 本身非对象、已撤销 Proxy 或读取 getter 抛错时，读取失败的字段按未传处理，**不会**抛出原生 `TypeError`（`coerce` 按 `false` 处理）。

`assertRecordArray` 的 `allowEmpty` 只约束数组本身，不下传到元素；元素错误用 `from[index]` 定位，`message` 同时作用于数组级与元素级错误。

```ts
import { assertRecord, assertRecordArray } from "@vueboot/helper";

assertRecord(payload, { from: "createUser.payload" });
// TypeError: [helper] createUser.payload: must be a plain object
assertRecordArray(list, { from: "createUser.list", allowEmpty: false });
// RangeError；元素非法时：[helper] createUser.list[1]: must be a plain object
```

类型收窄：

```ts
import { assertRecord } from "@vueboot/helper";

function handle(input: unknown) {
  assertRecord(input);
  input.id; // 收窄为 Record<string, unknown>，字段按 unknown 读取
}
```

> 泛型 `T` 只影响 TypeScript 类型层；运行时只校验「是普通对象」，不校验 `T` 的字段。

### 形状异常边界

- 已撤销 Proxy 作为 `assertArray` / `assertRecordArray` 的值时按非数组处理，抛 `TypeError`（`1.0.0`）；自 `1.1.0` 起 `assertArray`（`allowEmpty: false`）/ `assertRecordArray` / `assertScope` 将 Proxy 数组 `length` 读取抛错、`Symbol`、负数、小数、`Infinity` 统一转文档化 `TypeError`（不再透出原生异常或绕过空数组校验）；`assertArray` 默认 `allowEmpty: true` 时不读取 `length`；
- `assertRecord` 在 `allowEmpty: false` 且对象代理的 `ownKeys` / `getOwnPropertyDescriptor` 抛错时，抛 `TypeError`（`1.0.0`）；
- `assertRecordArray` 的数组代理读取 `length` 抛错时按非数组抛 `TypeError`，读取元素抛错时按元素非法抛 `TypeError` 并保留 `from[index]` / `message`（`1.0.0`）。

## 验证：结构与格式判断

验证函数只返回布尔值，不做任何转换；格式类函数（`isHex` / `isEmail` / `isHttpUrl` / `isChinaMobile` / `isChinaIdCard` / `isChinaUSCC`）对非字符串输入一律 `false`，`isNumeric` 额外接受有限 `number`，`isEmpty` 与 `isPlainObject` 接受任意值。

### `isEmpty` 的空值口径

| 输入 | 结果 | 说明 |
| --- | --- | --- |
| `null` / `undefined` | `true` | 缺失 |
| `""` | `true` | 空字符串（不 `trim`） |
| `" "` / `"\t"` | `false` | 空白字符串长度不为 0 |
| `[]` / `new Map()` / `new Set()` | `true` | 空容器（跨 realm 的 `Map` / `Set` 同样按标签识别） |
| `{}` / `Object.create(null)` | `true` | 没有自有可枚举字符串键的普通对象（含跨 realm） |
| `{ a: undefined }` | `false` | 有键即非空 |
| `0` / `false` / `NaN` | `false` | 合法业务值 |
| `Date` / 函数 / class 实例 / `arguments` | `false` | 非普通对象 |

### 格式校验规则与边界

| 函数 | 规则 | 不校验 / 注意 |
| --- | --- | --- |
| `isNumeric` | 有限 `number`，或 `trim` 后可完整转为有限数字的十进制字符串（可带符号、小数、科学计数法） | `0x` / `0b` / `0o`、`1e999`、布尔、数组、`null`、`BigInt` 均为 `false`；十六进制用 `isHex` / `parseInteger` |
| `isHex` | 字符串，可选符号与 `0x` / `0X` 前缀，至少一位 `[0-9a-fA-F]`，首尾空白忽略 | 只校验字符集：`"bad"` / `"dead"` 也是 `true`；不认 `#RRGGBB`、小数、空串 |
| `isPlainObject` | 原型为当前 realm 的 `Object.prototype`、`null`，或跨 realm 普通对象（`constructor` 源码匹配原生 `Object`） | 排除 `arguments`、class 实例、包装对象、内置对象、`Object.create({})`、已撤销 Proxy；`1.1.0` 警示：依赖可写 `constructor` 源码是结构启发式，伪造 `constructor = Object` 可绕过，不是安全信任边界 |
| `isEmail` | `local@domain.tld` 轻量规则：不支持 `+` 标签，不 trim，拒绝连续点与域名中的下划线；总长 ≤ 254、local ≤ 64、domain ≤ 253 | 不实现 RFC 5322（引号、注释、IP 字面量、多字节域名均不认） |
| `isHttpUrl` | `new URL(value)` 解析后协议为 `http:` 或 `https:` | 相对路径、缺协议、`ftp:` / `javascript:` / `mailto:` / `file:` 均为 `false` |
| `isChinaMobile` | `^1[3-9]\d{9}$`，仅字符串 | 不接受空格、连字符、`+86`、数字类型；不校验号段归属 |
| `isChinaIdCard` | 18 位、出生日期真实且不晚于当前、年份 ≥ 1900、ISO 7064 MOD 11-2 校验码；末位 `x` 按 `X` | 不校验行政区划码是否真实分配，不支持 15 位旧号码 |
| `isChinaUSCC` | 18 位字符集 `0-9A-HJ-NP-RT-UW-Y`（不含 `I` / `O` / `S` / `V` / `Z`）、GB 32100-2015 MOD 31 校验码 | 区分大小写；余数为 0 时校验码为 `"0"` |

```ts
import { isEmpty, isNumeric, isEmail, isChinaIdCard } from "@vueboot/helper";

isEmpty(" "); // false
isEmpty({ a: undefined }); // false
isNumeric("0x10"); // false —— 十六进制不算十进制数字字符串
isEmail("user+tag@example.com"); // false
isChinaIdCard("11010519491231002X"); // true —— 校验码与出生日期都正确
```

## 落地推荐与适配边界

- 对外部数据（请求入参、接口响应）做**形态假设**时用断言：失败即编程 / 契约错误，消息带上 `from` 便于定位；
- 对用户输入做**格式提示**时用验证函数：只返回布尔值，不抛错，表单提示文案由业务层决定；
- 所有验证只做格式与校验码层面判断，不代表号码归属、地址可达、企业真实存在；
- 空白字符串不算空：需要「空白也算空」时先 `value.trim()` 再判断；
- 运行时校验不替代 TypeScript 类型定义，也不校验泛型字段，复杂结构建议配合 `@vueboot/mapper`。