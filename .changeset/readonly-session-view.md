---
"@vueboot/http": minor
---

为 `@vueboot/http` 的 Session 新增只读视图：新增 `SessionView` 类型、`getViewState()` 与 `subscribeView()`。仅由时间推移跨过边界时（accessToken `expiring`、refreshToken 的 `expiring` / `expired`）只通知视图订阅，不派发 `change` 事件；accessToken 实际到期仍按原语义派发 `expire` → `change` 并通知视图。本次改动不引入 Vue 依赖。
