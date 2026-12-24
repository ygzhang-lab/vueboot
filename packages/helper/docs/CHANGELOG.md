# @vueboot/helper

## 1.1.2

> 随 Changesets `fixed` 组与其他包同步升至 `1.1.2`；无公开行为变更。

### Patch Changes

- 内部整理：`maskSensitive` 合并数值转字符串后的类型守卫分支（行为不变）。

## 1.1.1

> 随 Changesets `fixed` 组与 `@vueboot/http` 同步升至 `1.1.1`；本包无功能变更。

← [VueBoot](../../../README.md) · [@vueboot/helper 使用指南（README）](../README.md) · [接口参考（API）](./API.md)

## 1.1.0

> `1.1.0` 预防性兜底加固（仅加固与文档，不新增公开接口、不改函数签名、不收紧已接受入参）。

### Patch Changes

- **`stripHtml` 线性化（HLP-01）**：用单遍 `indexOf` 扫描替换链式惰性正则（依次处理注释、`<script>` / `<style>` 块与其余标签），保持既有移除与未闭合内容保留语义，消除未闭合标签 / 注释 / 脚本块触发的 O(n²) CPU DoS；补线性性能回归与语义边界测试。
- **随机源与舍入加固（HLP-02 / HLP-06）**：`createRandomSource` 读取 `globalThis.crypto` 增加 `try/catch`，抛错 getter 按不可用处理走既有 `Math.random` 回退；`randomFloatWith` 在 `value * 10 ** precision` 溢出或舍入结果超出安全整数范围时直接返回未缩放随机值并限制回 `[min, max]`，修复极大有限区间退化为固定端点的问题。文档强调无 Web Crypto 时静默回退非密码学安全（`randomInteger(6)` 约 19.8 bit 熵，不得用于 OTP / 令牌 / 密码），并说明 `randomString` 无内置长度上限（1.x 保持契约，需调用方校验长度，2.0 再评估）。
- **`deepClone` 迭代化（HLP-03）**：改写为显式任务栈迭代实现，保留循环引用、跨 realm 内置对象、Map / Set 插入顺序、TypedArray / ArrayBuffer / DataView 共享 buffer、稀疏数组与 `defineProperty` 写 `__proto__` 等语义，并保持 getter 抛错按引用返回的既有容错；数千层嵌套不再因栈溢出静默返回原对象，`deepMerge` 同步受益。
- **断言数组长度校验（HLP-05）**：新增 `readSafeArrayLength`，`assertArray`（`allowEmpty: false`）、`assertRecordArray`、`assertScope` / `assertToScope` 对 Proxy 数组 `length` 读取抛错、`Symbol`、负数、小数、`Infinity` 统一校验为非负安全整数，否则抛文档化 `TypeError`（带 `[helper]` 前缀与 `from`），不再透出原生异常或绕过空数组校验；`assertArray` 默认 `allowEmpty: true` 仍不读取 `length`。
- **颜色转换溢出兜底（HLP-07）**：`rgbToOklch` 与 `oklchToRgb` 在极大有限输入导致内部运算溢出为 `NaN` / `Infinity` 时返回 `fallback`（`oklchToRgb` 走既有 0-255 fallback 分支，`rgbToOklch` 返回 fallback Oklch 或默认黑色），不再返回 `NaN`；修正文档中 `rgbToOklch` 的契约表述。
- **文档警示（HLP-04 / HLP-07 / HLP-08 / HLP-09）**：明确 `isPlainObject` 依赖可写 `constructor` 源码是结构启发式，不是安全信任边界；强化 `stripHtml` 不是 XSS 清洗器、不要交 `v-html` / `innerHTML` 的警示；补充 `randomString` 无内置长度上限与随机熵上限说明；同步 `README.md`、`docs/API.md` 与各专题文档。

## 1.0.0

> 本包随 Changesets `fixed` 组与其他四包同步升至 `1.0.0`。

### Major Changes

- **随机函数改名**：`randomInt` 改名为 `randomIntegerWith`，`randomFloat` 改名为 `randomFloatWith`；签名、校验逻辑与随机行为不变，错误消息前缀同步改为 `[helper] randomIntegerWith:` / `[helper] randomFloatWith:`，不保留旧名称导出，迁移时请按新名称导入。
- **数值断言收紧为有限数字 / 有限整数**：`assertNumber` / `assertToNumber` 拒绝 `NaN` / `±Infinity`（抛 `RangeError`）；`assertInteger` / `assertToInteger` 还要求 `Number.isInteger` 为 `true`（非数字抛 `TypeError`，非有限或非整数抛 `RangeError`，不要求安全整数范围）；`assertRangeNumber` / `assertToRangeNumber` 的区间边界与 `assertPrecision` / `assertToPrecision` 的精度同样要求有限数字（`rangeClamp` / `inRange` 复用区间校验）。默认严格模式（`coerce: false`）下字符串数值抛 `TypeError`，需要接受字符串时显式传入 `coerce: true`。
- **运行时错误文案统一改为英文**：全部 `[helper] <from>:` 前缀断言错误、随机函数错误与防抖 / 节流错误 message 改为英文（如 `must be a finite number`、`must be an integer`、`value must be in scope`、`min must not be greater than max`、`random range is too large`）；文档引用与测试断言同步更新。

