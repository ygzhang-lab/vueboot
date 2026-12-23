# Session 状态恢复与管理

← [VueBoot](../../../README.md) · [HTTP 使用指南（README）](../README.md) · [接口参考（API）](./API.md)

`Session` 是 token 的唯一数据源，负责状态判定、事件派发、持久化、启动恢复、刷新编排、过期调度与只读视图。本文说明它的工作流程与边界；完整方法签名见 [API.md](./API.md)。

## 两种使用方式

```ts
// 方式一：通过 createHttp 装配（推荐，同时获得 http / refreshHttp）
const { session, http, refreshHttp, dispose } = createHttp({
  baseURL: "/api",
  refresh,
});

// 方式二：单独实例化（只管理会话状态，不装配 axios；刷新回调为位置参数）
import { Session } from "@vueboot/http";

const session = new Session({
  refreshTimeoutMs: 0, // 测试时可关闭真实定时器
  refresh: async (refreshToken, signal, reason) => {
    const res = await fetch("/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
      signal,
    });
    const data = await res.json();
    return { accessToken: data.access_token, expiresIn: data.expires_in };
  },
});
```

两种方式构造的是同一个 `Session` 类；区别只在 `refresh` 参数形式：

- `createHttp` 的 `refresh`：对象参数 `({ http, refreshToken, signal, reason }) => Promise<AuthTokens>`；
- `Session` 的 `refresh`（`SessionRefresh`）：位置参数 `(refreshToken, signal, reason) => Promise<AuthTokens>`。

## 时间单位约定

- **秒**：`AuthTokens.expiresIn` / `expiresAt`、`refreshExpiresIn` / `refreshExpiresAt`；快照里的 `expiresAt` / `refreshExpiresAt`（秒级 Unix 时间戳）。
- **毫秒**：`refreshBeforeExpirationMs`、`refreshTimeoutMs`、`refreshCooldownMs`、`proactiveCooldownMs`、`expiringThresholdMs`（默认 `60_000`）。
- `expiresAt` 优先于 `expiresIn`；`refreshExpiresAt` 优先于 `refreshExpiresIn`。

## 状态模型

### accessToken 五态（`getStatus()`）

| 状态 | 条件 | `isAuthenticated()` |
| --- | --- | --- |
| `anonymous` | 无 accessToken 且无 refreshToken | ❌ |
| `expired` | 无 accessToken 但有 refreshToken；或有 accessToken 但已到期 | ❌ |
| `valid` | 有 accessToken，剩余时间 > 阈值 | ✅ |
| `expiring` | 有 accessToken，剩余时间 ≤ 阈值 | ✅ |
| `unknown` | 有 accessToken 但没有 `expiresAt`（交给 401 兜底） | ✅ |

- `isAuthenticated()` 等价于 `valid` / `expiring` / `unknown`，路由守卫使用它；
- `isAccessTokenValid()` 等价于「有 accessToken 且状态不为 `expired`」；
- 阈值参数非有限数时回落默认阈值；空字符串 `accessToken` 视为缺失（`login` / `setTokens` 会抛错）；水合快照中的空字符串 token 视为缺失，不会生成 `Bearer `。

### refreshToken 状态（`getRefreshTokenStatus()`）

| 状态 | 条件 |
| --- | --- |
| `missing` | 本地没有 refreshToken（cookie 模式或未登录） |
| `valid` | 有 `refreshExpiresAt` 且剩余时间 > 阈值 |
| `expiring` | 剩余时间 ≤ 阈值（默认 `expiringThresholdMs`） |
| `expired` | 已到 `refreshExpiresAt` |
| `unknown` | 有 refreshToken 但后端未下发过期时间 |

- 非 cookie 模式下 refreshToken 已过期时，`refresh()` 不发起网络请求，直接失败并派发 `invalid`；
- `refreshExpiresAt` 与 `refreshToken` 成对维护：本次给了 refreshToken 却没给过期信息时清空旧过期时间；两者都没给（只续期 accessToken）时保留旧值；
- cookie 模式以浏览器 cookie 为准，插件不做本地过期拦截。

## 写入 token：`login` / `setTokens` / `updateTokens` / `clear`

```ts
// 登录成功：从无 token 到有，生成新的 sessionId，清空冷却
session.login({
  accessToken: "access-token",
  refreshToken: "refresh-token",
  expiresIn: 3_600,
});

// 局部更新（调试 / 外部续期）：派发 refresh，不换 sessionId
session.updateTokens({ accessToken: "new-access", expiresIn: 3_600 });

// 手动登出 / 清理：写 null 到存储，派发 clear
session.logout(); // 等价于 clear("logout")
```

