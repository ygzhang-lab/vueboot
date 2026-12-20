# @vueboot/helper

← [VueBoot](../../../README.md) · [@vueboot/helper 使用指南（README）](../README.md) · [接口参考（API）](./API.md)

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
