# @vueboot/helper — 通用工具函数

← [VueBoot](../../README.md) · [Helper 接口参考（API）](./API.md)

**Tree-shaking**：支持（ESM only + `sideEffects: false`，模块求值无副作用，按名导入即可移除未使用的导出）。

零依赖工具包，覆盖日常业务里反复重写的工具函数：

- **验证**：空值、数字、普通对象、邮箱、URL、手机号、身份证、统一社会信用代码
- **字符串**：ASCII 命名转换、截断、清理、去 HTML、敏感信息脱敏
- **数字**：区间限制、四舍五入 / 向下 / 向上取整、固定小数位
- **格式化**：金额千分位、大写人民币、字节数、K / W 展示
- **随机**：随机字符串、指定长度随机整数、区间随机整数 / 浮点数
- **对象**：深拷贝、深合并
- **函数**：防抖、节流
- **其它**：任意值转布尔、文件扩展名转 MIME

ESM only、`sideEffects: false`，按函数具名导入即可 tree-shake；不依赖 Vue，也不访问 `window` / `document` 等 DOM API，可在 Node / SSR / 浏览器使用（依赖运行时内置的 `URL` 与定时器）。

## 安装

```bash
pnpm add @vueboot/helper
```

没有 peer 依赖，Node 18+ / 任意现代打包器。

## 快速开始

```ts
import {
  isEmpty,
  isChinaMobile,
  camelCase,
  cutString,
  rangeClamp,
  debounce,
} from "@vueboot/helper";

isEmpty("  "); // false —— 空白字符串不算空
isChinaMobile("13812345678"); // true
camelCase("user_profile-name"); // "userProfileName"
cutString("VueBoot 是一个多包仓库", 8); // "VueBo..."
rangeClamp(120, 0, 100); // 100
const search = debounce((keyword: string) => fetch(`/api?q=${keyword}`), 300);
```

## 导出总览

| 分类   | 函数                                                                                                                                |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| 断言   | `assertString` / `assertNumber` / `assertRangeNumber` / `assertPrecision` / `assertArray` / `assertRecord` / `assertRecordArray`     |
| 验证   | `isEmpty` / `isNumeric` / `isHex` / `isPlainObject` / `isEmail` / `isHttpUrl` / `isChinaMobile` / `isChinaIdCard` / `isChinaUSCC` |
| 字符串 | `capitalize` / `camelCase` / `pascalCase` / `kebabCase` / `snakeCase` / `cutString` / `cleanString` / `stripHtml` / `maskSensitive` |
| 数字   | `rangeClamp` / `toRound` / `toFloor` / `toCeil` / `inRange` / `toFixed` / `toInteger` / `parseInteger`                               |
| 格式化 | `formatMoney` / `formatMoneyUpper` / `formatBytes` / `formatKW`                                                                     |
| 随机   | `randomString` / `randomInteger` / `randomInt` / `randomFloat`                                                                      |
| 对象   | `deepClone` / `deepMerge`                                                                                                           |
| 函数   | `debounce` / `throttle`                                                                                                             |
| 转换   | `toBool`                                                                                                                            |
| 文件   | `fileExtToMime`                                                                                                                     |
| 颜色   | `parseColor` / `isValidColor` / `colorToRgb` / `colorToHex` / `rgbToHex` / `rgbToOklch` / `oklchToRgb` / `adjustLightness` / `adjustSaturation` / `adjustRed` / `adjustGreen` / `adjustBlue` / `getLightness` / `invertColor` / `getContrastRatio` / `getDeltaE` |

完整签名、边界与错误形状见 [API.md](./API.md)。

## 常用任务

### 表单校验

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

### 参数断言

```ts
import { assertRecord, assertRecordArray } from "@vueboot/helper";

assertRecord(payload, { from: "createUser.payload" });
// 非普通对象：TypeError: [helper] createUser.payload: 必须是普通对象
assertRecordArray(list, { from: "createUser.list", allowEmpty: false });
// 空数组：RangeError；元素非普通对象：[helper] createUser.list[1]: 必须是普通对象
```

