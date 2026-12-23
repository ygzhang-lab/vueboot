<p align="center">
  <img src="https://raw.githubusercontent.com/ygzhang-lab/vueboot/main/assets/logo.svg" width="88" height="88" alt="VueBoot" />
</p>

# @vueboot/helper — 通用工具函数

<p align="center">
  <a href="https://www.npmjs.com/package/@vueboot/helper"><img src="https://img.shields.io/npm/v/@vueboot/helper" alt="npm" /></a>
  <a href="https://github.com/ygzhang-lab/vueboot/actions/workflows/ci.yml"><img src="https://github.com/ygzhang-lab/vueboot/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/ygzhang-lab/vueboot/blob/main/LICENSE"><img src="https://img.shields.io/github/license/ygzhang-lab/vueboot" alt="License" /></a>
  <img src="https://img.shields.io/badge/module-ESM%20only-f9a03c" alt="ESM only" />
  <img src="https://img.shields.io/badge/tree--shaking-yes-42b883" alt="Tree-shaking" />
  <img src="https://img.shields.io/badge/dependencies-0-brightgreen" alt="Zero dependencies" />
  <img src="https://img.shields.io/badge/SSR%20%2F%20Node-ready-339933" alt="SSR / Node ready" />
</p>

← [VueBoot](../../README.md) · [Helper 接口参考（API）](./docs/API.md) · [设计说明](./docs/design.md) · [断言与验证](./docs/validation.md) · [字符串处理](./docs/string.md) · [数字与格式化](./docs/number-format.md) · [随机工具](./docs/random.md) · [对象、函数、转换与文件](./docs/object-function.md) · [颜色工具](./docs/color.md)

**Tree-shaking**：支持（ESM only + `sideEffects: false`，模块求值无副作用，按名导入即可移除未使用的导出）。

## 1 介绍

### 1.1 简介

`@vueboot/helper` 是 VueBoot 的零依赖通用工具包，把日常业务里反复重写的判断、转换、格式化、随机与组合逻辑收敛成一组具名导出的纯函数。它面向 Vue 3 项目，不依赖 Vue、不访问 DOM，可在 Node / SSR / 浏览器使用（仅依赖运行时内置的 `URL`、定时器与调用时读取的 `globalThis.crypto`）。

覆盖范围：

- **断言**：参数类型、范围、精度与普通对象数组断言，带调用路径定位与 TypeScript 类型收窄；另有 9 个 `assertTo*` 返回包装函数、`assertInteger` / `assertToInteger` 整数断言与 `assertScope` / `assertToScope` 成员范围断言（自 `1.0.0` 新增）；
- **验证**：空值、数字、十六进制、普通对象、邮箱、URL、手机号、身份证、统一社会信用代码；
- **字符串**：ASCII 命名转换、按码点截断、清理空白 / 换行、去 HTML、敏感信息脱敏；
- **数字**：区间限制、按精度四舍五入 / 向下 / 向上取整、固定小数位、整数转换与十进制 / 十六进制解析；
- **格式化**：金额千分位、大写人民币、字节数、K / W 展示；
- **随机**：随机字符串、指定长度随机整数、区间随机整数 / 浮点数；
- **对象**：普通对象判定、深拷贝、深合并（防原型污染）；
- **函数**：防抖、节流；
- **转换与文件**：任意值转布尔、文件扩展名转 MIME；
- **颜色**：HEX / `rgb()` 解析、OKLCH 转换与调整、WCAG 对比度与 CIEDE2000 色差（自 `0.5.0` 新增）。

当前版本为 `1.1.1`（随 `fixed` 组同步版本，本包无功能变更，无破坏性变更，详见 [CHANGELOG.md](./docs/CHANGELOG.md)）；`1.1.0` 为面向极端输入与边界条件的预防性兜底加固；`1.0.0` 已完成断言能力扩充（`assertInteger` / `assertScope` / 9 个 `assertTo*` 包装与 `coerce`）、数值断言收紧与随机函数改名（`randomInt` → `randomIntegerWith`、`randomFloat` → `randomFloatWith`），并统一运行时错误 / 告警文案为英文；新增的形状异常兜底统一标注为 `1.0.0`，详见 [API.md](./docs/API.md) 与 [CHANGELOG.md](./docs/CHANGELOG.md)。

