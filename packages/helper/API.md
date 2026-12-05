# @vueboot/helper — 接口参考

← [VueBoot](../../README.md) · [Helper 使用指南（README）](./README.md)

本文件是**接口参考**：完整签名、参数、返回值、边界条件与错误形状。只想快速上手看 [README](./README.md)。

零依赖工具包；除 `debounce` / `throttle`（闭包内计时器状态）与随机函数（随机性）外，其余函数均为纯函数。包只有一个入口 `@vueboot/helper`（主入口，无子路径导出）。

## 版本约定

本文件中的接口自 `0.4.0` 起提供 —— `0.4.0` 是本包的首次发布版本。`0.5.0` 新增颜色函数，见[颜色函数](#颜色函数050-新增)；`0.6.0` 将断言选项重构为 `from` / `message` / `allowEmpty` 并支持类型收窄，新增 `assertRecord` / `assertRecordArray` / `isHex` / `parseInteger`，`toInteger` 改为 `(value, mode)` 位置参数签名，`isNumeric` 收紧为只认十进制，并重构 `isPlainObject` 以支持跨 realm 普通对象。本包与其余四个包同属 Changesets `fixed` 组，五包锁步发布，任一条 changeset 会把它们一起升到同一版本。

表格的「版本」列即接口引入版本。

## 概览

| 函数                | 签名                                                     | 返回                    | 说明                       | 版本  |
| ------------------- | -------------------------------------------------------- | ----------------------- | -------------------------- | ----- |
| `assertString`      | `assertString(val, options?): asserts val is string`     | `asserts val is string` | 断言值是字符串             | 0.4.0 |
| `assertNumber`      | `assertNumber(val, options?): asserts val is number`     | `asserts val is number` | 断言值是 `number`          | 0.4.0 |
| `assertRangeNumber` | `assertRangeNumber(min, max, options?): void`            | `void`                  | 断言区间合法               | 0.4.0 |
| `assertPrecision`   | `assertPrecision(precision, options?): void`             | `void`                  | 断言精度是 `0..100` 的整数 | 0.4.0 |
| `assertArray`       | `assertArray(val, options?): asserts val is unknown[]`   | `asserts val is unknown[]` | 断言值是数组            | 0.4.0 |
| `assertRecord`      | `assertRecord<T>(val, options?): asserts val is T`       | `asserts val is T`      | 断言值是普通对象           | 0.6.0 |
| `assertRecordArray` | `assertRecordArray<T>(val, options?): asserts val is T[]` | `asserts val is T[]`   | 断言值是普通对象数组       | 0.6.0 |
| `isEmpty`           | `isEmpty(value: unknown): boolean`                             | `boolean`  | 判断值是否为空                       | 0.4.0 |
| `isNumeric`         | `isNumeric(value: unknown): boolean`                           | `boolean`  | 判断是否为数字或数字字符串           | 0.4.0 |
| `isHex`             | `isHex(value: unknown): boolean`                               | `boolean`  | 判断是否为十六进制数字字符串         | 0.6.0 |
| `isPlainObject`     | `isPlainObject(value: unknown): boolean`                       | `boolean`  | 判断是否为普通对象                   | 0.4.0 |
| `isEmail`           | `isEmail(value: unknown): boolean`                             | `boolean`  | 轻量邮箱格式校验                     | 0.4.0 |
| `isHttpUrl`         | `isHttpUrl(value: unknown): boolean`                           | `boolean`  | 判断是否为 `http` / `https` 绝对地址 | 0.4.0 |
| `isChinaMobile`     | `isChinaMobile(value: unknown): boolean`                       | `boolean`  | 判断是否为大陆 11 位手机号           | 0.4.0 |
| `isChinaIdCard`     | `isChinaIdCard(value: unknown): boolean`                       | `boolean`  | 判断是否为大陆二代身份证号           | 0.4.0 |
| `isChinaUSCC`       | `isChinaUSCC(value: unknown): boolean`                         | `boolean`  | 判断是否为统一社会信用代码           | 0.4.0 |
| `capitalize`        | `capitalize(value: string): string`                            | `string`   | 首字符转大写                         | 0.4.0 |
| `camelCase`         | `camelCase(value: string): string`                             | `string`   | 转为小驼峰命名                       | 0.4.0 |
| `pascalCase`        | `pascalCase(value: string): string`                            | `string`   | 转为大驼峰命名                       | 0.4.0 |
| `kebabCase`         | `kebabCase(value: string): string`                             | `string`   | 转为短横线命名                       | 0.4.0 |
| `snakeCase`         | `snakeCase(value: string): string`                             | `string`   | 转为下划线命名                       | 0.4.0 |
| `cutString`         | `cutString(value, maxLength, suffix?): string`                 | `string`   | 按长度截断                           | 0.4.0 |
| `cleanString`       | `cleanString(value, trimWhitespace?, removeNewlines?): string` | `string`   | 去首尾空白 / 换行                    | 0.4.0 |
| `stripHtml`         | `stripHtml(value: string): string`                             | `string`   | 去除 HTML 标签                       | 0.4.0 |
| `maskSensitive`     | `maskSensitive(value: string \| number): string`               | `string`   | 敏感信息脱敏                         | 0.4.0 |
| `rangeClamp`        | `rangeClamp(value, min, max): number`                          | `number`   | 限制在 `[min, max]` 内               | 0.4.0 |
| `toRound`           | `toRound(value: number \| string, precision?): number`         | `number`   | 按精度四舍五入                       | 0.4.0 |
| `toFloor`           | `toFloor(value: number \| string, precision?): number`         | `number`   | 按精度向下取整                       | 0.4.0 |
| `toCeil`            | `toCeil(value: number \| string, precision?): number`          | `number`   | 按精度向上取整                       | 0.4.0 |
| `inRange`           | `inRange(value, min, max): boolean`                            | `boolean`  | 判断是否在 `[min, max]` 内           | 0.4.0 |
| `toFixed`           | `toFixed(value: number \| string, precision?): string`         | `string`   | 固定小数位格式化                     | 0.4.0 |
| `toInteger`         | `toInteger(value: number \| string, mode?): number`            | `number`   | 转为安全整数（可配置取整方式）       | 0.6.0 |
| `parseInteger`      | `parseInteger(value: unknown, radix?): number`                 | `number`   | 解析十进制 / 十六进制整数            | 0.6.0 |
| `formatMoney`       | `formatMoney(value, prefix?, suffix?): string`                 | `string`   | 金额千分位格式化                     | 0.4.0 |
| `formatMoneyUpper`  | `formatMoneyUpper(value: number \| string): string`            | `string`   | 金额转大写人民币                     | 0.4.0 |
| `formatBytes`       | `formatBytes(value: number \| string, precision?): string`     | `string`   | 字节数格式化                         | 0.4.0 |
| `formatKW`          | `formatKW(value: number \| string, precision?): string`        | `string`   | 千（K）/ 万（W）展示                 | 0.4.0 |
| `randomString`      | `randomString(length?, chars?): string`                        | `string`   | 生成随机字符串                       | 0.4.0 |
| `randomInteger`     | `randomInteger(length): number`                                | `number`   | 生成指定长度的随机整数（首位非 0）   | 0.4.0 |
| `randomInt`         | `randomInt(min: number, max: number): number`                  | `number`   | 生成 `[min, max]` 内的随机整数       | 0.4.0 |
| `randomFloat`       | `randomFloat(min, max, precision?): number`                    | `number`   | 生成 `[min, max]` 内的随机浮点数     | 0.4.0 |
| `deepClone`         | `deepClone<T>(value: T): T`                                    | `T`        | 深拷贝                               | 0.4.0 |
| `deepMerge`         | `deepMerge<T>(...sources: Array<Partial<T>>): T`               | `T`        | 深合并普通对象                       | 0.4.0 |
| `debounce`          | `debounce(fn, delay?): (...args) => void`                      | `function` | 防抖                                 | 0.4.0 |
| `throttle`          | `throttle(fn, delay?): (...args) => void`                      | `function` | 节流                                 | 0.4.0 |
| `toBool`            | `toBool(value, trueStrings?, falseStrings?): boolean`          | `boolean`  | 任意值转布尔                         | 0.4.0 |
| `fileExtToMime`     | `fileExtToMime(ext: string): string`                           | `string`   | 扩展名转 MIME                        | 0.4.0 |
| 颜色函数            | 见[颜色函数](#颜色函数050-新增)章节（16 个）                   | —          | 解析、转换、调整、对比度与色差       | 0.5.0 |

全部函数都是命名导出，来自 `src/assert.ts` / `src/validation.ts` / `src/string.ts` / `src/number.ts` / `src/format.ts` / `src/random.ts` / `src/object.ts` / `src/function.ts` / `src/convert.ts` / `src/file.ts` / `src/color.ts`，由 `src/index.ts` 汇总。

## 断言函数

`src/assert.ts`：参数类型与范围的防御性检查。失败时抛 `TypeError`（类型不符）或 `RangeError`（长度 / 范围不符）。
除 `assertRangeNumber` / `assertPrecision` 外，断言函数声明为 `asserts val is T`，通过后 TypeScript 会收窄参数类型。

所有断言接收可选的 `AssertOptions`；字符串 / 数组 / 对象断言额外接受 `AllowEmptyOptions`：

| 选项         | 类型      | 默认值 | 说明                                                       |
| ------------ | --------- | ------ | ---------------------------------------------------------- |
| `from`       | `string`  | `""`   | 调用来源（如 `"createUser.payload"`），非空时拼进错误消息  |
| `message`    | `string`  | —      | 消息正文覆盖，默认使用内置文案                             |
| `allowEmpty` | `boolean` | `true` | 是否允许空字符串 / 空数组 / 空对象；`false` 时空值抛 `RangeError` |

错误消息统一以 `[helper]` 开头；`from` 非空时形如 `[helper] createUser.payload: 必须是字符串`。
`message` 只替换正文，`[helper]` 前缀与 `from` 保留。`options` 传入非对象或 `from` / `message` 不是字符串时
忽略该字段，不会拼接出额外错误。`allowEmpty` 不是布尔值时按 `true` 处理。

### `assertString(val: unknown, options?: AllowEmptyOptions): asserts val is string`

自 `0.4.0` 起提供；`0.6.0` 起第二个参数改为选项对象（`from` / `message` / `allowEmpty`）。

**行为**：`typeof val !== "string"` 时抛 `TypeError`。默认允许空字符串；`allowEmpty: false` 且
`val.length === 0` 时抛 `RangeError`。空白字符串（长度大于 `0`）不算空。

```ts
assertString("a"); // 通过
assertString(1); // 抛 TypeError
assertString("", { allowEmpty: false }); // 抛 RangeError
assertString(1, { from: "createUser.name", message: "必须是名称字符串" });
// TypeError: [helper] createUser.name: 必须是名称字符串
```

### `assertNumber(val: unknown, options?: AssertOptions): asserts val is number`

自 `0.4.0` 起提供；`0.6.0` 起第二个参数改为选项对象。

**行为**：`typeof val !== "number"` 时抛 `TypeError`。只检查类型：`NaN`、`±Infinity` 均通过。

```ts
assertNumber(1); // 通过
assertNumber(Number.NaN); // 通过
assertNumber("1"); // 抛 TypeError
```

### `assertRangeNumber(min: number, max: number, options?: AssertOptions): void`

自 `0.4.0` 起提供；`0.6.0` 起第三个参数改为选项对象。

**行为**：`min` / `max` 不是数字类型时抛 `TypeError`；为 `NaN` 时抛 `RangeError`
（`min 和 max 必须是有效数字`）；`min > max` 时抛 `RangeError`（`min 不能大于 max`）。
`min === max` 合法。

```ts
assertRangeNumber(1, 2); // 通过
assertRangeNumber(2, 1); // 抛 RangeError
assertRangeNumber(Number.NaN, 1); // 抛 RangeError
```

### `assertPrecision(precision: number, options?: AssertOptions): void`

自 `0.4.0` 起提供；`0.6.0` 起支持第二个选项参数。

**行为**：`precision` 不是数字类型时抛 `TypeError`；不是 `0..100` 的整数时抛 `RangeError`，
消息为 `[helper] precision 必须是 0 到 100 之间的整数`（传入 `from` 时带调用位置）。

```ts
assertPrecision(0); // 通过
assertPrecision(100); // 通过
assertPrecision(1.5); // 抛 RangeError
```

### `assertArray(val: unknown, options?: AllowEmptyOptions): asserts val is unknown[]`

自 `0.4.0` 起提供；`0.6.0` 起第二个参数改为选项对象（`from` / `message` / `allowEmpty`）。

**行为**：`Array.isArray(val)` 为 `false` 时抛 `TypeError`。默认允许空数组；
`allowEmpty: false` 且 `val.length === 0` 时抛 `RangeError`。稀疏数组按 `length` 判断。

```ts
assertArray([]); // 通过
assertArray({}); // 抛 TypeError
assertArray([], { allowEmpty: false }); // 抛 RangeError
```

### `assertRecord<T = Record<string, unknown>>(val: unknown, options?: AllowEmptyOptions): asserts val is T`

自 `0.6.0` 起提供。

**行为**：`isPlainObject(val)` 为 `false` 时抛 `TypeError`。默认允许空对象；
`allowEmpty: false` 且无自有可枚举字符串键时抛 `RangeError`。
运行时只校验「普通对象」，不校验泛型 `T` 的具体字段；`T` 仅影响类型收窄。

```ts
assertRecord({ a: 1 }); // 通过
assertRecord(Object.create(null)); // 通过
assertRecord([]); // 抛 TypeError
assertRecord({}, { allowEmpty: false }); // 抛 RangeError
```

### `assertRecordArray<T = Record<string, unknown>>(val: unknown, options?: AllowEmptyOptions): asserts val is T[]`

自 `0.6.0` 起提供。

**行为**：不是数组时抛 `TypeError`；任一元素不是普通对象时抛 `TypeError`。
默认允许空数组；`allowEmpty: false` 且数组为空时抛 `RangeError`。
`allowEmpty` 只约束数组本身，不作用于元素。传入 `from` 时，元素错误消息会带上下标；
传入 `message` 时，数组级与元素级错误都使用该正文。

```ts
assertRecordArray([{ a: 1 }, { b: 2 }]); // 通过
assertRecordArray([{ a: 1 }, 1], { from: "list" });
// TypeError: [helper] list[1]: 必须是普通对象
assertRecordArray([], { allowEmpty: false }); // 抛 RangeError
```

## 验证函数

`src/validation.ts`：只做结构与格式判断，不做任何数据转换。非字符串输入一律返回 `false`。
`isPlainObject` 实现位于 `src/object.ts`，按功能归类在此章节，从包入口同样可直接导入。

### `isEmpty(value: unknown): boolean`

自 `0.4.0` 起提供。

**返回**：`true` 表示按本包的定义为空。

**行为与边界**：

- `null` / `undefined` → `true`。
- 空字符串（`length === 0`，**不 trim**）→ `true`；空白字符串 `" "` / `"\t"` → `false`。
- 空数组 `[]` → `true`；非空数组 → `false`。
- 空 `Map` / `Set`（`size === 0`）→ `true`；有元素 → `false`；跨 realm 的 `Map` / `Set` 同样按标签识别（自 `0.6.0`）。
- 普通对象（含跨 realm 普通对象与 `Object.create(null)`）没有自有可枚举字符串键 → `true`；`{ a: undefined }` → `false`（自 `0.6.0` 支持跨 realm）。
- 原型不是 `Object.prototype` / `null` 的对象一律 `false`：`Date`、class 实例、包装对象；`arguments` 也不是普通对象，判 `false`。
- `0`、`NaN`、`false`、函数、Symbol → `false`。
- 不做深比较、不 trim、不调用 `valueOf()`。

```ts
isEmpty(null); // true
isEmpty(""); // true
isEmpty(" "); // false
isEmpty([]); // true
isEmpty({}); // true
isEmpty(Object.create(null)); // true
isEmpty({ a: undefined }); // false
isEmpty(0); // false
isEmpty(new Date()); // false
isEmpty(new Map()); // true
isEmpty(() => undefined); // false
```

### `isNumeric(value: unknown): boolean`

自 `0.4.0` 起提供。

**行为与边界**：

- `number`：仅有限值；`NaN`、`±Infinity` → `false`。
- `string`：先 `trim`，空串 → `false`；只接受十进制数字（可带符号、小数、科学计数法），
  `0x` / `0b` / `0o` 前缀 → `false`（自 `0.6.0`）；转换后必须是有限值。
- 其它类型（布尔、数组、`null`、对象、`BigInt` 等）→ `false`。
- 接受科学计数法（`"1e3"`）与前后空白；不接受 `"NaN"` / `"Infinity"` / `"1e999"`。

```ts
isNumeric(0); // true
isNumeric(-1.5); // true
isNumeric(" 3.14 "); // true
isNumeric(""); // false
isNumeric("NaN"); // false
isNumeric(Number.NaN); // false
isNumeric(true); // false
isNumeric([]); // false
```

### `isHex(value: unknown): boolean`

自 `0.6.0` 起提供。

**行为与边界**：

- 接受裸十六进制（`"1A"`、`"ff"`）与 `0x` / `0X` 前缀，可带正负号，首尾空白会被忽略。
- 只校验字符集：`"bad"` / `"dead"` 这类纯字母串同样为 `true`。
- 不接受空串、单独前缀（`"0x"`）、小数、`"#RRGGBB"` 颜色写法与非字符串；颜色请用 `isValidColor` / `parseColor`。

```ts
isHex("1A"); // true
isHex("0x1A"); // true
isHex("0XFF"); // true
isHex("-FF"); // true
isHex("0x"); // false
isHex("1.5"); // false
isHex("#FF0000"); // false
```

### `isPlainObject(value: unknown): boolean`

自 `0.4.0` 起提供。

**行为与边界**：原型为当前 realm 的 `Object.prototype`、`null`，或跨 realm 的普通对象为 `true`；
数组、类实例、`Date`、`Map` / `Set` / `WeakMap` / `WeakSet`、`RegExp`、`Error`、`Promise`、
包装对象、`arguments`、`Object.create({})`、已撤销的 `Proxy`、函数、原始值均为 `false`。
带自定义 `Symbol.toStringTag` 的普通对象仍为 `true`。

判断顺序：排除原始值与 `null` → 原型为 `null` → 原型为当前 realm 的 `Object.prototype`
→ 原型自有的 `constructor` 源码与原生 `Object` 一致（覆盖跨 realm 普通对象）。
通过 `Object.setPrototypeOf` 伪造原型的极端对象无法内省，按非纯对象处理。

```ts
isPlainObject({}); // true
isPlainObject(Object.create(null)); // true
isPlainObject([]); // false
isPlainObject(new Date()); // false
isPlainObject(new (class A {})()); // false
isPlainObject(Object.create({})); // false
```

### `isEmail(value: unknown): boolean`

自 `0.4.0` 起提供。

**行为与边界**：

- 匹配 `^\w+((-\w+)|(\.\w+))*@[A-Za-z0-9]+((\.|-)[A-Za-z0-9]+)*\.[A-Za-z0-9]+$`。
- 不接受 `+` 标签（`user+tag@example.com` → `false`），不接受空白、前导 / 尾随空格、连续点、以下划线拼域名。
- 长度上限遵循 RFC 5321：总长 254、local 64、domain 253（自 `0.6.0`）。
- 不实现 RFC 5322：不认引号、注释、IP 字面量、多字节域名。
- 只做格式提示，不代表地址真实存在。

```ts
isEmail("a@b.co"); // true
isEmail("user.name@example.com"); // true
isEmail("a@b"); // false
isEmail("a b@c.com"); // false
isEmail("user+tag@example.com"); // false
isEmail(123); // false
```

### `isHttpUrl(value: unknown): boolean`

自 `0.4.0` 起提供。

**行为与边界**：用 `new URL(value)` 解析，协议必须是 `http:` 或 `https:`；相对路径、缺协议、`ftp:` / `javascript:` / `mailto:` / `file:` 均返回 `false`。解析失败不抛错。

```ts
isHttpUrl("https://example.com/path?x=1"); // true
isHttpUrl("http://localhost:3000"); // true
isHttpUrl("/relative"); // false
isHttpUrl("example.com"); // false
isHttpUrl("ftp://example.com"); // false
```

### `isChinaMobile(value: unknown): boolean`

自 `0.4.0` 起提供。

**行为与边界**：匹配 `^1[3-9]\d{9}$`，只接受字符串；不接受空格、连字符、`+86`、数字类型。不校验号段归属地。

```ts
isChinaMobile("13812345678"); // true
isChinaMobile("12812345678"); // false
isChinaMobile("1381234567"); // false
isChinaMobile("138 1234 5678"); // false
isChinaMobile(13812345678); // false
```

### `isChinaIdCard(value: unknown): boolean`

自 `0.4.0` 起提供。

**行为与边界**：

- 格式：18 位，前 17 位数字，末位数字或 `X` / `x`。
- 出生日期必须真实存在（月份、日期不溢出）且不晚于当前时间，年份不早于 `1900`。
- 校验码按 ISO 7064:1983 MOD 11-2 计算；末位 `x` 按 `X` 处理。
- 不校验行政区划码是否真实分配，也不支持 15 位旧号码。

```ts
isChinaIdCard("11010519491231002X"); // true
isChinaIdCard("11010519491231002x"); // true
isChinaIdCard("110105194912310021"); // false —— 校验码错误
isChinaIdCard("11010519491331002X"); // false —— 月份 13
isChinaIdCard("11010519490230002X"); // false —— 2 月 30 日
isChinaIdCard("1101051949123100X"); // false —— 长度不足
```

### `isChinaUSCC(value: unknown): boolean`

自 `0.4.0` 起提供。

**行为与边界**：

- 格式：18 位，字符集为 `0-9` 与 `A-HJ-NP-RT-UW-Y`（不含 `I` / `O` / `S` / `V` / `Z`），区分大小写。
- 校验码按 GB 32100-2015 加权求和 MOD 31 计算。
- 不区分登记管理部门、主体类型或地区。

```ts
isChinaUSCC("91350100M000100Y43"); // true
isChinaUSCC("9144030071526726XG"); // true
isChinaUSCC("91350100M000100Y44"); // false —— 校验码错误
isChinaUSCC("91350100M000100I43"); // false —— 字符集不含 I
isChinaUSCC("91350100m000100y43"); // false —— 小写
```

## 字符串函数

`src/string.ts`：ASCII 字母数字的分词、大小写转换、截断、清理与脱敏。

分词规则（`camelCase` / `pascalCase` / `kebabCase` / `snakeCase` 共用，内部实现）：

1. 在小写字母 / 数字与大写字母之间插入边界：`fooBar` → `foo Bar`。
2. 在连续大写与「大写 + 小写」之间插入边界：`XMLParser` → `XML Parser`。
3. 按非字母数字（`[^A-Za-z0-9]+`）切分，丢弃空段，每段转小写。

只处理 ASCII：中文等非 ASCII 字符会被当作分隔符丢弃。

### `capitalize(value: string): string`

自 `0.4.0` 起提供。

**返回**：首字符转大写、其余字符原样保留；空串原样返回。
自 `0.5.0` 起，非字符串输入返回 `""`；同一兜底规则适用于 `camelCase` / `pascalCase` /
`kebabCase` / `snakeCase`。

```ts
capitalize("abc"); // "Abc"
capitalize("ABC"); // "ABC"
capitalize(""); // ""
```

### `camelCase(value: string): string`

自 `0.4.0` 起提供。

**返回**：小驼峰字符串；无可识别词时返回 `""`。

```ts
camelCase("foo bar"); // "fooBar"
camelCase("user_profile-name"); // "userProfileName"
camelCase("XMLParser"); // "xmlParser"
camelCase("中文"); // ""
```

### `pascalCase(value: string): string`

自 `0.4.0` 起提供。

**返回**：每段首字母大写后拼接；无可识别词时返回 `""`。

```ts
pascalCase("hello_world"); // "HelloWorld"
pascalCase("XMLParser"); // "XmlParser"
```

### `kebabCase(value: string): string`

自 `0.4.0` 起提供。

**返回**：小写词用 `-` 连接；不会产生首尾或连续 `-`。

```ts
kebabCase("FooBar"); // "foo-bar"
kebabCase("foo_bar baz"); // "foo-bar-baz"
```

### `snakeCase(value: string): string`

自 `0.4.0` 起提供。

**返回**：小写词用 `_` 连接；不会产生首尾或连续 `_`。

```ts
snakeCase("FooBar"); // "foo_bar"
snakeCase("XMLParser"); // "xml_parser"
```

### `cutString(value: string, maxLength: number, suffix = "..."): string`

自 `0.4.0` 起提供。

| 参数        | 类型     | 默认值  | 说明                       |
| ----------- | -------- | ------- | -------------------------- |
| `value`     | `string` | —       | 原文，按 Unicode 码点计算长度 |
| `maxLength` | `number` | —       | 最大长度，向下取整后使用   |
| `suffix`    | `string` | `"..."` | 截断后追加的后缀，参与预算 |

**行为与边界**：

1. `limit = Math.floor(maxLength)`；`limit <= 0` 返回 `""`。
2. 原文码点数不超过 `limit` 时原样返回。
3. `suffix` 的码点数 `>= limit` 时只截断、不追加后缀。
4. 否则返回前 `limit - suffix 码点数` 个码点 + `suffix`。

返回值长度始终不超过有限的 `maxLength`；长度按 Unicode 码点计，emoji 等代理对不会被切成半个字符（自 `0.6.0`）。

```ts
cutString("hello world", 8); // "hello..."
cutString("hello world", 8, "…"); // "hello w…"
cutString("hello", 2, "..."); // "he"
cutString("hello", 3.9); // "hel"
cutString("hello", 0); // ""
```

### `cleanString(value: string, trimWhitespace = true, removeNewlines = true): string`

自 `0.4.0` 起提供。

| 参数             | 类型      | 默认值 | 说明                 |
| ---------------- | --------- | ------ | -------------------- |
| `value`          | `string`  | —      | 原始字符串           |
| `trimWhitespace` | `boolean` | `true` | 是否去除首尾空白     |
| `removeNewlines` | `boolean` | `true` | 是否删除 `\r` / `\n` |

**返回**：清理后的字符串；非字符串输入返回 `""`。

```ts
cleanString("  hello  "); // "hello"
cleanString("a\nb\r\nc"); // "abc"
cleanString("  a \n b  ", false, true); // "  a  b  "
cleanString("  a \n b  ", true, false); // "a \n b"
```

### `stripHtml(value: string): string`

自 `0.4.0` 起提供。

**行为与边界**：依次移除 HTML 注释、`<script>` / `<style>` 块（大小写不敏感）、其余标签，最后 `trim`。纯正则实现，不依赖 `DOMParser`；**不解码 HTML 实体**（`&amp;` 保持原样）。非字符串输入返回 `""`。

```ts
stripHtml("<p>Hello <b>world</b></p>"); // "Hello world"
stripHtml("<script>alert(1)</script><div>ok</div>"); // "ok"
stripHtml("<span>a &amp; b</span>"); // "a &amp; b"
```

### `maskSensitive(value: string | number): string`

自 `0.4.0` 起提供。

**返回**：脱敏后的字符串；空串或纯空白返回 `""`。

**识别规则**（先移除空格、`-`、`()` 等分隔符，按以下顺序判断）：

1. 手机号（`1[3-9]` 开头 11 位）：保留前 3 后 4，中间 `****`。
2. 邮箱（`@` 前至少 1 位、域名至少 4 位）：`local` 不超过 3 位时保留首字符，否则保留前 3 位，后接 `***`，域名保留。
3. 身份证（15 位，或 17 位数字 + 数字 / `X`）：保留前 6 后 4，中间 `*`。
4. 固定电话（7~8 位，或 `0` 开头 10~12 位）：7~8 位保留前 3 后 2；10~12 位保留前 3 后 4；星号数由长度推导，结果长度不变（自 `0.6.0`）。
5. 车牌号（省份简称 + 字母 + 5~6 位字母数字）：保留前 2 后 2。
6. 未命中以上格式时按姓名处理：1 字 → `*`；2 字 → 姓 + `*`；3 字 → 姓 + `*` + 末字；4 字 → 姓 + `**` + 末字；更长按长度保留首尾字符。

```ts
maskSensitive("13812345678"); // "138****5678"
maskSensitive("user@example.com"); // "use***@example.com"
maskSensitive("110101199001011234"); // "110101********1234"
maskSensitive("01012345678"); // "010****5678"
maskSensitive("京A12345"); // "京A***45"
maskSensitive("张三"); // "张*"
maskSensitive(13812345678); // "138****5678"
```

## 数字函数

`src/number.ts`：范围限制、按精度舍入与区间判断。

### `rangeClamp(value: number, min: number, max: number): number`

自 `0.4.0` 起提供。

**返回**：`Math.min(Math.max(value, min), max)`。

**行为与边界**：

- `min > max` 或 `min` / `max` 为 `NaN` 时抛 `RangeError`。
- `value` 为 `NaN` 时返回 `NaN`；`±Infinity` 按区间正常截断。
- 不做取整、不做类型转换；自 `0.5.0` 起 `value` 不是 `number` 时返回 `NaN`，
  `inRange` 对应返回 `false`，不会因 `Symbol` 等类型抛原生 `TypeError`。

```ts
rangeClamp(5, 1, 10); // 5
rangeClamp(-1, 0, 1); // 0
rangeClamp(11, 0, 1); // 1
rangeClamp(Number.NaN, 0, 1); // NaN
rangeClamp(1, 2, 1); // 抛 RangeError
```

### `toRound(value: number | string, precision = 0): number`

自 `0.4.0` 起提供。

**返回**：按指定精度四舍五入后的数字；`value` 不是有限数字时返回 `0`。

**行为与边界**：

- `precision` 必须是 `0..100` 的整数，否则抛 `RangeError`；非数字类型抛 `TypeError`。
- 实现为 `factor = 10 ** precision`，`Math.round(Number(value) * factor) / factor`。
- `.5` 按 `Math.round` 语义向正无穷舍入：`toRound(2.5)` → `3`，`toRound(-2.5)` → `-2`。
- `NaN`、`±Infinity`、`"abc"`、空串等返回 `0`。
- 安全整数输入直接原样返回，不经过精度缩放（自 `0.6.0`）。
- 结果超出安全整数范围时按方向返回 `Number.MAX_SAFE_INTEGER` / `Number.MIN_SAFE_INTEGER`（自 `0.6.0`）。
- 舍入结果为 `-0` 时归一为 `0`（自 `0.6.0`）。
- 受 IEEE-754 表示影响，`toRound(1.005, 2)` → `1`。

```ts
toRound(1.2345, 2); // 1.23
toRound("1.235", 2); // 1.24
toRound(2.5); // 3
toRound(-2.5); // -2
toRound(1.005, 2); // 1
toRound(Number.NaN, 2); // 0
toRound("abc", 2); // 0
toRound(1, -1); // 抛 RangeError
```

### `toFloor(value: number | string, precision = 0): number`

自 `0.4.0` 起提供。

**行为**：与 `toRound` 相同的精度校验、非数字兜底与安全整数钳制，舍入方式为 `Math.floor`。

```ts
toFloor(1.239, 2); // 1.23
toFloor(-1.23, 1); // -1.3
toFloor("1.239", 2); // 1.23
toFloor("abc", 2); // 0
```

### `toCeil(value: number | string, precision = 0): number`

自 `0.4.0` 起提供。

**行为**：与 `toRound` 相同的精度校验、非数字兜底与安全整数钳制，舍入方式为 `Math.ceil`。

```ts
toCeil(1.231, 2); // 1.24
toCeil(-1.23, 1); // -1.2
toCeil("1.231", 2); // 1.24
toCeil("abc", 2); // 0
```

### `inRange(value: number, min: number, max: number): boolean`

自 `0.4.0` 起提供。

**行为与边界**：

- 闭区间：端点算在内。
- `min > max` 或 `min` / `max` 为 `NaN` 时抛 `RangeError`。
- `value` 为 `NaN` 时返回 `false`。
- 不做取整、不做类型转换。

```ts
inRange(1, 1, 3); // true
inRange(3, 1, 3); // true
inRange(4, 1, 3); // false
inRange(Number.NaN, 0, 1); // false
inRange(1, 3, 1); // 抛 RangeError
```

### `toFixed(value: number | string, precision = 2): string`

自 `0.4.0` 起提供。

**返回**：固定小数位的字符串；非数字输入原样转成字符串返回。

**行为与边界**：

- `precision` 必须是 `0..100` 的整数，否则抛 `RangeError`；非数字类型抛 `TypeError`。
- 数字字符串会先转换再 `toFixed`。
- `NaN` → `"NaN"`，`Infinity` → `"Infinity"`，`"abc"` → `"abc"`。
- 舍入遵循 `Number.prototype.toFixed`；舍入到负零时输出 `"0"` / `"0.0"`，不带负号。
- 绝对值为 `1e21` 及以上时按 JS 规范返回指数形式（如 `1e21` → `"1e+21"`），不补足小数位。
- 自 `0.5.0` 起，无法安全转成字符串的极端值（如无 `toString` / `valueOf` 的对象）返回 `""`，
  不再抛原生 `TypeError`。

```ts
toFixed(1.2, 2); // "1.20"
toFixed(1.235, 2); // "1.24"
toFixed("1.2"); // "1.20"
toFixed("abc"); // "abc"
toFixed(1, 101); // 抛 RangeError
```

### `toInteger(value: number | string, mode: RoundMode = "trunc"): number`

自 `0.6.0` 起提供。

**参数**：

| 参数    | 类型                                      | 默认值    | 说明                                       |
| ------- | ----------------------------------------- | --------- | ------------------------------------------ |
| `value` | `number \| string`                        | —         | 有限数字或可完整转换为有限数字的字符串     |
| `mode`  | `"trunc" \| "floor" \| "ceil" \| "round"` | `"trunc"` | 取整方式，默认向零截断                     |

**行为与边界**：

- `value` 先经 `isNumeric` 校验；字符串会先 `trim`，只接受可完整转换为有限数字的值。
- `NaN`、`±Infinity`、非数字字符串、空串与运行期传入的未知 `mode` 返回 `0`，不抛错。
- 默认 `Math.trunc`，与 `toRound` / `toFloor` / `toCeil` 的精度舍入不同，这里只做整数取整。
- 取整后超出安全整数范围时按方向钳制：正方向返回 `Number.MAX_SAFE_INTEGER`，
  负方向返回 `Number.MIN_SAFE_INTEGER`。
- 结果为 `-0` 时归一为 `0`。
- 不修改入参，不做隐式类型转换。

```ts
toInteger(1.9); // 1
toInteger(-1.9); // -1
toInteger("1.9"); // 1
toInteger("1.5", "round"); // 2
toInteger(Number.NaN); // 0
toInteger(Number.POSITIVE_INFINITY); // 0
toInteger("abc"); // 0
```

### `parseInteger(value: unknown, radix: 10 | 16 = 10): number`

自 `0.6.0` 起提供。

**参数**：

| 参数    | 类型        | 默认值 | 说明                                              |
| ------- | ----------- | ------ | ------------------------------------------------- |
| `value` | `unknown`   | —      | 字符串或 `number`；其它类型返回 `0`               |
| `radix` | `10 \| 16`  | `10`   | 解析进制；未知值返回 `0`                          |

**行为与边界**：

- 字符串先 `trim`；只接受整数形式，小数、科学计数法、空串与非法字符返回 `0`。
- 十六进制接受裸写法（`"1A"`）与 `0x` / `0X` 前缀，可带正负号；默认十进制不自动识别 `0x`。
- 传入 `number` 时按 `Math.trunc` 取整，`NaN` / `±Infinity` 返回 `0`，`radix` 被忽略。
- 超出安全整数范围时按方向返回 `Number.MAX_SAFE_INTEGER` / `Number.MIN_SAFE_INTEGER`；`-0` 归一为 `0`。
- 不抛错。需要按 `floor` / `ceil` / `round` 取整时用 `toInteger`。

```ts
parseInteger("42"); // 42
parseInteger(" -42 "); // -42
parseInteger("1.9"); // 0
parseInteger("1A", 16); // 26
parseInteger("0x1A", 16); // 26
parseInteger("-0x1A", 16); // -26
parseInteger("0x1A"); // 0（默认十进制）
parseInteger("FFFFFFFFFFFFFFFF", 16); // Number.MAX_SAFE_INTEGER
```

## 格式化函数

`src/format.ts`：金额、大写人民币、字节数与 K / W 展示。

### `formatMoney(value: number | string, prefix = "￥", suffix = "元"): string`

自 `0.4.0` 起提供。

**返回**：`prefix + 千分位整数 + "." + 两位小数 + suffix`。
自 `0.5.0` 起，`prefix` / `suffix` 非字符串时按 `""` 处理，避免 `Symbol` 等类型在模板拼接时抛错。

**行为与边界**：

- 固定保留 2 位小数，按 `toFixed(2)` 四舍五入。
- 负数保留负号，位于前缀之后、整数之前；舍入到 `0.00` 时不再带负号（自 `0.6.0`）。
- 绝对值 `>= 1e21` 时小数部分按 `Number#toFixed` 规范可能输出指数形式，金额场景通常不会触及。
- 非数字（含 `NaN`、`Infinity`、非数字字符串）按 `0` 处理，返回 `prefix + "0.00" + suffix`。
- 数字字符串会先转换。
- 不做货币本地化、不处理汇率，只做展示格式化。

```ts
formatMoney(1234567.89); // "￥1,234,567.89元"
formatMoney(1000); // "￥1,000.00元"
formatMoney(-1234.5, "", ""); // "-1,234.50"
formatMoney(1000, "$", " USD"); // "$1,000.00 USD"
formatMoney(1234.566); // "￥1,234.57元"
formatMoney("abc"); // "￥0.00元"
```

### `formatMoneyUpper(value: number | string): string`

自 `0.4.0` 起提供。

**返回**：大写人民币字符串；`0` → `"零元整"`，负数加 `"负"` 前缀。

**行为与边界**：

- 先四舍五入到分，再按财务大写（`零壹贰叁肆伍陆柒捌玖`、`仟佰拾`、万 / 亿）拼接。
- `10` → `"拾元整"`（不补「壹」）；整额补「整」。
- 支持到「仟亿」级（金额小于 1 万亿元）；更大的金额返回 `""`。
- 非数字、`NaN`、`±Infinity` 返回 `""`。
- 不校验金额是否为负、不做货币符号。

```ts
formatMoneyUpper(1234.56); // "壹仟贰佰叁拾肆元伍角陆分"
formatMoneyUpper(100.05); // "壹佰元零伍分"
formatMoneyUpper(0.05); // "伍分"
formatMoneyUpper(10); // "拾元整"
formatMoneyUpper(10000); // "壹万元整"
formatMoneyUpper(-1234.5); // "负壹仟贰佰叁拾肆元伍角"
formatMoneyUpper(0); // "零元整"
formatMoneyUpper(1e12); // "" —— 超出支持范围
formatMoneyUpper("abc"); // ""
```

### `formatBytes(value: number | string, precision = 2): string`

自 `0.4.0` 起提供。

**返回**：带单位的字节数，如 `"9.77 MB"`。

**行为与边界**：

- 单位按 1024 进位：`B` / `KB` / `MB` / `GB` / `TB` / `PB`；超过 `PB` 继续以 `PB` 表示。
- 使用 `Math.ceil` 语义向上舍入保留 `precision` 位小数，默认 2 位；超大数值不会被安全整数范围钳制（自 `0.6.0`）。
- `precision` 必须是 `0..100` 的整数，否则抛 `RangeError`；非数字类型抛 `TypeError`。
- 小于 1024 时直接输出字节数；负数原样输出（如 `-5` → `"-5 B"`）。
- 非数字返回 `"0 B"`。

```ts
formatBytes(1024); // "1 KB"
formatBytes(1024 ** 2); // "1 MB"
formatBytes(10241234); // "9.77 MB"
formatBytes(1536, 0); // "2 KB"
formatBytes(1536, 1); // "1.5 KB"
formatBytes(-5); // "-5 B"
formatBytes("abc"); // "0 B"
formatBytes(1024, 101); // 抛 RangeError
```

### `formatKW(value: number | string, precision = 1): string`

自 `0.4.0` 起提供。

**返回**：千（`K`）或万（`W`）形式的展示字符串。

**行为与边界**：

- 先 `Math.trunc` 取整；小于 1（含负数、`0`）返回 `"0"`。
- 小于 1000 原样输出数字字符串。
- 1000~9999 除以 1000 并加 `K`；10000 及以上除以 10000 并加 `W`。
- 使用 `Math.floor` 语义向下保留 `precision` 位小数，默认 1 位；超大数值不会被安全整数范围钳制（自 `0.6.0`）。
- `precision` 必须是 `0..100` 的整数，否则抛 `RangeError`；非数字类型抛 `TypeError`。
- 非数字（含 `NaN`、`±Infinity`）返回 `"-"`。

```ts
formatKW(0); // "0"
formatKW(999); // "999"
formatKW(5632); // "5.6K"
formatKW(9999); // "9.9K"
formatKW(10000); // "1W"
formatKW(20600); // "2W"
formatKW(1032550); // "103.2W"
formatKW(5632, 2); // "5.63K"
formatKW(-5); // "0"
formatKW("abc"); // "-"
formatKW(1000, -1); // 抛 RangeError
```

## 随机函数

`src/random.ts`：随机字符串与随机数。注意这些函数不满足「同一输入同一输出」，已从纯函数约定中豁免。

各函数每次调用相互独立，**允许返回相同结果，不做去重**；需要唯一性时请在业务层校验或去重。字符集中重复的字符会按出现次数加权。

### `randomString(length = 16, chars = DEFAULT_RANDOM_CHARS): string`

自 `0.4.0` 起提供。

| 参数     | 类型     | 默认值                  | 说明                      |
| -------- | -------- | ----------------------- | ------------------------- |
| `length` | `number` | `16`                    | 生成长度，必须是正整数    |
| `chars`  | `string` | 大小写字母 + 数字字符集 | 可选字符集，至少 2 个 Unicode 字符（按码点计） |

**返回**：长度为 `length` 的随机字符串。

**行为与边界**：

- 优先使用 `globalThis.crypto.getRandomValues`，并通过拒绝采样消除取模偏差。
- 运行环境不提供 Web Crypto 时退回 `Math.random`；该路径**不是密码学安全的**。
- 首字符不会取 ASCII 数字（`0`-`9`）；若 `chars` 全部是数字则允许数字开头。
- 其余字符从 `chars` 中等概率抽取（字符集本身重复的字符会按出现次数加权）。
- 字符集按 Unicode 码点切分，emoji 等代理对不会被拆成半个字符；字符集长度也按码点判断（自 `0.6.0`）。
- 默认字符集按源码原样使用：`abacdefghjklmnopqrstuvwxyzABCDEFGHJKLMNOPQRSTUVWXYZ0123456789`（其中 `a` 重复，未使用 `i` / `I`）。
- `length` 不是正整数（含 `0`、负数、小数、`NaN`）抛 `RangeError`。
- `chars` 不是字符串抛 `TypeError`；`chars` 少于 2 个码点抛 `RangeError`（单个 emoji 只有 1 个码点，会抛错）。
- 每次调用结果不同，不保证可复现。

```ts
randomString(); // 16 位，例如 "aB3dE9fG2hJ5kL7m"
randomString(8, "0123456789"); // 8 位数字，例如 "01829364"
randomString(4, "ab"); // 4 位 a / b
randomString(0); // 抛 RangeError
randomString(5, "a"); // 抛 RangeError
randomString(5, null); // 抛 TypeError
```

### `randomInteger(length: number): number`

自 `0.4.0` 起提供。

| 参数     | 类型     | 说明                            |
| -------- | -------- | ------------------------------- |
| `length` | `number` | 位数，必须是 `1` 到 `15` 的整数 |

**返回**：指定长度的随机整数，首位不为 `0`。例如 `length = 4` 时结果在 `1000`~`9999`。

**行为与边界**：

- 每一位独立均匀抽取；首位从 `1`~`9` 中取，其余位从 `0`~`9` 中取。
- 长度上限 15，保证结果始终是安全整数（`Number.isSafeInteger` 为 `true`）。
- `length` 不是 `1..15` 的整数（含 `NaN`、小数、`0`、负数、`16`）抛 `RangeError`。
- 与 `randomString` 共用随机源：优先 Web Crypto，退路为 `Math.random`。

```ts
randomInteger(1); // 1~9
randomInteger(4); // 1000~9999，例如 5231
randomInteger(0); // 抛 RangeError
randomInteger(16); // 抛 RangeError
```

### `randomInt(min: number, max: number): number`

自 `0.4.0` 起提供。

| 参数  | 类型     | 说明         |
| ----- | -------- | ------------ |
| `min` | `number` | 下界（包含） |
| `max` | `number` | 上界（包含） |

**返回**：`[min, max]` 闭区间内的随机整数。

**行为与边界**：

- `min` / `max` 必须是安全整数；`min === max` 直接返回该值。
- `min > max` 抛 `RangeError`，不会自动交换。
- `max - min + 1` 也必须是安全整数；区间过大（例如整个 `MIN_SAFE_INTEGER..MAX_SAFE_INTEGER`）抛 `RangeError`。
- 区间超过 `2^32` 时用两个 uint32 组合 53 位随机值并拒绝采样，保持均匀分布。

```ts
randomInt(1, 10); // 1~10
randomInt(-5, 5); // -5~5
randomInt(3, 3); // 3
randomInt(10, 1); // 抛 RangeError
randomInt(1.5, 3); // 抛 RangeError
```

### `randomFloat(min: number, max: number, precision = 2): number`

自 `0.4.0` 起提供。

| 参数        | 类型     | 默认值 | 说明                             |
| ----------- | -------- | ------ | -------------------------------- |
| `min`       | `number` | —      | 下界（包含），必须是有限数字     |
| `max`       | `number` | —      | 上界（包含），必须是有限数字     |
| `precision` | `number` | `2`    | 小数位数，必须是 `0..100` 的整数 |

**返回**：`[min, max]` 内的随机浮点数。

**行为与边界**：

- 用 53 位随机分数生成 `[min, max)` 内的值，再按 `precision` 四舍五入。
- 舍入后可能越过边界，结果会被限制回 `[min, max]` 闭区间。
- 大数值区间（如 `1e15` 附近）同样保持随机分布，不会被安全整数范围钳制到边界（自 `0.6.0`）。
- `min === max` 直接返回该值。
- `min` / `max` 不是有限数字、`min > max`、`max - min` 溢出（如 `-MAX_VALUE..MAX_VALUE`）时抛 `RangeError`；
  `precision` 非数字抛 `TypeError`，不在 `0..100` 抛 `RangeError`。

```ts
randomFloat(0, 1); // 0~1，例如 0.42
randomFloat(-2, -1, 2); // -2~-1
randomFloat(1.5, 2.5, 0); // 2
randomFloat(2, 1); // 抛 RangeError
randomFloat(0, 1, 1.5); // 抛 RangeError
```

## 对象函数

`src/object.ts`：深拷贝与深合并。

### `deepClone<T>(value: T): T`

自 `0.4.0` 起提供。

**行为与边界**：

- 原始值与函数按原样返回（函数不克隆函数体）。
- 支持普通对象、数组、`Date`、`RegExp`（含 `lastIndex`）、`Map`、`Set`、包装对象与 `Object.create(null)`。
- 支持 `TypedArray`、`ArrayBuffer` / `SharedArrayBuffer`、`DataView`：克隆底层 buffer，
  共享同一 buffer 的多个视图在拷贝后仍共享（自 `0.6.0`）。
- 通过 `WeakMap` 记录已拷贝引用，支持循环引用；跨 realm 的 `Date` / `RegExp` / `Map` / `Set` 同样按内置类型克隆（自 `0.6.0`）。
- 保留原型链（`Object.create(getPrototypeOf(value))`），class 实例拷贝后仍 `instanceof` 原类；
  只复制自有属性，不复制私有字段与内部槽。
- `WeakMap` / `WeakSet` / `WeakRef` / `Promise` / `FinalizationRegistry` 没有可复制的自有数据，
  按引用返回，不生成不可用的伪实例（自 `0.6.0`）。
- 稀疏数组保留原 `length`（如 `new Array(5)`，自 `0.6.0`）。
- 遍历自有键（含 Symbol 键），数组跳过 `length`；属性统一复制为可写、可枚举、可配置的数据属性，
  不保留原描述符与访问器。

```ts
const source = { nested: { count: 1 } };
const copy = deepClone(source);
copy.nested !== source.nested; // true

const circular: Record<string, unknown> = {};
circular.self = circular;
deepClone(circular).self; // 指向拷贝后的对象本身
```

### `deepMerge<T>(...sources: Array<Partial<T>>): T`

自 `0.4.0` 起提供。

**行为与边界**：

- 返回新对象，不修改任何入参。
- 后传入的属性覆盖先传入的；只有**两侧都是普通对象**时才递归合并。
- 数组、`Date`、`Map`、`Set` 等值整体覆盖（并深拷贝）。
- 没有参数时返回 `{}`。
- `null` / 非普通对象的入参被忽略（含顶层数组、`Date` 等，自 `0.6.0`）。
- 跳过 `__proto__` 键，防止原型污染。
- source 与 target 双侧循环引用不会栈溢出（自 `0.6.0`）。

```ts
deepMerge({ a: 1, nested: { x: 1 } }, { nested: { y: 2 } });
// { a: 1, nested: { x: 1, y: 2 } }

deepMerge({ list: [1, 2] }, { list: [3] }).list; // [3]

const result = deepMerge(JSON.parse('{"__proto__":{"polluted":true},"a":1}'));
"polluted" in result; // false
```

## 函数工具

`src/function.ts`：防抖与节流。返回带内部计时器状态的闭包，模块求值本身无副作用。

### `debounce<T extends (...args: any[]) => any>(fn: T, delay = 150): (...args: Parameters<T>) => void`

自 `0.4.0` 起提供。

**行为与边界**：

- 最后一次调用后延迟 `delay` 毫秒执行；期间再次调用会重新计时。
- `delay` 非有限值（`NaN` / `±Infinity`）时回退到默认值 `150`，负数按 `0` 处理。
- 自 `0.5.0` 起，`fn` 不是函数时在创建阶段抛 `TypeError`（不再延迟到首次调用）。
- 返回值保留调用时的 `this` 与参数。
- 没有 `cancel` / `flush` 方法；需要提前取消请在业务层封装。

```ts
const save = debounce((id: number) => submit(id), 300);
save(1);
save(2); // 300ms 后只提交 2
```

### `throttle<T extends (...args: any[]) => any>(fn: T, delay = 500): (...args: Parameters<T>) => void`

自 `0.4.0` 起提供。

**行为与边界**：

- 首次调用立即执行；周期内的后续调用被推迟到周期末尾（`start + delay`），只执行最后一次。
- 到达周期末尾立即执行时会先清除 pending 的尾调用，不会用旧参数重复执行（自 `0.6.0`）。
- `delay` 非有限值回退到默认值 `500`，负数按 `0` 处理。
- 自 `0.5.0` 起，`fn` 不是函数时在创建阶段抛 `TypeError`（不再延迟到首次调用）。
- 返回值保留调用时的 `this` 与参数。
- 没有 `cancel` 方法。

```ts
const onScroll = throttle(() => updateLayout(), 100);
onScroll(); // 立即执行
onScroll(); // 100ms 后执行最后一次
```

## 转换函数

### `toBool(value: unknown, trueStrings = [...], falseStrings = [...]): boolean`

自 `0.4.0` 起提供。

**默认列表**：`trueStrings = ["true", "1", "t", "on", "yes", "y"]`，
`falseStrings = ["false", "0", "f", "off", "no", "n"]`。

**行为与边界**：

- `boolean` 原样返回。
- falsy 原始值 `null` / `undefined` / `""` / `0` / `-0` / `NaN` / `0n` → `false`。
- 其它数字 → `true`；函数、Symbol → `true`。
- 字符串先 `trim` 再转小写：命中 `falseStrings` → `false`，命中 `trueStrings` → `true`；都未命中（包括仅空白字符串）→ `true`。
- `falseStrings` 优先于 `trueStrings`；自定义列表项同样按 `trim` + 小写比较，`["NO"]` 与 `"no"` 等价（自 `0.6.0`）。
- 有 `valueOf` 的对象（含 `Date`）按返回值递归转换，例如 `new Date(0)` → `false`；普通对象、数组 → `true`。

```ts
toBool("yes"); // true
toBool("0"); // false
toBool("enabled"); // true
toBool(" "); // true
toBool("1", ["1"], ["1"]); // false —— falseStrings 优先
```

## 文件函数

### `fileExtToMime(ext: string): string`

自 `0.4.0` 起提供。

**行为与边界**：

- 扩展名先 `trim`、转小写、去掉一个前导点。
- 返回映射表中的 MIME 类型；未收录或非字符串输入返回 `""`。
- 不读取文件内容，仅按扩展名查表。
- 当前覆盖：图片（`jpg` / `jpeg` / `png` / `gif` / `webp` / `bmp` / `svg` / `ico` / `avif` / `tif` / `tiff`）、文本（`txt` / `csv` / `html` / `htm` / `json` / `xml` / `md`）、文档（`pdf` / `doc` / `docx` / `xls` / `xlsx` / `ppt` / `pptx`）、音视频（`mp3` / `wav` / `ogg` / `m4a` / `aac` / `mp4` / `webm` / `mov` / `avi` / `mkv` / `flv`）、压缩包（`zip` / `rar` / `7z` / `gz` / `tar`）、字体（`ttf` / `otf` / `woff` / `woff2`）及其它（`wasm` / `apk` / `epub`）。

```ts
fileExtToMime("jpg"); // "image/jpeg"
fileExtToMime(".PNG"); // "image/png"
fileExtToMime("unknown"); // ""
fileExtToMime(""); // ""
```

## 颜色函数（0.5.0 新增）

零依赖纯函数，来自 `src/color.ts`。所有函数对非法入参做运行时兜底，不抛错。

```ts
import {
  parseColor,
  isValidColor,
  colorToRgb,
  colorToHex,
  rgbToHex,
  rgbToOklch,
  oklchToRgb,
  adjustLightness,
  adjustSaturation,
  adjustRed,
  adjustGreen,
  adjustBlue,
  getLightness,
  invertColor,
  getContrastRatio,
  getDeltaE,
  type RGB,
  type Oklch,
  type ColorFallback,
} from "@vueboot/helper";
```

### 通用约定

| 项目       | 规则                                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------ |
| 输入格式   | HEX（3/4/6/8 位，可省略 `#`）、`rgb()` / `rgba()`（0-255 或百分比，逗号/空格/斜杠分隔；通道须为完整 CSS 数字，支持小数与指数） |
| 不支持     | 命名色、`hsl()`、`transparent`、`color()`；`12px` / `0x10` 等带单位或十六进制写法也视为非法        |
| alpha      | 全部忽略，输出不保留 alpha                                                                       |
| RGB 对象   | `{ r, g, b }`，公开接口通道 0-255                                                                |
| OKLCH 对象 | `{ l, c, h }`，L/C 为 0-1 量级，H 0-360                                                          |
| 非法入参   | 不抛错：字符串入口使用 `fallback`，对象转换使用同类型 `fallback`，评估函数使用 `fallback` 或 `null` |
| fallback   | 自身非法时回退到该函数的默认值（黑色 / `#000000` / `null`）                                       |

### 解析与格式化

| 函数           | 签名                                                  | 说明                                   | 版本  |
| -------------- | ----------------------------------------------------- | -------------------------------------- | ----- |
| `parseColor`   | `(input: unknown) => RGB \| null`                     | 解析为内部 0-1 RGB；失败返回 `null`    | 0.5.0 |
| `isValidColor` | `(color: unknown) => boolean`                         | 等价 `parseColor(color) !== null`      | 0.5.0 |
| `colorToRgb`   | `(color: string, fallback?: ColorFallback) => RGB`    | 颜色字符串 → 0-255 RGB；默认黑色       | 0.5.0 |
| `colorToHex`   | `(color: string, fallback?: ColorFallback) => string` | 颜色字符串 → `#rrggbb`；默认 `#000000` | 0.5.0 |
| `rgbToHex`     | `(rgb: RGB, fallback?: ColorFallback) => string`      | RGB 对象 → `#rrggbb`；默认 `#000000`   | 0.5.0 |

`ColorFallback = RGB | string`，对象按 0-255 解释。

### 色彩空间转换

| 函数         | 签名                                              | 说明                                          | 版本  |
| ------------ | ------------------------------------------------- | --------------------------------------------- | ----- |
| `rgbToOklch` | `(rgb: RGB, fallback?: Oklch) => Oklch`           | sRGB → OKLCH；默认黑色 `{ l: 0, c: 0, h: 0 }` | 0.5.0 |
| `oklchToRgb` | `(oklch: Oklch, fallback?: ColorFallback) => RGB` | OKLCH → sRGB，输出钳制到 [0,1]；默认黑色      | 0.5.0 |

### 调整

| 函数                                       | 签名                                   | 说明                                              | 版本  |
| ------------------------------------------ | -------------------------------------- | ------------------------------------------------- | ----- |
| `adjustLightness`                          | `(color, amount, fallback?) => string` | OKLCH L；`amount` -100~100，向纯黑/纯白推进的比例 | 0.5.0 |
| `adjustSaturation`                         | `(color, amount, fallback?) => string` | OKLCH C；增色向 0.4 剩余空间逼近，减色线性归零    | 0.5.0 |
| `adjustRed` / `adjustGreen` / `adjustBlue` | `(color, amount, fallback?) => string` | 单通道；`+100` → 255，`-100` → 0                  | 0.5.0 |

- `amount` 超出范围按 ±100 处理；`NaN` / `Infinity` 视为 0（保持原色）。
- 灰色（C < 1e-3）增饱和返回原色，不凭空着色。
- 调整后超出 sRGB 色域时按 CSS Color 4 local MINDE（ΔEOK ≤ 0.02）收缩 C，保持 L/H。
- 返回 6 位小写 HEX，alpha 丢弃。

### 读取与评估

| 函数               | 签名                                                  | 说明                                                         | 版本  |
| ------------------ | ----------------------------------------------------- | ------------------------------------------------------------ | ----- |
| `getLightness`     | `(color: string, fallback?: number) => number`        | OKLab L × 100；`#808080` 约 60，不是 WCAG 相对亮度           | 0.5.0 |
| `invertColor`      | `(color: string, fallback?: ColorFallback) => string` | 逐通道取补；不支持部分反色权重                               | 0.5.0 |
| `getContrastRatio` | `(a, b, fallback?: number \| null) => number \| null` | WCAG 2.x 对比度 1~21；非法输入返回 `fallback`（默认 `null`） | 0.5.0 |
| `getDeltaE`        | `(a, b, fallback?: number \| null) => number \| null` | CIEDE2000 ΔE00；非法输入返回 `fallback`（默认 `null`）       | 0.5.0 |

`fallback` 传 `NaN` / `Infinity` 时，`getContrastRatio` / `getDeltaE` 仍返回 `null`。

## 错误

- 断言函数：类型不符抛 `TypeError`，长度 / 范围 / 精度不符抛 `RangeError`；`assertRangeNumber`
  的 `min` / `max` 非数字、`assertPrecision` 的 `precision` 非数字时抛 `TypeError`（`0.6.0`）。
- `assertString` / `assertArray` / `assertRecord` / `assertRecordArray`：`allowEmpty: false`
  且值为空时抛 `RangeError`（`0.6.0`）。
- `rangeClamp` / `inRange` / `assertRangeNumber`：`min > max` 或 `min` / `max` 为 `NaN` 时抛 `RangeError`。
- `toInteger` 不抛错：未通过 `isNumeric`（`NaN` / `±Infinity` / 非数字字符串 / 非 `number`）或
  未知 `mode` 返回 `0`；超出安全整数时按方向返回 `Number.MAX_SAFE_INTEGER` / `Number.MIN_SAFE_INTEGER`（`0.6.0`）。
- `toRound` / `toFloor` / `toCeil` / `toFixed` / `formatBytes` / `formatKW` / `assertPrecision`：
  `precision` 不是数字时抛 `TypeError`，不是 `0..100` 的整数时抛 `RangeError`（`0.6.0`）。
- `debounce` / `throttle`：`fn` 不是函数时抛 `TypeError`（`0.5.0`，创建阶段）。
- `randomString`：`length` 非正整数或 `chars` 少于 2 个字符抛 `RangeError`；`chars` 非字符串抛 `TypeError`。
- `randomInteger`：`length` 不是 `1..15` 的整数抛 `RangeError`。
- `randomInt`：边界不是安全整数、`min > max` 或区间过大抛 `RangeError`。
- `randomFloat`：边界不是有限数字、`min > max`、区间过大或精度非法抛 `RangeError`。
- 其余函数不抛错：非字符串 / 非数字 / `null` 等非法入参按空串、`NaN`、`false`、`""`、`0`
  或原值兜底，具体见各函数小节（`0.5.0` 起补强）；`isHex` / `parseInteger` 返回 `false` / `0`（`0.6.0`）。

所有错误消息以 `[helper]` 开头，不含业务标识与本地化文案。

| 触发点                                                                                        | 条件                                           | 消息                                                   |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------ |
| `assertString` / `assertNumber` / `assertArray` / `assertRecord` / `assertRecordArray`        | 类型不符                                       | `[helper] … 必须是字符串 / 数字 / 数组 / 普通对象`     |
| `assertString` / `assertArray` / `assertRecord` / `assertRecordArray`                         | `allowEmpty: false` 且值为空                   | `[helper] … 字符串 / 数组 / 对象不能为空`              |
| `assertRangeNumber` / `rangeClamp` / `inRange`                                                | `min` / `max` 为 `NaN`                         | `[helper] …min 和 max 必须是有效数字`                  |
| `assertRangeNumber` / `rangeClamp` / `inRange`                                                | `min > max`                                    | `[helper] …min 不能大于 max`                           |
| `assertPrecision`                                                                             | `precision` 不是数字                           | `[helper] … precision 必须是数字`                      |
| `assertPrecision` / `toRound` / `toFloor` / `toCeil` / `toFixed` / `formatBytes` / `formatKW` | `precision` 不是 `0..100` 的整数               | `[helper] precision 必须是 0 到 100 之间的整数`        |
| `randomString`                                                                                | `length` 不是正整数                            | `[helper] randomString: length 必须是正整数`           |
| `randomString`                                                                                | `chars` 少于 2 个字符                          | `[helper] randomString: chars 至少需要 2 个字符`       |
| `randomString`                                                                                | `chars` 不是字符串                             | `[helper] randomString: chars 必须是字符串`            |
| `randomInteger`                                                                               | `length` 不是 `1..15` 的整数                   | `[helper] randomInteger: length 必须是 1 到 15 的整数` |
| `randomInt`                                                                                   | 边界不是安全整数 / `min > max` / 区间过大      | `[helper] randomInt: …`                                |
| `randomFloat`                                                                                 | 边界非有限 / `min > max` / 区间过大 / 精度非法 | `[helper] randomFloat: …`                              |

```ts
import { toRound } from "@vueboot/helper";

try {
  toRound(1.23, 2.5);
} catch (error) {
  error instanceof RangeError; // true
  error.message; // "[helper] precision 必须是 0 到 100 之间的整数"
}
```

## 与业务层 / 其它包的边界

| 能力                                                                         | `@vueboot/helper` | 使用方业务层 |
| ---------------------------------------------------------------------------- | ----------------- | ------------ |
| 空值 / 邮箱 / URL / 手机号 / 证件格式判断                                    | ✅                | 调用         |
| ASCII 命名转换、文本清理脱敏、截断                                           | ✅                | 调用         |
| 数字区间、精度、金额 / 字节格式化、随机数 / 随机字符串、深拷贝合并、防抖节流 | ✅                | 调用         |
| 本地化文案、错误提示、表单校验规则表                                         | ❌                | ✅           |
| 请求、缓存、日志、状态管理                                                   | ❌                | ✅           |
| 业务错误类型（如 `ApiError`）与错误包装                                      | ❌                | ✅           |
| Vue 组件 / composable / 指令                                                 | ❌                | ✅           |

- 不 import 其它 `@vueboot` 包，也不被其它包 import；不依赖 Vue、axios。
- 不读取业务项目的 API 层、配置、日志或 store。

## 纯函数与 Tree-shaking 约定

- 模块求值无副作用：没有全局注册、没有求值即执行的 DOM 访问、没有 `console` 输出。
- 没有模块级可变状态：只有正则、校验权重与 MIME 映射等不可变常量；`debounce` / `throttle` 的计时器状态保存在返回的闭包里。
- 随机函数在调用时读取 `globalThis.crypto`，模块求值阶段不访问平台 API；不支持 Web Crypto 时退回 `Math.random`。
- 全部函数经 `packages/helper/src/index.ts` 命名导出（`export *` 汇总），包只有一个入口，没有 `./string` 等子路径。
- `package.json` 声明 `"sideEffects": false`，`tsup.config.ts` 开启 `treeshake: true`，构建产物为单个 ESM 文件 + `index.d.ts`。
- 使用方按名字导入即可按函数 tree-shake：

```ts
import { isEmpty, rangeClamp } from "@vueboot/helper"; // ✅ 只打包用到的函数
```