断言函数统一接收可选的 `{ from, message, allowEmpty }`：`from` 用于在错误消息中标出调用路径，
`message` 覆盖消息正文，`allowEmpty` 默认 `true`、传 `false` 时拒绝空字符串 / 空数组 / 空对象。
断言通过后 TypeScript 会收窄类型（如 `assertRecord(data)` 后 `data` 的字段可按对象访问）。
类型不符抛 `TypeError`，长度 / 范围不符抛 `RangeError`。完整选项与错误消息见 [API](./API.md#断言函数)。

### 字段命名转换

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

分词只认 ASCII 字母数字，中文等非 ASCII 字符会被当作分隔符丢弃。

### 展示文本清理与脱敏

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

`cutString` 的返回值长度不超过 `maxLength`；`stripHtml` 是纯正则实现，不解码 HTML 实体；`maskSensitive` 会按手机号 / 邮箱 / 身份证 / 固话 / 车牌 / 姓名依次识别。

### 数字处理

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

### 金额与字节展示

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

`formatMoney` 固定保留两位小数；`formatMoneyUpper` 支持到「仟亿」级，更大的金额返回空串；`formatBytes` 使用向上舍入、`formatKW` 使用向下舍入，两者的精度都必须是 `0..100` 的整数。

### 随机数与随机字符串

```ts
import {
  randomString,
  randomInteger,
  randomInt,
  randomFloat,
} from "@vueboot/helper";

randomString(); // 16 位，例如 "aB3dE9fG2hJ5kL7m"
randomString(8, "0123456789"); // 8 位数字
randomInteger(4); // 4 位整数，例如 5231（首位不为 0）
randomInt(1, 10); // 1~10 的整数
randomFloat(0, 1); // 0~1 的浮点数，例如 0.42
```

优先使用 `globalThis.crypto.getRandomValues`（拒绝采样，无取模偏差）；运行环境不支持时退回 `Math.random`，此时**不是密码学安全**的。`randomString` 首字符不会取数字（字符集全部是数字时除外）；`randomInteger` 的位数上限为 15（保证安全整数）；`randomInt` / `randomFloat` 都是闭区间，`min > max` 抛 `RangeError`。`randomFloat` 的精度必须是 `0..100` 的整数。

### 深拷贝与深合并

```ts
import { deepClone, deepMerge } from "@vueboot/helper";

const source = { nested: { count: 1 }, list: [1, 2] };
const copy = deepClone(source); // 无共享引用，支持循环引用、Date、RegExp、Map、Set

const merged = deepMerge({ nested: { a: 1 } }, { nested: { b: 2 } });
merged; // { nested: { a: 1, b: 2 } }
```

`deepMerge` 只在两侧都是普通对象时递归合并，数组整体覆盖；不修改入参，并跳过 `__proto__` 键防止原型污染。

### 交互与配置

```ts
import { debounce, throttle, toBool, fileExtToMime } from "@vueboot/helper";

const onInput = debounce((value: string) => save(value), 300);
const onScroll = throttle(() => updateLayout(), 100);

toBool("yes"); // true
toBool("0"); // false
toBool(" "); // true —— 未命中配置列表的非空字符串

fileExtToMime(".PNG"); // "image/png"
```

`debounce` / `throttle` 返回带内部状态的闭包，但模块求值本身没有副作用；`toBool` 可用第二、第三个参数自定义 true / false 字符串列表。

### 颜色解析与调整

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
- 亮度 / 饱和度在 OKLCH 中调整，超出 sRGB 色域时按 CSS Color 4 的 local MINDE 收缩色度。

完整签名与边界见 [API.md](./API.md#颜色函数050-新增)。

## FAQ

**非法入参（`null` / `Symbol` / 错误类型）会抛错吗？**
自 `0.5.0` 起，除文档化的断言 / 参数错误外，公开函数会兜底：字符串函数返回 `""`，`rangeClamp` 返回 `NaN`、`inRange` 返回 `false`，`debounce` / `throttle` 的 `fn` 非函数在创建期抛 `TypeError`。细分见 [API.md](./API.md#错误)。

**`isEmpty` 为什么把空白字符串 / `0` / `false` 当非空？**
它只回答「容器里有没有东西」，不做业务意义上的「有没有值」。空白字符串长度不为 0，`0` 和 `false` 是合法业务值。需要「空白也算空」时先 `value.trim()` 再判断。

**`toRound` 为什么把 `NaN` / `"abc"` 返回 `0`？**
本包把「无法参与计算的输入」统一视为 `0`，避免 `NaN` 在页面渲染和后续运算里扩散。需要区分「输入非法」与「结果为零」时，先用 `isNumeric` 判断，再调用取整函数。

**`toRound(1.005, 2)` 为什么得到 `1`？**
`1.005` 在 IEEE-754 双精度下的实际值略小于 `1.005`，乘 `100` 后小于 `100.5`，`Math.round` 自然不进位。金额等精度敏感场景建议用整数分单位。

**`deepMerge` 的数组为什么不是逐项合并？**
逐项合并会让「替换列表」变得无法表达。这里选择让数组作为完整的值被后者覆盖，普通对象才递归合并。需要追加列表请在业务层显式处理。

**为什么 `debounce` / `throttle` / 随机函数不算「纯函数」？**
`debounce` / `throttle` 返回的函数内部持有计时器状态；随机函数（`randomString` / `randomInteger` / `randomInt` / `randomFloat`）的同一输入会得到不同输出。但模块本身没有模块级可变状态，`import` 不会产生副作用，tree-shaking 不受影响。其余函数仍是同一输入同一输出的纯函数。

**随机函数可以生成密码或安全令牌吗？**
优先走 `crypto.getRandomValues` 时是安全随机源，可用于一般标识、验证码串等；但在不提供 Web Crypto 的环境会退回 `Math.random`，不具备密码学安全性。对安全强度有硬要求时请使用专门的密码学库，并在调用方确认随机源。

**tree-shaking 如何生效？**
`package.json` 声明 `"sideEffects": false`，源码全部具名导出且模块求值无副作用。按名字导入（如 `import { isEmpty } from "@vueboot/helper"`）即可只保留用到的函数；`import * as helper` 会削弱这一点。

**颜色工具支持 `hsl()` 或命名色吗？alpha 去哪了？**
不支持，只认 HEX 与 `rgb()` / `rgba()`；alpha 会被忽略，所有调整与格式化都输出 6 位 HEX。需要 alpha 或其它格式时，请在应用层先转换。

**`getLightness` 为什么 `#808080` 是 60 而不是 50？**
它返回 OKLab 的感知亮度（L × 100），不是 HSL 的 L，也不是 WCAG 相对亮度。`#808080` 的 OKLab L 约为 0.60；做对比度合规请用 `getContrastRatio`。

## 与业务层的边界

本包只做通用的判断、转换与组合，不提供本地化文案、表单框架集成、请求封装、日志或状态管理，也不导出 Vue 组件 / composable。

断言函数抛 `TypeError` / `RangeError`，取整与区间函数在参数写错时抛 `RangeError`；这些都是编程错误，不应当作面向用户的提示文案。

## 测试覆盖率

`pnpm test:coverage` 最近一次全量结果：

| 语句 | 分支 | 函数 | 行 |
| --- | --- | --- | --- |
| 98.34% | 97.06% | 100% | 99.45% |

在仓库根目录执行 `pnpm test:coverage` 可复现；低于 `vitest.config.ts` 的阈值时命令失败。

## 延伸阅读

- [Helper 接口参考（API.md）](./API.md)：全部签名、参数、返回值、边界、错误与版本约定。
- [VueBoot](../../README.md)：VueBoot 整体定位与五个子包的分工。
