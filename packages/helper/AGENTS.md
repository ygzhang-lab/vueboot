# AGENTS.md — @vueboot/helper

零依赖工具包：验证 / 字符串 / 数字 / 格式化 / 随机 / 对象 / 函数 / 转换 / 文件 / 颜色。先读 [`README.md`](README.md)；本文件列不变量与扩展规则。

## 文件职责

- `assert.ts`：参数断言 —— `assertString` / `assertNumber` / `assertRangeNumber` / `assertPrecision` / `assertArray` / `assertRecord` / `assertRecordArray`；统一使用 `AssertOptions`（`from` / `message`），字符串 / 数组 / 对象断言使用 `AllowEmptyOptions`（额外 `allowEmpty`）。
- `validation.ts`：结构与格式判断 —— `isEmpty` / `isNumeric` / `isHex` / `isEmail` / `isHttpUrl` / `isChinaMobile` / `isChinaIdCard` / `isChinaUSCC`。只返回布尔值，不做转换。
- `string.ts`：ASCII 分词、命名转换、截断、清理与脱敏 —— `capitalize` / `camelCase` / `pascalCase` / `kebabCase` / `snakeCase` / `cutString` / `cleanString` / `stripHtml` / `maskSensitive`；`splitWords` 为内部函数。
- `number.ts`：范围限制、精度舍入、区间判断与安全整数转换 —— `rangeClamp` / `toRound` / `toFloor` / `toCeil` / `inRange` / `toFixed` / `toInteger` / `parseInteger`。
- `format.ts`：金额、大写人民币、字节数与 K / W 展示 —— `formatMoney` / `formatMoneyUpper` / `formatBytes` / `formatKW`；`groupThousands` 为内部函数。
- `random.ts`：随机字符串与随机数 —— `randomString` / `randomInteger` / `randomInt` / `randomFloat`；`createRandomSource` 为内部函数（统一封装 Web Crypto、拒绝采样与 `Math.random` 回退）。
- `object.ts`：`isPlainObject` / `deepClone` / `deepMerge`；`cloneValue` / `isMergeableObject` / `mergeInto` 为内部函数。
- `function.ts`：`debounce` / `throttle`；`normalizeDelay` 为内部函数。
- `convert.ts`：`toBool`。
- `file.ts`：`fileExtToMime` 与内部 MIME 映射表。
- `color.ts`：颜色解析、OKLCH 转换、亮度 / 饱和度 / 通道调整、WCAG 对比度与 CIEDE2000 色差；`isRGB` / `isOklch` / `clampOklchToSrgb` 为内部函数。
- `index.ts`：**唯一公共入口**，用 `export *` 汇总全部模块；包入口就是 `@vueboot/helper`，没有子路径导出。

## 不可破坏的契约

- **零依赖**：不得 import Vue、axios、其它 `@vueboot/*` 包、业务代码或 `@/` 别名，也不得 import Node 内置模块。不访问 `window` / `document` / `navigator` / `localStorage` 等平台 API。
- **入参兜底**：公开导出函数在实现前校验入参类型与关键取值，不得因 `null` / `undefined` /
  错误类型 / `Symbol` / 已撤销 Proxy 等输入抛原生 `TypeError`。非法输入按各函数小节
  返回空串、`NaN`、`false`、`""` 或文档化 `TypeError` / `RangeError`；新增导出函数必须
  同时提供兜底路径测试。
