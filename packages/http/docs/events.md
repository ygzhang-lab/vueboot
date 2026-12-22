# 事件订阅管理

← [VueBoot](../../../README.md) · [HTTP 使用指南（README）](../README.md) · [接口参考（API）](./API.md)

`Session` 提供 8 个会话事件与 1 个独立的只读视图订阅通道。本文说明每个事件的语义、派发顺序、失败分级与订阅清理方式。

## 8 个会话事件

`SessionEventType` 固定为 8 个，`SessionEventPayload` 形状不变；时间边界不会新增事件类型。

| 事件 | 触发时机 | `reason` 示例 |
| --- | --- | --- |
| `hydrate` | 从持久化恢复成功 | `"storage-restore"` |
| `login` | 从无 token 到有（也含跨 tab 同步到新登录） | 业务传入 / `"external-sync"` |
| `refresh` | 已有 token 被替换（含跨 tab 同步） | 业务传入 / `"external-sync"` |
| `expire` | accessToken 到期，按 `expiresAt` 精确调度，同一 token 只派发一次 | `"access token expired"` |
| `invalid` | 会话被判定失效（如服务端 401 刷新失败，或 `proactive` / `bootstrap` 刷新失败且 accessToken 已不可用） | `"refresh failed: unauthorized"` 等 |
| `clear` | 手动登出（默认 `"logout"`）或外部登出（`"external-sync"`） | `"logout"` / `"external-sync"` |
| `change` | 总汇事件：除 `refresh-failed` 外的每个事件之后追加派发一次；时间边界本身不触发 | 与源事件相同 |
| `refresh-failed` | 任意刷新失败只派发一次（共享 inflight 内） | 并发原因用 `+` 汇总，如 `"proactive+unauthorized"` |

### `SessionEventPayload`

```ts
interface SessionEventPayload {
  type: SessionEventType;
  snapshot: TokenSnapshot;
  previous: TokenSnapshot | null;
  /** 并发 refresh-failed 时可能是 "proactive+unauthorized" */
  reason?: string;
  /** invalid / refresh-failed 携带，已脱敏 */
  error?: unknown;
  /**
   * invalid / refresh-failed 携带：本次失败是否可能自愈
   * - true：客户端主动刷新（bootstrap / proactive）遇到瞬态失败（network / timeout / HTTP >= 500）
   * - false：权威失效（unauthorized）、本地凭据缺失或非瞬态错误
   * - undefined：未经判定（如手动 markInvalid）
   */
  recoverable?: boolean;
}
```

- `error` 经脱敏处理：AxiosError 只保留 `isAxiosError` / `name` / `message` / `code` / `status` / `response.{ status, statusText, data }`，不会带出 `Authorization`；属性读取抛错的外部错误原样透传且不会中断派发。
- `snapshot` 是当前状态浅拷贝；`previous` 是写入前的快照（`refresh-failed` 为 `null`）。两者都是完整 `TokenSnapshot`，**包含 `accessToken` / `refreshToken` 原文**；事件订阅者会直接拿到凭据，不要把整个 payload 输出到日志、埋点或错误上报，只读展示请改用 `getViewState()` / `subscribeView()`（`1.1.0` 强化警示，`2.0.0` 再评估拆分脱敏事件视图）。

## 派发顺序

```text
状态写入完成
  → 具体事件（hydrate / login / refresh / expire / clear）
  → change（追加总汇，refresh-failed 除外）
  → subscribeView 订阅者（只读视图）
```

- `invalid` 的序列固定为 `invalid` → `change` → `refresh-failed`，不得调换；`invalid` 与 `refresh-failed` **不通知视图订阅者**；
- `refresh-failed` 直接派发，不触发 `change`，也不通知视图；
- 仅由时间推移跨过边界（accessToken `expiring`、refreshToken `expiring` / `expired`）只通知视图，不派发 `change`；accessToken 实际到期仍保留一次 `expire` → `change` → 视图通知；
- 手动 `markInvalid(reason, error?)` 不判定 `recoverable`（保持 `undefined`）；
- 手动 `markExpired()` 对同一 token 只派发一次 `expire`。

## `recoverable` 失败分级

`invalid` / `refresh-failed` 默认判定：

| 条件 | 取值 |
| --- | --- |
| `reasons` 含 `unauthorized` | `false` |
| 错误 `kind` 为 `network` / `timeout` | `true` |
| 错误 `kind` 为 `http` 且 `status >= 500` | `true` |
| 其它（`business` / `canceled` / `unknown` / 本地无凭据） | `false` |

自定义判定：

```ts
createHttp({
  baseURL: "/api",
  refresh,
  isRecoverableError: (error, reasons) => {
    // 例如把 401 后的网络超时也视为可自愈
    const normalized = error as NormalizedError | undefined;
    if (normalized?.kind === "timeout") return true;
    return !reasons.includes("unauthorized");
  },
});
```

- 回调抛错按 `false` 处理；返回值只认严格 `true`；
- `reasons` 是本次刷新所有参与原因（并发时可能多于一个）。

## 订阅与取消

```ts
const handler = (payload: SessionEventPayload) => {
  console.log("登录成功", payload.snapshot.sessionId);
};
const off = session.on("login", handler);

off(); // 取消订阅，可重复调用
session.off("login", handler); // 等价取消方式
```

约束：