### 1.2 特性

- **零依赖、纯函数**：除 `debounce` / `throttle`（闭包内计时器状态）与随机函数（随机性）外，其余函数同一输入永远同一输出；模块求值无副作用，可按函数 tree-shake。
- **统一兜底**：非法入参不会透出原生 `TypeError`——字符串函数返回 `""`，取整 / 格式函数返回 `0` / 兜底字符串，格式验证函数返回 `false`，颜色工具走 `fallback`；断言与边界错误抛带 `[helper]` 前缀的 `TypeError` / `RangeError`。
- **可预期错误**：错误消息格式统一为 `[helper] <from>: <正文>`，`from` 定位调用路径，`message` 覆盖正文；不定义业务错误类型、不做本地化。
- **类型收窄**：六种断言（`assertString` / `assertNumber` / `assertInteger` / `assertArray` / `assertRecord` / `assertRecordArray`）与 `assertScope`（收窄为 `number | string`）声明为 `asserts val is T`，通过后 TypeScript 自动收窄；`assertToString` / `assertToNumber` / `assertToInteger` / `assertToScope` / `assertToRangeNumber` / `assertToPrecision` / `assertToArray` / `assertToRecord` / `assertToRecordArray` 在断言通过后直接返回目标类型值（自 `1.0.0` 新增）；`assertScope` / `assertToScope` 断言 `val` 属于 `scope` 允许值数组（`1.0.0` 新增）。
- **有限数值与严格数字解析**：数值断言只接受有限数字（拒绝 `NaN` / `±Infinity`）；`coerce: true` 时可按严格 JSON 数字文法接受字符串数值（默认 `false` 严格模式），详见 [断言与验证专题](./docs/validation.md)。
- **数值精度可控**：安全整数快速路径、溢出按方向钳制、`-0` 归一、精度统一 `0..100` 的整数校验；展示格式化不被安全整数钳制。
- **SSR / DOM 安全**：不访问 `window` / `document` / `navigator` / `localStorage`；Node 18+、任意现代打包器、ESM only。
- **颜色工具完整**：HEX（3/4/6/8 位）与 `rgb()` / `rgba()` 解析、OKLCH 转换、亮度 / 饱和度 / 通道调整、CSS Color 4 local MINDE 色域映射、WCAG 对比度与 CIEDE2000 色差。

### 1.3 应用场景

- **Vue 3 表单与接口层**：输入校验提示、接口入参断言、字段名 camelCase / snake_case 转换；
- **列表与详情展示**：文本截断、HTML 清理、手机号 / 邮箱 / 证件脱敏、金额与字节格式化；
- **数值与配置处理**：区间限制、精度舍入、数字字符串解析、深合并默认配置、防抖搜索 / 节流滚动；
- **验证码 / 随机数据**：随机字符串、随机整数、随机浮点数；
- **主题与配色**：颜色解析、亮度 / 饱和度调整、对比度合规检查、色差评估；
- **Node / SSR 工具层**：零依赖、无 DOM、无求值副作用的纯函数可直接复用。

### 1.4 详细设计、约束与依赖

设计取舍、约束、依赖边界与适用 / 不适用场景见 [docs/design.md](./docs/design.md)。

| 专题文档 | 内容 |
| --- | --- |
| [设计说明](./docs/design.md) | 核心设计、约束、依赖、适用于 / 不适用场景、职责边界 |
| [断言与验证](./docs/validation.md) | 断言选项与错误形状、空值口径、格式校验规则 |
| [字符串处理](./docs/string.md) | ASCII 分词命名转换、截断、清理、去 HTML、脱敏 |
| [数字与格式化](./docs/number-format.md) | 区间、精度舍入、整数解析、金额 / 大写人民币 / 字节 / K·W |
| [随机工具](./docs/random.md) | 随机字符串 / 随机数、拒绝采样、Web Crypto 回退与安全边界 |
| [对象、函数、转换与文件](./docs/object-function.md) | 普通对象判定、深拷贝 / 深合并、防抖节流、`toBool`、MIME 映射 |
| [颜色工具](./docs/color.md) | HEX / rgb 解析、OKLCH 转换与调整、色域映射、对比度与色差 |
| [接口参考（API.md）](./docs/API.md) | 全部签名、参数、返回值、错误形状、边界条件与版本标注 |

