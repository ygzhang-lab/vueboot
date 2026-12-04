---
"@vueboot/helper": minor
---

断言选项重构为 `{ from, message, allowEmpty }`：`from` 替代 `funcName` / `valName` 用于定位调用来源，`allowEmpty` 替代 `empty` 并支持空字符串，`message` 可覆盖消息正文（数组断言同时作用于元素错误）；`assertString` / `assertNumber` / `assertArray` / `assertRecord` / `assertRecordArray` 支持 `asserts` 类型收窄。新增 `assertRecord` / `assertRecordArray`；`toInteger` 由 `ToIntegerOptions` 选项对象改为 `(value, mode)` 签名，非法输入返回 `0` 而非抛错。重构 `isPlainObject`，支持跨 realm 普通对象并排除 `arguments` 等伪普通对象。