规则：

- `login` / `setTokens` 对非对象 `tokens`（含数组）或缺少 `accessToken` 抛 `TypeError`；负数 `expiresIn` / `refreshExpiresIn` 抛 `RangeError`；`disposed` 状态抛 `Error`。
- `setTokens` 支持 `{ event: "login" | "refresh", reason }`；不传 `event` 时根据之前是否有 accessToken 自动选择。
- `login` 生成新的 `sessionId`；`refresh` 沿用旧 `sessionId`，避免把旧请求重放到新会话上；`cookieMode` 下首次拿到 token（bootstrap / refresh）也会补发。
- `updateTokens(partial, reason?)` 先校验参数对象、再校验是否已有 token；`tokenType` / `accessToken` 非字符串抛 `TypeError`；不会生成新 `sessionId`。
- `refreshToken` 显式传空字符串、`null` 或非字符串值会移除旧的 refreshToken；只有缺省（`undefined`）才沿用旧值。
- `clear()` 写 `null` 到存储（其他 tab 才能感知登出）、取消过期定时器、派发 `clear`。

## `sessionId` 与 `version` 工作机制

`sessionId` 与 `version` 都是快照与 `SessionView` 中的只读字段，随快照持久化，但回答的问题不同：

| 标识 | 回答的问题 | 变化时机 | 主要用途 |
| --- | --- | --- | --- |
| `sessionId` | 当前是哪一次登录会话 / 哪个账号身份 | `login` / 切号生成新值；`refresh`、`updateTokens` 沿用；`logout` / `clear` 清除 | 识别账号切换与跨 tab 重新登录，丢弃旧身份的业务状态与异步结果 |
| `version` | 这份会话状态有多新 | 每次状态写入、水合与刷新都会推进 | 水合竞态、刷新代际、跨 tab 防回退、JWT 重放守卫 |

### `sessionId` 的生成与变化时机

`createSessionId()` 优先使用 `crypto.randomUUID()`，环境不可用时退回「时间戳 + 随机串」；每次生成都是新值，不会复用已有标识。

| 场景 | `sessionId` 行为 |
| --- | --- |
| `login()`；`setTokens(tokens, { event: "login" })` | 生成新的 `sessionId`（切换账号、重新登录） |
| `refresh()`（主动 / 401 / `bootstrap`）；`setTokens(tokens, { event: "refresh" })` | 沿用当前 `sessionId`；此前没有（如 `cookieMode` 首次拿到 token）时补发 |
| `updateTokens()` | 沿用，不生成新值 |
| `logout()` / `clear()` | 清除，`getSessionId()` 返回 `undefined` |
| `restore()` 水合 | 快照带 `sessionId` 时原样沿用；旧版本快照缺该字段，或 `separate` 策略主 key 缺失 / 过期、仅从独立 refresh key 恢复出兜底快照时，补发新值 |
| 跨 tab 同步 | 采纳同一存储快照中的同一个 `sessionId`；其他 tab `login` / 切号后，本 tab 同步为新值 |
| 关闭页面后再次进入 | 快照未超出 `maxAgeMs`（默认 30 天）且带有 `sessionId` 时保持不变；token 过期后由 `refresh` 续期也不会更换 `sessionId` |

默认 `same` / `omit` 策略共用 `localStorage` 的同一 `storage.key`，同域多个 tab 的已登录会话拥有同一个 `sessionId`；`storage: false`、按 tab 隔离的存储（如 `sessionStorage`）或不同 `storage.key` 下各 tab 独立，不共享。`sessionId` 标识的是**登录会话**，不是标签页。

### `version` 的生成与用途

- 每次状态写入调用 `nextVersion()`：`Math.max(上一版本 + 1, Date.now())`，单调递增且大致反映写入时间；接近 `Number.MAX_SAFE_INTEGER` 时回退 `Date.now()`，避免饱和。
- 读取快照时 `normalizeVersion()` 只接受 `< Number.MAX_SAFE_INTEGER` 的非负安全整数，损坏 / 篡改值按 `0` 处理；水合时取 `Math.max(快照版本, 本地已有版本 + 1)`。
- 内部守卫：
  1. **水合竞态**：慢存储读取返回时，若本地已产生更新状态（如期间已登录或登出），不覆盖本地状态；
  2. **刷新代际**：`refresh()` 发起前记录 `versionBefore`，请求返回后 `version` 已变（登出、重新登录、跨 tab 同步）就丢弃刷新结果；
  3. **跨 tab 采纳**：只采纳 `version` 更大的外部快照，旧数据不会把新会话回退；
  4. **跨 tab 刷新锁**：锁内先重读存储，命中更大版本且含可用 `accessToken` 的快照时直接采纳，不重复刷新；
  5. **JWT 重放守卫**：请求发出时绑定 `_tokenVersion`；401 返回时若版本已变化，不再发起刷新，只在同一会话内按当前 token 重放可重放请求。

