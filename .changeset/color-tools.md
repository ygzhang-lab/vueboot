---
"@vueboot/helper": minor
---

新增零依赖颜色工具：HEX / `rgb()` 解析、OKLCH 与 sRGB 转换、亮度/饱和度/通道调整、WCAG 对比度与 CIEDE2000 色差。所有导出函数提供运行时类型兜底与可选 `fallback`，非法入参不抛错；调整后的色域映射采用 CSS Color 4 local MINDE。