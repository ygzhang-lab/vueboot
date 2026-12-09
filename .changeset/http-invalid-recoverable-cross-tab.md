---
"@vueboot/http": minor
"@vueboot/event": minor
"@vueboot/composables": minor
"@vueboot/mapper": minor
"@vueboot/helper": minor
---

`@vueboot/http` 会话刷新可靠性加固（0.7.0）：

- `invalid` / `refresh-failed` 事件的 payload 新增脱敏 `error` 与 `recoverable`，
  业务可区分客户端主动刷新的瞬态失败（network / timeout / HTTP >= 500）与服务端权威失效，
  避免网络抖动把用户踢回登录页。
- `SessionOptions` / `CreateHttpOptions` 新增可选 `isRecoverableError(error, reasons)`，
  可覆盖默认瞬态判定；只认严格 `true`，回调抛错按 `false` 处理。
- `markInvalid` 支持携带 `error`（`markInvalid(reason, error?)`），统一脱敏后写入 payload；
  事件派发顺序保持 `invalid` → `change` → `refresh-failed` 不变。
- 修复 `bootstrap` 刷新失败污染认证冷却的问题：失败不再写入 `unauthorized` 冷却，
  `isCoolingDown("bootstrap")` 恒为 `false`，同一 tab 的 401 刷新可立即重试。
- 新增跨 tab 刷新单飞：启用 Web Locks 时同一存储的多个 tab 串行刷新，
  锁内重读存储并直接采纳更新的快照；无 `navigator.locks` 时保持原有行为。
  新增可选 `refreshLockName`（`string | false`），`createHttp` 按 `storage.key` 派生；
  显式配置锁名但 `storage: false` 时锁不会生效，开发期给出提示。