`version` 在每次刷新、恢复水合或跨 tab 同步时都会变化，**不能**用它判断是否切换了账号；识别身份变化请比较 `sessionId`。

### 业务应用使用场景

#### 识别账号切换并重置业务状态

`session` 只同步 token 与会话视图，不包含业务 `profile`、Pinia store 或接口缓存。业务侧应以 `sessionId` 作为当前用户身份的 key：启动时读取初始值，之后通过 `subscribeView()` 或 `session.on()` 比较变化，覆盖三种迁移：

- `undefined → string`：从未登录进入登录态；
- `string → string`：同 tab 或跨 tab 切换账号 / 重新登录；
- `string → undefined`：登出或跨 tab 登出。

```ts
import { session } from "@/api/http";
import { useUserStore } from "@/stores/user";

let currentSessionId = session.getViewState().sessionId;

function onIdentityChange(nextSessionId: string | undefined) {
  if (nextSessionId === currentSessionId) return;
  currentSessionId = nextSessionId;
  // 清理上一个身份的业务状态，再按需加载新身份数据
  useUserStore().$reset();
  if (nextSessionId) {
    useUserStore().loadProfile();
  }
}

const stop = session.subscribeView((view) => onIdentityChange(view.sessionId));
```

跨 tab 的同步事件按此前是否有 `accessToken` 派发为 `login` / `refresh`（`reason: "external-sync"`），并不是专门的切号事件，因此应以 `sessionId` 是否变化为准，不要只根据事件名判断。

#### 丢弃旧身份的异步耗时操作结果

导出报表、批量提交、长轮询、文件上传 / 解析、WebSocket 推送、定时器回调等耗时操作，发起时属于账号 A，完成时可能已经切到账号 B（同 tab 切号、跨 tab 登录、登出）。这类结果不应写入当前账号的界面、store 或缓存，也不应弹出旧账号的 toast 或触发跳转。

做法是发起时捕获身份，在结果落地前再次比对；身份已变化就丢弃：

```ts
// 应用级身份纪元：sessionId 每次变化（含 登录 → 登出 → 匿名）都递增，
// 覆盖「匿名发起、期间登录又登出导致 sessionId 回到 undefined」的往返
let identityEpoch = 0;
let lastSessionId = session.getViewState().sessionId;
session.subscribeView((view) => {
  if (view.sessionId !== lastSessionId) {
    lastSessionId = view.sessionId;
    identityEpoch += 1;
  }
});

async function loadReport() {
  const startedEpoch = identityEpoch;
  const controller = new AbortController();
  const data = await exportReport({ signal: controller.signal });
  if (startedEpoch !== identityEpoch) {
    // 身份已变化：丢弃结果，不写入界面 / store / 缓存，不弹 toast、不跳转
    return;
  }
  renderReport(data);
}
```

要点：

- **最终比对不可省略**：取消请求只是优化（`useHttp` 的 `cancelKey`、作用域自动取消或自建 `AbortController`），请求可能在取消前已完成并进入微任务；WebSocket、定时器、本地解析等也无法靠取消保证。
- **在写入前比对**：结果落地到 store、列表、缓存、toast、路由跳转或埋点身份字段之前都要检查；也可以把 `sessionId` 作为缓存 key 的一部分（例如拼接 `sessionId` 与请求 URL），避免旧账号缓存命中新账号。
- **匿名发起用业务纪元**：允许未登录时发起操作时，只比较 `undefined === undefined` 会漏掉「匿名 → 登录 → 登出」的往返，应使用上面的 `identityEpoch`（或自建单调序号）；仅登录后发起的操作直接比较 `session.getSessionId()` 也可以。
- **JWT 重放已由插件守卫**：内置 JWT 插件已用 `_sessionId` / `_tokenVersion` 阻止旧请求重放到新会话；业务只需负责自己的非请求异步流程与业务状态缓存。
- **不是安全边界**：`sessionId` 是客户端标识，服务端不能据此做鉴权或防重放；持久化快照本身可被同源脚本改写。丢弃旧结果解决的是界面与状态串号，访问控制仍以服务端校验 token / cookie 为准。

### 常见误区

