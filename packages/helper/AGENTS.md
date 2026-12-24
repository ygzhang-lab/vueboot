# AGENTS.md — @vueboot/helper

`@vueboot/helper — 通用工具函数`（零依赖：断言 / 验证 / 字符串 / 数字 / 格式化 / 随机 / 对象 / 函数 / 转换 / 文件 / 颜色）。先读 [`README.md`](README.md)；本文件只列 agent 必须知道的内部契约、文件职责、不变量、易错点、测试方式与发布检查，不复述用户教程。

## 文档地图

| 文档 | 面向 | 内容边界 |
| --- | --- | --- |
| `README.md` | 使用者 | 按 1 介绍 → 2 安装 → 3 使用（Vue 3 工作流程：3.1 断言与验证 / 3.2 字符串 / 3.3 数字与格式化 / 3.4 随机 / 3.5 对象、函数、转换与文件 / 3.6 颜色 / 3.7 落地推荐、安全实践与边界提醒）→ 4 QA → 5 API 链接组织；保留导出速查与覆盖率 |
| `docs/design.md` | 使用者 / 协作者 | 设计取舍、约束、依赖、适用于 / 不适用场景、职责边界、合规/安全说明 |
| `docs/validation.md` | 使用者 / 协作者 | 断言选项与错误形状、空值口径、格式校验规则与边界 |
| `docs/string.md` | 使用者 / 协作者 | ASCII 分词命名转换、截断、清理、去 HTML、敏感信息脱敏 |
| `docs/number-format.md` | 使用者 / 协作者 | 区间、精度舍入、整数解析、金额 / 大写人民币 / 字节 / K·W |
| `docs/random.md` | 使用者 / 协作者 | 随机源、拒绝采样、Web Crypto 回退与安全边界 |
| `docs/object-function.md` | 使用者 / 协作者 | 普通对象判定、深拷贝 / 深合并、防抖节流、`toBool`、MIME 映射 |
| `docs/color.md` | 使用者 / 协作者 | 颜色解析、OKLCH 转换与调整、local MINDE、对比度与色差 |
| `docs/API.md` | 使用者 | 完整签名、参数、返回值、错误形状、入参兜底、边界条件与版本标注 |
| `docs/CHANGELOG.md` | 使用者 / 协作者 | 版本变更记录 |

包根目录只保留 `README.md` 与 `AGENTS.md` 两份文档；`docs/API.md`、`docs/CHANGELOG.md` 与专题文档统一位于 `docs/` 下，由 `package.json` 的 `files` 中 `docs` 随 npm 产物发布。

- 公共 API / 选项 / 错误形状 / 执行顺序变化 → 同步 `docs/API.md` 与本文件；用户可见用法变化 → 同步 `README.md` 对应章节与 `docs/*.md`；
- 仅内部实现 / 不变量变化 → 只更新本文件；
- 文档中提到的版本号必须与已发布状态一致：当前包版本为 `1.1.2`（随 `fixed` 组同步版本；仅内部整理 `maskSensitive` 守卫分支）；`1.1.1`、`1.1.0` 与 `1.0.0` 均已发布，不得把已发布版本标成未发布；
- `1.0.0` 包含：新增 9 个 `assertTo*` 断言返回包装函数、整数断言 `assertInteger`、成员范围断言 `assertScope` 与数值断言收紧 / `NumberAssertOptions.coerce`（在 `docs/API.md` 中标注为 `1.0.0`）；`randomInt` / `randomFloat` 改名为 `randomIntegerWith` / `randomFloatWith`（不保留旧名）；运行时错误与告警文案统一英文；文档与测试整理及形状异常兜底加固（不改既有非数值断言签名与合法输入的默认行为，新增兜底在 `docs/API.md` 中统一标注为 `1.0.0`）；
- 文档必须与 `src` 的 JSDoc 和实际行为一致；描述「一句话规则 + 指向 `docs/API.md`」，不要在 README 堆实现细节表格。

## 文件职责

- `assert.ts`：参数断言 —— `assertString` / `assertNumber` / `assertInteger` / `assertScope` / `assertRangeNumber` / `assertPrecision` / `assertArray` / `assertRecord` / `assertRecordArray`，以及断言返回包装 `assertToString` / `assertToNumber` / `assertToInteger` / `assertToScope` / `assertToRangeNumber` / `assertToPrecision` / `assertToArray` / `assertToRecord` / `assertToRecordArray`；统一使用 `AssertOptions`（`from` / `message`），字符串 / 数组 / 对象断言使用 `AllowEmptyOptions`（额外 `allowEmpty`），数值断言与 `assertScope` 使用 `NumberAssertOptions`（额外 `coerce`）；内部 `context` / `readOption` / `allowsEmpty` / `isArraySafe` / `isCoerce` / `parseNumberInput` / `parseFiniteNumber` / `parseIntegerInput` / `normalizeScopeValue` / `parseScopeValues` / `assertScopeValue` / `parseRangeBounds` / `parsePrecisionInput` 负责消息拼接、选项安全读取、有限数值 / 整数 / scope 成员与 JSON 数字字符串解析。
- `validation.ts`：结构与格式判断 —— `isEmpty` / `isNumeric` / `isHex` / `isEmail` / `isHttpUrl` / `isChinaMobile` / `isChinaIdCard` / `isChinaUSCC`。只返回布尔值，不做转换。
- `string.ts`：ASCII 分词、命名转换、截断、清理与脱敏 —— `capitalize` / `camelCase` / `pascalCase` / `kebabCase` / `snakeCase` / `cutString` / `cleanString` / `stripHtml` / `maskSensitive`；`splitWords` 为内部函数。
- `number.ts`：范围限制、精度舍入、区间判断与安全整数转换 —— `rangeClamp` / `toRound` / `toFloor` / `toCeil` / `inRange` / `toFixed` / `toInteger` / `parseInteger`；`clampToSafeRange` / `roundWithPrecision` 为内部函数。
- `format.ts`：金额、大写人民币、字节数与 K / W 展示 —— `formatMoney` / `formatMoneyUpper` / `formatBytes` / `formatKW`；`groupThousands` / `ceilByPrecision` / `floorByPrecision` / `displayPart` 为内部函数。
- `random.ts`：随机字符串与随机数 —— `randomString` / `randomInteger` / `randomIntegerWith` / `randomFloatWith`；`createRandomSource` 为内部函数（统一封装 Web Crypto、拒绝采样与 `Math.random` 回退）。
- `object.ts`：`isPlainObject` / `deepClone` / `deepMerge`；`cloneValue` / `cloneArrayBuffer` / `cloneArrayBufferView` / `isMergeableObject` / `mergeInto` 为内部函数。
- `function.ts`：`debounce` / `throttle`；`normalizeDelay` 为内部函数。
- `convert.ts`：`toBool`；`toList` / `matches` 为内部函数。
- `file.ts`：`fileExtToMime` 与内部 MIME 映射表。
- `color.ts`：颜色解析、OKLCH 转换、亮度 / 饱和度 / 通道调整、WCAG 对比度与 CIEDE2000 色差；`isRGB` / `isOklch` / `normalizeRGB` / `normalizeAmount` / `clampOklchToSrgb` 等为内部函数。
- `index.ts`：**唯一公共入口**，用 `export *` 汇总全部模块；包入口就是 `@vueboot/helper`，没有子路径导出。

