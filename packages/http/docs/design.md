# @vueboot/http 设计说明

← [VueBoot](../../../README.md) · [HTTP 使用指南（README）](../README.md) · [接口参考（API）](./API.md)

本文说明 `@vueboot/http` 的设计取舍、内部约束、依赖边界，以及适用于 / 不适用哪些项目。

## 定位

`@vueboot/http` 是一个基于 Axios 的**状态化 HTTP 客户端**：把「token 保存在哪里、何时刷新、刷新失败怎么办、多个标签页之间如何同步、后端信封如何解包、错误如何统一」收口到一个可装配的模块里。

业务层只需要提供三件事：

1. 接口配置（`baseURL`、`timeout`、`headers` 等）；
2. 刷新回调（`refresh`，返回标准 `AuthTokens`）；
3. 登录成功后把后端字段适配成标准 token 信封（`session.login(tokens)`）。

其余工作由 `createHttp(options)` 一次完成。

## 核心设计

### 1. 唯一装配入口与两个 Axios 实例

`createHttp(options)` 返回 `{ http, refreshHttp, session, dispose }`：

- `http`：带认证的主实例，自动注入 `Authorization` / API Key，响应经过解包与错误归一化；
- `refreshHttp`：**不挂任何认证插件**的刷新实例，刷新回调直接使用它，避免刷新请求本身 401 时再次触发刷新形成递归；
- `session`：会话核心，token 的唯一数据源；
- `dispose()`：注销两个实例上由插件注册的全部拦截器并调用 `session.dispose()`。

### 2. Session 是 token 唯一数据源

- 页面、Pinia Store 只能镜像 `session.getViewState()`（或事件里的派生状态），不得另存 accessToken。
- 持久化快照、`localStorage`、事件 payload 都是副本；需要读取 token 时用 `session.getAccessToken()` / `getRefreshToken()` / `getSnapshot()`。
- 只读视图 `SessionView` 故意不包含 `accessToken` / `refreshToken` 等凭据字段（保留 `sessionId`、过期时间等状态字段），可安全用于界面与响应式状态。

### 3. 固定顺序的拦截器链

插件按声明顺序计算执行链，再按 axios 的 LIFO（请求）/ FIFO（响应）规则注册，业务无需关心注册方向：

```text
静态 headers 作为实例 defaults 在拦截器前合并
主实例请求：logger → business.beforeAuth → api-key → jwt → business.afterAuth
主实例响应：business.beforeUnwrap → unwrap → jwt → error-normalizer → logger → business.afterSettled
刷新实例请求：logger → refreshInterceptors.request
刷新实例响应：refreshInterceptors.response.beforeUnwrap → unwrap → error-normalizer → logger → refreshInterceptors.response.afterSettled
```

关键顺序理由：

- `unwrap` 必须早于 `error-normalizer`，否则业务错误无法得到 `kind: "business"`；
- `jwt` 响应段在 `unwrap` 之后，才能识别 HTTP 401 与业务码 401；
- `error-normalizer` 早于 `logger`，日志失败分支拿到的才是 `NormalizedError`；
- 刷新实例不挂认证插件，是避免 401 递归的硬约束。

### 4. 统一的错误形状：`NormalizedError`

所有请求失败（网络、超时、HTTP、业务码、取消、未知/拦截器异常）都归一化为：

```ts
interface NormalizedError {
  kind: "network" | "timeout" | "http" | "business" | "canceled" | "unknown";
  status?: number;
  code?: number | string;
  message: string;
  config?: InternalAxiosRequestConfig; // 不可枚举
  raw: unknown;
}
```

- `config` 不可枚举，避免整体序列化时泄露 `Authorization`；
- `raw` 是脱敏副本，丢弃 `config` / `request`，保留 `raw.response.data`；
- 业务层只需要识别 `NormalizedError`，不需要兼容 AxiosError、业务自定义 Error 或字符串。

### 5. 刷新编排与并发安全