- **`version` 变了不等于换账号**：刷新、水合恢复都会推进 `version`，`sessionId` 才代表登录身份。
- **关闭页面次日恢复通常不换 `sessionId`**：快照未过期且带 `sessionId` 时沿用；旧快照缺字段、`separate` 策略只恢复出 refresh key、存储被清空或换了存储 key 时才会补发新值，业务应把它视为正常的身份变化信号并清理旧状态。
- **订阅前先读初始值**：`subscribeView()` 不立即回调，`restore()` 期间的事件不会补发；首屏用 `getViewState().sessionId`。
- **跨 tab 不会自动同步业务数据**：`session` 只同步 token 与会话视图，业务 profile / store 需在 `sessionId` 变化后自行重载。
- **多 tab 是否共享取决于存储配置**：`storage: false`、`sessionStorage`、不同 `storage.key` 时各 tab 的 `sessionId` 相互独立。

## 启动恢复：`restore()` / `probe()`

`restore()` 完成四件事：水合持久化快照 → 安装跨 tab 订阅与过期调度 → 按状态静默刷新 → 返回恢复结果。存储 `read` 失败、刷新失败、`cookieProbe` 读取抛错都会折算成结果；但自定义 `SessionStorage.subscribe` 自身抛出的异常不在捕获范围内，会从 `restore()` 抛出（内置存储适配器不会抛）；该次失败不会标记副作用已安装，后续 `restore()` 会重试订阅。可重复调用，`dispose()` 后直接返回当前状态。

```ts
// src/main.ts
import { createApp } from "vue";
import App from "./App.vue";
import { router } from "./router";
import { session } from "./api/http";

async function bootstrap() {
  const result = await session.restore();
  if (import.meta.env.DEV) {
    console.info("[auth] restore:", result.status, result.refresh);
  }

  router.beforeEach((to) =>
    to.meta.public || session.isAuthenticated() ? true : { name: "login" },
  );

  createApp(App).use(router).mount("#app");
}

void bootstrap();
```

### `RestoreResult`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `status` | `"anonymous" \| "authenticated" \| "refreshed" \| "expired"` | 身份恢复结果；`authenticated` 允许“刷新失败但 token 仍可用” |
| `tokenStatus` | `TokenStatus` | 当前 token 状态 |
| `refresh` | `"not-needed" \| "no-handler" \| "no-token" \| "succeeded" \| "failed"` | 本次刷新尝试的结果 |
| `authenticated` | `boolean` | 等价于 `isAuthenticated()`，判断能否访问受保护页面应使用它 |
| `error?` | `unknown` | `refresh` 为 `failed` / `no-handler` / `no-token` 时的原始错误，已脱敏 |

> `status` **不等于**刷新结果。刷新失败但 token 仍在有效期时，`status` 是 `authenticated`、`refresh` 是 `failed`，会话继续可用，等真正过期后由 401 兜底。不要用 `status === "expired"` 推断「刷新失败」。刷新成功但后端返回了已过期 token 时，`refresh` 是 `succeeded` 而 `status` 是 `expired`。

恢复决策：

- `anonymous`：非 cookie 模式直接返回；`cookieMode` 且 `cookieProbe: true`（即 `probe()`）才尝试一次刷新；
- `valid`：不刷新，直接 `authenticated`；
- `expiring` / `expired` / `unknown`：尝试一次 `bootstrap` 刷新；失败但 token 仍可用则保持 `authenticated`。

```ts
// cookie 模式的按需会话探测
const result = await session.probe(); // 等价于 restore({ cookieProbe: true })
```

### 并发调用语义

同一 `Session` 内重叠的 `restore()` / `probe()` 共享同一恢复事务；事务只计算一次结算结果，每个调用方获得字段值一致但**各自独立的 `RestoreResult` 对象**（对象引用不同，顶层字段可独立修改；`error` 为脱敏后的原对象引用，不深拷贝）。

- **意图决定语义，而非到达顺序**：事务由首个恢复调用创建，后续调用加入。事务中存在任意 `probe()` 或 `restore({ cookieProbe: true })` 意图时，整个事务按探测语义决策；即使普通 `restore()` 先发起，后到的 `probe()` 也能在事务决策前升级本次事务。`probe()` 先发起时，并发的普通 `restore()` 同样加入该探测事务并得到一致结果。已完成决策的旧事务（即使其 Promise 尚未通知完成）不会被 `probe()` 加入，`probe()` 会发起新的探测事务。
- **两种存储模式共用同一规则，模式只影响匿名时能否实际探测**：
  - `same` 模式匿名：没有可探测的 cookie 凭据，事务内所有 `restore()` / `probe()` 均返回 `anonymous` / `not-needed`，不发起刷新；
  - `cookieMode` 匿名：事务一旦包含 `probe` 意图，即执行一次 `bootstrap` 刷新，事务内所有调用方等待并返回同一结算结果；
  - `valid` / `expiring` / `expired` / `unknown`：两种模式下事务都共享同一结算；需要刷新时只发起一次 `bootstrap` 刷新，失败副作用只派发一次。