## 2 安装

```bash
pnpm add @vueboot/helper
```

- 没有 peer 依赖，Node 18+ / 任意现代打包器；
- ESM only、`sideEffects: false`，按函数具名导入即可 tree-shake；
- 不依赖 Vue，也不访问 `window` / `document` 等 DOM API，可在 Node / SSR / 浏览器使用；
- 只有一个入口 `@vueboot/helper`，不提供子路径入口，也不提供聚合包。

## 3 使用（Vue 3 项目）

下面按一个 Vue 3 业务项目接入工具的典型工作流程展开，按 helper 的功能文件拆分为多个章节：

```text
断言与验证（入参 / 表单）
  → 字符串处理与脱敏（展示）
  → 数字与格式化（金额 / 统计）
  → 随机工具（验证码 / 标识）
  → 对象 / 函数 / 转换 / 文件（配置与交互）
  → 颜色工具（主题与对比度）
  → 落地推荐、安全实践与边界提醒
```

每章都给出可落地示例，并说明落地推荐与适配边界；更细的规则与边界见对应 `docs/*.md` 专题与 [API.md](./docs/API.md)。

### 3.1 断言与验证（`assert.ts` / `validation.ts`）

#### 3.1.1 快速入门与表单校验

```ts
import {
  isEmpty,
  isEmail,
  isChinaMobile,
  isChinaIdCard,
  isChinaUSCC,
} from "@vueboot/helper";

// 空值只回答「容器里有没有东西」，空白字符串不算空
isEmpty(""); // true
isEmpty(" "); // false

isEmail("dev@example.com"); // true
isChinaMobile("13812345678"); // true
isChinaIdCard("11010519491231002X"); // true —— 校验码与出生日期都正确
isChinaUSCC("91350100M000100Y43"); // true
```

这些校验都只做格式与校验码判断，不代表号码真实归属或企业真实存在。`isEmail` 是轻量规则，**不支持 `user+tag@example.com` 这类 `+` 标签**。

#### 3.1.2 参数断言

```ts
import { assertRecord, assertRecordArray } from "@vueboot/helper";

assertRecord(payload, { from: "createUser.payload" });
// 非普通对象：TypeError: [helper] createUser.payload: must be a plain object
assertRecordArray(list, { from: "createUser.list", allowEmpty: false });
// 空数组：RangeError；元素非普通对象：[helper] createUser.list[1]: must be a plain object
```

