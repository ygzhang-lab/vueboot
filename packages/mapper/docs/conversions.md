# @vueboot/mapper 类型转换与精度

← [VueBoot](../../../README.md) · [Mapper 使用指南（README）](../README.md) · [Mapper 接口参考（API）](./API.md)

本文汇总 `@vueboot/mapper`（零依赖纯函数取值与实体映射）两套入口（链式终结器与声明式 `Mapper` 字段构造器）共用的类型转换规则、数字精度算法、默认值归一化与非法入参边界。所有规则由 `src/internal.ts` 统一实现，链式与声明式行为一致。

## 通用规则

- 匹配顺序：按候选顺序取第一个「可达且类型匹配」的值；`null` / `undefined` 视为缺失继续下一候选；全部失败时返回默认值或按 `required` 报错。
- 严格模式：字符串 / 数字 / 布尔 / 数组 / 对象转换默认要求源值类型正确，不隐式转换。
- options 入参：`null` / 非对象按默认选项；真正的**数组**抛 `TypeError`；Proxy / 抛错 getter / revoked Proxy 在拷贝阶段按「未传选项」处理（整份选项按默认处理，revoked Proxy 即使目标原本是数组也按未传），后续读取不再穿透。
- 类型签名边界：运行时接受 `null` options 与非负整数路径段，但 TypeScript 签名暂未放宽，留待后续 minor。
- 默认值归一化：构造器 `defaultVal` 与 `.default(v)` 共用同一归一化器；非合法类型回退该类型零值（`""` / `0` / `false` / `[]` / `{}`），合法值与引用原样保留；`oneOf` 默认值必须在白名单内；`raw` 不归一化。
  - `string` 默认值只做类型兜底，**不** `trim()`、不按 `emptyAsInvalid` 判空；
  - `integer` 默认值参与 `roundMode` 取整；`float` 默认值参与 `precision` / `roundMode` 舍入；
  - `bool` 默认值只接受布尔，字符串 / 数字等回退 `false`（不做宽松转换）；
  - 非有限数字默认值（`NaN` / `±Infinity`）回退 `0`。

## 字符串 `string`

- 只接受 `typeof raw === "string"`，其它类型不匹配。
- `trim` 默认 `true`，对解析结果做 `trim()`；`trim: false` 保留原文。
- `emptyAsInvalid` 默认 `false`；为 `true` 时 `""` 与纯空白串视为无效，继续下一候选 / 默认值（判空按 `raw.trim() === ""`，与 `trim` 开关无关）。
- 默认选项下空串是合法值；`exists()` 对空白串返回 `true`，与 `emptyAsInvalid` 判定不等价。
- 默认值：非字符串回退 `""`；字符串默认值不 trim（见上节）。

## 数字 `number` / `integer` / `float` / `abs`

### 严格模式与 `coerce`

- 严格模式只接受 JS 有限数字（`typeof raw === "number" && Number.isFinite(raw)`）；`NaN` / `Infinity` / `-Infinity` 不匹配。
- 开启 `coerce` 后**额外**接受字符串形式的 JSON 数字字面量：
  - 接受：`"18"`、`"-3.14"`、`"1e3"`、`"1.5E-3"`、`" 42 "`（先 `trim`）；
  - 拒绝：`0x10`、`0b101`、`0o17`、`1_000`、`+1`、`.5`、`5.`、`""`、纯空白、`Infinity`、`NaN`、`1e400`（语法合法但溢出为非有限数字）；
  - 只负责把字符串还原为数字，取整 / 精度仍由后续规则决定。
- `coerce` 支持 `{ coerce: true }` 或 `boolean` 简写 `true`（`Mapper.integer(0, true)` / `MapperQuery(...).integer(0, true)`）；`coerce` 按真值判断（如 `{ coerce: 1 }` 也视为开启）。

### 整数取整：`integer` / `roundMode`

- 接受任意有限数字（不再只接受整数）；浮点数按 `roundMode` 取整，默认 `"trunc"`（向零截断）。
- 策略：`trunc` 向零 / `floor` 向下 / `ceil` 向上 / `round` 四舍五入（`Math.round` 语义，`.5` 向正无穷）。
- `roundMode` 同时作用于解析值与兜底值；链式 `map` 在取整之后执行。
- `-0` 归一为 `0`（如 `trunc(-0.4)`）；不做安全整数范围钳制（取整结果超出安全整数范围时原样返回）。
- 未知 `roundMode` 在终结调用 / 构造字段时立即抛 `TypeError`；布尔简写只开启 `coerce`，不携带取整策略。
- `integer()` / `Mapper.integer()` 自 `0.8.0` 起替代 `int()`；`int()` / `Mapper.int()` 是行为一致的**废弃别名**，原计划 `0.9.0` 移除，当前 `1.0.0` 仍保留，后续版本再移除。