- **底层副作用并发安全**：并发调用共享同一次 `storage.read()`（只读一次存储）；跨 tab 订阅与过期调度只安装一次；刷新仍共享 `refresh()` 的 inflight。每次构造 `RestoreResult` 时只采样一次 `tokenStatus` 并派生 `status` / `authenticated`（刷新前的状态判定与刷新后的结果采样分别进行），保证结果字段内部自洽。
- **一致性边界**：只覆盖重叠并发调用。事务结算后立即清除，不缓存结果；`cookieMode` 匿名下结算后再次单独调用 `restore()` 仍立即返回 `anonymous`，之后单独调用 `probe()` 仍会自行探测。顺序调用（尤其前一次 `bootstrap` 刷新已失败结束后）会重新评估状态并再次尝试刷新；`bootstrap` 失败不写认证冷却。
- **并发期间的状态变化**：事务内发生登录 / 登出 / 跨 tab 同步时，既有 `version` 守卫不变，事务按结算时的当前状态生成一次结果，同事务所有调用方一致；不承诺对抗结算后发生的后续状态修改。`dispose()` 中断在途刷新时，所有等待方一致得到失败结算结果。

### 仅 API-KEY 模式

仅 API-KEY（`jwt: false` + `apiKey`）且不手动调用 `login` / `setTokens` 时：

- `restore()` 读到空快照，`status` 为 `"anonymous"`、`authenticated` 为 `false`；
- 仍会安装存储订阅与过期调度（纯开销）；
- 路由守卫与登录失效跳转应使用业务自身的登录标志，而不是 `session.isAuthenticated()` / `invalid` 事件。

### 订阅时机

`restore()` 期间触发的 `hydrate` 与 `bootstrap` 刷新事件只会派发给**调用 `restore()` 之前**已注册的监听器，之后订阅不会补发。首屏状态请以 `RestoreResult`（尤其是 `authenticated` / `refresh` / `error`）和 `getViewState()` 为准；如果启动阶段就需要处理 `invalid` 等副作用，应在 `restore()` 之前注册模块级订阅，而不是等挂载后再订阅。

## 刷新编排：`refresh()` 与自动触发

### 刷新原因

| 原因 | 触发点 |
| --- | --- |
| `bootstrap` | `restore()` / `probe()` 启动恢复 |
| `proactive` | JWT 请求拦截器发现 accessToken 临近过期（`refreshBeforeExpirationMs`，默认 60s），且不在 `proactive` 冷却中 |
| `unauthorized` | 响应失败被 `refreshWhen` 判定为认证失效（默认 HTTP 401 或业务码 401） |

也可以手动调用 `session.refresh(reason?)`（默认 `proactive`）。

### 刷新流程

1. 若已有刷新在途，合并到同一 inflight（单飞），把本次原因记入参与原因集合；
2. 检查冷却（`bootstrap` 可绕过冷却）；未配置刷新回调 / 非 cookie 模式无 refreshToken / refreshToken 已过期 → 直接失败；
3. 启用跨 tab 锁时先获取同名 Web Lock，锁内重读存储（详见 [跨 tab 状态管理](./cross-tab.md)）；
4. 调用刷新回调，受 `refreshTimeoutMs`（默认 10s）约束；超时 abort `signal` 并以 `kind: "timeout"` 拒绝；
5. 版本守卫：刷新返回时会话 `version` 已变化（登出 / 重新登录 / 跨 tab 同步）→ 丢弃结果，返回当前快照；
6. 缺 `expiresAt` / `expiresIn` 时，仅当旧 `expiresAt` 仍在未来才沿用；旧值已过期时保持 `unknown`，不会刷新成功后立即判过期（该规则只作用于 `refresh()` 路径）；
7. 写入 token、派发 `refresh`、清空两种失败冷却。

### 刷新失败副作用

- 保留**原始错误**交给业务（重放场景返回原始 401，不返回刷新错误）；
- `invalid` 判定：
  - `unauthorized`：服务端权威失效，只要本地还有 token 就派发 `invalid`；
  - `proactive` / `bootstrap`：只在 accessToken 已不可用且本地仍有 token 时才派发 `invalid`，避免网络抖动把仍可用的会话踢下线；
  - 本地已无任何 token 时不派发；
