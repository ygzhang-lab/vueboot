# @vueboot/helper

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
