---
"@vueboot/composables": patch
---

`@vueboot/composables`：内联原先依赖 `@vueuse/core` 的 `useEventListener` / `usePreferredDark` / `useColorMode`，移除该依赖（包内已无第三方运行时依赖，peer 只剩 `vue` 3.5+）；三个函数同时作为公共导出新增，并提供 `ComposablesPlugin`（安装后可用 `$env`）；跨标签页 storage 同步、切换主题时禁用过渡、读取阶段写回默认值（read-time writeDefaults）、storage 中原始 `"auto"` / `"light"` / `"dark"` 的持久化格式与 `<html>` 上的 `.light` / `.dark` 行为均保持不变。