- 无论是否 `invalid`，失败共享 inflight 只派发一次 `refresh-failed`；
- 派发顺序固定为 `invalid` → `change` → `refresh-failed`；
- **不自动登出**：是否跳转登录页由业务订阅 `invalid` 决定。

### 刷新失败后的业务处理

- `recoverable === true`：网络抖动 / 超时 / 5xx 等瞬态失败，保留登录态并提示稍后重试；后续请求（临近过期主动刷新或 401）仍会再次尝试；
- `recoverable === false`：`unauthorized` 权威失效或非瞬态失败，按业务策略清理本地用户信息并跳转登录页；
- 重放场景下原请求收到的是**原始 401 错误**，不是刷新错误；如果 `unauthorized` 刷新失败，`invalid` 已先于请求结果派发；
- 冷却期内再次触发刷新会立即失败（`proactive` 3s / `unauthorized` 10s），需要用户主动重试时可调用 `session.resetCooldown()` 后再调用 `session.refresh("unauthorized")`。

```ts
import { session } from "@/api/http";
// toast / router 为业务侧的提示与路由实例

const off = session.on("invalid", (payload) => {
  if (payload.recoverable) {
    toast("网络波动，请稍后重试");
    return;
  }
  router.replace({ name: "login" });
});
```

### 冷却

| 失败原因 | 冷却 | 说明 |
| --- | --- | --- |
| `proactive` | `proactiveCooldownMs`，默认 3s | 不阻塞 401 刷新 |
| `unauthorized` | `refreshCooldownMs`，默认 10s | 只由 `unauthorized` 失败写入 |
| `bootstrap` | 无 | 失败不写入认证冷却；`isCoolingDown("bootstrap")` 恒为 `false` |

- 冷却期内再次调用 `refresh()` 会立即以 `Error`（带 `kind: "unknown"`，文案「Session expired, please try again later」）拒绝；
- 并发刷新失败时按**所有参与原因**记录冷却，`refresh-failed.reason` 用 `+` 汇总（如 `"proactive+unauthorized"`）；`bootstrap+unauthorized` 并发失败仍记 unauthorized 冷却；
- 任意一次刷新成功、重新登录（`login`）、跨 tab 同步到新 token 都会清空冷却；
- `resetCooldown()` 可手动清除两种失败冷却（调试 / 立即重试）。

### `recoverable` 失败分级

`invalid` / `refresh-failed` 的 payload 带脱敏 `error` 与 `recoverable`：

| 条件 | 默认取值 |
| --- | --- |
| `reasons` 含 `unauthorized` | `false` |
| 错误 `kind` 为 `network` / `timeout` | `true` |
| 错误 `kind` 为 `http` 且 `status >= 500` | `true` |
| 其它（`business` / `canceled` / `unknown` / 本地无凭据） | `false` |

传 `isRecoverableError(error, reasons)` 可覆盖判定，只认严格 `true`，回调抛错按 `false` 处理。详见 [事件订阅管理](./events.md)。

### `refreshWhen` 判定

默认规则：`status === 401` 或业务码 `401`（数字 / 字符串都算，按 `String()` 比较）。自定义：

```ts
createHttp({
  baseURL: "/api",
  refresh,
  refreshWhen: ({ status, code }) =>
    status === 401 || code === 10001 || code === "TOKEN_EXPIRED",
});
```

- `AuthFailure.status` 只在 HTTP 错误时有值，`code` 只在业务失败（HTTP 2xx）时有值，`data` 是原始响应体或信封；
- **不会进入判定**：网络错误、超时、取消（没有拿到响应）；`skipAuth` / `skipRefresh` / 已标记 `_retry` 的请求；跨域绝对 URL 的失败（未开启 `allowCrossOriginAuth` 时）；
- 判定回调抛错按 `false` 处理，且不覆盖原始错误；
- 主动刷新（`proactive`）不经过 `refreshWhen`。

### 重放与幂等 method

| 场景 | 行为 |
| --- | --- |
| 幂等请求（`GET` / `HEAD` / `OPTIONS`）+ 判定为刷新 | 刷新后带新 token 重放一次 |
| 非幂等请求，未开启 `retryOnUnauthorized` / `retryUnauthorized` | 不重放 |
| 非幂等请求 + HTTP 401（默认规则） | 刷新 token（`unauthorized`），但不重放，原错误返回 |
| 非幂等请求 + 默认规则命中的业务码 401（HTTP 200 + `code: 401`） | 既不刷新也不重放（更可能是业务拒绝）；自定义 `refreshWhen` 明确判定时才刷新，依旧不重放 |
| 请求级 `retryUnauthorized: true` 或实例级 `retryOnUnauthorized: true` | 允许非幂等重放 |

