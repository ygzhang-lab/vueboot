---
"@vueboot/http": patch
"@vueboot/event": patch
"@vueboot/composables": patch
"@vueboot/mapper": patch
"@vueboot/helper": patch
---

加固全部公共导出函数的入参校验：`null`、`undefined`、错误类型、`Symbol`、畸形对象不再触发原生 `TypeError`，改为文档化的兜底值、显式 `TypeError` 或既有业务错误；补齐每个包对应测试。