### 浮点精度：`float` / `precision` / `roundMode`

- 仅支持 `precision`（保留小数位数，必须是 `0..100` 的整数，省略时不做任何舍入）与 `roundMode`（默认 `"round"`，只在指定 `precision` 时生效）。
- `roundMode` 取值同整数：`trunc` / `floor` / `ceil` / `round`；`"round"` 遵循 `Math.round` 语义，`.5` 向正无穷（`-1.25` 保留 1 位 → `-1.2`）。
- 舍入同时作用于解析值与兜底值；链式 `map` 在舍入之后执行；`coerce` 解析出的值同样参与舍入。
- 算法与 `@vueboot/helper` 的数字函数一致：
  - 安全整数原样返回（避免 `value * 10 ** precision` 超过 `2^53` 丢失低位）；
  - 非安全整数按 `10 ** precision` 缩放、按 `roundMode` 取整后再除回；
  - 结果超出安全整数范围时按方向钳制为 `Number.MAX_SAFE_INTEGER` / `Number.MIN_SAFE_INTEGER`（`±Infinity` 同样按方向钳制）；
  - `-0` 归一为 `0`。
- 受 IEEE-754 浮点表示影响，`1.005` 这类值可能舍入到 `1`。
- 非法 `precision` 在终结调用 / 构造字段时立即抛错：非数字抛 `TypeError`；非 `0..100` 整数（含负数、小数、`NaN`、`Infinity`）抛 `RangeError`。未知 `roundMode` 抛 `TypeError`。
- `number()` / `Mapper.number()` 不支持 `precision` / `roundMode`（TypeScript 签名不接受，运行时多余字段被忽略，始终保留全部小数）；`abs()` 只取绝对值不做精度处理；`integer()` 只支持 `roundMode` 不支持 `precision`。

### `number` / `abs`

- `number()` 是 `float()` 的语义别名，始终保留全部小数，只支持 `coerce`（及链式 `map`）；`boolean` 简写 `true` 只开启 `coerce`。
- `abs()` 对解析值取 `Math.abs`；合法有限数字的 `defaultVal` 原样返回、不会再取绝对值（非有限 / 非数字回退 `0`），但链式 `map` 仍会对兜底值执行；与 `number()` 一样接受 `boolean` 简写开启 `coerce`。

## 布尔 `bool`

- 布尔值原样返回。
- 数字：`0` / `-0` / `NaN` → `false`，其余数字（含 `Infinity`）→ `true`；`bigint`：`0n` → `false`，其余 → `true`。
- 字符串：先 `trim()` 再转小写；**先判假集合** `falseStrings`，再判真集合 `trueStrings`；两者都未命中的值按 `text !== ""` 判定——非空字符串为 `true`，空串与纯空白串按 `false`。
- 默认集合：
  - `DEFAULT_TRUE_STRINGS`：`"true"` / `"1"` / `"t"` / `"on"` / `"yes"` / `"y"`；
  - `DEFAULT_FALSE_STRINGS`：`"false"` / `"0"` / `"f"` / `"off"` / `"no"` / `"n"`。
- `trueStrings` / `falseStrings` 传入时**整体覆盖**对应默认集合（不是追加）；传空数组 `[]` 会把对应集合清空；非数组值（含字符串、`null`、revoked Proxy）回退默认集合；数组内元素不做类型校验，也不会预先归一化。自 `1.1.0` 起集合数组按显式索引复制快照（不依赖可被覆盖的 `includes` / 自定义 iterator），`length` 读取抛错回退默认集合，单个索引读取抛错跳过该条目。
- 自定义集合元素本身不做 `trim` / 小写归一化，输入已转小写，因此集合请提供小写字符串；集合同时命中时以 `falseStrings` 为准。
- 对象（含包装对象 `new Boolean` / `new String` / `new Number`）走 `valueOf()` 取原始值递归；`valueOf` 抛错、返回对象或返回自身时按 `true`；`valueOf` 返回 `null` / `undefined` 时也按 `true`。
- 函数 / `symbol` 等无法归一的非空值按 `true`。
- `null` / `undefined` 不匹配（视为缺失，走候选回退 / 默认值），不会落成 `false`。

## 枚举 `oneOf`