- **无模块级可变状态、无求值副作用**：只允许正则、权重数组、字符集与 MIME 映射等不可变常量；不得有全局注册、缓存、`console` 输出、求值即执行的平台访问 —— 否则 `sideEffects: false` 的 tree-shaking 承诺不成立。
- **纯函数例外**：`debounce` / `throttle` 返回的闭包内部持有计时器状态，随机函数的同一输入不保证同一输出；这是有意设计。模块本身仍无求值副作用，不新增其它有状态 / 非确定性函数。
- **错误**：断言类型不符抛 `TypeError`，长度 / 范围 / 精度不符抛 `RangeError`；`assertRangeNumber` 的 `min` / `max` 非数字、`assertPrecision` 的 `precision` 非数字抛 `TypeError`；`allowEmpty: false` 时空字符串 / 空数组 / 空对象抛 `RangeError`；`NaN` 与 `min > max` 使用不同消息；消息前缀固定 `[helper]`，不定义业务错误类型、不做本地化。
- **断言签名**：统一为 `(val, options?: AssertOptions)`（`assertRangeNumber` 为 `(min, max, options?)`），不得退回多位置参数；`options` 非对象或 `from` / `message` 不是字符串时忽略该字段，`allowEmpty` 非布尔值按 `true` 处理，不得抛原生错误。
- **断言类型收窄**：`assertString` / `assertNumber` / `assertArray` / `assertRecord` / `assertRecordArray` 返回 `asserts val is T`，不得退化为 `void`；泛型 `T` 只影响类型层，运行时只校验文档描述的结构，不得声称校验了 `T` 的字段。
- **`assertRecordArray` 的 `allowEmpty` 只约束数组本身**：不得把 options 原样下传到元素断言；传 `from` 时元素错误消息用 `from[index]` 定位，`message` 同时作用于数组级与元素级错误。
- **`isEmpty` 的空值定义**：`null` / `undefined`、空字符串（长度 0，不 trim）、空数组、空 `Map` / `Set`（含跨 realm，按标签识别）、普通对象（复用 `isPlainObject`，含跨 realm 与 `Object.create(null)`）无自有可枚举字符串键为空；空白字符串、`0`、`NaN`、`false`、`Date`、函数、class 实例、`arguments`、非普通对象都不为空。不得为了「顺手」加上 trim 或真假值判断。
- **`isNumeric`**：只接受有限 `number` 与十进制数字字符串（先 trim，可带符号、小数、科学计数法）；`0x` / `0b` / `0o` 前缀、布尔、数组、`null`、`BigInt` 一律 `false`。十六进制请用 `isHex` / `parseInteger`。
- **`isHex`**：只接受字符串；可选符号与 `0x` / `0X` 前缀，至少一位 `[0-9a-fA-F]`；首尾空白忽略；`0x`、空串、小数、`#RRGGBB`、非字符串为 `false`；只校验字符集，纯字母 hex（`"bad"`）也为 `true`。
- **`isPlainObject`**：位于 `object.ts`。原型为当前 realm 的 `Object.prototype`、`null`，或跨 realm 普通对象（原型自有 `constructor` 源码等于原生 `Object`）为 `true`；`arguments` 必须排除，同 realm 与跨 realm 都要覆盖（先检查自有 `callee`，再匹配 `[object Arguments]` 标签）；class 实例、包装对象、`Object.create({})`、已撤销 Proxy 均不是普通对象。不得改回只比较 `proto === Object.prototype || null`。
- **`isEmail`**：正则 `^\w+((-\w+)|(\.\w+))*@[A-Za-z0-9]+((\.|-)[A-Za-z0-9]+)*\.[A-Za-z0-9]+$`；有意不支持 `+` 标签、不 trim、拒绝连续点；长度上限为总长 254、local 64、domain 253（RFC 5321）。
- **`isHttpUrl` 只认 `http:` / `https:`**：解析失败一律 `false`，不得放宽到其它协议或相对路径。
- **`isChinaMobile`**：仅 `1` 开头、第二位 `3`-`9`、共 11 位数字的字符串；不接受数字类型、空格、`+86`。
- **`isChinaIdCard`**：18 位、出生日期真实且不晚于当前、年份 ≥ 1900、ISO 7064 MOD 11-2 校验码；末位 `x` 按 `X` 处理。不得退化为只校验长度 / 正则。
- **`isChinaUSCC`**：18 位、字符集 `0-9A-HJ-NP-RT-UW-Y`、GB 32100-2015 MOD 31 校验码；区分大小写。
- **字符串分词仅 ASCII**：`camelCase` / `pascalCase` / `kebabCase` / `snakeCase` 的分词规则（小写/数字与大写边界、连续大写与词首边界、`[^A-Za-z0-9]+` 分隔符）不得改动；非 ASCII 字符按约定被丢弃，这是有意行为。
- **`cutString` 长度不变式**：长度按 Unicode 码点计（不得用 `String#length` / `slice` 直接切，避免半个代理对）；`maxLength` 向下取整，`<= 0` 返回空串；原文不超长原样返回；`suffix.length >= limit` 时只截断不追加后缀；返回值长度恒不超过有限的 `maxLength`。
- **`cleanString` 默认行为**：去首尾空白并删除 `\r` / `\n`；两个开关可分别关闭；非字符串返回空串。
- **`stripHtml`**：纯正则，不依赖 `DOMParser`；只去注释、脚本、样式与标签，不解码 HTML 实体。
- **`maskSensitive` 识别顺序**：手机号 → 邮箱 → 身份证 → 固定电话 → 车牌号 → 姓名兜底；识别前移除空格、`-`、`()`。改动顺序会改变结果，必须同步测试与文档。
- **`rangeClamp` / `inRange`**：`min > max` 或 `min` / `max` 为 `NaN` 必须抛 `RangeError`；不得改成静默交换或返回默认值；`value` 为 `NaN` 时 `rangeClamp` 传播 `NaN`、`inRange` 恒 `false`。`value` 不是 `number` 时分别返回 `NaN` / `false`，不得做隐式类型转换。
- **`toRound` / `toFloor` / `toCeil`**：接受 `number | string`；`precision` 非数字抛 `TypeError`，不是 `0..100` 的整数抛 `RangeError`；非有限数字（`NaN` / `±Infinity` / 非数字字符串）返回 `0`；安全整数输入直接原样返回（不得先乘 factor，否则超过 `2^53` 会丢精度）；其余结果超出安全整数范围时按方向返回 `Number.MAX_SAFE_INTEGER` / `Number.MIN_SAFE_INTEGER`，`-0` 归一为 `0`；舍入分别走 `Math.round` / `Math.floor` / `Math.ceil` 的 `factor` 方案，`.5` 向正无穷。
- **`toFixed`**：精度规则相同；非数字输入返回 `String(value)`，不得改成抛错；舍入到负零时去掉负号；绝对值为 `1e21` 及以上时 `Number.prototype.toFixed` 返回指数形式，属既定行为，不得声称总是补足小数位。
- **`toInteger`**：接受 `number | string`，必须先用 `isNumeric` 校验；第二个参数直接是 `mode: RoundMode`（默认 `"trunc"`），不使用选项对象。未通过 `isNumeric`（`NaN` / `±Infinity` / 非数字字符串 / 非 `number`）或未知 `mode` 返回 `0`；取整后超出安全整数时按方向钳制为 `Number.MAX_SAFE_INTEGER` / `Number.MIN_SAFE_INTEGER`。不得抛错，也不得让 `NaN` / `undefined` 流出。返回值恒为 `number`。
- **`parseInteger`**：`(value: unknown, radix: 10 | 16 = 10) => number`；字符串先 trim，只接受整数形式（十进制 `[+-]?\d+`；十六进制复用 `isHex`，含可选 `0x` 前缀与符号）；`number` 入参按 `Math.trunc` 取整；小数、指数、空串、非法字符、非法类型与未知 `radix` 返回 `0`；超出安全整数按方向钳制，`-0` 归一为 `0`；不抛错。默认十进制不自动识别 `0x` 前缀。
- **`formatMoney`**：固定 2 位小数（`toFixed`）、千分位分组、负数保留负号（舍入到 `0.00` 时去掉负号）；非数字按 `0` 输出 `prefix + "0.00" + suffix`。
- **`formatMoneyUpper`**：金额先四舍五入到分；使用财务大写 `零壹贰叁肆伍陆柒捌玖` 与单位 `仟佰拾`、万 / 亿；`0` → `零元整`，`10` → `拾元整`，负数加 `负`；支持到仟亿级（金额 < 1 万亿元），必须先按 `Math.abs(num) >= 1e12` 拦截，避免 `String(cents)` 变成指数形式后输出乱码；超出或非数字返回空串。
- **`formatBytes`**：按 1024 进位（`B`..`PB`，超过 PB 继续用 PB）、`Math.ceil` 语义向上舍入、默认 2 位小数；小于 1024 原样输出（含负数）；非数字 `"0 B"`；`precision` 走 `assertPrecision`；不得复用 `toCeil`（其安全整数钳制会把超大值截成 `MAX_SAFE_INTEGER`）。
- **`formatKW`**：先 `Math.trunc`；< 1 返回 `"0"`，< 1000 原样，1000~9999 用 `K`，≥ 10000 用 `W`；`Math.floor` 语义向下舍入、默认 1 位小数；非数字返回 `"-"`；`precision` 走 `assertPrecision`；同样不得复用 `toFloor`。
- **`deepClone`**：原始值与函数按引用返回；支持循环引用、`Date`、`RegExp`、`Map`、`Set`、包装对象、`Object.create(null)`、`TypedArray`、`ArrayBuffer` / `SharedArrayBuffer`、`DataView`；内置类型按 `Object.prototype.toString` 标签判断以覆盖跨 realm；共享同一 buffer 的多个视图必须共享克隆后的 buffer；稀疏数组必须保留 `length`；保留原型链，只复制自有属性；`WeakMap` / `WeakSet` / `WeakRef` / `Promise` / `FinalizationRegistry` 按引用返回，不得生成伪实例。
- **`deepMerge`**：返回新对象、不修改入参；仅两侧都是普通对象（复用 `isPlainObject`，含跨 realm）时递归，数组整体覆盖；顶层非普通对象入参忽略；跳过 `__proto__` 防止原型污染；`null` / 非对象入参忽略；双侧循环引用不得栈溢出（用 `(source, target)` 已访问集合防护）。
- **`debounce` / `throttle`**：默认延迟分别为 `150` / `500`；非有限延迟回退默认值，负数按 `0`；`fn` 不是函数时在创建阶段抛 `TypeError`；保留调用时的 `this` 与参数；不新增 `cancel` / `flush` 等 API，除非同步文档与测试。`throttle` 的尾调用必须在周期末尾 `start + wait` 执行（用剩余时间设置 timer），立即执行分支必须先清除 pending timer，否则会用旧参数重复执行一次。
- **`toBool`**：`falseStrings` 优先于 `trueStrings`；仅空白字符串返回 `true`；列表项按 `trim` + 小写比较；有 `valueOf` 的对象（含 `Date`）按返回值递归，只有返回原始值才继续递归（返回对象直接 `true`，不得无限递归）。
- **`randomString`**：`length` 默认 16、必须是正整数（否则 `RangeError`）；`chars` 至少 2 个码点（否则 `RangeError`），非字符串抛 `TypeError`；字符集必须按 `Array.from` 码点切分，不得用 `String#length` / 下标抽样，避免产生半个代理对。首字符跳过 ASCII 数字，字符集全为数字时例外。
- **`randomInteger`**：`length` 必须是 `1..15` 的整数（否则 `RangeError`）；首位 `1`~`9`、其余 `0`~`9`；上限 15 是为保证结果为安全整数，不得放宽到可能丢失精度的长度。
- **`randomInt`**：`min` / `max` 必须是安全整数，`min > max` 抛错（不得静默交换），`max - min + 1` 也必须是安全整数。
- **`randomFloat`**：边界必须是有限数字，`min > max` 抛错，`max - min` 不得溢出；`precision` 非数字抛 `TypeError`、越界抛 `RangeError`；按 `precision` 四舍五入后必须 clamp 回 `[min, max]`，保证不越界；不得复用 `toRound`（安全整数钳制会把大范围结果固定到边界），在模块内自行按精度舍入。
- **随机源**：统一走 `createRandomSource`：优先 `globalThis.crypto.getRandomValues` + 拒绝采样（区间 > 2^32 时组合两个 uint32 得 53 位随机值），不可用时退回 `Math.random`（非密码学安全）。不得改成可复现的伪随机或去掉拒绝采样。
- **`fileExtToMime`**：扩展名 trim、小写、去掉一个前导点；只查映射表自有键（`hasOwnProperty`，避免 `constructor` / `__proto__` 等原型属性被误返回）；未收录返回空串；不读取文件内容。
- **颜色工具（`color.ts`）**：纯函数、零依赖；所有导出函数对非法入参做运行时兜底，
  不抛错（字符串入口用 `fallback`，对象转换用同类型 `fallback`，评估函数用 `fallback` 或 `null`）。
  `isRGB` / `isOklch` 的解构必须 `try/catch`，已撤销 Proxy 与抛错 getter 不得抛原生错误。
  输入只支持 HEX 与 `rgb()` / `rgba()`；alpha 一律忽略，输出 6 位小写 HEX。
  调整后超出 sRGB 时必须按 CSS Color 4 local MINDE（ΔEOK ≤ 0.02）保持 L/H 收缩 C，
  不得退回逐通道硬钳制；`getLightness` 返回 OKLab L，不是 WCAG 相对亮度。

