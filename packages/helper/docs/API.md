# @vueboot/helper — 接口参考

← [VueBoot](../../../README.md) · [Helper 使用指南（README）](../README.md)

本文件是**接口参考**：完整签名、参数、返回值、边界条件与错误形状。只想快速上手看 [README](../README.md)。

按主题拆分的深入说明：

- [设计说明](./design.md)（设计取舍、约束、依赖、适用与不适用场景、职责边界）
- [断言与验证](./validation.md)
- [字符串处理](./string.md)
- [数字与格式化](./number-format.md)
- [随机工具](./random.md)
- [对象、函数、转换与文件](./object-function.md)
- [颜色工具](./color.md)
- [版本变更记录](./CHANGELOG.md)

零依赖工具包；除 `debounce` / `throttle`（闭包内计时器状态）与随机函数（随机性）外，其余函数均为纯函数。包只有一个入口 `@vueboot/helper`（主入口，无子路径导出）。

## 版本约定

除颜色函数自 `0.5.0` 新增外，本文件中的接口自 `0.4.0` 起提供 —— `0.4.0` 是本包的首次发布版本。`0.5.0` 新增颜色函数，见[颜色函数](#颜色函数050-新增)；`0.6.0` 将断言选项重构为 `from` / `message` / `allowEmpty` 并支持类型收窄，新增 `assertRecord` / `assertRecordArray` / `isHex` / `parseInteger`，`toInteger` 改为 `(value, mode)` 位置参数签名，`isNumeric` 收紧为只认十进制，并重构 `isPlainObject` 以支持跨 realm 普通对象。当前版本为 `1.1.2`（随 `fixed` 组同步版本，仅内部整理 `maskSensitive` 守卫分支、无公开行为变更）；`1.1.1` 与 `1.1.0`（预防性兜底加固，不新增公开接口、不改函数签名、不收紧已接受入参）及 `1.0.0` 已发布。本包与其余四个包同属 Changesets `fixed` 组，五包锁步发布，任一条 changeset 会把它们一起升到同一版本。

`1.0.0` 的变更：

- **新增公开 API 与数值断言收紧**：新增 9 个 `assertTo*` 断言返回包装函数（`assertToString` / `assertToNumber` / `assertToInteger` / `assertToScope` / `assertToRangeNumber` / `assertToPrecision` / `assertToArray` / `assertToRecord` / `assertToRecordArray`）以及整数断言 `assertInteger`、范围成员断言 `assertScope`，见[断言返回包装函数](#断言返回包装函数100-新增)；数值断言（`assertNumber` / `assertInteger` / `assertScope` / `assertRangeNumber` / `assertPrecision` 及对应包装）收紧为有限数字 / 有限整数（拒绝 `NaN` / `±Infinity`），并新增 `NumberAssertOptions.coerce` 支持严格 JSON 数字字符串（默认 `false` 严格模式），见[断言函数](#断言函数)。同时将 `randomInt` / `randomFloat` 改名为 `randomIntegerWith` / `randomFloatWith`（不保留旧名称导出，错误消息前缀同步更新），见[随机函数](#随机函数)；
- **破坏性变更：运行时文案统一英文**：断言错误 `message`、随机函数错误前缀与其余运行时错误 / 告警文本统一使用英文，文档中的消息引用与测试断言同步更新；
- **文档与测试整理与入参兜底加固**：不改变既有非数值断言签名与合法输入的默认行为；新增的形状异常兜底统一标注为 `1.0.0`，汇总见[入参兜底与当前边界](#入参兜底与当前边界)。

表格的「版本」列即接口引入版本。

## 概览

| 函数                | 签名                                                     | 返回                    | 说明                       | 版本  |
| ------------------- | -------------------------------------------------------- | ----------------------- | -------------------------- | ----- |
| `assertString`      | `assertString(val, options?): asserts val is string`     | `asserts val is string` | 断言值是字符串             | 0.4.0 |
| `assertNumber`      | `assertNumber(val, options?): asserts val is number`（`coerce: true` 重载返回 `void`） | `asserts val is number` | 断言值是有限数字；`NumberAssertOptions`（含 `coerce`） | 0.4.0（有限数值与 `coerce`：1.0.0） |
| `assertInteger`     | `assertInteger(val, options?): asserts val is number`（`coerce: true` 重载返回 `void`） | `asserts val is number` | 断言值是有限整数（`Number.isInteger`）；支持 `coerce` | 1.0.0（本次新增） |
| `assertScope`       | `assertScope(val: unknown, scope: readonly (number \| string)[], options?: NumberAssertOptions): asserts val is number \| string` | `asserts val is number \| string` | 断言 `val` 属于 `scope` 允许值数组；支持 `coerce` | 1.0.0（本次新增） |
| `assertRangeNumber` | `assertRangeNumber(min: number \| string, max: number \| string, options?: NumberAssertOptions): void` | `void` | 断言区间合法（有限边界）；`coerce` 支持 JSON 数字字符串 | 0.4.0（有限边界与 `coerce`：1.0.0） |
| `assertPrecision`   | `assertPrecision(precision: number \| string, options?: NumberAssertOptions): void` | `void` | 断言精度是 `0..100` 的整数；`coerce` 支持 JSON 数字字符串 | 0.4.0（`coerce`：1.0.0） |
| `assertArray`       | `assertArray(val, options?): asserts val is unknown[]`   | `asserts val is unknown[]` | 断言值是数组            | 0.4.0 |
| `assertRecord`      | `assertRecord<T>(val, options?): asserts val is T`       | `asserts val is T`      | 断言值是普通对象           | 0.6.0 |
| `assertRecordArray` | `assertRecordArray<T>(val, options?): asserts val is T[]` | `asserts val is T[]`   | 断言值是普通对象数组       | 0.6.0 |
| `assertToString`    | `assertToString(val: unknown, options?: AllowEmptyOptions): string` | `string` | 断言字符串并返回原值 | 1.0.0（本次新增） |
| `assertToNumber`    | `assertToNumber(val: unknown, options?: NumberAssertOptions): number` | `number` | 断言有限数字并返回数字（`coerce` 时返回转换结果） | 1.0.0（本次新增） |
| `assertToInteger`   | `assertToInteger(val: unknown, options?: NumberAssertOptions): number` | `number` | 断言有限整数并返回数字（`coerce` 时返回转换结果） | 1.0.0（本次新增） |
| `assertToScope`     | `assertToScope<T extends number \| string>(val: T, scope: readonly (number \| string)[], options?: NumberAssertOptions): T \| number \| string` | `number \| string` | 断言 `val` 属于 `scope` 并返回（`coerce` 时返回归一化值） | 1.0.0（本次新增） |
| `assertToRangeNumber` | `assertToRangeNumber(value: unknown, min: number \| string, max: number \| string, options?: NumberAssertOptions): number` | `number` | 断言值在闭区间内并返回数字（`coerce` 时返回转换结果） | 1.0.0（本次新增） |
| `assertToPrecision` | `assertToPrecision(precision: number \| string, options?: NumberAssertOptions): number` | `number` | 断言精度合法并返回数字（`coerce` 时返回转换结果） | 1.0.0（本次新增） |
| `assertToArray`     | `assertToArray(val: unknown, options?: AllowEmptyOptions): unknown[]` | `unknown[]` | 断言数组并返回原值 | 1.0.0（本次新增） |
| `assertToRecord`    | `assertToRecord<T>(val: unknown, options?: AllowEmptyOptions): T` | `T` | 断言普通对象并返回原值 | 1.0.0（本次新增） |
| `assertToRecordArray` | `assertToRecordArray<T>(val: unknown, options?: AllowEmptyOptions): T[]` | `T[]` | 断言普通对象数组并返回原值 | 1.0.0（本次新增） |
| `isEmpty`           | `isEmpty(value: unknown): boolean`                             | `boolean`  | 判断值是否为空                       | 0.4.0 |
| `isNumeric`         | `isNumeric(value: unknown): boolean`                           | `boolean`  | 判断是否为数字或数字字符串           | 0.4.0 |
| `isHex`             | `isHex(value: unknown): boolean`                               | `boolean`  | 判断是否为十六进制数字字符串         | 0.6.0 |
| `isPlainObject`     | `isPlainObject(value: unknown): value is Record<string, unknown>` | `boolean` | 判断是否为普通对象（类型守卫）       | 0.4.0 |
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
| `randomIntegerWith`         | `randomIntegerWith(min: number, max: number): number`                  | `number`   | 生成 `[min, max]` 内的随机整数       | 0.4.0（1.0.0 由 `randomInt` 改名） |
| `randomFloatWith`       | `randomFloatWith(min, max, precision?): number`                    | `number`   | 生成 `[min, max]` 内的随机浮点数     | 0.4.0（1.0.0 由 `randomFloat` 改名） |
| `deepClone`         | `deepClone<T>(value: T): T`                                    | `T`        | 深拷贝                               | 0.4.0 |
| `deepMerge`         | `deepMerge<T extends Record<PropertyKey, unknown>>(...sources: Array<Partial<T>>): T` | `T` | 深合并普通对象 | 0.4.0 |
| `debounce`          | `debounce(fn, delay?): (...args) => void`                      | `function` | 防抖                                 | 0.4.0 |
| `throttle`          | `throttle(fn, delay?): (...args) => void`                      | `function` | 节流                                 | 0.4.0 |
| `toBool`            | `toBool(value, trueStrings?, falseStrings?): boolean`          | `boolean`  | 任意值转布尔                         | 0.4.0 |
| `fileExtToMime`     | `fileExtToMime(ext: string): string`                           | `string`   | 扩展名转 MIME                        | 0.4.0 |
| 颜色函数            | 见[颜色函数](#颜色函数050-新增)章节（16 个）                   | —          | 解析、转换、调整、对比度与色差       | 0.5.0 |

全部函数都是命名导出（共 74 个函数），来自 `src/assert.ts` / `src/validation.ts` / `src/string.ts` / `src/number.ts` / `src/format.ts` / `src/random.ts` / `src/object.ts` / `src/function.ts` / `src/convert.ts` / `src/file.ts` / `src/color.ts`，由 `src/index.ts` 汇总。

**类型导出**（共 8 个，均可从 `@vueboot/helper` 以 `import type` 导入）：

| 类型 | 定义 | 来源模块 | 说明 |
| --- | --- | --- | --- |
| `AssertOptions` | `interface AssertOptions { from?: string; message?: string }` | `assert.ts` | 断言诊断选项 |
| `AllowEmptyOptions` | `interface AllowEmptyOptions extends AssertOptions { allowEmpty?: boolean }` | `assert.ts` | 字符串 / 数组 / 对象断言的空值选项 |
| `NumberAssertOptions` | `interface NumberAssertOptions extends AssertOptions { coerce?: boolean }` | `assert.ts` | 数值断言的字符串数字转换选项（`1.0.0` 新增） |
| `Radix` | `type Radix = 10 \| 16` | `number.ts` | `parseInteger` 支持的进制 |
| `RoundMode` | `type RoundMode = "trunc" \| "floor" \| "ceil" \| "round"` | `number.ts` | `toInteger` 的取整模式 |
| `RGB` | `interface RGB { r: number; g: number; b: number }` | `color.ts` | 颜色 RGB 对象（量纲按接口区分，见[颜色函数](#颜色函数050-新增)） |
| `Oklch` | `interface Oklch { l: number; c: number; h: number }` | `color.ts` | 颜色 OKLCH 对象 |
| `ColorFallback` | `type ColorFallback = RGB \| string` | `color.ts` | 颜色函数的兜底值 |

运行期导出以 `src/index.ts` 的 `export *` 为准；新增导出必须同步本表与对应函数小节。

## 断言函数

`src/assert.ts`：参数类型与范围的防御性检查。失败时抛 `TypeError`（类型不符）或 `RangeError`（长度 / 范围 / 非有限数值不符）。
`assertString` / `assertArray` / `assertRecord` / `assertRecordArray`、`assertScope` 及 `assertNumber` / `assertInteger`（严格模式，`coerce` 未开启）声明为 `asserts val is T`，通过后 TypeScript 会收窄参数类型；
`assertRangeNumber` / `assertPrecision` 与 `assertNumber(..., { coerce: true })` / `assertInteger(..., { coerce: true })` 返回 `void`。
`assertTo*` 包装函数不声明为 `asserts`，而是在断言成功后直接返回目标类型值（见[断言返回包装函数](#断言返回包装函数100-新增)）。

所有断言接收可选的 `AssertOptions`；字符串 / 数组 / 对象断言额外接受 `AllowEmptyOptions`；数值断言（`assertNumber` / `assertInteger` / `assertScope` / `assertRangeNumber` / `assertPrecision` 及对应 `assertTo*`）接受 `NumberAssertOptions`：

| 选项         | 类型      | 默认值 | 说明                                                       |
| ------------ | --------- | ------ | ---------------------------------------------------------- |
| `from`       | `string`  | `""`   | 调用来源（如 `"createUser.payload"`），非空时拼进错误消息  |
| `message`    | `string`  | —      | 消息正文覆盖，默认使用内置文案                             |
| `allowEmpty` | `boolean` | `true` | 是否允许空字符串 / 空数组 / 空对象；`false` 时空值抛 `RangeError` |
| `coerce`     | `boolean` | `false` | 数值断言专用：是否允许把字符串形式的 JSON 数字字面量转为数字；仅布尔 `true` 生效（`1.0.0` 新增） |

**`coerce` 的字符串文法（`1.0.0` 新增）**：只认严格 JSON 数字字面量
`^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$`，即可选负号、无前导零整数、可选小数与指数。
接受 `"18"`、`"3.14"`、`"-1e3"`、`"1e3"`、`"-0"`、`"0"`；拒绝
`0x10` / `0b101` / `Infinity` / `NaN` / `1_000` / `+1` / `.5` / `5.` / 空串 / 前后空白 / `01` 等。
转换后纳入统一有限数值校验：`"1e999"` 转为 `Infinity` 按非有限值抛 `RangeError`。
不合法字符串抛 `TypeError`（与类型不符同文案）；严格模式下（默认）字符串一律 `TypeError`。

错误消息统一以 `[helper]` 开头；`from` 非空时形如 `[helper] createUser.payload: must be a string`。
`from` 与 `message` 会先 `trim`：空白 `from` 按未传处理，空白 `message` 回退到内置正文。
`message` 只替换正文，`[helper]` 前缀与 `from` 保留。`options` 传入非对象、`from` / `message` 不是字符串时
忽略该字段，不会拼接出额外错误；自 `1.0.0` 起，`options` 为已撤销 Proxy 或字段 getter 抛错时同样按该字段未传处理。
`allowEmpty` 只有布尔 `false` 才拒绝空值，其它非布尔值（`null` / `0` / `""` 等）按 `true` 处理（`1.0.0` 对齐文档）。
`coerce` 只有布尔 `true` 才启用，其它非布尔值按 `false`（严格模式）处理。

### `assertString(val: unknown, options?: AllowEmptyOptions): asserts val is string`

自 `0.4.0` 起提供；`0.6.0` 起第二个参数改为选项对象（`from` / `message` / `allowEmpty`）。

**行为**：`typeof val !== "string"` 时抛 `TypeError`。默认允许空字符串；`allowEmpty: false` 且
`val.length === 0` 时抛 `RangeError`。空白字符串（长度大于 `0`）不算空。

```ts
assertString("a"); // 通过
assertString(1); // 抛 TypeError
assertString("", { allowEmpty: false }); // 抛 RangeError
assertString(1, { from: "createUser.name", message: "name must be a string" });
// TypeError: [helper] createUser.name: name must be a string
```

### `assertNumber(val: unknown, options?: NumberAssertOptions): asserts val is number`

自 `0.4.0` 起提供；`0.6.0` 起第二个参数改为选项对象；`1.0.0` 起收紧为有限数值并支持 `coerce`。

**行为**：

- 只接受有限 `number`：非 `number` 抛 `TypeError`（`must be a number`）；`NaN` / `±Infinity` 抛 `RangeError`（`must be a finite number`）；
- `coerce: true` 时额外接受严格 JSON 数字字符串（文法见上）：合法且转换结果有限则通过，非法字符串抛 `TypeError`，溢出为 `Infinity`（如 `"1e999"`）抛 `RangeError`；
- 默认严格模式（`coerce: false`）：字符串 `"1"` 抛 `TypeError`；`coerce` 非布尔值按 `false` 处理；
- 类型收窄：默认严格模式调用声明为 `asserts val is number`；当 `options` 明确为 `{ coerce: true }` 时重载返回 `void`，**不会**把变量收窄为 `number`（运行时未修改原字符串变量），需要转换后的数字请使用 `assertToNumber`。

```ts
assertNumber(1); // 通过
assertNumber(Number.NaN); // 抛 RangeError
assertNumber("1"); // 抛 TypeError
assertNumber("18", { coerce: true }); // 通过，但原变量仍是字符串
const age = assertToNumber("18", { coerce: true }); // 18
```

### `assertInteger(val: unknown, options?: NumberAssertOptions): asserts val is number`

自 `1.0.0` 起提供。

**行为**：

- 默认严格模式：非 `number` 抛 `TypeError`（`must be an integer`）；`NaN` / `±Infinity` 抛 `RangeError`（`must be a finite number`）；有限但带小数的数字（如 `1.5`）抛 `RangeError`（`must be an integer`）；
- `coerce: true` 时接受严格 JSON 数字字符串，按其转换后的数值判断是否为整数：`"42"` / `"-7"` / `"1e2"` / `"3.0"` / `"-0"` 通过；`"3.5"` 抛 `RangeError must be an integer`；`"1e999"` 抛 `RangeError must be a finite number`；非 JSON 文法字符串（如 `"0x10"` / `"+1"` / `".5"`）抛 `TypeError must be an integer`；
- 判定使用 `Number.isInteger`：只要求是有限整数，不要求落在安全整数范围内（`1e20` 按 JS 语义同样通过）；
- 类型收窄：严格模式声明为 `asserts val is number`；明确传 `{ coerce: true }` 时重载返回 `void`，不收窄变量类型（运行时未修改原字符串变量），需要转换后的整数请使用 `assertToInteger`。

```ts
assertInteger(42); // 通过
assertInteger(1.5); // 抛 RangeError: [helper] must be an integer
assertInteger(Number.NaN); // 抛 RangeError: [helper] must be a finite number
assertInteger("42"); // 抛 TypeError: [helper] must be an integer
assertInteger("42", { coerce: true }); // 通过，但原变量仍是字符串
const count = assertToInteger("42", { coerce: true }); // 42
```

### `assertScope(val: unknown, scope: readonly (number | string)[], options?: NumberAssertOptions): asserts val is number | string`

自 `1.0.0` 起提供。

**行为**：

- 校验 `scope` 必须是数组（已撤销 Proxy、`length` 读取抛错的数组代理按非数组处理）；逐项校验 `scope` 元素与 `val`：必须是有限数字或字符串；
- 严格模式（默认 `coerce: false`）：按原始类型与值比较（`1` 只匹配数字 `1`，`"1"` 只匹配字符串 `"1"`），不在 `scope` 中抛 `RangeError`（消息 `[helper] value must be in scope`）；
- `coerce: true`：`val` 与 `scope` 中符合严格 JSON 数字文法且转换后有限的字符串先归一化为 `number` 再比较（`"18"` 可匹配 `18` / `"18"`、`"3.14"` 匹配 `3.14`、`"1e3"` 匹配 `1000`）；非 JSON 字符串（含 `"0x10"`、`"01"`）保持字符串比较；转换后非有限（如 `"1e999"`）抛 `RangeError`；
- `scope` 为空数组合法，但任何 `val` 都不在 `scope` 中而抛 `RangeError`；
- 类型收窄：通过后 `val` 收窄为 `number | string`（`coerce` 只影响内部比较与 `assertToScope` 返回值，不修改原变量）；
- 失败错误：`val` 非数字 / 字符串 → `TypeError must be a number or string`；`val` 非有限 → `RangeError must be a finite number`；`scope` 非数组 / 读取抛错 → `TypeError scope must be an array`；`scope` 元素非数字 / 字符串或元素读取抛错 → `TypeError scope elements must be numbers or strings`；`scope` 元素非有限 → `RangeError scope elements must be finite numbers`；不在范围内 → `RangeError value must be in scope`。

```ts
assertScope("a", ["a", "b"]); // 通过
assertScope(1, [1, 2, 3]); // 通过
assertScope(1, ["1"]); // 抛 RangeError: [helper] value must be in scope
assertScope("18", [18], { coerce: true }); // 通过
assertScope("0x10", ["0x10"], { coerce: true }); // 通过，非 JSON 数字按字符串比较
assertScope("1e999", [18], { coerce: true }); // 抛 RangeError: [helper] must be a finite number
```

### `assertRangeNumber(min: number | string, max: number | string, options?: NumberAssertOptions): void`

自 `0.4.0` 起提供；`0.6.0` 起第三个参数改为选项对象；`1.0.0` 起边界收紧为有限数值并支持 `coerce`、参数类型放宽为 `number | string`。

**行为**：

- `min` / `max` 不是数字且不是合法 JSON 数字字符串（`coerce: true` 时）抛 `TypeError`（`min and max must be numbers`）；
- `min` / `max` 为 `NaN` / `±Infinity`（或 `coerce` 转换后非有限，如 `"1e999"`）抛 `RangeError`（`min and max must be finite numbers`）；
- `min > max` 抛 `RangeError`（`min must not be greater than max`）；`min === max` 合法；
- 默认严格模式拒绝字符串边界；`coerce: true` 时按转换后的数值比较大小（如 `"10"` 与 `"2"` → `RangeError`）。

```ts
assertRangeNumber(1, 2); // 通过
assertRangeNumber(2, 1); // 抛 RangeError
assertRangeNumber(Number.NaN, 1); // 抛 RangeError
assertRangeNumber(0, Number.POSITIVE_INFINITY); // 抛 RangeError
assertRangeNumber("1", "10"); // 抛 TypeError（严格模式）
assertRangeNumber("1", "10", { coerce: true }); // 通过
```

### `assertPrecision(precision: number | string, options?: NumberAssertOptions): void`

自 `0.4.0` 起提供；`0.6.0` 起支持第二个选项参数；`1.0.0` 起支持 `coerce`、参数类型放宽为 `number | string`。

**行为**：

- `precision` 不是数字且不是合法 JSON 数字字符串（`coerce: true` 时）抛 `TypeError`（`precision must be a number`）；
- 不是 `0..100` 的整数（含 `NaN` / `±Infinity` / `"1e999"` / `"2.5"` / 越界）抛 `RangeError`，消息为 `[helper] precision must be an integer between 0 and 100`（传入 `from` 时带调用位置）；
- 默认严格模式拒绝字符串；`coerce: true` 时接受 `"2"` / `"1e2"` 等 JSON 数字字符串。

```ts
assertPrecision(0); // 通过
assertPrecision(100); // 通过
assertPrecision(1.5); // 抛 RangeError
assertPrecision("2"); // 抛 TypeError（严格模式）
assertPrecision("2", { coerce: true }); // 通过
```

### `assertArray(val: unknown, options?: AllowEmptyOptions): asserts val is unknown[]`

自 `0.4.0` 起提供；`0.6.0` 起第二个参数改为选项对象（`from` / `message` / `allowEmpty`）。

**行为**：`Array.isArray(val)` 为 `false` 时抛 `TypeError`。默认允许空数组；
`allowEmpty: false` 且 `val.length === 0` 时抛 `RangeError`。稀疏数组按 `length` 判断。
自 `1.0.0` 起，已撤销 Proxy 按非数组处理（`Array.isArray` 异常安全），抛文档化 `TypeError`。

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
自 `1.0.0` 起，`allowEmpty: false` 时若 `Object.keys` 因代理 `ownKeys` / `getOwnPropertyDescriptor` 抛错而无法枚举，按非普通对象抛 `TypeError`（不抛原生错误）。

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
自 `1.0.0` 起，已撤销 Proxy 按非数组处理；数组代理读取 `length` 抛错按非数组抛 `TypeError`，
读取元素抛错按元素非法抛 `TypeError`（保留 `from[index]` 与 `message`）。

```ts
assertRecordArray([{ a: 1 }, { b: 2 }]); // 通过
assertRecordArray([{ a: 1 }, 1], { from: "list" });
// TypeError: [helper] list[1]: must be a plain object
assertRecordArray([], { allowEmpty: false }); // 抛 RangeError
```

### 断言返回包装函数（1.0.0 新增）

`assertTo*` 是断言函数的返回包装：内部复用同源断言，断言失败按约定抛出 `TypeError` / `RangeError`（消息与选项处理完全一致），断言成功返回断言目标类型的数据，适合在变量赋值、函数参数归一化与解构中一步完成「校验 + 取值」。

| 函数 | 对应断言 | 签名 | 返回 | 失败条件 |
| --- | --- | --- | --- | --- |
| `assertToString` | `assertString` | `(val: unknown, options?: AllowEmptyOptions) => string` | 原字符串 | 非字符串 `TypeError`；`allowEmpty: false` 且空串 `RangeError` |
| `assertToNumber` | `assertNumber` | `(val: unknown, options?: NumberAssertOptions) => number` | 有限数字（`coerce` 时返回转换后的数字） | 非数字 / 非法 JSON 数字字符串 `TypeError`；`NaN` / `±Infinity` / 溢出字符串 `RangeError` |
| `assertToInteger` | `assertInteger` | `(val: unknown, options?: NumberAssertOptions) => number` | 有限整数（`coerce` 时返回转换后的整数） | 非数字 / 非法 JSON 数字字符串 `TypeError`；非有限或非整数 `RangeError` |
| `assertToScope` | `assertScope` | `<T extends number \| string>(val: T, scope: readonly (number \| string)[], options?: NumberAssertOptions) => T`（`coerce: true` 重载返回 `number \| string`） | 原值（严格模式）或归一化值（`coerce` 时有限 JSON 数字字符串转数字） | 类型 / scope 非法 `TypeError` / `RangeError`；不在 `scope` 中 `RangeError value must be in scope` |
| `assertToRangeNumber` | `assertRangeNumber` + 有限数字校验 | `(value: unknown, min: number \| string, max: number \| string, options?: NumberAssertOptions) => number` | 有限数字（`coerce` 时返回转换后的数字） | 区间非法 / `value` 非数字 `TypeError` 或 `RangeError`；`value` 非有限或不在闭区间内 `RangeError` |
| `assertToPrecision` | `assertPrecision` | `(precision: number \| string, options?: NumberAssertOptions) => number` | 有限数字（`coerce` 时返回转换后的数字） | 非数字 / 非法 JSON 数字字符串 `TypeError`；不是 `0..100` 整数或非有限 `RangeError` |
| `assertToArray` | `assertArray` | `(val: unknown, options?: AllowEmptyOptions) => unknown[]` | 原数组 | 非数组 `TypeError`；`allowEmpty: false` 且空数组 `RangeError` |
| `assertToRecord` | `assertRecord` | `<T = Record<string, unknown>>(val: unknown, options?: AllowEmptyOptions) => T` | 原对象 | 非普通对象 `TypeError`；`allowEmpty: false` 且空对象 `RangeError` |
| `assertToRecordArray` | `assertRecordArray` | `<T = Record<string, unknown>>(val: unknown, options?: AllowEmptyOptions) => T[]` | 原数组 | 非数组 / 元素非法 `TypeError`；`allowEmpty: false` 且空数组 `RangeError` |

`assertToRangeNumber` 的执行顺序：

1. 按 `assertRangeNumber(min, max, options)` 校验区间（`min` / `max` 非数字 `TypeError`；非有限或 `min > max` `RangeError`；`coerce: true` 时接受并转换 JSON 数字字符串边界）；
2. 按数值断言规则校验 `value` 为有限数字（非数字 / 非法字符串 `TypeError`；`NaN` / `±Infinity` / 溢出字符串 `RangeError`，消息 `[helper] must be a finite number`；`coerce: true` 时接受并转换 JSON 数字字符串）；
3. 校验 `min <= value <= max`，否则抛 `RangeError`，消息为 `[helper] value must be between min and max`（带 `from` / `message` 时按统一规则拼接与覆盖）。

`assertTo*` 的 `options` 与对应断言完全一致：`from` / `message` 用于消息定位与覆盖；`allowEmpty` 仅布尔 `false` 生效；`coerce` 仅布尔 `true` 生效（默认 `false` 严格模式），开启时 `assertToNumber` / `assertToRangeNumber` / `assertToPrecision` 返回转换后的有限数字；`options` 为已撤销 Proxy / 抛错 getter 时按未传字段处理。

```ts
import {
  assertToString,
  assertToNumber,
  assertToInteger,
  assertToScope,
  assertToRangeNumber,
  assertToPrecision,
  assertToArray,
  assertToRecord,
  assertToRecordArray,
} from "@vueboot/helper";

const name = assertToString(payload.name, { from: "user.name" });
const age = assertToNumber(payload.age, { from: "user.age", coerce: true });
const count = assertToInteger(payload.count, { from: "user.count", coerce: true });
const kind = assertToScope(payload.kind, ["a", "b"], { from: "query.kind" });
const pageSize = assertToScope(payload.size, [10, 20, 50], {
  from: "query.size",
  coerce: true,
});
const page = assertToRangeNumber(query.page, 1, 100, { from: "query.page", coerce: true });
const precision = assertToPrecision(payload.precision);
const list = assertToArray(payload.list, { allowEmpty: false });
const record = assertToRecord<{ id: number }>(payload.data);
const records = assertToRecordArray<{ id: number }>(payload.rows, { from: "rows" });

assertToRangeNumber(101, 1, 100); // RangeError: [helper] value must be between min and max
assertToNumber("0x10", { coerce: true }); // TypeError: [helper] must be a number
assertToRecord([]); // TypeError: [helper] must be a plain object
```

> 非数值 `assertTo*` 不改变入参（返回同一引用 / 原值）；数值 `assertTo*` 在严格模式下返回原有限数字，在 `coerce: true` 且入参为 JSON 数字字符串时返回转换后的 `number`；`assertToRangeNumber` 是「校验值在闭区间内并返回」的语义，不是 `assertRangeNumber` 的返回包装。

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
- 非普通对象一律 `false`：`Date`、class 实例、包装对象、`arguments` 等；已撤销的 Proxy 无法内省时也按非空处理返回 `false`，不抛错。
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

### `isPlainObject(value: unknown): value is Record<string, unknown>`

> `1.1.0` 警示：第 5 步依赖原型可写 `constructor` 的源码启发式，伪造 `constructor = Object` 可绕过；`isPlainObject` 是结构性启发式，不是安全信任边界，严格判定请在业务层叠加原型白名单 / 字段校验。

自 `0.4.0` 起提供。

**行为与边界**：原型为当前 realm 的 `Object.prototype`、`null`，或跨 realm 的普通对象为 `true`；
数组、类实例、`Date`、`Map` / `Set` / `WeakMap` / `WeakSet`、`RegExp`、`Error`、`Promise`、
包装对象、`arguments`、`Object.create({})`、已撤销的 `Proxy`、函数、原始值均为 `false`。
带自定义 `Symbol.toStringTag` 的普通对象仍为 `true`。

判断顺序：排除原始值与 `null` → 原型为 `null` → 排除 `arguments`（自有 `callee` 且标签为 `[object Arguments]`）
→ 原型为当前 realm 的 `Object.prototype` → 原型自有的 `constructor` 源码与原生 `Object` 一致（覆盖跨 realm 普通对象）。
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
边界：`maxLength` 为非有限数字时按数值语义处理——`+Infinity` 不截断原样返回，`-Infinity` 返回 `""`（当前行为，测试已固化）。
`maxLength` 不是 `number`（如 `null` / `Symbol`）或为 `NaN` 时返回 `""`；`suffix` 不是字符串时按空后缀处理，不抛错。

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

> `1.1.0` 加固：实现改为单遍线性 `indexOf` 扫描（注释 / script / style / 标签），保持原有移除与未闭合保留语义，避免未闭合标签 / 注释 / 脚本块触发 O(n²) 正则回溯。

自 `0.4.0` 起提供。

**行为与边界**：依次移除 HTML 注释、`<script>` / `<style>` 块（大小写不敏感）、其余标签，最后 `trim`。纯正则实现，不依赖 `DOMParser`；**不解码 HTML 实体**（`&amp;` 保持原样）。非字符串输入返回 `""`。

```ts
stripHtml("<p>Hello <b>world</b></p>"); // "Hello world"
stripHtml("<script>alert(1)</script><div>ok</div>"); // "ok"
stripHtml("<span>a &amp; b</span>"); // "a &amp; b"
```

### `maskSensitive(value: string | number): string`

自 `0.4.0` 起提供。

**返回**：脱敏后的字符串；空串、纯空白或非字符串 / 非数字输入返回 `""`。数字输入先转为字符串（如 `0` 走姓名规则得到 `"*"`）。

**识别规则**（先移除空白字符、`-`、`(`、`)`，按以下顺序判断）：

1. 手机号（`1[3-9]` 开头 11 位）：保留前 3 后 4，中间 `****`。
2. 邮箱（`@` 前至少 1 位、`@` 后域名至少 3 位；源码按从 `@` 起的切片长度 `>= 4` 判断）：`local` 不超过 3 位时保留首字符，否则保留前 3 位，后接 `***`，域名保留。域名过短（如 `a@b`）不按邮箱处理，继续走后续规则。
3. 身份证（15 位，或 17 位数字 + 数字 / `X`）：保留前 6 后 4，中间 `*`，字母统一转大写。
4. 固定电话（7~8 位，或 `0` 开头 10~12 位）：7~8 位保留前 3 后 2；10~12 位保留前 3 后 4；星号数由长度推导，结果长度不变（自 `0.6.0`）。
5. 车牌号（省份简称 + 字母 + 5~6 位字母数字）：保留前 2 后 2。
6. 未命中以上格式时按姓名处理（取原始输入 `trim()` 后的长度）：1 字 → `*`；2 字 → 姓 + `*`；3 字 → 姓 + `*` + 末字；4 字 → 首字 + `**` + 末字；5~6 字 → 首字 + `len - 3` 个 `*` + 末 2 字；7~10 字 → 前 2 字 + `len - 4` 个 `*` + 末 2 字；超过 10 字 → 前 3 字 + `len - 7` 个 `*` + 末 4 字。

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

- `min` / `max` 不是数字时抛 `TypeError`；`min > max` 或 `min` / `max` 非有限（`NaN` / `±Infinity`，`1.0.0` 起由 `assertRangeNumber` 的有限边界收紧）时抛 `RangeError`。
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
- 非安全整数实现为 `factor = 10 ** precision`，`Math.round(Number(value) * factor) / factor`。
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
- `min` / `max` 不是数字时抛 `TypeError`；`min > max` 或 `min` / `max` 非有限（`NaN` / `±Infinity`，`1.0.0` 起由 `assertRangeNumber` 的有限边界收紧）时抛 `RangeError`。
- `value` 为 `NaN` 或不是 `number` 时返回 `false`。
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
| `radix` | `10 \| 16`  | `10`   | 解析进制；`value` 为字符串且 `radix` 未知时返回 `0`，`number` 入参忽略 `radix` |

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
- 绝对值 `>= 1e21` 时按 `Number#toFixed` 规范可能返回指数形式，输出不再是固定小数位（如 `formatMoney(1e21)` → `"￥1e+21.00元"`、`formatMoney(1.5e21)` → `"￥1.5e+21元"`），金额场景通常不会触及。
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
- 负数按绝对值加 `"负"` 前缀输出；不输出货币符号，不做货币本地化。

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
- 边界：超大值（如 `1e300`）配合极大 `precision`（如 `100`）时乘法溢出为 `Infinity`，此时回退到未按精度缩放的当前单位数值（仍带对应单位）输出（`1.0.0` 固化测试）。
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
- 边界：与 `formatBytes` 相同，极大值乘精度因子溢出时回退到未按精度缩放的当前单位数值（仍保留 `K` / `W` 单位，`1.0.0` 固化测试）。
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
- 运行环境不提供 Web Crypto（或读取 `globalThis.crypto` 抛错，`1.1.0`）时退回 `Math.random`；该路径**不是密码学安全的**且静默回退，不得用于 OTP / 令牌 / 密码等安全敏感场景；
- `randomString` 没有内置长度上限（`1.x` 保持既有入参契约）：length 可控时必须由调用方校验并设上限（如 `Number.isSafeInteger` + 业务上限），`2.0.0` 再评估文档化最大长度。
- 首字符不会取 ASCII 数字（`0`-`9`）；若 `chars` 全部是数字则允许数字开头。
- 其余字符从 `chars` 中等概率抽取（字符集本身重复的字符会按出现次数加权）。
- 字符集按 Unicode 码点切分，emoji 等代理对不会被拆成半个字符；字符集长度也按码点判断（自 `0.6.0`）。
- 默认字符集按源码原样使用：`abacdefghjklmnopqrstuvwxyzABCDEFGHJKLMNOPQRSTUVWXYZ0123456789`（其中 `a` 重复，未使用 `i` / `I`）。
- `length` 不是正整数（含 `0`、负数、小数、`NaN`）抛 `RangeError`。
- `chars` 不是字符串抛 `TypeError`；`chars` 少于 2 个码点抛 `RangeError`（单个 emoji 只有 1 个码点，会抛错）。
- 每次调用独立抽取，结果可能重复；不保证唯一或可复现。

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

### `randomIntegerWith(min: number, max: number): number`

自 `0.4.0` 起提供；`1.0.0` 起由 `randomInt` 改名为 `randomIntegerWith`（不保留旧名称导出），签名、行为与错误类型不变，错误消息前缀同步改为 `[helper] randomIntegerWith:`。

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
randomIntegerWith(1, 10); // 1~10
randomIntegerWith(-5, 5); // -5~5
randomIntegerWith(3, 3); // 3
randomIntegerWith(10, 1); // 抛 RangeError
randomIntegerWith(1.5, 3); // 抛 RangeError
```

### `randomFloatWith(min: number, max: number, precision = 2): number`

自 `0.4.0` 起提供；`1.0.0` 起由 `randomFloat` 改名为 `randomFloatWith`（不保留旧名称导出），签名、行为与错误类型不变，错误消息前缀同步改为 `[helper] randomFloatWith:`。

| 参数        | 类型     | 默认值 | 说明                             |
| ----------- | -------- | ------ | -------------------------------- |
| `min`       | `number` | —      | 下界（包含），必须是有限数字     |
| `max`       | `number` | —      | 上界（包含），必须是有限数字     |
| `precision` | `number` | `2`    | 小数位数，必须是 `0..100` 的整数 |

**返回**：`[min, max]` 内的随机浮点数。

**行为与边界**：

- 用 53 位随机分数生成 `[min, max)` 内的值，再按 `precision` 四舍五入。
- 舍入后可能越过边界，结果会被限制回 `[min, max]` 闭区间。
- 大数值区间（如 `1e15` 附近）同样保持随机分布，不会被安全整数范围钳制到边界（自 `0.6.0`）；自 `1.1.0` 起极大有限区间下 `value * 10 ** precision` 溢出或超出安全整数范围时直接返回未缩放随机值，不再固定到端点。
- `min === max` 直接返回该值。
- `min` / `max` 不是有限数字、`min > max`、`max - min` 溢出（如 `-MAX_VALUE..MAX_VALUE`）时抛 `RangeError`；
  `precision` 非数字抛 `TypeError`，不在 `0..100` 抛 `RangeError`。

```ts
randomFloatWith(0, 1); // 0~1，例如 0.42
randomFloatWith(-2, -1, 2); // -2~-1
randomFloatWith(1.5, 2.5, 0); // 2
randomFloatWith(2, 1); // 抛 RangeError
randomFloatWith(0, 1, 1.5); // 抛 RangeError
```

## 对象函数

`src/object.ts`：深拷贝与深合并。

### `deepClone<T>(value: T): T`

> `1.1.0` 加固：改为显式任务栈迭代实现，深层嵌套（数千层）不再触发调用栈溢出后静默返回原对象；`deepMerge` 复制非合并值时同样受益。

自 `0.4.0` 起提供。

**行为与边界**：

- 原始值与函数按原样返回（函数不克隆函数体）。
- 支持普通对象、数组、`Date`、`RegExp`（含 `lastIndex`）、`Map`、`Set`、包装对象与 `Object.create(null)`。
- 支持 `TypedArray`、`ArrayBuffer` / `SharedArrayBuffer`、`DataView`：克隆底层 buffer，
  共享同一 buffer 的多个视图在拷贝后仍共享（自 `0.6.0`）；`DataView` 按 `Object.prototype.toString` 标签识别，
  跨 realm 实例也按原 `byteOffset` / `byteLength` 重建为当前 realm 的 `DataView`（`1.0.0`）。
- 通过 `WeakMap` 记录已拷贝引用，支持循环引用；跨 realm 的 `Date` / `RegExp` / `Map` / `Set` 同样按内置类型克隆（自 `0.6.0`）。
- 保留原型链（`Object.create(getPrototypeOf(value))`），class 实例拷贝后仍 `instanceof` 原类；
  只复制自有属性，不复制私有字段与内部槽。
- `WeakMap` / `WeakSet` / `WeakRef` / `Promise` / `FinalizationRegistry` 没有可复制的自有数据，
  按引用返回，不生成不可用的伪实例（自 `0.6.0`）。
- 稀疏数组保留原 `length`（如 `new Array(5)`，自 `0.6.0`）。
- 遍历自有键（含 Symbol 键），数组跳过 `length`；属性统一复制为可写、可枚举、可配置的数据属性，
  不保留原描述符与访问器。自 `1.0.0` 起通过 `Object.defineProperty` 写入，自有 `__proto__` 键按数据属性复制，
  不会触发原型 setter 或改变拷贝后的原型链。
- 自定义 TypedArray 子类无法按标准签名重建时、伪造 `ArrayBuffer` 标签且缺少 `slice` 时按引用返回；
  `ownKeys` 列出但并非自有的键会被跳过（`1.0.0` 固化测试）。
- 同 realm 与跨 realm 的 `DataView` 均按原 `byteOffset` / `byteLength` 重建为当前 realm 实例（跨 realm 为 `1.0.0` 修复）。

```ts
const source = { nested: { count: 1 } };
const copy = deepClone(source);
copy.nested !== source.nested; // true

const circular: Record<string, unknown> = {};
circular.self = circular;
deepClone(circular).self; // 指向拷贝后的对象本身
```

### `deepMerge<T extends Record<PropertyKey, unknown>>(...sources: Array<Partial<T>>): T`

自 `0.4.0` 起提供。

**行为与边界**：

- 返回新对象，不修改任何入参。
- 后传入的属性覆盖先传入的；只有**两侧都是普通对象**时才递归合并。
- 数组、`Date`、`Map`、`Set` 等值整体覆盖（并深拷贝）。
- 没有参数时返回 `{}`。
- `null` / 非普通对象的入参被忽略（含顶层数组、`Date` 等，自 `0.6.0`）。
- 跳过 `__proto__` 键，防止原型污染。
- source 与 target 双侧循环引用不会栈溢出（自 `0.6.0`）。
- 边界：source 枚举过程中单个属性 getter 抛错时，已合并的前序键保留在结果中，该 source 的抛错键及后续键被跳过，后续 source 仍会继续合并；
  `ownKeys` 列出但非自有的键会被跳过（当前行为，测试已固化，不提供事务回滚）。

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
- `delay` 非有限值（`NaN` / `±Infinity`）或非数字时回退到默认值 `150`，负数按 `0` 处理。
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
- `delay` 非有限值或非数字回退到默认值 `500`，负数按 `0` 处理。
- 自 `0.5.0` 起，`fn` 不是函数时在创建阶段抛 `TypeError`（不再延迟到首次调用）。
- 返回值保留调用时的 `this` 与参数。
- 没有 `cancel` 方法。

```ts
const onScroll = throttle(() => updateLayout(), 100);
onScroll(); // 立即执行
onScroll(); // 100ms 后执行最后一次
```

## 转换函数

### `toBool(value: unknown, trueStrings: readonly string[] = [...], falseStrings: readonly string[] = [...]): boolean`

自 `0.4.0` 起提供。

**默认列表**：`trueStrings = ["true", "1", "t", "on", "yes", "y"]`，
`falseStrings = ["false", "0", "f", "off", "no", "n"]`。

**行为与边界**：

- `boolean` 原样返回。
- falsy 原始值 `null` / `undefined` / `""` / `0` / `-0` / `NaN` / `0n` → `false`。
- 其它数字 → `true`；非零 BigInt、函数、Symbol → `true`。
- 字符串先 `trim` 再转小写：命中 `falseStrings` → `false`，命中 `trueStrings` → `true`；都未命中（包括仅空白字符串）→ `true`。
- `falseStrings` 优先于 `trueStrings`；自定义列表项同样按 `trim` + 小写比较，`["NO"]` 与 `"no"` 等价（自 `0.6.0`）。
- 有 `valueOf` 的对象（含 `Date`）按返回值递归转换，例如 `new Date(0)` → `false`；普通对象、数组 → `true`。`valueOf` 访问或调用抛错时按普通对象返回 `true`。`valueOf()` 返回 `null` / `undefined` 等原始值时同样递归，按 `toBool` 自身规则分别返回 `false`（`null` 的递归为 `1.0.0` 修复）。
- 列表不是数组或为已撤销 Proxy（`Array.isArray` 抛错）时回退默认列表（`1.0.0`）；列表是数组代理但读取 / `.some` 抛错时按未命中处理（`1.0.0`）；`value` 为已撤销 Proxy 时返回 `true`，不抛错。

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
| RGB 对象   | `{ r, g, b }`；内部量纲为 0-1（`parseColor` 返回值、`rgbToOklch` / `rgbToHex` 入参、`oklchToRgb` 合法输入返回值），0-255 用于 `colorToRgb` 返回值与 `ColorFallback` 对象（含 `oklchToRgb` 的 fallback，量纲不一致见下文） |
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
| `oklchToRgb` | `(oklch: Oklch, fallback?: ColorFallback) => RGB` | OKLCH → sRGB，合法输入输出钳制到 [0,1]；非法输入返回 0-255 的 fallback；默认黑色 | 0.5.0 |

**已知量纲不一致（`1.0.0` 不改变，见[已知源码边界](#入参兜底与当前边界)）**：`oklchToRgb` 合法输入返回 0-1 通道的 `RGB`，非法输入则把 `fallback` 按 0-255 解释并返回 0-255 的 `RGB`（如 `oklchToRgb({} as Oklch, "#00ff00")` → `{ r: 0, g: 255, b: 0 }`）。调用方不要混用两种量纲；该不一致留待后续 minor 统一。

### 调整

| 函数                                       | 签名                                   | 说明                                              | 版本  |
| ------------------------------------------ | -------------------------------------- | ------------------------------------------------- | ----- |
| `adjustLightness`                          | `(color: string, amount: number, fallback?: ColorFallback) => string` | OKLCH L；`amount` -100~100，向纯黑/纯白推进的比例 | 0.5.0 |
| `adjustSaturation`                         | `(color: string, amount: number, fallback?: ColorFallback) => string` | OKLCH C；增色向 0.4 剩余空间逼近，减色线性归零    | 0.5.0 |
| `adjustRed` / `adjustGreen` / `adjustBlue` | `(color: string, amount: number, fallback?: ColorFallback) => string` | 单通道；`+100` → 255，`-100` → 0                  | 0.5.0 |

- `amount` 超出范围按 ±100 处理；`NaN` / `Infinity` 视为 0（保持原色）。
- 灰色（C < 1e-3）增饱和返回原色，不凭空着色。
- 调整后超出 sRGB 色域时按 CSS Color 4 local MINDE（ΔEOK ≤ 0.02）收缩 C，保持 L/H。
- 返回 6 位小写 HEX，alpha 丢弃。

### 读取与评估

| 函数               | 签名                                                  | 说明                                                         | 版本  |
| ------------------ | ----------------------------------------------------- | ------------------------------------------------------------ | ----- |
| `getLightness`     | `(color: string, fallback = 0) => number`             | OKLab L × 100；`#808080` 约 60，不是 WCAG 相对亮度；fallback 非有限数按 `0` | 0.5.0 |
| `invertColor`      | `(color: string, fallback?: ColorFallback) => string` | 逐通道取补；不支持部分反色权重                               | 0.5.0 |
| `getContrastRatio` | `(color1: string, color2: string, fallback?: number \| null) => number \| null` | WCAG 2.x 对比度 1~21；非法输入返回 `fallback`（默认 `null`） | 0.5.0 |
| `getDeltaE`        | `(color1: string, color2: string, fallback?: number \| null) => number \| null` | CIEDE2000 ΔE00；非法输入返回 `fallback`（默认 `null`）       | 0.5.0 |

`fallback` 传 `NaN` / `Infinity` 时，`getContrastRatio` / `getDeltaE` 仍返回 `null`。
自 `1.1.0` 起：`rgbToOklch` 与 `oklchToRgb` 对极大有限输入（内部运算溢出为 `NaN` / `Infinity`）返回 `fallback`（`rgbToOklch` 默认黑色 Oklch，`oklchToRgb` 走 0-255 fallback 分支），不再返回 `NaN`。
自 `1.0.0` 起：`rgbToOklch` 的 `fallback` 在首次校验通过、复制字段时再次读取抛错（getter 二次访问抛错 / 已撤销 Proxy）会回退到黑色 `{ l: 0, c: 0, h: 0 }`；`normalizeRGB` 同样捕获二次读取异常并按非法 RGB 回退默认兜底（既有行为，`1.0.0` 补充测试固化）。

## 错误

- 断言函数：类型不符抛 `TypeError`，长度 / 范围 / 精度 / 非有限数值不符抛 `RangeError`；`assertRangeNumber`
  的 `min` / `max` 非数字、`assertPrecision` 的 `precision` 非数字时抛 `TypeError`（`0.6.0`）。
- 数值断言（`1.0.0` 收紧）：`assertNumber` 的 `NaN` / `±Infinity` 抛 `RangeError`（`must be a finite number`）；
  `assertInteger` / `assertToInteger` 的非有限值抛 `RangeError`（`must be a finite number`），有限非整数抛 `RangeError`（`must be an integer`），
  非数字 / 非法 JSON 数字字符串抛 `TypeError`（`must be an integer`）；
  `assertScope` / `assertToScope` 的 `val` / `scope` 总体验证在比较前完成：类型 / 结构不符抛 `TypeError`，
  非有限数值（含 `coerce: true` 时溢出的 JSON 数字字符串）抛 `RangeError`，不在 `scope` 中抛 `RangeError`（`value must be in scope`）；
  `assertRangeNumber` 的 `NaN` / `±Infinity` 边界抛 `RangeError`（`min and max must be finite numbers`）；
  `assertPrecision` 的非有限值归入非整数 `RangeError`；`coerce: true` 时非法 JSON 数字字符串抛 `TypeError`，
  转换后溢出为 `Infinity` 按非有限值分别处理（`assertNumber` / `assertToNumber` 抛 `RangeError must be a finite number`，
  `assertRangeNumber` 边界抛 `RangeError 有效数字`，`assertPrecision` 抛 `RangeError 0 到 100 之间的整数`）。
- `assertString` / `assertArray` / `assertRecord` / `assertRecordArray`：`allowEmpty: false`
  且值为空时抛 `RangeError`（`0.6.0`）。
- `assertToRangeNumber`（`1.0.0`）：区间或 `value` 类型不符沿用 `assertRangeNumber` / 数值断言规则的 `TypeError` / `RangeError`；
  `value` 非有限（`NaN` / `±Infinity` / 溢出字符串）抛 `RangeError must be a finite number`；有限但不在 `[min, max]` 闭区间内抛 `RangeError`，
  消息为 `[helper] value must be between min and max`。其余 `assertTo*`（`1.0.0`）与对应断言抛出完全相同的错误类型与消息。
- `rangeClamp` / `inRange` / `assertRangeNumber`：`min > max` 或 `min` / `max` 非有限（`NaN` / `±Infinity`，`1.0.0` 起）时抛 `RangeError`。
- `toInteger` 不抛错：未通过 `isNumeric`（`NaN` / `±Infinity` / 非数字字符串 / 非 `number`）或
  未知 `mode` 返回 `0`；超出安全整数时按方向返回 `Number.MAX_SAFE_INTEGER` / `Number.MIN_SAFE_INTEGER`（`0.6.0`）。
- `toRound` / `toFloor` / `toCeil` / `toFixed` / `formatBytes` / `formatKW` / `assertPrecision`：
  `precision` 不是数字时抛 `TypeError`，不是 `0..100` 的整数时抛 `RangeError`（`0.6.0`）。
- `debounce` / `throttle`：`fn` 不是函数时抛 `TypeError`（`0.5.0`，创建阶段）；`throttle` 首次调用在任意系统时间（含时间戳为 `0`）都立即执行（`1.0.0`）。
- `randomString`：`length` 非正整数或 `chars` 少于 2 个字符抛 `RangeError`；`chars` 非字符串抛 `TypeError`。
- `randomInteger`：`length` 不是 `1..15` 的整数抛 `RangeError`。
- `randomIntegerWith`：边界不是安全整数、`min > max` 或区间过大抛 `RangeError`。
- `randomFloatWith`：边界不是有限数字、`min > max`、区间过大或 `precision` 不是 `0..100` 的整数抛 `RangeError`；`precision` 不是数字抛 `TypeError`。
- 其余函数不抛错：非字符串 / 非数字 / `null` 等非法入参按空串、`NaN`、`false`、`""`、`0`
  或原值兜底，具体见各函数小节（`0.5.0` 起补强）；`isHex` / `parseInteger` 返回 `false` / `0`（`0.6.0`）。

所有错误消息以 `[helper]` 开头，不含业务标识与本地化文案。

### 入参兜底与当前边界

统一的入参兜底与形状异常处理（`1.0.0` 新增的条目以 `1.0.0` 标注）：

| 场景 | 行为 | 备注 |
| --- | --- | --- |
| 断言 `options` 非对象 / 已撤销 Proxy / 抛错 getter | 读取失败字段按未传；`from` / `message` 非字符串忽略；`allowEmpty` 仅布尔 `false` 生效；`coerce` 仅布尔 `true` 生效 | 保护 `[helper]` 前缀，不透出原生错误 |
| `assertTo*` 包装断言非法入参 | 与其对应断言完全一致（内部复用源断言），成功时返回原值 / 原引用 | 1.0.0 新增；无额外兜底分支 |
| `assertArray` / `assertRecordArray` 值为已撤销 Proxy | 按非数组抛文档化 `TypeError` | `1.0.0` |
| `assertArray`（`allowEmpty: false`）/ `assertRecordArray` / `assertScope` 数组 `length` 读取抛错或为 Symbol / 负数 / 小数 / Infinity | 按文档化 `TypeError`（`must be an array` / `scope must be an array`）；`assertArray` 默认 `allowEmpty: true` 时不读取 length | `1.1.0` |
| `assertRecord(..., { allowEmpty: false })` 键枚举抛错 | 按非普通对象抛文档化 `TypeError` | `1.0.0` |
| `assertTo*` 包装断言非法入参 | 与其对应断言完全一致（内部复用源断言），成功时返回原值 / 原引用（数值包装开启 `coerce` 时返回转换后的数字；`assertToScope` 严格模式返回原值、`coerce` 时返回归一化值） | 1.0.0 新增；无额外兜底分支 |
| `assertScope` 的 `scope` 形状异常 | 已撤销 Proxy / `length` 抛错按非数组 `TypeError`；元素读取抛错按非法 scope 元素 `TypeError`；非有限数值元素 `RangeError` | 1.0.0 新增 |
| 数值断言 `coerce` 选项 | 仅布尔 `true` 生效；默认 `false` 严格模式；非布尔值 / 已撤销 Proxy / 抛错 getter 均按 `false` | 1.0.0 新增 |
| `toBool` 列表为已撤销 Proxy / 抛错数组代理 | 已撤销 Proxy（`Array.isArray` 抛错）回退默认列表；读取 / `.some` 抛错的数组代理按未命中处理；`value` 为已撤销 Proxy 返回 `true` | 列表相关为 `1.0.0`；`value` 行为为既有 |
| `deepClone` 自有 `__proto__` 键 | 按数据属性复制，原型链不变 | `1.0.0`（原实现会触发原型 setter） |
| `deepClone` 极端对象 / 抛错 getter / 自定义视图 / 缺少 `slice` 的伪造 buffer | 按引用返回，不抛错 | — |
| `deepClone` 跨 realm `DataView` | 按标签识别并保留 `byteOffset` / `byteLength`，重建为当前 realm 实例 | `1.0.0` |
| `toBool` 对象的 `valueOf()` 返回 `null` | 视为原始值递归，返回 `false` | `1.0.0`（原实现按对象返回 `true`） |
| `deepMerge` source getter 抛错 | 保留已合并的前序键，跳过该 source 的抛错键及后续键；后续 source 继续合并 | 当前边界，不做事务回滚 |
| 颜色工具对象 `fallback` / `amount` 异常 | `fallback` 二次读取抛错回退默认值；`amount` 无法转数字（含 `Symbol`）视为 0 | `rgbToOklch` 二次读取兜底为 `1.0.0`；`normalizeRGB` 为既有行为 |
| 其余字符串 / 数字 / 格式 / 验证函数非法入参 | 按各函数小节返回 `""` / `0` / `false` / 兜底字符串 / `null` | 不抛原生 `TypeError`；`debounce` / `throttle` 非函数 `fn` 与随机 / 精度 / 区间非法参数抛文档化错误 |

**已知源码边界（`1.0.0` 不改变，留待后续 minor）**：

- 断言 `options` 运行时接受 `null` 等非对象值，但 TypeScript 签名仍为 `AssertOptions` / `AllowEmptyOptions` / `NumberAssertOptions`，未放宽；`from` / `message` / `allowEmpty` / `coerce` 的运行时宽容处理仅靠源码兜底。
- `assertNumber(val, { coerce: true })` 返回 `void` 且不收窄变量类型（运行时未修改原字符串变量）；需要转换后的数字请使用 `assertToNumber` 或 `assertToRangeNumber` / `assertToPrecision`。
- `assertRecordArray` 的元素读取抛错时统一用 `"must be a plain object"` 文案，与普通元素类型不符一致。
- 颜色工具 `oklchToRgb` 的量纲不一致：合法输入返回 0-1 通道的 `RGB`，非法输入把 `fallback` 按 0-255 解释并返回 0-255 的 `RGB`（`src/color.ts` 合法分支调用 `oklabToRgb`，fallback 分支调用 `toPublicRgb`）；调用方不应混用。
- 不可达 / 未覆盖分支：`color.ts:103`（`channels` 内空 token 检查，上游 `split` / `filter` 已过滤）、`color.ts:339`（`clampOklchToSrgb` 的 `L >= 1`，白 / 黑在调用方短路）、`format.ts:96`（`formatMoneyUpper` 的 `digits.length > RMB_UNITS.length`，上游 `>= 1e12` 拦截后最多 14 位）、`number.ts:20`（`clampToSafeRange` 的 `NaN` 透传分支，公共入口均先过 `isNumeric`）、`validation.ts:176`（`isChinaUSCC` 的 `charIndex === -1`，正则已保证字符集）。这些是防御性代码，不要为了覆盖率删除校验或制造非法内部调用。
- `deepMerge` 遇到 getter 抛错不做回滚（见上表），需要原子合并时请在业务层使用副本。

| 触发点                                                                                        | 条件                                           | 消息                                                   |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------ |
| `assertString` / `assertNumber` / `assertArray` / `assertRecord` / `assertRecordArray`        | 类型不符（含 `coerce` 开启时的非法 JSON 数字字符串） | `[helper] … must be a string / number / array / plain object`     |
| `assertNumber` / `assertToNumber`                                                             | 数值非有限（`NaN` / `±Infinity` / 溢出字符串） | `[helper] … must be a finite number`                             |
| `assertInteger` / `assertToInteger`                                                           | 非数字 / 非法 JSON 数字字符串                  | `[helper] … must be an integer`                                 |
| `assertInteger` / `assertToInteger`                                                           | 数值非有限（`NaN` / `±Infinity` / 溢出字符串） | `[helper] … must be a finite number`                             |
| `assertInteger` / `assertToInteger`                                                           | 有限数值但不是整数                             | `[helper] … must be an integer`                                 |
| `assertScope` / `assertToScope`                                                               | `val` 非数字 / 字符串或 `scope` 元素非数字 / 字符串 | `[helper] … must be a number or string` / `[helper] … scope elements must be numbers or strings` |
| `assertScope` / `assertToScope`                                                               | `scope` 不是数组（含数组代理读取 `length` 抛错） | `[helper] … scope must be an array`                           |
| `assertScope` / `assertToScope`                                                               | `val` 或 `scope` 元素非有限（含溢出字符串）     | `[helper] … must be a finite number` / `[helper] … scope elements must be finite numbers` |
| `assertScope` / `assertToScope`                                                               | `val` 不在 `scope` 中                          | `[helper] … value must be in scope`                      |
| `assertString` / `assertArray` / `assertRecord` / `assertRecordArray`                         | `allowEmpty: false` 且值为空                   | `[helper] … string / array / object must not be empty`              |
| `assertRangeNumber` / `rangeClamp` / `inRange`                                                | `min` / `max` 不是数字                         | `[helper] … min and max must be numbers`                      |
| `assertRangeNumber` / `rangeClamp` / `inRange`                                                | `min` / `max` 非有限（`NaN` / `±Infinity`）或溢出字符串 | `[helper] … min and max must be finite numbers`                  |
| `assertRangeNumber` / `rangeClamp` / `inRange`                                                | `min > max`                                    | `[helper] … min must not be greater than max`                           |
| `assertToRangeNumber`                                                                         | `value` 不是数字                               | `[helper] … must be a number`                                 |
| `assertToRangeNumber`                                                                         | `value` 非有限（`NaN` / `±Infinity` / 溢出字符串） | `[helper] … must be a finite number`                             |
| `assertToRangeNumber`                                                                         | `value` 不在 `[min, max]` 闭区间内             | `[helper] … value must be between min and max`               |
| `assertPrecision`                                                                             | `precision` 不是数字                           | `[helper] … precision must be a number`                      |
| `assertPrecision` / `toRound` / `toFloor` / `toCeil` / `toFixed` / `formatBytes` / `formatKW` | `precision` 不是 `0..100` 的整数               | `[helper] precision must be an integer between 0 and 100`        |
| `debounce` / `throttle`                                                                       | `fn` 不是函数                                  | `[helper] debounce: fn must be a function` / `[helper] throttle: fn must be a function` |
| `randomString`                                                                                | `length` 不是正整数                            | `[helper] randomString: length must be a positive integer`           |
| `randomString`                                                                                | `chars` 少于 2 个字符                          | `[helper] randomString: chars must contain at least 2 characters`       |
| `randomString`                                                                                | `chars` 不是字符串                             | `[helper] randomString: chars must be a string`            |
| `randomInteger`                                                                               | `length` 不是 `1..15` 的整数                   | `[helper] randomInteger: length must be an integer between 1 and 15` |
| `randomIntegerWith`                                                                                   | 边界不是安全整数 / `min > max` / 区间过大      | `[helper] randomIntegerWith: …`                                |
| `randomFloatWith`                                                                                 | 边界非有限 / `min > max` / 区间过大 / 精度非 `0..100` 整数 | `[helper] randomFloatWith: …`                              |
| `randomFloatWith`                                                                                 | `precision` 不是数字                           | `[helper] precision must be a number`                        |

```ts
import { toRound } from "@vueboot/helper";

try {
  toRound(1.23, 2.5);
} catch (error) {
  error instanceof RangeError; // true
  error.message; // "[helper] precision must be an integer between 0 and 100"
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