- **单飞**：并发刷新共享同一个 inflight，失败副作用（`invalid` / `refresh-failed`）只执行一次；
- **`restore()` / `probe()` 并发语义**：编排层不做结果级单飞，每次调用独立计算并返回独立新建的 `RestoreResult`；底层通过 hydrate 单飞、`installSideEffects` 幂等与 refresh inflight 保证存储只读一次、副作用只安装一次、重叠的 `bootstrap` 刷新只发一次请求。`restore()` 与 `probe()` 互不合并、无先到语义：`cookieMode` 匿名时普通 `restore()` 不等待在途的 `probe()` 刷新，`probe()` 也不会被并发 `restore()` 的匿名结果短路；
- **会话代际守卫**：刷新返回时会话 `version` 已变化（登出、重新登录、跨 tab 同步）就丢弃结果；
- **`sessionId` 守卫**：请求绑定发送时的会话标识，切换账号后放弃重放；
- **登出竞态守卫**：版本变化且无可用 token 时不发起刷新/重放，刷新返回空快照时不拼出 `Bearer undefined`；
- **重放限制**：默认只重放幂等 method（`GET` / `HEAD` / `OPTIONS`），非幂等需显式 `retryOnUnauthorized` / `retryUnauthorized`；流式 body、已 abort、跨账号的请求不重放；
- **冷却拆分**：`proactive`、`unauthorized` 使用独立冷却；`bootstrap` 失败不写入认证冷却；
- **主动刷新降级**：`proactive` 在请求拦截器内完成，失败时以当前会话状态为准（通常降级为当前 token，若期间已登出则不再注入），不影响本次请求；
- **重放实现边界**：重放由 jwt 响应段调用 `http(config)` 完成，完整请求链与内层响应链重跑、外层链继续传播，因此 `beforeUnwrap` 按每次 HTTP 尝试各触发一次，而 `logger` 与 `response.afterSettled` 对最终结果各触发两次（成功 / 失败皆然）；业务插槽需自行幂等或去重；
- **跨 tab 互斥**：支持 Web Locks 时同一存储的多个 tab 串行刷新，锁内先重读存储，采纳其他 tab 已写入的新 token；无 `navigator.locks` 时自动回退为各 tab 独立刷新。

### 6. 安全默认值

- 绝对 / 协议相对 URL 与实例基准（装配期固定的 `baseURL` 或浏览器 `location.origin`）不同源时，不注入 JWT / API Key，其 401 也不触发刷新；请求级 `config.baseURL` 覆盖为不同源同样按跨域处理，非字符串 URL fail-closed（`1.1.0`）；
- Node / SSR 跨源重定向默认剥离 `Authorization` / `Cookie` / API Key 头及 `options.headers` 静态头（`1.1.0`）；
- 含控制字符的 token / tokenType / API Key 不写入认证头，日志脱敏 userinfo / query / hash 并清洗控制字符（`1.1.0`）；
- `options.headers` 是实例默认头，不经过 origin 过滤，文档明确提醒不要把长期凭据放进去；
- `NormalizedError.raw`、事件 payload、日志字段全部脱敏；
- 默认只重放幂等请求，避免重复提交；
- 持久化快照按不可信输入处理，存储异常静默降级，不影响内存态。

### 7. 生命周期与资源清理

- `dispose()` 是终态：注销拦截器、停止过期调度、注销存储订阅、中止在途刷新并显式拒绝 inflight、清空事件与视图订阅；
- SSR、单元测试或应用卸载时必须调用，避免定时器与订阅残留。

## 依赖与包边界

| 项 | 说明 |
| --- | --- |
| 运行时依赖 | 仅 `axios` 1.x（peerDependencies） |
| Vue 依赖 | 无；Vue 集成示例只出现在文档中 |
| 模块格式 | ESM only，不产出 CJS，不引入 Node 内置模块 |
| Tree-shaking | 支持（`sideEffects: false`，按名导入即可移除未使用导出） |
| 包间关系 | 不依赖其他 `@vueboot/*` 包，也不被其他包依赖 |
| 运行环境 | 浏览器（现代安全上下文体验最佳）与 Node 18+ / SSR；访问 `window` / `document` / `navigator` / `localStorage` / `Blob` / `ReadableStream` / `ArrayBuffer` / `TextDecoder` / `crypto` 等能力前均做环境守卫或降级（`process.env.NODE_ENV` 读取用 `try/catch` 兜底） |

跨 tab 刷新锁依赖 `navigator.locks`（仅安全上下文 https / localhost 可用）；不可用时自动回退为各 tab 独立刷新，不会报错。

## 关键约束（使用前需知）

1. **时间单位**：`expiresIn` / `expiresAt` / `refreshExpiresIn` / `refreshExpiresAt` 单位为**秒**；所有以 `Ms` 结尾的配置单位为**毫秒**。
2. **刷新失败不自动登出**：只派发 `invalid` / `refresh-failed` 事件，是否跳转登录页由业务订阅决定。
3. **`restore().status` 只表示身份**：不表示刷新成败，刷新结果看 `restore().refresh`。
4. **仅 API-KEY 模式**（`jwt: false` + `apiKey`）没有用户会话状态迁移：不手动调用 `session.login` / `setTokens` 时 `session.isAuthenticated()` 恒为 `false`，不能用作路由守卫依据；该结论的前提是本地没有遗留持久化 token 快照（`restore()` 仍会水合 `storage`，同源旧数据或跨 tab 写入会让会话恢复）。仅 API-KEY 项目建议 `storage: false` 或使用独立 `storage.key`。
5. **幂等重放**：`POST` / `PUT` / `PATCH` / `DELETE` 默认不重放，需确认接口幂等后显式开启。
6. **静态 `headers` 不过滤 origin**：会随跨域绝对 URL 发送，不要把长期凭据放在这里；需要按域控制请改用 `request.beforeAuth`。
7. **只支持 Axios**：不抽象 Fetch；`Session` 与传输无关，可单独实例化使用。
8. **SSR 无基准 origin**：`instance` 未设置 `baseURL` 且无 `location` 时，绝对 URL 按跨域处理（不注入认证头），请显式设置 `baseURL` 或确认目标可信后开启 `allowCrossOriginAuth`。
9. **`cookieMode` 不做 CSRF 防护**：自动开启 `withCredentials`，`SameSite` / 双提交 token / `Origin` 校验由后端或网关约定。
10. **会话事件类型固定为 8 个**：时间边界不会新增事件类型，`change` 只对应现有会话状态事件。