以上语义已在 `API.md` 与测试中固化，改动即破坏契约，必须同步三份文档。

## 扩展指引

- 新函数放进对应模块（断言 / 验证 / 字符串 / 数字 / 格式化 / 随机 / 对象 / 函数 / 转换 / 文件 / 颜色），在 `index.ts` 保持 `export *` 即可自动导出；不新增子路径入口。
- 同步文档：`API.md` 概览表与逐函数小节（签名、参数、返回值、边界、示例，并标注引入版本 —— 新增接口标**当前发布的版本**），`README.md` 的分类列表 / 快速开始 / FAQ 示例，必要时更新本文件。
- 文档必须与 `src` 的 JSDoc 和实际行为一致；描述「一句话规则 + 指向 `API.md`」，不要在 README 堆实现细节表格。
- 不得为了「方便」新增第三方依赖、跨包 import 或平台判断；新增可选参数要能说清边界并补测试。
- 不做本地化文案、表单框架集成、请求封装，也不导出 Vue 组件 / composable。

## 测试

| 文件                        | 覆盖                                                                                                            |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `helper-assert.test.ts`     | 七种断言的通过 / 抛错类型、`allowEmpty` 行为（含字符串）、`message` 覆盖、`from` 路径与数组下标、类型收窄、`options` 非对象兜底 |
| `helper-validation.test.ts` | `isEmpty` 空值口径（含跨 realm / `arguments`）、`isNumeric` 类型与进制边界、`isHex` 字符集、邮箱长度 / URL / 手机号、身份证与信用代码的校验码和非法日期 |
| `helper-string.test.ts`     | 命名转换分词边界、非 ASCII 丢弃、`cutString` 长度边界、清理开关、HTML 去除、脱敏各类号码与姓名兜底               |
| `helper-number.test.ts`     | 区间端点与 `min > max`、三种舍入的精度与安全整数快速路径、字符串入参、非数字返回 `0`、`toFixed` 补零 / 指数形式与非法精度、`toInteger` 四种取整方式、`parseInteger` 十进制 / 十六进制与非法值兜底 |
| `helper-format.test.ts`     | 金额千分位 / 负数 / 非数字、大写人民币各数位与超大金额、字节单位进位与精度、K/W 边界与非法精度                    |
| `helper-random.test.ts`     | 字符串长度 / 字符集 / 首位非数字、重复字符与重复字符集权重、整数位数与 15 位边界、区间端点、跨调用重复结果、2^32 边界与拒绝采样、crypto 优先与 Math.random 回退、非法参数 |
| `helper-object.test.ts`     | `isPlainObject` 跨 realm / `arguments` / 包装对象 / 极端对象，深拷贝引用隔离 / 循环引用 / 原型链 / Date / RegExp / Map / Set，深合并覆盖、数组替换、不可变与 `__proto__` 防护 |
| `helper-function.test.ts`   | `debounce` 重新计时与延迟边界、`throttle` 首调立即 / 尾调合并、`this` 与参数透传（fake timers）                  |
| `helper-convert.test.ts`    | `toBool` 的原始值、字符串列表优先序、自定义列表与包装对象                                                        |
| `helper-file.test.ts`       | MIME 映射、大小写 / 空白 / 前导点归一化、未收录扩展名                                                            |
| `helper-color.test.ts`      | HEX / rgb 解析边界、OKLCH 参考值与往返、调整语义、local MINDE、WCAG 对比度、CIEDE2000、入参兜底与入口导出         |

新增函数至少覆盖：正常值、边界值（空串 / 0 / 区间端点 / 超长）、非法输入（类型不符、非法参数抛错）。

- 测试放 `packages/helper/src/__tests__`，相对导入 `../index`，从 `vitest` 显式导入 `describe` / `expect` / `it`（不要依赖全局）。
- 定时器相关测试使用 `vi.useFakeTimers()` / `vi.setSystemTime()`，并在 `afterEach` 还原真实计时器。
- 在**根目录**执行：

```bash
pnpm test
pnpm typecheck
```

## 发布

- `package.json` 的 `files` 只含 `dist` / `README.md` / `API.md`；`sideEffects: false`、ESM only、无 `dependencies` / `peerDependencies` / `devDependencies`。
- 版本走 Changesets `fixed`：五个包同步版本号，任一条 changeset 会把五包一起升到同一版本。
- 发布前确认 `README.md` / `API.md` 与 `src` 行为、版本号一致；`API.md` 中新增接口标注的版本必须等于本次发布版本。
