# @vueboot/composables

## 1.1.2

### Patch Changes

- 558d830: `@vueboot/composables/use-http` 子路径的 Promise 风格入口由 `useSyncHttp` 更名为 `useHttpPromise`，随下一个补丁版本（`1.1.2`）与其他补丁一并发布。更名原因：原名中的 `Sync` 容易被误解为同步（阻塞式）请求，而该入口实际返回 Promise，`useHttpPromise` 直接表明其返回 Promise 的调用形态，与响应式风格的 `useHttp` 形成明确对照。为遵守 `1.x` 不删除 / 不改名公共导出的约定，旧名 `useSyncHttp` 与类型 `UseSyncHttp` / `UseSyncHttpOptions` 保留为 `@deprecated` 兼容别名（`UseHttpPromise` / `UseHttpPromiseOptions` 为规范名称），行为与 `useHttpPromise` 完全一致，计划在 `2.0.0` 移除。SSR 默认实例告警文案同步改为提示 `useHttpPromise`；同步更新 `README.md`、`docs/API.md`、`docs/http.md`、`docs/design.md`、`AGENTS.md` 与测试。
