---
"@vueboot/http": patch
"@vueboot/event": patch
"@vueboot/composables": patch
"@vueboot/mapper": patch
---

`@vueboot/event`：`once` 返回的卸载函数改为复用 `on` 的 O(1) 定向删除，`off(event, handler)` 改为直接遍历 `Set` 边删，去掉快照数组分配；公开 API、派发快照与错误上报语义不变。