其他重放守卫：

- **body 不可重放**：`ReadableStream`、Node Readable（同时具备 `pipe` 与 `read`）或请求已 abort 时放弃重放；
- **`sessionId` 守卫**：请求发送时绑定 `config._sessionId`；刷新返回后 `session.getSessionId()` 变化（跨 tab 重新登录 / 切换账号）则放弃重放；未绑定 `sessionId` 的冷启动请求（发送时没有任何 `Authorization` 头）允许跟随新会话重放，静态或请求级 `Authorization` 不算冷启动。`1.x` 保留该语义（需开启 `refresh` 才会注册 401 重放拦截器）：匿名幂等请求在途时用户登录 / 切号，旧匿名请求会以新账号 token 重放；带副作用的“幂等”接口建议显式传 `skipRefresh: true`；
- **版本守卫**：`config._tokenVersion` 与会话当前 `version` 不同时，不再发起刷新；若可重放且有可用 token 且同一会话，则直接用新 token 重放；
- **空 token 守卫**：刷新后快照没有 `accessToken`（会话已被清空）时不重放，避免拼出 `Bearer undefined`。
- **重放头注入时机（`1.1.0`）**：重放不预写 `Authorization`，统一由请求段在真正发送前按当前会话注入；重放期间若已登出，请求段会移除已有 `Authorization`，不会再发出刷新后的旧 token。
- **控制字符（`1.1.0`）**：`setTokens` / `login` / `updateTokens` / 刷新结果中的 `accessToken` / `refreshToken` / `tokenType` 含 CR / LF 等控制字符时会发出开发告警；会话仍保存该值（`1.x` 不收紧入参），但请求拦截器不会把它写入认证头。
- **版本号上界（`1.1.0`）**：水合与跨 tab 快照的 `version` 必须是 `< Number.MAX_SAFE_INTEGER` 的安全整数，异常值按 `0` 处理，避免极大值使版本号饱和、跨 tab 同步永久失效。

## 过期调度

- 只有一个内部 `expirationTimer`；token 写入、水合、跨 tab 采纳后都会重排；
- 到 `expiresAt` 时调用 `markExpired()`，派发一次 `expire`（同一 token 生命周期内只派发一次），随后触发一次 `change` 并通知视图订阅者；
- 超过 `setTimeout` 上限（`2_147_483_647` ms，约 24.85 天）的到期时间会分段续排，不会提前派发；
- `clear()` 与 `dispose()` 会取消定时器；
- `dispose()` 后不再水合、不重新安装订阅、不重排定时器。

## 只读会话视图（0.9.0 起）

`session.getViewState()` 与 `session.subscribeView(listener)` 提供不含凭据的只读状态视图，适合驱动界面登录态、路由状态与过期提示。

### 字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `tokenStatus` | `TokenStatus` | 等价于 `getStatus()`（默认阈值、当前时间） |
| `authenticated` | `boolean` | 等价于 `isAuthenticated()`；与 `tokenStatus` 来自同一次采样 |
| `refreshTokenStatus` | `RefreshTokenStatus` | 等价于 `getRefreshTokenStatus()`（独立时间判断） |
| `expiresAt?` | `number` | accessToken 过期时间（秒） |
| `refreshExpiresAt?` | `number` | refreshToken 过期时间（秒） |
| `version` | `number` | 状态版本号 |
| `sessionId?` | `string` | 当前登录会话标识 |

视图**不包含** `accessToken` / `refreshToken`（也不含 `tokenType`）；`getViewState()` 每次返回独立的普通对象副本，类型层字段为 `readonly`、运行时**未冻结**。

### 订阅契约

