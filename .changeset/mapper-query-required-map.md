---
"@vueboot/mapper": patch
---

`MapperQuery` 新增 `required()` 与各值终结器的 `map` 选项（单函数或函数数组）；
`required` 在所有候选失败时抛 `MapperError`，`map` 在解析后按顺序转换。