## 装配与执行顺序

本包无装配 / 插件 / 生命周期 / 全局状态；执行顺序相关的只有以下内部流程：

### 断言选项与错误消息

```text
context(msg, options):
1. readOption(options, "from")    → 非字符串 / 读取抛错按 ""；字符串先 trim，空白视同未传
2. readOption(options, "message") → 非字符串 / 空白按内置正文；字符串先 trim
3. from 非空 → "[helper] {from}: {text}"；否则 "[helper] {text}"
allowsEmpty(options):
1. readOption(options, "allowEmpty")
2. 仅 typeof boolean 才采用，其余（null / 0 / "" / getter 抛错 / revoked Proxy）按 true
isCoerce(options): readOption(options, "coerce") === true（仅布尔 true 生效）
parseNumberInput(value, coerce):
1. typeof number → Number.isFinite ? { ok, value } : { ok:false, kind:"non-finite" }
2. coerce && typeof string && JSON_NUMBER_RE.test(value)
   → Number(value) 有限则 ok，否则 non-finite（"1e999"）
3. 其余 → { ok:false, kind:"type" }
parseFiniteNumber / parseRangeBounds / parsePrecisionInput 按各断言文案抛 TypeError / RangeError
parseIntegerInput(value, options):
1. parseNumberInput；non-finite → RangeError("must be a finite number")；type → TypeError("must be an integer")
2. !Number.isInteger(value) → RangeError("must be an integer")（按 Number.isInteger，不要求安全整数范围）
assertScopeValue(val, scope, options):
1. parseScopeValues(scope)：isArraySafe 为 false 或 length 读取抛错 → TypeError("scope must be an array")
   逐项读取（元素读取抛错 → TypeError("scope elements must be numbers or strings")）
   normalizeScopeValue：字符串在 coerce 且匹配 JSON 数字文法时转有限数字（溢出 → RangeError("scope elements must be finite numbers")）；
   数值必须有限（否则 RangeError("scope elements must be finite numbers")）；其它类型 → TypeError("scope elements must be numbers or strings")
2. normalizeScopeValue(val)：同一规则，错误文案为 "must be a number or string" / "must be a finite number"
3. includes(normalizedVal) 为 false → RangeError("value must be in scope")
   （scope 全量校验先于 val，因此 scope 非法时优先抛 scope 错误）
assertRecord(val, { allowEmpty:false }):
1. isPlainObject(val) 为 false → TypeError
2. Object.keys(val)（try/catch；抛错 → TypeError "must be a plain object"）
3. 键数 === 0 → RangeError
assertRecordArray(val, options):
1. isArraySafe(val) 为 false → TypeError "must be an array"
2. val.length（try/catch；抛错 → TypeError "must be an array"）
3. 空数组 → allowEmpty 决定返回或 RangeError
4. 读取并 trim from；读取 message（非字符串按 undefined，交给 context 处理）
5. 逐元素读取 val[i]（try/catch；抛错 → TypeError "must be a plain object"）→ assertRecord(element, { from: from ? `${from}[${i}]` : "", message })
```

- `assertRecordArray` 的 `allowEmpty` 只约束数组本身，不得把 options 原样下传到元素断言；传 `from` 时元素错误消息用 `from[index]` 定位，`message` 同时作用于数组级与元素级错误。
- `assertString` / `assertNumber` / `assertArray` / `assertRecord` / `assertRecordArray` 返回 `asserts val is T`，不得退化为 `void`；泛型 `T` 只影响类型层。

### 随机源 `createRandomSource`

```text
1. 读取 globalThis.crypto（仅调用时读取，模块求值不访问）
2. getRandomValues 非函数 → Math.random 回退（非密码学安全）
3. 可用：
   - index(size <= 2^32)：uint32 拒绝采样，limit = floor(2^32 / size) * size，丢弃 >= limit 后取模
   - index(size > 2^32)：uint53 = (uint32 & 0x1fffff) * 2^32 + uint32，同样拒绝采样
   - fraction()：uint53 / 2^53
```

### 深拷贝 / 深合并

```text
deepClone(value):
1. 原始值 / 函数 → 原样返回
2. seen 命中 → 返回缓存
3. Object.prototype.toString 标签：包装对象（valueOf 失败按引用）/ Date / RegExp / Map / Set / ArrayBuffer / SharedArrayBuffer
4. ArrayBuffer.isView → cloneArrayBufferView（共享 buffer 共享克隆结果；重建失败按引用）
5. nonCloneableTags（WeakMap / WeakSet / WeakRef / Promise / FinalizationRegistry）→ 按引用
6. 普通对象 / 数组：Object.create(getPrototypeOf(input)) + defineProperty 复制自有键（含 Symbol）→ 恢复稀疏数组 length
7. 外层 try/catch：无法内省（revoked Proxy / 抛错 getter）→ 返回原值

deepMerge(...sources):
1. 依次处理每个 source：isPlainObject 失败忽略（null / 数组 / Date / revoked Proxy）
2. mergeInto(result, source, new WeakMap())：
   - (source, target) 已访问 → 跳过（防双侧循环引用）
   - Reflect.ownKeys：跳过 "__proto__" 与非自有键
   - 两侧都是普通对象 → 递归 mergeInto；否则 deepClone(sourceValue) 覆盖
3. 单个 source 的读取抛错由 deepMerge 逐 source 的 try/catch 吞掉（mergeInto 内没有局部 catch）：已合并的前序键保留，该 source 后续键跳过，后续 source 继续（当前边界，不回滚）
```