## 已知实现边界

以下为当前版本（`1.0.0` 已发布）的确定语义，使用与二次开发时需按此预期：

- **重放回调次数**：重放会重跑完整请求链与内层响应链，外层链继续传播；`beforeUnwrap` 按每次 HTTP 尝试触发一次，`logger` 与 `afterSettled` 对最终结果各触发两次（成功 / 失败皆然）。
- **重放守卫时机**：允许重放的 method 遇到流式 / 已 abort body 时，会先完成 `unauthorized` 刷新再放弃重放；「版本已变化」分支在刷新前放弃。
- **仅 API-KEY 的会话**：请求链路不写会话；但 `restore()` 仍会水合 `storage`，遗留快照会恢复 `session` 状态（不影响实际请求认证头）。
- **错误归一化兜底**：Proxy / AxiosError 字段 getter 读取异常按 `unknown` 兜底；但 `Error` 实例的 `__business__` getter 抛错与 `toErrorText` 读取抛错 Proxy 的 `message` 目前未捕获，会向外抛出；开启 `logger` 时失败分支读取 `normalized.raw?.config` 也未对抛错 Proxy 做捕获。
- **`restore()` 订阅异常**：存储 `read` / 刷新 / `cookieProbe` 异常折算为结果；自定义 `SessionStorage.subscribe` 自身同步抛错会从 `restore()` 抛出。
- **`dispose()` 后同步方法**：`restore` / `setTokens` / `refresh` / `persist` / 调度与失败记录短路；`on` / `markInvalid` / `markExpired` / `clear` 未加 `disposed` 守卫，业务不应在 dispose 后继续使用会话。

## 适用于 / 不适用于

| 维度 | 适用于 | 不适用于 |
| --- | --- | --- |
| 认证方式 | JWT（默认）、JWT + API-KEY、仅 API-KEY | OAuth2 授权码流程浏览器跳转编排（需业务自行接入 SDK 后把 token 交给 `session.login`） |
| 传输层 | 基于 Axios 1.x | 需要 Fetch / 小程序 / 非 Axios 适配层；需要 Node 原生 fetch |
| 框架 | Vue 3 / Vue Router / Pinia 项目（文档提供集成示例） | 强依赖旧版浏览器（无 `AbortController` / `Promise.finally`）；不支持 IE |
| 状态管理 | 需要登录态、自动续期、401 重放、跨 tab 同步的应用 | 纯公开接口、无用户会话的静态站点（可直接用 axios，或仅 API-KEY 模式） |
| 响应格式 | 统一 JSON 信封（默认 `{ code, message, data }`，可用 `unwrap` 适配） | 二进制 / 流式响应需要解包的场景（本包会跳过二进制解包，交由业务处理） |
| 后端能力 | 支持 refresh token 轮换、可返回 `expiresIn` / `expiresAt` | 无 refresh 机制且要求自动续期的系统（可只使用登录 + 路由守卫，401 由业务按 `http` 错误处理） |
| 存储 | localStorage / sessionStorage / 自定义 `SessionStorage` 适配器 | 需要将 token 持久化到 IndexedDB 且不写适配器（可自行实现 `SessionStorage` 传入 `Session`） |
| 多标签页 | 同源多 tab 共享登录态、需要刷新互斥 | 跨域 iframe 共享会话（受同源策略限制，不在本包职责内） |

## 相关文档

- [使用指南（README）](../README.md)：从 0 到 1 的 Vue 3 接入与业务落地方案；
- [接口参考（API）](./API.md)：完整选项、方法签名、事件、边界条件；
- [客户端定制](./client.md)：自定义实例、刷新实例、拦截器插槽、信封解包、错误归一化、日志；
- [会话管理](./session.md)：状态机、`restore()`、刷新编排、冷却、过期调度、只读视图；
- [事件订阅管理](./events.md)：8 个会话事件的语义、派发顺序、`recoverable` 与订阅清理；
- [跨 Tab 状态管理](./cross-tab.md)：存储策略、跨 tab 同步、Web Locks 刷新单飞。