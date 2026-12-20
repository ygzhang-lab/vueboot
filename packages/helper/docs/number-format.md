# @vueboot/helper — 数字与格式化专题

← [VueBoot](../../../README.md) · [@vueboot/helper 使用指南（README）](../README.md) · [接口参考（API）](./API.md#数字函数)

本文讲 `src/number.ts` 的区间、精度舍入与整数解析，以及 `src/format.ts` 的金额 / 大写人民币 / 字节 / K·W 展示格式化；完整签名与示例见 [API](./API.md#数字函数)。

## 区间限制与判断

```ts
import { rangeClamp, inRange } from "@vueboot/helper";

rangeClamp(120, 0, 100); // 100
rangeClamp(-1, 0, 1); // 0
inRange(3, 1, 3); // true —— 闭区间
```

边界：

- `min > max` 或 `min` / `max` 为 `NaN` 时抛 `RangeError`；`min` / `max` 非数字抛 `TypeError`；
- `value` 为 `NaN` 时 `rangeClamp` 返回 `NaN`（传播），`inRange` 返回 `false`；
- `±Infinity` 作为 `value` 按区间正常截断 / 判断；
- `value` 不是 `number` 时 `rangeClamp` 返回 `NaN`、`inRange` 返回 `false`，不做隐式类型转换（`"5"` 不会变成 `5`）。

## 按精度舍入：`toRound` / `toFloor` / `toCeil`

```ts
import { toRound, toFloor, toCeil } from "@vueboot/helper";

toRound(1.2345, 2); // 1.23
toRound(2.5); // 3 —— .5 向正无穷
toRound(-2.5); // -2
toFloor("1.239", 2); // 1.23
toCeil(1.231, 2); // 1.24
```

共同语义：

- `precision` 必须是 `0..100` 的整数：非数字抛 `TypeError`，越界或小数抛 `RangeError`；
- `value` 接受数字或数字字符串；`NaN` / `±Infinity` / 非数字字符串 / 空串统一返回 `0`；
- 安全整数输入直接原样返回（避免乘 `10 ** precision` 后超过 `2^53` 丢低位）；
- 其余结果超出安全整数范围时按方向返回 `Number.MAX_SAFE_INTEGER` / `Number.MIN_SAFE_INTEGER`；`-0` 归一为 `0`；
- 受 IEEE-754 表示影响，`toRound(1.005, 2)` 得到 `1`；金额等精度敏感场景建议用整数分单位。

## 固定小数位 `toFixed`

```ts
import { toFixed } from "@vueboot/helper";

toFixed(1.2, 2); // "1.20"
toFixed(1.235, 2); // "1.24"
toFixed("1.2"); // "1.20"
toFixed("abc"); // "abc"
```

边界：

- 精度规则与取整函数相同（非数字 `TypeError`，越界 / 小数 `RangeError`）；
- 非数字输入原样转字符串返回：`NaN` → `"NaN"`、`Infinity` → `"Infinity"`、`"abc"` → `"abc"`；
- 无法安全转字符串的极端值（如 `Object.create(null)`、`toString` 抛错）返回 `""`；
- 舍入到负零时去掉负号（`"0.0"` / `"0"`）；
- 绝对值为 `1e21` 及以上时遵循 `Number.prototype.toFixed` 返回指数形式（如 `"1e+21"`），不补足小数位。

## 整数转换：`toInteger` 与 `parseInteger`

```ts
import { toInteger, parseInteger } from "@vueboot/helper";

toInteger(1.9); // 1 —— 默认向零截断
toInteger(-1.9, "floor"); // -2
toInteger("1.5", "round"); // 2
parseInteger("0x1A", 16); // 26
parseInteger("1.9"); // 0 —— 只解析整数形式
```

`toInteger(value, mode = "trunc")`：

- 先经 `isNumeric` 校验：`NaN` / `±Infinity` / 非数字字符串 / 非 `number` 返回 `0`，不抛错；
- `mode` 支持 `"trunc"` / `"floor"` / `"ceil"` / `"round"`；运行期传入未知值返回 `0`；
- 取整后超出安全整数按方向钳制；`-0` 归一为 `0`。

`parseInteger(value, radix = 10)`：

- 字符串先 `trim`；只接受整数形式（十进制 `[+-]?\d+`；十六进制复用 `isHex`，支持裸写法与 `0x` / `0X` 前缀及正负号）；
- 默认十进制不自动识别 `0x`；小数、科学计数法、空串、非法字符、未知 `radix` 返回 `0`；
- `number` 入参按 `Math.trunc` 取整，`NaN` / `±Infinity` 返回 `0`，`radix` 被忽略；
- 超出安全整数按方向钳制；`-0` 归一为 `0`；不抛错。

## 格式化：金额、大写人民币、字节与 K·W

```ts
import { formatMoney, formatMoneyUpper, formatBytes, formatKW } from "@vueboot/helper";

formatMoney(1234567.89); // "￥1,234,567.89元"
formatMoney(-1234.5, "", ""); // "-1,234.50"
formatMoneyUpper(1234.56); // "壹仟贰佰叁拾肆元伍角陆分"
formatBytes(10241234); // "9.77 MB"
formatKW(1032550); // "103.2W"
```

### `formatMoney`

- 固定 2 位小数（`toFixed(2)` 四舍五入）与千分位分组；前后缀默认 `"￥"` / `"元"`；
- 负数保留负号，位于前缀之后、整数之前；舍入到 `0.00` 时不再带负号；
- 数字字符串先转换；非数字（`NaN` / `Infinity` / `"abc"`）按 `0` 处理；
- `prefix` / `suffix` 非字符串（含 `Symbol`）按 `""` 处理，避免模板拼接抛错；
- 绝对值 `>= 1e21` 时按 `Number#toFixed` 规范可能出现指数形式；不做本地化与汇率换算。

### `formatMoneyUpper`

- 金额先四舍五入到分，再按财务大写（`零壹贰叁肆伍陆柒捌玖`、`仟佰拾`、万 / 亿）输出；
- `0` → `"零元整"`，`10` → `"拾元整"`，整额补「整」，负数加 `"负"`；
- 支持到「仟亿」级（金额 `< 1e12`）；更大的金额、非数字、非有限值返回 `""`；
- 不校验金额业务含义，不加货币符号。

### `formatBytes`

- 单位按 1024 进位：`B` / `KB` / `MB` / `GB` / `TB` / `PB`；超过 `PB` 继续以 `PB` 表示；
- `Math.ceil` 语义向上保留 `precision` 位（默认 2）；小于 1024 直接输出字节数，负数原样输出；
- 非数字返回 `"0 B"`；超大数值不被安全整数范围钳制（内部不复用 `toCeil`）；
- `precision` 走统一精度校验；极大值乘精度因子溢出为 `Infinity` 时回退到未缩放值（`1.0.0` 固化测试）。

### `formatKW`

- 先 `Math.trunc`；小于 1（含负数、`0`）返回 `"0"`；小于 1000 原样输出；
- 1000~9999 除以 1000 加 `K`；10000 及以上除以 10000 加 `W`；
- `Math.floor` 语义向下保留 `precision` 位（默认 1）；非数字返回 `"-"`；
- 超大数值不被安全整数范围钳制；`precision` 走统一精度校验，溢出行为同 `formatBytes`。

## 落地推荐与适配边界

- 展示金额 / 统计值时用 `formatMoney` / `formatKW` / `formatBytes`；不要用它们参与后续数值计算；
- 需要精确金额计算时用整数分单位或专门的十进制库，不要依赖本包的浮点舍入；
- 后端数字字段可能是字符串时，取整函数与 `toInteger` / `parseInteger` 可直接接受数字字符串；但 `rangeClamp` / `inRange` 严格只认 `number`，需先自行用 `toInteger` 或 `Number` 转换；
- 对用户输入做解析（如数量输入框）用 `parseInteger`，需要小数取整用 `toInteger`；
- 精度参数统一校验为 `0..100` 的整数，传错属于编程错误，应当抛错而不是静默兜底。