### 颜色调整色域映射

```text
adjustLightness / adjustSaturation:
1. parseColor → 失败走 fallback
2. rgbToOklch → OKLCH
3. 按 amount 比例调整 L 或 C（亮度触及 0/1 直接返回 #000000/#ffffff；灰色增饱和保持原色）
4. clampOklchToSrgb：L 触端直接返回；isAcceptable（在 sRGB 内或 ΔEOK ≤ 0.02）通过；
   否则二分收缩 C（增饱和用原色 C 作下界），保持 L/H
5. rgbToHex 输出 6 位小写
```

## 不可破坏的契约

- **零依赖**：不得 import Vue、axios、其它 `@vueboot/*` 包、业务代码或 `@/` 别名，也不得 import Node 内置模块。不访问 `window` / `document` / `navigator` / `localStorage` 等平台 API。
- **入参兜底**：公开导出函数在实现前校验入参类型与关键取值，不得因 `null` / `undefined` / 错误类型 / `Symbol` / 已撤销 Proxy / 抛错 getter 等输入抛原生 `TypeError`。非法输入按各函数小节返回空串、`NaN`、`false`、`""` 或文档化 `TypeError` / `RangeError`；新增导出函数必须同时提供兜底路径测试。
- **形状异常处理（`1.0.0` 新增或加固）**：
  - `assert.ts` 的 `readOption` 用 `try/catch` 读取选项，`isArraySafe` 用 `try/catch` 包住 `Array.isArray`；`assertRecord` 捕获 `Object.keys` 抛错；`assertRecordArray` 捕获 `length` 与元素读取抛错，统一转抛文档化 `TypeError`；
  - `toBool` 的 `toList` 捕获 `Array.isArray` 抛错（已撤销 Proxy 回退默认列表）、`matches` 捕获 list `.some` 抛错（按未命中处理）；`valueOf()` 返回 `null` 时按原始值递归为 `false`（`1.0.0` 修复 `typeof null === "object"` 导致的返回 `true`）；
  - `object.ts` 的 `deepClone` 用 `Object.defineProperty` 写入自有属性（避免 `__proto__` 触发原型 setter，对齐「复制为数据属性」契约）；`DataView` 用 `Object.prototype.toString` 标签判定并按 `byteOffset` / `byteLength` 重建，覆盖跨 realm（`1.0.0` 修复）；`deepMerge` 的异常边界为「保留已合并前序键」，不得在没有测试和文档的前提下改成其它语义（既有边界，`1.0.0` 补测试固化）；
  - `color.ts` 的 `rgbToOklch` 复制 `fallback` 字段时捕获二次读取异常并回退黑色（`1.0.0`）；`normalizeRGB` 同样捕获二次读取异常（既有行为，`1.0.0` 补测试固化）；
  - `function.ts` 的 `throttle` 将 `start` 初始化为 `-Infinity`，保证首次调用在任意系统时间戳（含假定时器默认 `0`）都立即执行（`1.0.0`）。
- **无模块级可变状态、无求值副作用**：只允许正则、权重数组、字符集与 MIME 映射等不可变常量；不得有全局注册、缓存、`console` 输出、求值即执行的平台访问 —— 否则 `sideEffects: false` 的 tree-shaking 承诺不成立。
- **纯函数例外**：`debounce` / `throttle` 返回的闭包内部持有计时器状态，随机函数的同一输入不保证同一输出；这是有意设计。模块本身仍无求值副作用，不新增其它有状态 / 非确定性函数。
- **错误**：断言类型不符抛 `TypeError`，长度 / 范围 / 精度 / 非有限数值不符抛 `RangeError`；`assertRangeNumber` 的 `min` / `max` 非数字、`assertPrecision` 的 `precision` 非数字抛 `TypeError`；`allowEmpty: false` 时空字符串 / 空数组 / 空对象抛 `RangeError`；`NaN` 与 `min > max` 使用不同消息；消息前缀固定 `[helper]`，不定义业务错误类型、不做本地化。`allowEmpty` 只有布尔 `false` 才拒绝空值；`coerce` 只有布尔 `true` 才启用。
- **数值断言收紧与 `coerce`（`1.0.0`）**：
  - `assertNumber` / `assertToNumber` 只接受有限 `number`：非数字抛 `TypeError`（`must be a number`），`NaN` / `±Infinity` 抛 `RangeError`（`must be a finite number`）；不得再把 `NaN` / `±Infinity` 视为通过。
  - `assertInteger` / `assertToInteger`：有限且满足 `Number.isInteger`（不要求安全整数范围，`1e20` 按 JS 语义通过）；非数字 / 非法 JSON 数字字符串抛 `TypeError`（`must be an integer`），`NaN` / `±Infinity` / 溢出字符串抛 `RangeError`（`must be a finite number`），有限非整数抛 `RangeError`（`must be an integer`）；`coerce: true` 时按转换后数值判断（`"3.0"` 通过、`"3.5"` 抛 `RangeError`）。
  - `assertRangeNumber` / `assertToRangeNumber` 的区间边界必须是有限数字（`NaN` / `±Infinity` 抛 `RangeError`，沿用消息 `min and max must be finite numbers`）；`assertPrecision` 的非有限值归入 `RangeError`（`precision must be an integer between 0 and 100`）。`rangeClamp` / `inRange` 复用 `assertRangeNumber`，因此非有限边界同样抛 `RangeError`。
  - `NumberAssertOptions.coerce` 默认 `false`（严格模式，字符串抛 `TypeError`）；仅布尔 `true` 生效；只接受严格 JSON 数字文法 `^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$`（无前后空白、无前导零、不接受 `+1` / `.5` / `5.` / `0x` / `1_000` / `Infinity` / `NaN` / 空串）；字符串非法抛 `TypeError`；转换结果必须有限，`"1e999"` 归入非有限 `RangeError`。
  - `assertRangeNumber` / `assertToRangeNumber` 的 `min` / `max` 类型放宽为 `number | string`，`assertPrecision` / `assertToPrecision` 的 `precision` 放宽为 `number | string`；开启 `coerce` 时校验使用转换后的数值比较大小。
  - `assertNumber` / `assertInteger` 重载：默认严格模式 `asserts val is number`；明确传 `{ coerce: true }` 时返回 `void` 不收窄变量类型（运行时未修改原字符串变量）；其他 `NumberAssertOptions` 变量走 `void` 重载。需要转换后的数字必须使用 `assertToNumber` / `assertToInteger` / `assertToRangeNumber` / `assertToPrecision`。