### Minor Changes

- 新增 9 个断言返回包装函数：`assertToString` / `assertToNumber` / `assertToInteger` / `assertToScope` / `assertToRangeNumber` / `assertToPrecision` / `assertToArray` / `assertToRecord` / `assertToRecordArray`。内部复用对应断言的校验逻辑，失败时错误类型、消息与选项处理完全一致；成功后返回目标类型值（非数值断言返回原值 / 原引用，数值包装在 `coerce: true` 时返回转换后的数字）。
- 新增整数断言 `assertInteger` / `assertToInteger` 与成员范围断言 `assertScope` / `assertToScope`：`assertScope` 校验 `val` 属于 `scope` 允许值数组，`scope` 仅接受有限数字或字符串；严格模式按原始类型与值匹配，`coerce: true` 时符合严格 JSON 数字文法且转换后有限的字符串先归一化为数字再比较，不在 `scope` 中抛 `RangeError`（`value must be in scope`）。
- 新增导出类型 `NumberAssertOptions`（`extends AssertOptions { coerce?: boolean }`）：`coerce` 仅布尔 `true` 生效，允许把严格 JSON 数字字面量字符串（如 `"18"`、`"3.14"`、`"-1e3"`、`"1e3"`）转为数字；拒绝 `0x10` / `0b101` / `Infinity` / `NaN` / `1_000` / `+1` / `.5` / `5.` / 空串、前后空白与 `01` 等非 JSON 文法；转换结果仍须有限（`"1e999"` 抛 `RangeError`）；`assertRangeNumber` / `assertToRangeNumber` 的 `min` / `max` 与 `assertPrecision` / `assertToPrecision` 的 `precision` 类型签名放宽为 `number | string`。

### Patch Changes

- 文档与测试整理：
  - 重构 README 为 Vue 3 项目工作流（1 介绍 → 2 安装 → 3 使用：断言与验证 / 字符串 / 数字与格式化 / 随机 / 对象、函数、转换与文件 / 颜色 → 4 QA → 5 API 链接），新增 `docs/` 专题文档（`design.md`、`validation.md`、`string.md`、`number-format.md`、`random.md`、`object-function.md`、`color.md`），`API.md` 与 `CHANGELOG.md` 迁入 `docs/`（`package.json` 的 `files` 改为发布 `dist`、`docs`、`README.md`）。
  - `docs/API.md` 补全函数与类型导出清单、签名 / 默认值 / 版本标注、错误形状、入参兜底与当前边界表及已知源码边界；重写 `AGENTS.md` 文档地图、文件职责、执行顺序、不变量、易错点与测试清单。
  - 补强入参兜底与边界测试；11 个测试文件 / 313 条用例，覆盖率语句 99.36% / 分支 99.28% / 函数 100% / 行 100%。
- 入参兜底与异常安全加固（不改变合法输入的默认行为）：
  - 断言 `options` 改为安全读取（已撤销 Proxy / 抛错 getter 按未传字段处理）；`allowEmpty` 仅布尔 `false` 生效；`assertArray` / `assertRecordArray` 增加异常安全 `Array.isArray`、`length` 与元素读取兜底，`assertRecord` 捕获 `Object.keys` 抛错。
  - `toBool` 的字符串列表解析捕获 `Array.isArray` 与 `.some` 抛错，`valueOf()` 返回 `null` 时按原始值递归为 `false`；`deepClone` 改用 `Object.defineProperty` 复制自有属性，修复自有 `__proto__` 键改变原型链的问题，`DataView` 改用标签判定并保留 `byteOffset` / `byteLength`（修复跨 realm 克隆边界）；`throttle` 将 `start` 初始化为 `-Infinity`，修复系统时间戳小于延迟时首次调用未立即执行的问题；`rgbToOklch` 复制 `fallback` 字段时捕获二次读取异常并回退黑色。

## 0.9.0

No changes in this release.

## 0.8.0

No changes in this release.

## 0.7.0

### Minor Changes

