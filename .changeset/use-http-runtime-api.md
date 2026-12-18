---
"@vueboot/composables": minor
---

新增 `@vueboot/composables/use-http` 子路径，导出 `setupHttp`、`useHttp`、`useSyncHttp`，用于接入默认 Axios 实例并发起可取消的请求：

- `useHttp` 发起请求时返回响应式句柄，由句柄以 `data`、`error`、`response` 等状态承载单次请求的结果与错误；实例提供 `loading`、`pendingCount`、`cancel` 与 `cancelAll`。
- 支持通过 `cancel` / `cancelAll` 手动取消在途请求，通过 `cancelKey` 在单次 `useHttp` / `useSyncHttp` 运行时内保持同 key 请求互斥，并在活跃的组件作用域销毁时自动取消该运行时尚未完成的请求。
- 响应式句柄的 `execute` 支持重试；各请求方法及 `request` 的 `config` 均可省略或传入 `null`。
- `useSyncHttp` 以 Promise 风格提供请求方法，并同样支持取消、`cancelKey` 互斥与作用域自动取消。