- **断言签名**：统一为 `(val, options?: AssertOptions)`（字符串 / 数组 / 对象断言使用 `AllowEmptyOptions`；数值断言使用 `NumberAssertOptions`；`assertRangeNumber` 为 `(min, max, options?)`；`assertPrecision` 为 `(precision, options?)`），不得退回多位置参数；`options` 非对象或 `from` / `message` 不是字符串时忽略该字段，`allowEmpty` 非布尔值按 `true` 处理，`coerce` 非布尔值按 `false` 处理，不得抛原生错误。
- **断言类型收窄**：`assertString` / `assertNumber`（严格模式）/ `assertInteger`（严格模式）/ `assertScope` / `assertArray` / `assertRecord` / `assertRecordArray` 返回 `asserts val is T`，不得退化为 `void`；`assertScope` 收窄为 `number | string`（`coerce` 只影响内部比较与 `assertToScope` 返回值，不改变原变量类型，收窄仍安全）；泛型 `T` 只影响类型层，运行时只校验文档描述的结构，不得声称校验了 `T` 的字段。
- **成员范围断言 `assertScope` / `assertToScope`（`1.0.0` 新增）**：`val` 与 `scope` 成员只接受有限数字或字符串；严格模式按原始类型与值比较（`1` 不匹配 `"1"`），`coerce: true` 时有限 JSON 数字字符串归一化为数字再比较，非 JSON 字符串保持字符串，溢出字符串抛 `RangeError`；`scope` 全量校验先于 `val`；`assertToScope` 严格模式返回原值（泛型 `T`），`coerce: true` 时返回归一化值；不在 `scope` 中抛 `RangeError("[helper] value must be in scope")`。不得把 `scope` 改成 `Set`/对象或跳过元素校验。
- **断言返回包装（`1.0.0` 新增）**：`assertToString` / `assertToNumber` / `assertToInteger` / `assertToScope` / `assertToRangeNumber` / `assertToPrecision` / `assertToArray` / `assertToRecord` / `assertToRecordArray` 必须内部复用对应断言的校验逻辑（内部辅助函数或源断言，不得另写一套规则），失败时错误类型、消息与选项处理与源断言完全一致；非数值包装返回原值 / 原引用且不做类型转换，数值包装在严格模式返回原有限数字、在 `coerce: true` 且入参为 JSON 数字字符串时返回转换后的 `number`（`assertToScope` 按上述成员归一化规则返回）。`assertToRangeNumber(value, min, max, options?)` 语义为校验有限数字值在闭区间内并返回：先校验区间边界（有限数字、`min <= max`，`coerce` 时转换字符串），再校验 `value` 为有限数字（`coerce` 时转换），最后校验 `min <= value <= max`；非有限 `value` 抛 `RangeError("[helper] must be a finite number")`，越界抛 `RangeError("[helper] value must be between min and max")`（带 `from` / `message` 按统一规则拼接 / 覆盖）。
- **`assertRecordArray` 的 `allowEmpty` 只约束数组本身**：不得把 options 原样下传到元素断言；传 `from` 时元素错误消息用 `from[index]` 定位，`message` 同时作用于数组级与元素级错误。
- **`isEmpty` 的空值定义**：`null` / `undefined`、空字符串（长度 0，不 trim）、空数组、空 `Map` / `Set`（含跨 realm，按标签识别）、普通对象（复用 `isPlainObject`，含跨 realm 与 `Object.create(null)`）无自有可枚举字符串键为空；空白字符串、`0`、`NaN`、`false`、`Date`、函数、class 实例、`arguments`、非普通对象都不为空。不得为了「顺手」加上 trim 或真假值判断。
- **`isNumeric`**：只接受有限 `number` 与十进制数字字符串（先 trim，可带符号、小数、科学计数法）；`0x` / `0b` / `0o` 前缀、布尔、数组、`null`、`BigInt` 一律 `false`。十六进制请用 `isHex` / `parseInteger`。
- **`isHex`**：只接受字符串；可选符号与 `0x` / `0X` 前缀，至少一位 `[0-9a-fA-F]`；首尾空白忽略；`0x`、空串、小数、`#RRGGBB`、非字符串为 `false`；只校验字符集，纯字母 hex（`"bad"`）也为 `true`。
- **`isPlainObject`**：位于 `object.ts`。原型为当前 realm 的 `Object.prototype`、`null`，或跨 realm 普通对象（原型自有 `constructor` 源码等于原生 `Object`）为 `true`；`arguments` 必须排除，同 realm 与跨 realm 都要覆盖（先检查自有 `callee`，再匹配 `[object Arguments]` 标签）；class 实例、包装对象、`Object.create({})`、已撤销 Proxy 均不是普通对象。不得改回只比较 `proto === Object.prototype || null`。
- **`isEmail`**：正则 `^\w+((-\w+)|(\.\w+))*@[A-Za-z0-9]+((\.|-)[A-Za-z0-9]+)*\.[A-Za-z0-9]+$`；有意不支持 `+` 标签、不 trim、拒绝连续点；长度上限为总长 254、local 64、domain 253（RFC 5321）。
- **`isHttpUrl` 只认 `http:` / `https:`**：解析失败一律 `false`，不得放宽到其它协议或相对路径。
- **`isChinaMobile`**：仅 `1` 开头、第二位 `3`-`9`、共 11 位数字的字符串；不接受数字类型、空格、`+86`。
- **`isChinaIdCard`**：18 位、出生日期真实且不晚于当前、年份 ≥ 1900、ISO 7064 MOD 11-2 校验码；末位 `x` 按 `X` 处理。不得退化为只校验长度 / 正则。
- **`isChinaUSCC`**：18 位、字符集 `0-9A-HJ-NP-RT-UW-Y`、GB 32100-2015 MOD 31 校验码；区分大小写；余数为 0 时校验码为 `"0"`。
- **字符串分词仅 ASCII**：`camelCase` / `pascalCase` / `kebabCase` / `snakeCase` 的分词规则（小写/数字与大写边界、连续大写与词首边界、`[^A-Za-z0-9]+` 分隔符）不得改动；非 ASCII 字符按约定被丢弃，这是有意行为。
- **`cutString` 长度不变式**：长度按 Unicode 码点计（不得用 `String#length` / `slice` 直接切，避免半个代理对）；`maxLength` 向下取整，`<= 0` 返回空串；原文不超长原样返回；`suffix` 码点数 `>= limit` 时只截断不追加后缀；返回值长度恒不超过有限的 `maxLength`；`+Infinity` 原样返回、`-Infinity` 返回 `""`；非 `number` / `NaN` 的 `maxLength` 返回 `""`，非字符串 `suffix` 按空后缀处理。
- **`cleanString` 默认行为**：去首尾空白并删除 `\r` / `\n`；两个开关可分别关闭；非字符串返回空串。
- **`stripHtml`**：纯正则，不依赖 `DOMParser`；只去注释、脚本、样式与标签，不解码 HTML 实体。
- **`maskSensitive` 识别顺序**：手机号 → 邮箱 → 身份证 → 固定电话 → 车牌号 → 姓名兜底；识别前移除空格、`-`、`()`。改动顺序会改变结果，必须同步测试与文档。车牌号为 7~8 位，统一保留前 2 后 2；姓名 5~6 字保留首字符与末 2 字，7~10 字保留前 2 后 2，更长保留前 3 后 4。
- **`rangeClamp` / `inRange`**：`min > max` 或 `min` / `max` 为 `NaN` 必须抛 `RangeError`；不得改成静默交换或返回默认值；`value` 为 `NaN` 时 `rangeClamp` 传播 `NaN`、`inRange` 恒 `false`。`value` 不是 `number` 时分别返回 `NaN` / `false`，不得做隐式类型转换。
- **`toRound` / `toFloor` / `toCeil`**：接受 `number | string`；`precision` 非数字抛 `TypeError`，不是 `0..100` 的整数抛 `RangeError`；非有限数字（`NaN` / `±Infinity` / 非数字字符串）返回 `0`；安全整数输入直接原样返回（不得先乘 factor，否则超过 `2^53` 会丢精度）；其余结果超出安全整数范围时按方向返回 `Number.MAX_SAFE_INTEGER` / `Number.MIN_SAFE_INTEGER`，`-0` 归一为 `0`；舍入分别走 `Math.round` / `Math.floor` / `Math.ceil` 的 `factor` 方案，`.5` 向正无穷。
- **`toFixed`**：精度规则相同；非数字输入返回 `String(value)`（无法转字符串时如 `Object.create(null)` 返回 `""`），不得改成抛错；舍入到负零时去掉负号；绝对值为 `1e21` 及以上时 `Number.prototype.toFixed` 返回指数形式，属既定行为，不得声称总是补足小数位。
- **`toInteger`**：接受 `number | string`，必须先用 `isNumeric` 校验；第二个参数直接是 `mode: RoundMode`（默认 `"trunc"`），不使用选项对象。未通过 `isNumeric`（`NaN` / `±Infinity` / 非数字字符串 / 非 `number`）或未知 `mode` 返回 `0`；取整后超出安全整数时按方向钳制为 `Number.MAX_SAFE_INTEGER` / `Number.MIN_SAFE_INTEGER`。不得抛错，也不得让 `NaN` / `undefined` 流出。返回值恒为 `number`。
- **`parseInteger`**：`(value: unknown, radix: 10 | 16 = 10) => number`；字符串先 trim，只接受整数形式（十进制 `[+-]?\d+`；十六进制复用 `isHex`，含可选 `0x` 前缀与符号）；`number` 入参按 `Math.trunc` 取整并忽略 `radix`；小数、指数、空串、非法字符、非法类型与未知 `radix` 返回 `0`；超出安全整数按方向钳制，`-0` 归一为 `0`；不抛错。默认十进制不自动识别 `0x` 前缀。
- **`formatMoney`**：固定 2 位小数（`toFixed`）、千分位分组、负数保留负号（舍入到 `0.00` 时去掉负号）；非数字按 `0` 输出 `prefix + "0.00" + suffix`；非字符串前后缀按 `""`。
- **`formatMoneyUpper`**：金额先四舍五入到分；使用财务大写 `零壹贰叁肆伍陆柒捌玖` 与单位 `仟佰拾`、万 / 亿；`0` → `零元整`，`10` → `拾元整`，负数加 `负`；支持到仟亿级（金额 < 1 万亿元），必须先按 `Math.abs(num) >= 1e12` 拦截，避免 `String(cents)` 变成指数形式后输出乱码；超出或非数字返回空串。
- **`formatBytes`**：按 1024 进位（`B`..`PB`，超过 PB 继续用 PB）、`Math.ceil` 语义向上舍入、默认 2 位小数；小于 1024 原样输出（含负数）；非数字 `"0 B"`；`precision` 走 `assertPrecision`；不得复用 `toCeil`（其安全整数钳制会把超大值截成 `MAX_SAFE_INTEGER`）；乘精度因子溢出时回退未缩放值。
- **`formatKW`**：先 `Math.trunc`；< 1 返回 `"0"`，< 1000 原样，1000~9999 用 `K`，≥ 10000 用 `W`；`Math.floor` 语义向下舍入、默认 1 位小数；非数字返回 `"-"`；`precision` 走 `assertPrecision`；同样不得复用 `toFloor`；溢出回退同 `formatBytes`。
- **`deepClone`**：原始值与函数按引用返回；支持循环引用、`Date`、`RegExp`、`Map`、`Set`、包装对象、`Object.create(null)`、`TypedArray`、`ArrayBuffer` / `SharedArrayBuffer`、`DataView`；内置类型按 `Object.prototype.toString` 标签判断以覆盖跨 realm（`DataView` 按标签重建并保留 `byteOffset` / `byteLength`，输出当前 realm 实例）；共享同一 buffer 的多个视图必须共享克隆后的 buffer；稀疏数组必须保留 `length`；保留原型链，只复制自有属性，属性通过 `Object.defineProperty` 写为可写 / 可枚举 / 可配置数据属性（含自有 `__proto__` 键不触发原型 setter）；`WeakMap` / `WeakSet` / `WeakRef` / `Promise` / `FinalizationRegistry` 按引用返回，不得生成伪实例；无法内省（revoked Proxy / 抛错 getter）按引用返回。
- **`deepMerge`**：返回新对象、不修改入参；仅两侧都是普通对象（复用 `isPlainObject`，含跨 realm）时递归，数组整体覆盖；顶层非普通对象入参忽略；跳过 `__proto__` 防止原型污染；`null` / 非对象入参忽略；双侧循环引用不得栈溢出（用 `(source, target)` 已访问集合防护）；source getter 抛错时保留已合并前序键，不回滚（当前边界，测试固化）。
- **`debounce` / `throttle`**：默认延迟分别为 `150` / `500`；非有限或非数字延迟回退默认值，负数按 `0`；`fn` 不是函数时在创建阶段抛 `TypeError`；保留调用时的 `this` 与参数；不新增 `cancel` / `flush` 等 API，除非同步文档与测试。`throttle` 的尾调用必须在周期末尾 `start + wait` 执行（用剩余时间设置 timer），立即执行分支必须先清除 pending timer，否则会用旧参数重复执行一次。
- **`toBool`**：`falseStrings` 优先于 `trueStrings`；仅空白字符串返回 `true`；列表项按 `trim` + 小写比较；有 `valueOf` 的对象（含 `Date`）按返回值递归，返回值是原始值（含 `null` / `undefined`）且不等于自身时继续递归，返回非 `null` 对象直接 `true`（不得无限递归）；列表非数组或已撤销 Proxy（`Array.isArray` 抛错）回退默认列表，读取 / `.some` 抛错的数组代理按未命中处理；`value` 为已撤销 Proxy 返回 `true`。
- **`randomString`**：`length` 默认 16、必须是正整数（否则 `RangeError`）；`chars` 至少 2 个码点（否则 `RangeError`），非字符串抛 `TypeError`；字符集必须按 `Array.from` 码点切分，不得用 `String#length` / 下标抽样，避免产生半个代理对。首字符跳过 ASCII 数字，字符集全为数字时例外。
- **`randomInteger`**：`length` 必须是 `1..15` 的整数（否则 `RangeError`）；首位 `1`~`9`、其余 `0`~`9`；上限 15 是为保证结果为安全整数，不得放宽到可能丢失精度的长度。
- **`randomIntegerWith`**（`1.0.0` 由 `randomInt` 改名，不保留旧名导出）：`min` / `max` 必须是安全整数，`min > max` 抛错（不得静默交换），`max - min + 1` 也必须是安全整数；错误消息前缀 `[helper] randomIntegerWith:`。
- **`randomFloatWith`**（`1.0.0` 由 `randomFloat` 改名，不保留旧名导出）：边界必须是有限数字，`min > max` 抛错，`max - min` 不得溢出；`precision` 非数字抛 `TypeError`、越界抛 `RangeError`；按 `precision` 四舍五入后必须 clamp 回 `[min, max]`，保证不越界；不得复用 `toRound`（安全整数钳制会把大范围结果固定到边界），在模块内自行按精度舍入；错误消息前缀 `[helper] randomFloatWith:`。
- **随机源**：统一走 `createRandomSource`：优先 `globalThis.crypto.getRandomValues` + 拒绝采样（区间 > 2^32 时组合两个 uint32 得 53 位随机值），不可用时退回 `Math.random`（非密码学安全）。不得改成可复现的伪随机或去掉拒绝采样。
- **`fileExtToMime`**：扩展名 trim、小写、去掉一个前导点；只查映射表自有键（`hasOwnProperty`，避免 `constructor` / `__proto__` 等原型属性被误返回）；未收录返回空串；不读取文件内容。
- **颜色工具（`color.ts`）**：纯函数、零依赖；所有导出函数对非法入参做运行时兜底，不抛错（字符串入口用 `fallback`，对象转换用同类型 `fallback`，评估函数用 `fallback` 或 `null`）。`isRGB` / `isOklch` 的解构必须 `try/catch`，已撤销 Proxy 与抛错 getter 不得抛原生错误；`rgbToOklch` 复制 `fallback` 字段时同样 `try/catch`（`1.0.0`）；`normalizeRGB` 的二次读取 `try/catch` 为既有行为。输入只支持 HEX 与 `rgb()` / `rgba()`；alpha 一律忽略；调整与格式化到 HEX 的函数输出 6 位小写 HEX，`parseColor` / `oklchToRgb` 返回 `RGB` 对象。调整后超出 sRGB 时必须按 CSS Color 4 local MINDE（ΔEOK ≤ 0.02）保持 L/H 收缩 C，不得退回逐通道硬钳制；`getLightness` 返回 OKLab L，不是 WCAG 相对亮度。已知源码边界：`oklchToRgb` 合法输入返回 0-1 通道 RGB，而非法输入 fallback 返回 0-255 RGB，量纲不一致，详见 `docs/API.md`「已知源码边界」。