- 0b2735f: `@vueboot/http` 会话刷新可靠性加固（0.7.0）：
  
  - `invalid` / `refresh-failed` 事件的 payload 新增脱敏 `error` 与 `recoverable`，
    业务可区分客户端主动刷新的瞬态失败（network / timeout / HTTP >= 500）与服务端权威失效，
    避免网络抖动把用户踢回登录页。
  - `SessionOptions` / `CreateHttpOptions` 新增可选 `isRecoverableError(error, reasons)`，
    可覆盖默认瞬态判定；只认严格 `true`，回调抛错按 `false` 处理。
  - `markInvalid` 支持携带 `error`（`markInvalid(reason, error?)`），统一脱敏后写入 payload；
    事件派发顺序保持 `invalid` → `change` → `refresh-failed` 不变。
  - 修复 `bootstrap` 刷新失败污染认证冷却的问题：失败不再写入 `unauthorized` 冷却，
    `isCoolingDown("bootstrap")` 恒为 `false`，同一 tab 的 401 刷新可立即重试。
  - 新增跨 tab 刷新单飞：启用 Web Locks 时同一存储的多个 tab 串行刷新，
    锁内重读存储并直接采纳更新的快照；无 `navigator.locks` 时保持原有行为。
    新增可选 `refreshLockName`（`string | false`），`createHttp` 按 `storage.key` 派生；
    显式配置锁名但 `storage: false` 时锁不会生效，开发期给出提示。

## 0.6.1

No changes in this release.

## 0.6.0

### Minor Changes

- e06b140: 断言选项重构为 `{ from, message, allowEmpty }`：`from` 替代 `funcName` / `valName` 用于定位调用来源，`allowEmpty` 替代 `empty` 并支持空字符串，`message` 可覆盖消息正文（数组断言同时作用于元素错误）；`assertString` / `assertNumber` / `assertArray` / `assertRecord` / `assertRecordArray` 支持 `asserts` 类型收窄。新增 `assertRecord` / `assertRecordArray` / `isHex` / `parseInteger`；`toInteger` 由 `ToIntegerOptions` 选项对象改为 `(value, mode)` 签名，非法输入返回 `0` 而非抛错；`isNumeric` 收紧为只接受十进制字符串（`0x` / `0b` / `0o` 前缀返回 `false`），十六进制改用 `isHex` / `parseInteger`。重构 `isPlainObject`，支持跨 realm 普通对象并排除 `arguments` 等伪普通对象；`deepClone` 支持 `TypedArray` / `ArrayBuffer` / `DataView`，修复稀疏数组 `length` 与不可克隆宿主对象，`deepMerge` 忽略顶层非普通对象并防御循环引用；`cutString` 改为按 Unicode 码点截断，`maskSensitive` 修复 8 位固定电话脱敏会泄露原号码的问题；`formatMoney` 修复负数舍入到 0 时输出 `-0.00`，`formatMoneyUpper` 修复超大金额输出乱码，`formatBytes` / `formatKW` 不再被安全整数范围钳制；`randomString` 字符集按 Unicode 码点抽样，`randomFloat` 大数值区间不再因安全整数钳制退化到边界；`throttle` 修复到达周期末尾时未清除尾调用 timer 导致的重复执行，并让尾调用对齐到周期末尾；`toBool` 的自定义字符串列表改为忽略大小写与首尾空白；`fileExtToMime` 只匹配映射表自有键，避免返回原型属性；颜色工具对已撤销 Proxy / 抛错 getter 的入参兜底不再抛原生错误。

## 0.5.0

### Minor Changes

- 863e1e0: 新增零依赖颜色工具：HEX / `rgb()` 解析、OKLCH 与 sRGB 转换、亮度/饱和度/通道调整、WCAG 对比度与 CIEDE2000 色差。所有导出函数提供运行时类型兜底与可选 `fallback`，非法入参不抛错；调整后的色域映射采用 CSS Color 4 local MINDE。

### Patch Changes

- 0fd5701: 加固全部公共导出函数的入参校验：`null`、`undefined`、错误类型、`Symbol`、畸形对象不再触发原生 `TypeError`，改为文档化的兜底值、显式 `TypeError` 或既有业务错误；补齐每个包对应测试。

## 0.4.2

No changes in this release.

## 0.4.1

No changes in this release.

## 0.4.0

### Minor Changes

- 新增 `@vueboot/helper` 包：零依赖、ESM only、`sideEffects: false`，支持按函数 tree-shake。
  
  首批提供 9 类 42 个函数：
  
  - 断言：`assertString` / `assertNumber` / `assertRangeNumber` / `assertPrecision` / `assertArray`
  - 验证：`isEmpty` / `isNumeric` / `isPlainObject` / `isEmail` / `isHttpUrl` / `isChinaMobile` / `isChinaIdCard` / `isChinaUSCC`
  - 字符串：`capitalize` / `camelCase` / `pascalCase` / `kebabCase` / `snakeCase` / `cutString` / `cleanString` / `stripHtml` / `maskSensitive`
  - 数字：`rangeClamp` / `toRound` / `toFloor` / `toCeil` / `inRange` / `toFixed`
  - 格式化：`formatMoney` / `formatMoneyUpper` / `formatBytes` / `formatKW`
  - 随机：`randomString` / `randomInteger` / `randomInt` / `randomFloat`
  - 对象：`deepClone` / `deepMerge`
  - 函数：`debounce` / `throttle`
  - 其它：`toBool` / `fileExtToMime`
