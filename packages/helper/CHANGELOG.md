# @vueboot/helper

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