以上语义已在 `docs/API.md` 与测试中固化，改动即破坏契约，必须同步 `docs/API.md`、`README.md`、本文件与必要的 `docs/*.md`。

## 易错点

- **不要为了「顺手」改动既有兜底值**：例如 `toFixed("abc")` 必须返回 `"abc"`、`formatKW("abc")` 返回 `"-"`、`rangeClamp("5", 0, 10)` 必须返回 `NaN` 而不是 `5`；这些是文档化的既有契约。
- **不可达分支**：`color.ts:103`（通道 map 内空 token 检查，上游已过滤）、`color.ts:339`（`clampOklchToSrgb` 的 `L >= 1`，白/黑在调用方已短路或 L 未严格到 1）、`format.ts:96`（`formatMoneyUpper` 的 `digits.length > RMB_UNITS.length`，上游 `>= 1e12` 拦截后最多 14 位）、`number.ts:20`（`clampToSafeRange` 的 `NaN` 分支，调用方均已过 `isNumeric`）、`validation.ts:176`（`isChinaUSCC` 的 `charIndex === -1` 防御检查，正则已保证字符集）。当前覆盖率语句 99.44% / 分支 99.32% / 函数 100% / 行 100%，未覆盖的正是上述 5 个分支；这些是防御性代码，不要为了覆盖率删掉校验或制造非法内部调用。
- **已知源码边界（`1.0.0` 不改源码，详见 `docs/API.md`「已知源码边界」）**：`oklchToRgb` 合法输入返回 0-1 通道 RGB、非法输入 fallback 返回 0-255 RGB。不要在没有同步文档与测试的情况下改变该行为；跨 realm `DataView`、`toBool` 的 `valueOf()` 返回 `null` 与 `throttle` 首次调用已在 `1.0.0` 修复并补测试。
- **导入方向**：`validation.ts` 与 `assert.ts` 复用 `object.ts` 的 `isPlainObject`；`number.ts` 复用 `validation.ts` 的 `isHex` / `isNumeric` 与 `assert.ts` 的断言；`format.ts` 复用 `validation.ts` 的 `isNumeric` 与 `assert.ts` 的 `assertPrecision`；`random.ts` 复用 `assert.ts` 的 `assertPrecision`；保持单向依赖，不得形成循环。
- **测试辅助函数**：`helper-random.test.ts` 的 `stubCryptoSequence` 只能写入 `Uint32Array`（第 0 个元素），`getRandomValues` 必须返回 buffer；涉及全局 stub / 假定时器的测试文件在 `afterEach` 还原（`vi.unstubAllGlobals` / `vi.restoreAllMocks` / `vi.useRealTimers`），不得依赖 `--no-isolate`。
- **新增 `maskSensitive` 规则时**：先确认识别顺序没有被后续规则抢占（例如邮箱域名过短会继续走后续规则），并为长度边界（1/2/3/4/5/6/7~10/>10）补测试。

