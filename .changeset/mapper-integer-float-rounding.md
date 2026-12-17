---
"@vueboot/mapper": minor
---

`int()` / `Mapper.int()` 更名为 `integer()` / `Mapper.integer()`，旧名保留为废弃别名并在 `0.9.0` 移除。`integer()` 新增 `roundMode` 选项（默认 `trunc`），把浮点数按策略转为整数；`float()` / `Mapper.float()` 新增 `precision` / `roundMode` 精度选项。