断言函数统一接收可选的 `{ from, message }`：`from` 用于在错误消息中标出调用路径，`message` 覆盖消息正文；`assertString` / `assertArray` / `assertRecord` / `assertRecordArray` 额外支持 `allowEmpty`（默认 `true`、传 `false` 时拒绝空字符串 / 空数组 / 空对象）；数值断言额外支持 `NumberAssertOptions.coerce`（默认 `false`）。断言通过后 TypeScript 会收窄类型（如 `assertRecord(data)` 后 `data` 的字段可按对象访问）。
类型不符抛 `TypeError`，长度 / 范围不符抛 `RangeError`。`allowEmpty` 仅布尔 `false` 表示拒绝空值，非布尔值按 `true` 处理；`options` 为已撤销 Proxy 或读取字段抛错时按未传处理，不会抛原生错误。完整选项与错误消息见 [API](./docs/API.md#断言函数)。

数值断言自 `1.0.0` 起收紧为有限数字 / 有限整数：`assertNumber` / `assertToNumber` 拒绝 `NaN` / `±Infinity`（`RangeError`）；`assertInteger` / `assertToInteger` 还要求 `Number.isInteger` 为 `true`（`1.5` 抛 `RangeError`，非数字抛 `TypeError`；只要求整数，不要求安全整数范围）；`assertRangeNumber` / `assertToRangeNumber` 的区间边界也必须是有限数字（`rangeClamp` / `inRange` 复用该区间校验）。默认严格模式（`coerce: false`）下字符串数值抛 `TypeError`；传 `coerce: true` 可接受严格 JSON 数字字面量（如 `"18"`、`"3.14"`、`"-1e3"`，接受 `"1e3"`；拒绝 `0x10` / `0b101` / `Infinity` / `NaN` / `1_000` / `+1` / `.5` / `5.` / 空串与前后空白），转换结果仍须有限（`"1e999"` 抛 `RangeError`）；整数断言按转换后数值判断（`"42"` / `"3.0"` 通过，`"3.5"` 抛 `RangeError`）。

`assertScope` / `assertToScope` 校验 `val` 是否属于允许值数组 `scope`（元素为有限数字或字符串）：默认严格模式按原始类型与值匹配（`1` 只匹配数字 `1`，`"1"` 只匹配字符串 `"1"`）；`coerce: true` 时把 `val` 与 `scope` 中符合严格 JSON 数字文法的有限字符串归一化为数字再比较（`"18"` 可匹配 `18` / `"18"`），非 JSON 字符串保持字符串比较；不在 `scope` 中抛 `RangeError`（`value must be in scope`）。`assertToScope` 严格模式返回原值，`coerce: true` 时返回归一化后的值。

如果需要「校验并直接拿到值」，使用 `assertTo*` 包装函数（`assertToString` / `assertToNumber` / `assertToInteger` / `assertToScope` / `assertToRangeNumber` / `assertToPrecision` / `assertToArray` / `assertToRecord` / `assertToRecordArray`，自 `1.0.0` 新增）：

```ts
import {
  assertToString,
  assertToNumber,
  assertToInteger,
  assertToScope,
  assertToRangeNumber,
  assertToRecord,
  assertToRecordArray,
} from "@vueboot/helper";

const name = assertToString(payload.name, { from: "user.name" });
const age = assertToNumber(payload.age, { from: "user.age", coerce: true });
const count = assertToInteger(payload.count, { from: "user.count", coerce: true });
const kind = assertToScope(payload.kind, ["a", "b"], { from: "query.kind" });
const pageSize = assertToScope(payload.size, [10, 20, 50], { from: "query.size", coerce: true });
const page = assertToRangeNumber(query.page, 1, 100, { from: "query.page", coerce: true });
const user = assertToRecord<{ id: number }>(payload.data);
const rows = assertToRecordArray<{ id: number }>(payload.rows, { from: "rows" });

assertToRangeNumber(101, 1, 100); // RangeError: [helper] value must be between min and max
assertToNumber("0x10", { coerce: true }); // TypeError: [helper] must be a number
assertToInteger(1.5); // RangeError: [helper] must be an integer
assertToScope("c", ["a", "b"]); // RangeError: [helper] value must be in scope
```

失败时错误类型 / 消息与对应断言完全一致；非数值包装返回原值或原引用，数值包装在严格模式下返回原有限数字、在 `coerce: true` 且传入 JSON 数字字符串时返回转换后的 `number`。`assertToRangeNumber(value, min, max)` 会先校验区间合法与 `value` 为有限数字，再校验 `min <= value <= max`。

#### 3.1.3 其他验证函数边界

```ts
import { isNumeric, isHex, isHttpUrl, isPlainObject } from "@vueboot/helper";

isNumeric(" 3.14 "); // true
isNumeric("0x10"); // false —— 只认十进制
isHex("0x1A"); // true
isNumeric("0x1A"); // false —— 十六进制用 isHex / parseInteger
isHttpUrl("https://example.com/path?x=1"); // true
isHttpUrl("/relative"); // false
isPlainObject(Object.create(null)); // true
isPlainObject((function () { return arguments; })()); // false
```

### 3.2 字符串处理（`string.ts`）

#### 3.2.1 字段命名转换

```ts
import {
  camelCase,
  pascalCase,
  kebabCase,
  snakeCase,
  capitalize,
} from "@vueboot/helper";

camelCase("user_profile-name"); // "userProfileName"
pascalCase("user_profile-name"); // "UserProfileName"
kebabCase("XMLParser"); // "xml-parser"
snakeCase("XMLParser"); // "xml_parser"
capitalize("user"); // "User"
```

分词只认 ASCII 字母数字，中文等非 ASCII 字符会被当作分隔符丢弃。非字符串输入统一返回 `""`。

#### 3.2.2 展示文本清理与脱敏

```ts
import {
  cutString,
  cleanString,
  stripHtml,
  maskSensitive,
} from "@vueboot/helper";

cutString("hello world", 8); // "hello..."
cleanString("  a\nb  "); // "ab"
stripHtml("<p>Hello <b>world</b></p>"); // "Hello world"

maskSensitive("13812345678"); // "138****5678"
maskSensitive("user@example.com"); // "use***@example.com"
maskSensitive("张三"); // "张*"
```

`cutString` 的返回值长度不超过 `maxLength`（按 Unicode 码点计长，不会切出半个 emoji）；`stripHtml` 自 `1.1.0` 起为线性状态机扫描（同名语义、不依赖正则回溯），不解码 HTML 实体，也不是 XSS 清洗器；`maskSensitive` 会按手机号 / 邮箱 / 身份证 / 固话 / 车牌 / 姓名依次识别；除邮箱外按长度推导星号数、结果长度不变，邮箱固定用 `***` 替代局部（长度可能变化），均不泄露原号码。详见 [字符串处理专题](./docs/string.md)。

### 3.3 数字与格式化（`number.ts` / `format.ts`）

#### 3.3.1 数字处理

```ts
import {
  rangeClamp,
  inRange,
  toRound,
  toFloor,
  toCeil,
  toFixed,
  toInteger,
  parseInteger,
} from "@vueboot/helper";

rangeClamp(120, 0, 100); // 100
inRange(3, 1, 3); // true —— 闭区间
toRound(1.2345, 2); // 1.23
toFloor("1.239", 2); // 1.23
toCeil(1.231, 2); // 1.24
toFixed(1.2, 2); // "1.20"
toInteger(1.9); // 1 —— 默认向零截断
toInteger(1.5, "round"); // 2
parseInteger("0x1A", 16); // 26 —— 解析十六进制整数
parseInteger("1.9"); // 0 —— 只解析整数形式
```

`rangeClamp` / `inRange` 的 `min > max` 会抛 `RangeError`；`toRound` / `toFloor` / `toCeil` 接受数字或数字字符串，非法值统一返回 `0`，结果超出安全整数时按方向返回最大 / 最小值；精度必须是 `0..100` 的整数。`toInteger` 接受数字或数字字符串，非数字 / `NaN` / `±Infinity` 返回 `0`，超出安全整数时按方向返回最大 / 最小值，不抛错。

#### 3.3.2 金额与字节展示

```ts
import {
  formatMoney,
  formatMoneyUpper,
  formatBytes,
  formatKW,
} from "@vueboot/helper";

formatMoney(1234567.89); // "￥1,234,567.89元"
formatMoney(-1234.5, "", ""); // "-1,234.50"
formatMoneyUpper(1234.56); // "壹仟贰佰叁拾肆元伍角陆分"
formatBytes(10241234); // "9.77 MB"
formatKW(1032550); // "103.2W"
```

`formatMoney` 固定保留两位小数；`formatMoneyUpper` 支持到「仟亿」级，更大的金额返回空串；`formatBytes` 使用向上舍入、`formatKW` 使用向下舍入，两者的精度都必须是 `0..100` 的整数。详见 [数字与格式化专题](./docs/number-format.md)。

### 3.4 随机工具（`random.ts`）

```ts
import {
  randomString,
  randomInteger,
  randomIntegerWith,
  randomFloatWith,
} from "@vueboot/helper";

randomString(); // 16 位，例如 "aB3dE9fG2hJ5kL7m"
randomString(8, "0123456789"); // 8 位数字
randomInteger(4); // 4 位整数，例如 5231（首位不为 0）
randomIntegerWith(1, 10); // 1~10 的整数
randomFloatWith(0, 1); // 0~1 的浮点数，例如 0.42
```

优先使用 `globalThis.crypto.getRandomValues`（拒绝采样，无取模偏差）；运行环境不支持时退回 `Math.random`，此时**不是密码学安全**的。`randomString` 首字符不会取数字（字符集全部是数字时除外）；`randomInteger` 的位数上限为 15（保证安全整数）；`randomIntegerWith` / `randomFloatWith` 都是闭区间，`min > max` 抛 `RangeError`。`randomFloatWith` 的精度必须是 `0..100` 的整数。详见 [随机工具专题](./docs/random.md)。

> `1.0.0` 起 `randomInt` / `randomFloat` 已改名为 `randomIntegerWith` / `randomFloatWith`，不保留旧名称导出，错误消息前缀同步更新。

### 3.5 对象、函数、转换与文件（`object.ts` / `function.ts` / `convert.ts` / `file.ts`）

#### 3.5.1 深拷贝与深合并

```ts
import { deepClone, deepMerge } from "@vueboot/helper";

const source = { nested: { count: 1 }, list: [1, 2] };
const copy = deepClone(source); // 无共享引用，支持循环引用、Date、RegExp、Map、Set

const merged = deepMerge({ nested: { a: 1 } }, { nested: { b: 2 } });
merged; // { nested: { a: 1, b: 2 } }
```

`deepMerge` 只在两侧都是普通对象时递归合并，数组整体覆盖；不修改入参，并跳过 `__proto__` 键防止原型污染。`deepClone` 自 `1.1.0` 起改为显式任务栈迭代实现，数千层嵌套不再因调用栈溢出静默返回原对象；支持循环引用、跨 realm 内置对象、TypedArray / ArrayBuffer / DataView 与稀疏数组，属性统一复制为可写、可枚举、可配置的数据属性（`1.0.0` 修复自有 `__proto__` 键改写原型链的问题）。详见 [对象、函数、转换与文件专题](./docs/object-function.md)。

#### 3.5.2 交互与配置

```ts
import { debounce, throttle, toBool, fileExtToMime } from "@vueboot/helper";

const onInput = debounce((value: string) => save(value), 300);
const onScroll = throttle(() => updateLayout(), 100);

toBool("yes"); // true
toBool("0"); // false
toBool(" "); // true —— 未命中配置列表（含仅空白字符串）

fileExtToMime(".PNG"); // "image/png"
```

`debounce` / `throttle` 返回带内部状态的闭包，但模块求值本身没有副作用；`toBool` 可用第二、第三个参数自定义 true / false 字符串列表（`falseStrings` 优先，列表忽略大小写与首尾空白）；`fileExtToMime` 只查映射表自有键，不命中原型属性。

### 3.6 颜色工具（`color.ts`，自 `0.5.0` 新增）

自 `0.5.0` 起新增一组零依赖颜色工具，跨包独立可用：

```ts
import {
  colorToHex,
  adjustLightness,
  getContrastRatio,
  getDeltaE,
} from "@vueboot/helper";

colorToHex("rgb(255, 0, 0)"); // "#ff0000"
adjustLightness("#ff0000", 50); // "#ffa191"
getContrastRatio("#777777", "#ffffff"); // ≈ 4.478
getDeltaE("#ff0000", "#ff0101"); // ≈ 0.083
```

- 支持 HEX（3/4/6/8 位）与 `rgb()` / `rgba()`，不支持命名色与 `hsl()`；
- alpha 一律忽略，输出 6 位小写 HEX；
- 所有函数对非法入参静默兜底，不抛错：可传 `fallback`，例如 `adjustLightness("oops", 20, "#123456")`；
- 亮度 / 饱和度在 OKLCH 中调整，超出 sRGB 色域时按 CSS Color 4 的 local MINDE 收缩色度；
- 注意量纲：`colorToRgb` 返回 0-255 RGB，`parseColor` / `rgbToHex` / `rgbToOklch` 按 0-1 工作；`oklchToRgb` 合法输入返回 0-1、非法输入 fallback 返回 0-255（已知源码边界，见 [API 入参兜底与当前边界](./docs/API.md#入参兜底与当前边界)）。

完整签名与边界见 [API.md](./docs/API.md#颜色函数050-新增) 与 [颜色工具专题](./docs/color.md)。

### 3.7 落地推荐、安全实践与边界提醒

- **只在边界调用**：断言用于入口参数形态校验，验证函数用于用户输入提示；两者都不替代服务端校验与 TypeScript 类型定义。
- **错误消息可用于日志，不直接给用户**：断言与区间 / 精度错误是编程错误（`TypeError` / `RangeError`），面向用户的提示文案由业务层决定。
- **脱敏与安全**：`maskSensitive` 用于展示脱敏；`stripHtml` 不是 XSS 清洗器（未闭合标签 / 实体可能保留，**不要把结果交给 `v-html` / `innerHTML`**，富文本请用 DOMPurify 等可信 sanitizer）；随机函数在无 Web Crypto 环境退回 `Math.random`（静默回退、非密码学安全，`randomInteger(6)` 仅约 19.8 bit 熵），不得用于 OTP / 令牌 / 密码；`randomString` 无内置长度上限，外部可控 length 必须先校验上限；`isPlainObject` 是结构启发式，不是安全信任边界。
- **精度**：金额等精度敏感计算用整数分单位或十进制库；展示格式化不参与后续计算；`toRound(1.005, 2) === 1` 属于 IEEE-754 既定行为。
- **原型安全**：`deepMerge` 跳过 `__proto__`；`deepClone` 以 `defineProperty` 复制属性，不触发原型 setter；`fileExtToMime` 只查自有键。`isPlainObject` 依赖原型 `constructor` 源码启发式（伪造 `constructor = Object` 可绕过），只能作为结构判断，不能当作安全信任边界。
- **SSR 与 tree-shaking**：模块求值无副作用、不访问 DOM；按名称导入（如 `import { isEmpty } from "@vueboot/helper"`），不要 `import * as helper`。
- **与业务层的边界**：本包只做通用的判断、转换与组合，不提供本地化文案、表单框架集成、请求封装、日志或状态管理，也不导出 Vue 组件 / composable。

## 4 QA 常见问题

**非法入参（`null` / `Symbol` / 错误类型）会抛错吗？**
自 `0.5.0` 起，除文档化的断言 / 参数错误外，公开函数会兜底：字符串函数返回 `""`，`rangeClamp` 返回 `NaN`、`inRange` 返回 `false`，`debounce` / `throttle` 的 `fn` 非函数在创建期抛 `TypeError`。细分见 [API.md](./docs/API.md#错误)。

**已撤销 Proxy 或抛错 getter 传入会怎样？**
不会透出原生 `TypeError`：断言函数的 `options` 读取失败按未传处理；已撤销 Proxy 作为断言值按类型不符抛文档化 `TypeError`；`deepClone` / `deepMerge` 忽略或按引用返回；颜色工具按非法入参走 `fallback`；`toBool` 的已撤销 Proxy 列表回退默认列表、抛错数组代理按未命中处理、对象值返回 `true`。这些 `1.0.0` 行为已用测试固化，详见 [API.md](./docs/API.md#入参兜底与当前边界)。

**`isEmpty` 为什么把空白字符串 / `0` / `false` 当非空？**
它只回答「容器里有没有东西」，不做业务意义上的「有没有值」。空白字符串长度不为 0，`0` 和 `false` 是合法业务值。需要「空白也算空」时先 `value.trim()` 再判断。

**`toRound` 为什么把 `NaN` / `"abc"` 返回 `0`？**
本包把「无法参与计算的输入」统一视为 `0`，避免 `NaN` 在页面渲染和后续运算里扩散。需要区分「输入非法」与「结果为零」时，先用 `isNumeric` 判断，再调用取整函数。

**`toRound(1.005, 2)` 为什么得到 `1`？**
`1.005` 在 IEEE-754 双精度下的实际值略小于 `1.005`，乘 `100` 后小于 `100.5`，`Math.round` 自然不进位。金额等精度敏感场景建议用整数分单位。

**`deepMerge` 的数组为什么不是逐项合并？**
逐项合并会让「替换列表」变得无法表达。这里选择让数组作为完整的值被后者覆盖，普通对象才递归合并。需要追加列表请在业务层显式处理。

**为什么 `debounce` / `throttle` / 随机函数不算「纯函数」？**
`debounce` / `throttle` 返回的函数内部持有计时器状态；随机函数（`randomString` / `randomInteger` / `randomIntegerWith` / `randomFloatWith`）的同一输入会得到不同输出。但模块本身没有模块级可变状态，`import` 不会产生副作用，tree-shaking 不受影响。其余函数仍是同一输入同一输出的纯函数。

**随机函数可以生成密码或安全令牌吗？**
不可以。优先走 `crypto.getRandomValues` 时可用于一般随机，但在不提供 Web Crypto（或读取 `crypto` 抛错）的环境会静默退回 `Math.random`，不具备密码学安全性；即使使用 Web Crypto，`randomInteger(6)` 也只有约 19.8 bit 熵。密码、OTP、会话令牌、支付签名等必须使用专门的密码学库或服务端生成。另外 `randomString` 没有内置长度上限，长度来自请求参数时请先校验业务上限（如 `1..128`）。

**tree-shaking 如何生效？**
`package.json` 声明 `"sideEffects": false`，源码全部具名导出且模块求值无副作用。按名字导入（如 `import { isEmpty } from "@vueboot/helper"`）即可只保留用到的函数；`import * as helper` 会削弱这一点。

**颜色工具支持 `hsl()` 或命名色吗？alpha 去哪了？**
不支持，只认 HEX 与 `rgb()` / `rgba()`；alpha 会被忽略，所有调整与格式化都输出 6 位 HEX。需要 alpha 或其它格式时，请在应用层先转换。

**`getLightness` 为什么 `#808080` 是 60 而不是 50？**
它返回 OKLab 的感知亮度（L × 100），不是 HSL 的 L，也不是 WCAG 相对亮度。`#808080` 的 OKLab L 约为 0.60；做对比度合规请用 `getContrastRatio`。

**`deepMerge` 遇到抛错 getter 会回滚吗？**
不会。当前边界：source 枚举过程中单个 getter 抛错时，已处理的前序键保留在结果里，抛错键及后续键被跳过（已在 API「入参兜底与当前边界」与测试中固化，`1.0.0` 不改变该行为）。

## 5 接口和 API 文档

- [Helper 接口参考（API.md）](./docs/API.md)：全部签名、参数、返回值、错误形状、边界条件、入参兜底与版本约定。
- 专题文档：[设计说明](./docs/design.md) · [断言与验证](./docs/validation.md) · [字符串处理](./docs/string.md) · [数字与格式化](./docs/number-format.md) · [随机工具](./docs/random.md) · [对象、函数、转换与文件](./docs/object-function.md) · [颜色工具](./docs/color.md)。
- 导出速查：

| 分类   | 函数                                                                                                                                |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| 断言   | `assertString` / `assertNumber` / `assertInteger` / `assertScope` / `assertRangeNumber` / `assertPrecision` / `assertArray` / `assertRecord` / `assertRecordArray`；返回包装 `assertToString` / `assertToNumber` / `assertToInteger` / `assertToScope` / `assertToRangeNumber` / `assertToPrecision` / `assertToArray` / `assertToRecord` / `assertToRecordArray` |
| 验证   | `isEmpty` / `isNumeric` / `isHex` / `isPlainObject` / `isEmail` / `isHttpUrl` / `isChinaMobile` / `isChinaIdCard` / `isChinaUSCC` |
| 字符串 | `capitalize` / `camelCase` / `pascalCase` / `kebabCase` / `snakeCase` / `cutString` / `cleanString` / `stripHtml` / `maskSensitive` |
| 数字   | `rangeClamp` / `toRound` / `toFloor` / `toCeil` / `inRange` / `toFixed` / `toInteger` / `parseInteger`                               |
| 格式化 | `formatMoney` / `formatMoneyUpper` / `formatBytes` / `formatKW`                                                                     |
| 随机   | `randomString` / `randomInteger` / `randomIntegerWith` / `randomFloatWith`                                                                      |
| 对象   | `deepClone` / `deepMerge`                                                                                                           |
| 函数   | `debounce` / `throttle`                                                                                                             |
| 转换   | `toBool`                                                                                                                            |
| 文件   | `fileExtToMime`                                                                                                                     |
| 颜色   | `parseColor` / `isValidColor` / `colorToRgb` / `colorToHex` / `rgbToHex` / `rgbToOklch` / `oklchToRgb` / `adjustLightness` / `adjustSaturation` / `adjustRed` / `adjustGreen` / `adjustBlue` / `getLightness` / `invertColor` / `getContrastRatio` / `getDeltaE` |

## 测试覆盖率

`pnpm test:coverage` 最近一次全量结果：

| 语句 | 分支 | 函数 | 行 |
| --- | --- | --- | --- |
| 99.44% | 99.32% | 100% | 100% |

本包共 11 个测试文件 / 324 条用例。在仓库根目录执行 `pnpm test:coverage` 可复现；低于 `vitest.config.ts` 的阈值时命令失败。未覆盖的 5 个分支均为内部防御性兜底（不可达的输入校验分支），已在 [AGENTS.md](./AGENTS.md) 说明。

## 延伸阅读

- [Helper 接口参考（API.md）](./docs/API.md)：全部签名、参数、返回值、边界、错误与版本约定。
- [VueBoot](../../README.md)：VueBoot 整体定位与五个子包的分工。