## 扩展指引

- 新函数放进对应模块（断言 / 验证 / 字符串 / 数字 / 格式化 / 随机 / 对象 / 函数 / 转换 / 文件 / 颜色），在 `index.ts` 保持 `export *` 即可自动导出；不新增子路径入口。
- 同步文档：`docs/API.md` 概览表与逐函数小节（签名、参数、返回值、边界、示例，并标注引入版本 —— 新增接口标**本次发布的目标版本**，如本次 `assertTo*` / `assertInteger` / `assertToInteger` / `assertScope` / `assertToScope` 标 `1.0.0`），`README.md` 的分类列表 / 快速开始 / FAQ 示例，必要时更新本文件与对应 `docs/*.md` 专题。
- 文档必须与 `src` 的 JSDoc 和实际行为一致；描述「一句话规则 + 指向 `docs/API.md`」，不要在 README 堆实现细节表格。
- 不得为了「方便」新增第三方依赖、跨包 import 或平台判断；新增可选参数要能说清边界并补测试。
- 不做本地化文案、表单框架集成、请求封装，也不导出 Vue 组件 / composable。

## 安全加固不变量（1.1.0）

- **stripHtml 线性扫描**：`stripHtml` 使用 `removeHtmlComments` / `removeHtmlBlock` / `removeHtmlTags` 单遍 `indexOf` 扫描（依次注释 → script → style → 其余标签），保留既有移除与未闭合内容保留语义（`<>` 不算标签、未闭合注释 / script / style 原样保留）；不得改回链式惰性正则（未闭合输入 O(n²) CPU DoS）。
- **随机函数**：`createRandomSource` 读取 `globalThis.crypto` 必须 `try/catch`（抛错 getter 按不可用处理），无 Web Crypto 时仍静默退回 `Math.random`（1.x 既有契约，仅文档警示，2.0 再评估严格模式）；`randomFloatWith` 舍入前检查 `value * factor` 有限且 `Math.round` 结果为安全整数，否则返回未缩放随机值再 clamp，避免极大有限区间固定到端点；`randomString` 1.x 不新增长度上限（不收紧已接受入参），文档要求调用方校验长度上限，2.0 再评估。
- **deepClone 迭代实现**：`cloneValueIterative` 使用显式任务栈（`CloneTask`）+ `WeakMap` `seen`，不得改回递归（数千层嵌套会栈溢出并被外层 catch 静默返回原对象）；保持 Date / RegExp / Map / Set（含插入顺序）/ 包装对象 / TypedArray / ArrayBuffer / DataView 共享 buffer、稀疏数组 length、自定义原型、`defineProperty` 写 `__proto__`、不可克隆宿主与 getter 抛错按引用返回等既有语义；`deepMerge` 继续经 `deepClone` 复制非合并值。
- **isPlainObject 边界**：依赖原型可写 `constructor` 源码是跨 realm 启发式，不是安全信任边界（伪造 `constructor = Object` 可绕过）；1.x 文档警示，不收紧规则。
- **断言数组长度**：`readSafeArrayLength` 统一 `try/catch` 并校验非负安全整数，非法 `length` 抛文档化 `TypeError`（`assertArray` 仅在 `allowEmpty: false` 时读取，默认 `allowEmpty: true` 不读 `length`；`assertRecordArray` 消息 `must be an array`，`parseScopeValues` 消息 `scope must be an array`）。不得回退为裸读 `val.length` 或直接循环。
- **颜色转换有限输出**：`rgbToOklch` / `oklchToRgb` 对极大有限输入导致内部运算溢出为非有限值时必须返回 `fallback`（默认值 / fallback 解析），不得返回 `NaN`；保持 `oklchToRgb` 合法路径 0-1 与 fallback 0-255 的既有量纲边界。
- **文档警示**：`stripHtml` 不是 XSS sanitizer（勿交 `v-html` / `innerHTML`）；探测 / MIME / 随机结果均不作为安全决策依据。