- `subscribeView(listener)` 注册时**不立即回调**；先调 `getViewState()` 取初始值；
- `listener` 不是函数（含 `null` / `undefined`）抛 `TypeError`，即使实例已 `dispose()` 也先校验入参；
- 返回幂等取消函数；同一 `listener` 重复注册只保留一份；
- 每次实际通知的 `view` 经 `Object.freeze` **浅冻结**（7 个字段都是原始值），全部订阅者共享同一个冻结对象；改写尝试不影响其他订阅者或被去重缓存；
- 订阅者抛出的异常逐个隔离；
- 通知按监听快照投递并带代次守卫：回调中新增的订阅者不参与本次通知；回调中取消其他订阅后其不再收到本次通知；回调中同步写入状态触发嵌套通知时，外层停止投递旧视图；
- `dispose()` 清空全部视图订阅且不会补发回调，之后合法调用只返回空取消函数；`dispose()` 与 `subscribeView` 都会推进通知代次；
- 状态写入完成后才通知，顺序固定为**具体事件（`hydrate` / `login` / `refresh` / `expire` / `clear`）→ `change` → `subscribeView`**；
- `invalid` 与 `refresh-failed` **不通知视图**（`invalid` 之后仍有 `change`，但不通知视图）；
- 通知对象与上一次实际通知的冻结对象按 7 个字段逐一比较，完全相同不重复回调；首次通知没有基准必须发出。

### 时间边界

- 仅由时间推移跨过边界时只通知视图订阅者，**不派发 `change`**，不新增事件类型：
  - accessToken 进入 `expiring`（`expiresAt - expiringThresholdMs`）；
  - refreshToken 进入 `expiring` 或到达 `expired`；
- accessToken 实际到达 `expiresAt` 仍走 `markExpired()` 原有语义：一次 `expire` → 一次 `change` → 一次视图通知（已手动 `markExpired()` 的不再重复派发，但到达未来到期点仍会触发视图重算）；
- 使用唯一的过期定时器调度，阈值取构造时的 `expiringThresholdMs`（默认 `60_000` 毫秒；`createHttp` 不暴露该选项）；
- 多个边界同时到点在同一次调度中处理，视图仍按 7 字段去重。

### Vue 3 接入方式

推荐在应用根组件建立**唯一订阅**，通过 `provide` / `inject` 共享只读 ref，避免每个组件各自 `subscribeView()`：

```ts
// src/composables/session-view.ts
import {
  inject,
  onScopeDispose,
  provide,
  readonly,
  shallowRef,
  type InjectionKey,
  type Ref,
} from "vue";
import type { SessionView } from "@vueboot/http";
import { session } from "../api/http";

const SESSION_VIEW_KEY: InjectionKey<Readonly<Ref<SessionView>>> =
  Symbol("session-view");

export function provideSessionView(): Readonly<Ref<SessionView>> {
  const view = shallowRef<SessionView>(session.getViewState());
  const stop = session.subscribeView((next) => {
    view.value = next;
  });
  onScopeDispose(stop);

  const publicView = readonly(view);
  provide(SESSION_VIEW_KEY, publicView);
  return publicView;
}

export function useSessionView(): Readonly<Ref<SessionView>> {
  const view = inject(SESSION_VIEW_KEY);
  if (!view) throw new Error("请在根组件先调用 provideSessionView()");
  return view;
}
```

## 生命周期：`dispose()`

`dispose()` 是终态：

- 置 disposed，abort 在途刷新，取消刷新超时定时器与过期调度；
- 显式 reject inflight（不依赖刷新实现响应 abort，避免调用方永久挂起）；
- abort 仍在等待的跨 tab 锁；
- 注销存储订阅、清空事件与视图订阅；
- 之后的 `restore()` 只返回当前状态，不再水合或安装订阅；
- `setTokens` / `refresh` / `persist` / `scheduleExpiration` / `recordFailure` 均短路。

SSR、单元测试、应用卸载（`app.unmount()` 后）都应调用 `dispose()`；通过 `createHttp` 获得的 `dispose()` 还会一并注销两个 axios 实例上的拦截器。

## 入参校验与异常契约

- 构造器：`options` 为 `null` / 非对象（数组按非法对象）、读取属性抛错、`storage` 适配器缺少 `read` / `write`、`refresh` / `isRecoverableError` 非函数、`refreshLockName` 不是非空字符串且不是 `false` 时抛 `TypeError`；毫秒配置非法时回落默认值。
- `restore(null)` 按默认选项处理；读取 `cookieProbe` 抛错按默认；`setTokens(tokens, null)` 按无选项处理；`updateTokens(null)` 先校验参数并抛 `TypeError`。
- `on` 对未知事件类型或非函数 listener 抛 `TypeError`；`off` 对未知类型 / 非函数 listener 静默忽略。
- `getSnapshot()` 是浅拷贝（字段均为原始值），不是深拷贝。
- 会话事件与视图订阅者抛出的异常都会被隔离。

## 相关文档

- [事件订阅管理](./events.md)
- [跨 Tab 状态管理](./cross-tab.md)
- [自定义 HTTP 客户端](./client.md)
- [接口参考（API）](./API.md)