- `on(type, listener)`：未知事件类型或 `listener` 非函数抛 `TypeError`；
- `off(type, listener)`：未知事件类型或非函数 `listener` 静默忽略；
- 同一 event 类型内部用 `Set` 保存 listener，同一函数重复注册只保留一份；
- 事件回调抛出的异常**逐个隔离**，一个订阅者抛错不影响其他订阅者或状态写入；
- `dispose()` 清空全部事件与视图订阅，不再派发。

### 订阅时机（启动恢复）

事件是非重放的一次性通知：`session.restore()` 期间产生的 `hydrate`、`bootstrap` 刷新以及刷新失败事件，只会派发给当时已注册的监听器。常见错误是在 `main.ts` 里先 `await session.restore()` 再注册监听，导致启动阶段事件全部错过。

- 首屏状态用 `await session.restore()` 返回的 `RestoreResult` 与 `session.getViewState()` 判断；
- 必须在启动阶段响应的副作用（如记录启动刷新失败、上报 `invalid`）应在 `restore()` **之前**注册模块级订阅；
- 路由跳转这类依赖路由实例的副作用可以等挂载后再注册，由首屏守卫读取 `authenticated` 兜底。

## 与只读视图订阅的配合

| 需求 | 选择 |
| --- | --- |
| 界面登录态、路由守卫状态、过期提示 | `getViewState()` + `subscribeView()`（不含 token，按 7 个字段去重，覆盖时间边界） |
| 事件原因、脱敏错误、`recoverable` 分级、刷新失败分流、埋点 | `session.on()`（完整 `SessionEventPayload`） |
| 处理刷新失败 / 登录失效 | 必须订阅 `invalid` / `refresh-failed`（它们不通知视图）或使用 `afterSettled` 插槽 |
| 两者并存 | 视图用于展示，事件用于副作用编排；不要在视图回调里同步写会话，避免嵌套通知 |

```ts
// 展示：只更新界面状态
const stopView = session.subscribeView((view) => {
  uiState.authenticated = view.authenticated;
  uiState.expiring = view.tokenStatus === "expiring";
});

// 副作用：按 recoverable 分流
const offInvalid = session.on("invalid", (payload) => {
  if (payload.recoverable) {
    toast("网络波动，请稍后重试");
    return;
  }
  router.replace({ name: "login" });
});

// 应用卸载 / 作用域销毁时清理
stopView();
offInvalid();
```

### 在 Vue 3 组件中管理订阅

在 `onMounted` / 作用域内注册，把取消函数交给 `onScopeDispose`（或 `onUnmounted`）统一清理；单例 session 的订阅建议集中在应用级模块或根组件，而不是每个页面重复订阅：

```ts
import { onScopeDispose } from "vue";
import type { SessionEventPayload } from "@vueboot/http";
import { session } from "@/api/http";

export function useSessionEvents(handlers: {
  onInvalid?: (payload: SessionEventPayload) => void;
}) {
  const stops: Array<() => void> = [];
  if (handlers.onInvalid) stops.push(session.on("invalid", handlers.onInvalid));
  onScopeDispose(() => {
    for (const stop of stops) stop();
  });
}
```

### 常见订阅模式

1. **登录失效跳转**：只在 `invalid` 且 `recoverable !== true` 时清理本地用户信息并跳转登录；`recoverable === true` 时提示重试，避免网络抖动踢人下线。跳转前先判断当前路由与目标路由，避免并发多个 401 触发重复 `router.replace`；
2. **跨 tab 同步提示**：监听 `login` / `refresh` / `clear` 的 `reason === "external-sync"`，同步刷新 Pinia 中的用户镜像或弹窗提示。`session` 只同步 token 与视图，不会同步业务 `profile`：收到 `external-sync` 登录 / 刷新（或 `sessionId` 变化）时应重新拉取用户信息，收到 `clear` 时清空本地镜像；
3. **埋点与日志**：在 `login` / `refresh` / `refresh-failed` 中记录事件原因与耗时，不要序列化整个 `payload`（`snapshot` / `previous` 含完整 token），只挑白名单字段（如 `type`、`reason`、`recoverable`、`snapshot.sessionId`）；
4. **避免循环副作用**：不要在事件回调里同步调用 `login` / `setTokens` / `logout` 以外的高频写操作，防止事件重入与视图嵌套通知；需要编排复杂逻辑时交给异步队列或 Pinia action。

```ts
import { session } from "@/api/http";
import { useAuthStore } from "@/stores/auth";

// 跨 tab 登录 / 切换账号后重载用户镜像（不保存 token）
session.on("login", (payload) => {
  const auth = useAuthStore();
  if (payload.reason === "external-sync") {
    void auth.reloadProfile();
  }
});
session.on("clear", () => {
  useAuthStore().resetLocal();
});
```

## 事件与存储跨 tab 的关系

- 跨 tab 同步到新快照时：之前无 accessToken 派发 `login`，已有 accessToken 派发 `refresh`（`reason: "external-sync"`），并清空失败冷却；
- 其他 tab 清空存储时派发 `clear`（`reason: "external-sync"`）；快照 `version` 不大于当前版本时忽略；
- 详见 [跨 Tab 状态管理](./cross-tab.md)。

## 相关文档

- [会话管理](./session.md)：状态模型与刷新编排；
- [接口参考（API）](./API.md)：事件表、`recoverable` 与 `restore()` 返回值；
- [跨 Tab 状态管理](./cross-tab.md)。