## 测试

| 文件                        | 覆盖                                                                                                            |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `helper-assert.test.ts`     | 九种断言的通过 / 抛错类型、`allowEmpty` 行为（含字符串、非布尔值按 true）、`message` 覆盖、`from` 路径与数组下标、类型收窄、`options` 非对象 / 已撤销 Proxy / 抛错 getter、revoked Proxy 与数组代理读取抛错、`ownKeys` 抛错；数值断言有限数值收紧（`NaN` / `±Infinity`）、`coerce` JSON 数字文法正反例与 `"1e999"` 溢出、非布尔 `coerce` 按严格模式；`assertInteger` 的 `Number.isInteger` / 非有限 / 非整数 / `coerce` 整数判断（`"3.0"` 通过、`"3.5"` 拒绝）；`assertScope` / `assertToScope` 的严格类型匹配、`coerce` 数值归一化、非 JSON 字符串保持、scope 非数组 / 元素非法 / 代理读取抛错、溢出与泛型返回；9 个 `assertTo*` 包装的返回值 / 原引用 / 转换结果、泛型返回、错误类型与消息一致性、`assertToRangeNumber` 有限值与区间 / 越界 / 区间非法优先级 |
| `helper-validation.test.ts` | `isEmpty` 空值口径（含跨 realm / `arguments`）、`isNumeric` 类型与进制边界、`isHex` 字符集、邮箱长度 / URL / 手机号、身份证与信用代码的校验码（含余数为 0）和非法日期 |
| `helper-string.test.ts`     | 命名转换分词边界、非 ASCII 丢弃、`cutString` 长度边界与 Infinity、清理开关、HTML 去除、脱敏各类号码（含 8 位车牌）与姓名各长度分段、邮箱短域名兜底 |
| `helper-number.test.ts`     | 区间端点与 `min > max`、无穷值、三种舍入的精度与安全整数快速路径、字符串入参、非数字返回 `0`、`toFixed` 补零 / 指数形式与非法精度、`toInteger` 四种取整方式、`parseInteger` 十进制 / 十六进制 / number 忽略 radix 与非法值兜底 |
| `helper-format.test.ts`     | 金额千分位 / 负数 / 非数字、大写人民币各数位与超大金额、字节单位进位与精度、K/W 边界与非法精度、超大值乘精度因子溢出回退             |
| `helper-random.test.ts`     | 字符串长度 / 字符集 / 首位非数字、重复字符与重复字符集权重、整数位数与 15 位边界、区间端点、跨调用重复结果、2^32 边界与拒绝采样、crypto 优先与 Math.random 回退、非法参数 |
| `helper-object.test.ts`     | `isPlainObject` 跨 realm / `arguments` / 包装对象 / 极端对象，深拷贝引用隔离 / 循环引用 / 原型链 / Date / RegExp / Map / Set / SharedArrayBuffer / 跨 realm DataView / 自定义视图 / 伪造 `ArrayBuffer` 标签 / `__proto__` 数据属性，深合并覆盖、数组替换、不可变、`__proto__` 防护、getter 抛错部分合并与 `ownKeys` 跳过 |
| `helper-function.test.ts`   | `debounce` 重新计时与延迟边界、`throttle` 首调立即（含时间戳 0）/ 尾调合并 / 周期末尾对齐、`this` 与参数透传（fake timers）                  |
| `helper-convert.test.ts`    | `toBool` 的原始值、字符串列表优先序、自定义列表、包装对象、`valueOf` 返回 `null` / `undefined` 递归、列表已撤销 Proxy 回退默认列表 / 抛错数组代理按未命中、`value` 已撤销 Proxy 返回 `true` |
| `helper-file.test.ts`       | MIME 映射、大小写 / 空白 / 前导点归一化、未收录扩展名、原型属性不命中                                                            |
| `helper-color.test.ts`      | HEX / rgb 解析边界、OKLCH 参考值与往返、调整语义、local MINDE、WCAG 对比度、CIEDE2000、对象 fallback 二次读取抛错、入参兜底与入口导出 |