- 值是白名单（`allowed`）中的字符串或数字时命中，不做类型转换（`"1"` 与 `1` 不同）。
- `allowed` 必须是数组且元素只能是 `string` / `number`，否则构造时抛 `TypeError`。
- `defaultVal` 必须位于白名单内（使用 `includes` 比较，`NaN` 同理按 `SameValueZero` 命中），否则构造时抛 `TypeError`。
- 链式 `oneOf` 的 `defaultVal` 必填；声明式 `Mapper.oneOf` 的默认值同样必填且在构造阶段校验；`.default(v)` 也走白名单断言。自 `1.1.0` 起白名单按显式索引校验并快照（不再依赖 `includes` 属性查找），`length` / 索引读取抛错或含非法项统一抛 `TypeError`。

## 数组 `array` 与对象 `record`

- `array`：只接受 `Array.isArray(raw)`；类数组、字符串、普通对象不匹配；revoked Proxy / 抛错 getter 读取的数组值按非数组处理（`isArrayValue` 异常安全）。链式终结器只校验数组不解析元素；声明式 `Mapper.array(item)` 传 `item` 时逐项解析，错误路径带 `[i]`。自 `1.1.0` 起 `Mapper.array(item)` 按显式索引遍历 `0..length-1`，稀疏空洞按缺失处理、输出稠密数组，元素读取抛错记录 `type mismatch` issue 并继续聚合。
- `record`：只接受普通对象——原型为 `Object.prototype` 或 `null`；数组、`Date`、`Map`、`Set`、class 实例、函数、`null`、原始值、revoked Proxy 不匹配。链式只校验；声明式 `Mapper.record(fields)` 传字段表时递归解析。
- 不复制：链式 `array()` / `record()` 与声明式未传元素字段 / 字段表的 `array()` / `record()` 返回源引用；缺失兜底 `[]` / `{}` 为构造时同一引用。自 `1.1.0` 起文档补充：数组元素缺失（如 `Mapper.array(Mapper.record())` 的元素）也共享元素字段的同一默认引用，且跨多次解析共享；SSR 多请求复用 Schema 时请在修改前拷贝（`2.0.0` 再评估返回新引用）。
- 非法 `array(item)` 元素字段 / `record(fields)` 字段表在构造阶段抛 `TypeError`；`null` / `undefined` 等价于省略。

## 原样 `raw`

- 任意非 `null` / 非 `undefined` 值都命中，不做类型校验或复制；`null` / `undefined` 视为缺失回退下一候选 / 默认值。
- 默认值默认 `undefined`；显式传 `null` 时缺失原样返回 `null`（当前已知限制，要表达“无默认值”请省略参数）。
- 声明式 `raw` 没有默认值归一化器，`.default(v)` 原样接受；`.map(fn)` 仍会在定义时立即对默认值执行一次。

## 默认值归一化速查

| 字段 / 终结器 | 构造器 `defaultVal` / `.default(v)` 非法值 | 合法值 |
| --- | --- | --- |
| `string` | 非字符串 → `""` | 字符串原样保留（不 trim） |
| `integer` | 非有限数字 → `0`；随后按 `roundMode` 取整 | 有限数字取整后保留 |
| `float` | 非有限数字 → `0`；随后按 `precision` 舍入（若指定） | 有限数字舍入后保留 |
| `number` | 非有限数字 → `0` | 有限数字原样保留 |
| `bool` | 非布尔 → `false` | 布尔原样保留 |
| `array` | 非数组 → `[]` | 保留原数组引用 |
| `record` | 非普通对象 → `{}` | 保留原对象引用 |
| `oneOf` | 不在白名单 → 抛 `TypeError` | 保留白名单内值 |
| `raw` | 不做归一化（含 `null`） | 原样保留 |

## Vue 3 项目落地建议

- 后端数字不稳定时，在 API Schema 中显式写 `Mapper.integer(0, { coerce: true, roundMode: "round" })` 或 `Mapper.float(0, { coerce: true, precision: 2 })`，不要把原始字符串直接塞进组件。
- 金额 / 比例展示用 `precision` 统一小数位；需要四舍五入语义明确时显式指定 `roundMode`，避免依赖隐式转换。
- 布尔开关（是否 VIP、是否启用）用 `Mapper.bool(false, { trueStrings, falseStrings })` 明确词表；自定义词表保持小写并整体覆盖默认集合。
- 列表 / 对象字段需要隔离时在应用层 `structuredClone` / 深拷贝后再修改，不要直接改 `array()` / `record()` 返回的引用。
- 完整签名与版本标注见 [API.md](./API.md#类型转换规则)。