当前用例：11 个测试文件 / 324 条用例；本包覆盖率为语句 99.44% / 分支 99.32% / 函数 100% / 行 100%（以 `README.md` 与根 `README.md` 的最新全量结果为准；未覆盖的 5 个分支均为不可达防御性代码，见上）。

新增函数至少覆盖：正常值、边界值（空串 / 0 / 区间端点 / 超长）、非法输入（类型不符、非法参数抛错）、形状异常（`null` / `undefined` / `Symbol` / 数组冒充对象 / 已撤销 Proxy / 抛错 getter）。

- 测试放 `packages/helper/src/__tests__`，相对导入 `../index`，从 `vitest` 显式导入 `describe` / `expect` / `it`（不要依赖全局）。
- 禁止用空 `catch`、忽略 `.catch` 或自定义封装吞掉测试异常；期望抛错使用 `expect(...).toThrow(...)`；`try/finally` 仅用于还原全局 stub / `defineProperty`。
- 定时器相关测试使用 `vi.useFakeTimers()` / `vi.setSystemTime()`，并在 `afterEach` 还原真实计时器。
- 在**根目录**执行：

```bash
pnpm --filter @vueboot/helper typecheck
pnpm exec vitest run packages/helper
pnpm test:coverage
pnpm build
```

## 发布

- `package.json` 的 `files` 为 `dist` / `docs` / `README.md`（`docs` 包含 `docs/API.md` / `docs/CHANGELOG.md` 与专题文档，随 npm 产物发布）；`sideEffects: false`、ESM only、无 `dependencies` / `peerDependencies` / `devDependencies`（构建与测试工具位于仓库根 `devDependencies`）。
- 版本走 Changesets `fixed`：五个包同步版本号，任一条 changeset 会把五包一起升到同一版本。
- 发布前确认 `README.md` / `docs/API.md` 与 `src` 行为、版本号一致；`docs/API.md` 中新增接口标注的版本必须等于本次发布版本（`1.0.0` 新增的 `assertTo*` / `assertInteger` / `assertScope` 已标注为 `1.0.0`）。
- `docs/CHANGELOG.md` 维护版本变更记录。Changesets 发布 PR 可能在包根重新生成标准 `CHANGELOG.md`，发布前需将其合并回 `docs/CHANGELOG.md`，并保持包根仅 `README.md` / `AGENTS.md` 两份文档。
- 检查全仓 Markdown 相对链接：`node scripts/check-docs-links.mjs`（退出码 0 为通过）。
- 发布前检查清单：
  - [ ] `pnpm --filter @vueboot/helper typecheck`
  - [ ] `pnpm exec vitest run packages/helper`
  - [ ] `pnpm test:coverage`（更新本包与根 `README.md` 覆盖率数字）
  - [ ] `pnpm build`（确认 `dist/index.js` 与 `dist/index.d.ts` 产出）
  - [ ] `node scripts/check-docs-links.mjs`（0 失效）
  - [ ] `git diff --check`
  - [ ] `docs/CHANGELOG.md` 与 `.changeset/*.md` 版本级别一致