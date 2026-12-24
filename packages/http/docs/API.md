# @vueboot/http API 参考

← [VueBoot](../../../README.md) · [HTTP 使用指南（README）](../README.md)

本文件是接口参考（选项、签名、执行顺序、边界条件），用户用法与快速开始看 [README](../README.md)。更详细的设计与专题文档见：

- [设计说明](./design.md)（核心设计、约束、依赖、适用场景）
- [自定义 HTTP 客户端](./client.md)（认证、自定义实例、拦截器插槽、信封解包、错误归一化、日志）
- [Session 管理](./session.md)（状态模型、恢复、刷新编排、冷却、过期调度、只读视图）
- [事件订阅管理](./events.md)（事件语义、派发顺序、`recoverable`、订阅清理）
- [跨 Tab 状态管理](./cross-tab.md)（存储策略、跨 tab 同步、Web Locks 刷新单飞）

依赖 `axios` 1.x；本包不依赖 Vue。包入口提供装配函数 `createHttp`、会话类 `Session`、`toErrorText` 与 `jsonTokenSerializer` 四个值导出；只读会话视图类型 `SessionView` 仅作为类型导出，不增加运行时值导出。

## 版本约定

`0.3.0` 是本包第一个公开版本；更早的版本号（初始发布 / 预发布线）在 npm 上已标记为弃用，不再作为可用版本出现。

本文件中的接口都自 `0.3.0` 起提供，表格的「版本」列即引入版本；`0.3.0` 之后新增的接口按实际版本标注：`Session` 自 `0.3.1` 起作为运行时值导出，`refreshInterceptors` 与 `RefreshInterceptorsOptions` 自 `0.3.2` 起提供；`0.4.0` 起在 `jwt: false` 且未传 `apiKey` 时新增装配期开发警告，并在 README / API 中补全三种认证组合说明与仅 API-KEY 模式的会话状态。`0.5.0` 补齐公开入口入参校验；`0.6.1` 增加 `headers` 值类型、`storage.key` 非空、`storage.storage` 形状、`unwrap` 回调 / 字段的装配期校验，以及 `Session` 的事件类型、`tokenType`、负数有效期校验。

`1.1.2` 为当前版本（随 `fixed` 组同步版本，本包无功能变更）；`1.1.1` 为上一已发布版本（维护性加固，详见 [CHANGELOG](./CHANGELOG.md)）；`1.1.0` 为预防性兜底加固；`1.0.0` 为文档、测试与入参兜底整理，运行时错误与开发期警告文案统一英文（见 [CHANGELOG](./CHANGELOG.md)）；`0.9.0` 新增只读会话视图 `SessionView`、`getViewState()` 与 `subscribeView(listener)`；包的实际版本以 `package.json` 为准。

---

## `createHttp(options)`

`createHttp` 自 `0.3.0` 起提供。

### 选项

`CreateHttpOptions` 的全部字段：

| 选项                        | 类型                             | 默认值                                             | 语义                                                                                                                                                            | 版本  |
| --------------------------- | -------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| `baseURL`                   | `string`                         | 无（回落到 `instance.defaults.baseURL`）           | 未传 `instance` 时必填，否则 `createHttp` 直接抛错。也用于判定请求是否同源：**装配期固定**为认证头注入的 origin 基准，请求级 `config.baseURL` 覆盖为不同源时按跨域处理（`1.1.0` 加固）；传入自定义 `instance` 时不改写主实例的 `baseURL`（未传时取 `instance.defaults.baseURL` 用于内部刷新实例与 origin 判定） | 0.3.0 / 1.1.0 |
| `timeout`                   | `number`                         | `15_000`（回落到 `instance.defaults.timeout`）     | 请求超时毫秒数；传入自定义 `instance` 时不改写其 `defaults.timeout`（用于内部创建的实例）                                                                         | 0.3.0 |
| `headers`                   | `Record<string, string>`         | 无                                                 | 静态默认头，值必须是字符串。内部实例写入 `axios.create({ headers })`；自定义 `instance` 合并进 `instance.defaults.headers.common`（缺失时自动初始化）。请求级同名头优先，认证头仍会覆盖同名项 | 0.3.0 / 0.6.1 |
| `withCredentials`           | `boolean`                        | 未传时等于推导后的 `cookieMode`                    | 是否随请求发送凭据；自定义 `instance` / `refreshInstance` 时不会覆盖其 `defaults`                                                                               | 0.3.0 |
| `cookieMode`                | `boolean`                        | `storage` 未关闭且 `storage.strategy === "omit"` 时为 `true`，否则 `false` | refreshToken 只存在于 httpOnly cookie；显式传入优先于推导。插件不做本地过期拦截，刷新时不向回调传 `refreshToken`  | 0.3.0 |
| `instance`                  | `AxiosInstance`                  | 无（内部 `axios.create`）                          | 自定义主实例。插件只追加拦截器，不改其 `defaults`（例外：显式传 `adapter` 写入 `instance.defaults.adapter`，显式传 `headers` 合并进 `defaults.headers.common`，以及 `sensitiveHeaders` / `beforeRedirect` 未配置时补齐跨源重定向防护） | 0.3.0 / 1.1.0 |
| `refreshInstance`           | `AxiosInstance`                  | 无（内部 `axios.create`）                          | 自定义刷新实例。插件只追加解包 / 归一化 / 日志 / `refreshInterceptors` 插槽，并补齐跨源重定向防护（不覆盖已显式配置的值）。**不得与 `instance` 为同一实例**；命中时自 `1.1.0` 起开发期告警（不抛错），实际后果是刷新链与主链拦截器叠加、401 自动刷新失效 | 0.3.0 / 1.1.0 |
| `adapter`                   | `AxiosAdapter`                   | 无（回落到 `instance.defaults.adapter`）           | 同时作用于主实例与内部创建的刷新实例；传入 `instance` 时写入 `instance.defaults.adapter`（测试 / 特殊传输用）                                                   | 0.3.0 |
| `storage`                   | `false \| SessionStorageOptions` | `{}`（等价 `strategy: "same"`、`key: "app.auth"`） | `false` 表示纯内存不持久化                                                                                                                                      | 0.3.0 |
| `jwt`                       | `false`                          | 启用                                               | 传 `false` 关闭 JWT 注入与刷新重放（仅 API Key 场景，需同时传 `apiKey`，否则不注入任何认证头）                                                                  | 0.3.0 |
| `allowCrossOriginAuth`      | `boolean`                        | `false`                                            | 允许向与 `baseURL` 不同源的绝对 URL 注入 JWT / API Key，并允许其 401 触发刷新。请求级同名选项优先，可单独放行或收紧某个请求（自 `0.4.2` 起支持请求级覆盖）      | 0.3.0 |
| `retryOnUnauthorized`       | `boolean`                        | `false`                                            | 允许非幂等请求在 401 后自动重放（默认只对 `GET` / `HEAD` / `OPTIONS` 重放）                                                                                     | 0.3.0 |
| `refresh`                   | `RefreshHandler`                 | 无                                                 | 刷新回调 `({ http, refreshToken, signal, reason }) => Promise<AuthTokens>`；不传则不注册刷新能力，响应段也不注册 JWT 刷新拦截器；请求段仍会在 token 临近过期时尝试 `proactive` 刷新并捕获失败，最终按旧 token 发送 | 0.3.0 |
| `refreshWhen`               | `RefreshWhen`                    | HTTP 401 或业务码 401                              | 被动刷新判定，返回 `true` 时刷新并重放原请求                                                                                                                    | 0.3.0 |
| `refreshBeforeExpirationMs` | `number`                         | `60_000`                                           | 临近过期的主动刷新阈值（毫秒），只交给 JWT 请求段使用                                                                                                           | 0.3.0 |
| `refreshTimeoutMs`          | `number`                         | `10_000`                                           | 刷新超时（毫秒），超时 abort `signal`；跨 tab 锁等待也受同一超时约束（`0` 表示不设超时定时器）                                                                  | 0.3.0 |
| `refreshCooldownMs`         | `number`                         | `10_000`                                           | `unauthorized` 刷新失败后的冷却（毫秒）；`bootstrap` 失败不写入该冷却（`0.7.0` 起）                                                                             | 0.3.0 / 0.7.0 |
| `proactiveCooldownMs`       | `number`                         | `3_000`                                            | `proactive` 刷新失败后的冷却（毫秒），不阻塞 401 刷新                                                                                                           | 0.3.0 |
| `isRecoverableError`        | `(error, reasons) => boolean`    | 见说明                                             | `invalid` / `refresh-failed` 的 `recoverable` 判定；默认 `reasons` 含 `unauthorized` → `false`，否则 network / timeout / HTTP >= 500 → `true`。抛错按 `false`     | 0.7.0 |
| `refreshLockName`           | `string \| false`                | 按 `storage.key` 派生                              | 跨 tab 刷新互斥的 Web Locks 名称；`false` 关闭。`storage: false` 时默认关闭，显式传字符串也不会生效（开发期提示）；无 `navigator.locks` 时自动跳过                | 0.7.0 |
| `apiKey`                    | `ApiKeyOptions`                  | 不启用                                             | `{ getApiKey, transport, headerName, authorizationScheme }`；`getApiKey` 抛错时请求以 `kind: "unknown"` 失败                                                    | 0.3.0 |
| `unwrap`                    | `ResponseUnwrapOptions`          | 默认信封 `{ code, message, data }`                 | 信封字段适配 / 成功码判定 / `adapter` 函数适配                                                                                                                  | 0.3.0 |
| `logger`                    | `HttpLogger`                     | 不记录                                             | 请求日志；刷新实例调用 `logger.child("refresh")` 派生作用域（未提供 `child` 时复用同一 logger）。日志实现抛错被隔离，不中断请求                                      | 0.3.0 |
| `interceptors`              | `HttpInterceptorsOptions`        | 无                                                 | 业务拦截器插槽，作用于 `http` 主实例                                                                                                                            | 0.3.0 |
| `refreshInterceptors`       | `RefreshInterceptorsOptions`     | 无                                                 | 业务拦截器插槽，作用于 `refreshHttp` 刷新实例；没有认证段插槽                                                                                                   | 0.3.2 |

`apiKey` 的 `ApiKeyOptions`：

| 字段                  | 类型                                                        | 默认值        | 语义                                                       | 版本  |
| --------------------- | ----------------------------------------------------------- | ------------- | ---------------------------------------------------------- | ----- |
| `getApiKey`           | `() => string \| undefined \| Promise<string \| undefined>` | 必填          | 每次请求时读取；返回空字符串 / 非字符串 / `undefined` / 含控制字符时不注入（后者自 `1.1.0` 起开发期告警并跳过）；抛错或异步拒绝时请求以 `kind: "unknown"` 失败 | 0.3.0 / 1.1.0 |
| `transport`           | `"header" \| "authorization"`                               | `"header"`    | 写入自定义头或 `Authorization`                             | 0.3.0 |
| `headerName`          | `string`                                                    | `"X-Api-Key"` | `transport === "header"` 时的头名称                        | 0.3.0 |
| `authorizationScheme` | `string`                                                    | `""`          | `transport === "authorization"` 时的前缀，空串表示不加前缀 | 0.3.0 |

装配期校验（不满足直接抛错）：

- 未传 `instance` 且未传 `baseURL`（空字符串同样按未提供处理，抛 `Error`）。
- `apiKey.transport === "authorization"` 与 JWT 注入同时启用（即未显式 `jwt: false`，抛 `Error`）。
- 自 `0.5.0` 起，配置字段类型不符也会在装配期抛 `TypeError`：`options` 非对象（含数组）、`baseURL` 非字符串、`timeout` / `refreshBeforeExpirationMs` / `refreshTimeoutMs` / `refreshCooldownMs` / `proactiveCooldownMs` 非有限非负数（`0` 合法）、`withCredentials` / `cookieMode` / `jwt` / `allowCrossOriginAuth` / `retryOnUnauthorized` 非 `boolean`、`headers` 非普通对象、`instance` / `refreshInstance` 非 axios 实例（需有 `defaults` 与 `interceptors.request/response.use`）、`adapter` / `refresh` / `refreshWhen` 非函数、`apiKey` / `logger` / `storage` 形状非法、`interceptors` / `refreshInterceptors` 非对象、拦截器插槽值（`undefined` / `null` 按空处理）不是函数或 `{ onFulfilled, onRejected }` 对象。校验失败信息会带出具体配置路径。
- 自 `0.6.1` 起追加：`options`、`headers`、嵌套配置（`apiKey` / `logger` / `storage` / `instance` / 拦截器等）属性读取抛错（Proxy / 抛错 getter）统一转成带路径的 `TypeError`；`headers` 的每个名称非空且值必须是字符串；`storage.key` / `storage.refreshKey` 必须是非空字符串；`storage.storage` 必须实现 `getItem` / `setItem` / `removeItem`；`storage.maxAgeMs` 必须是非负有限数字、`storage.strategy` 只能是 `same` / `omit` / `separate`、`storage.serializer` 必须实现 `serialize` / `deserialize`；`unwrap.isSuccess` / `unwrap.adapter` 必须是函数，`unwrap.fields` 必须是对象，`code` / `message` / `data` 必须是字符串或字符串数组；`logger` 的 `child` 存在时必须是函数；`apiKey.headerName` 必须是非空字符串、`apiKey.authorizationScheme` 必须是字符串、`apiKey.transport` 只能是 `"header"` / `"authorization"`。
- 自 `0.7.0` 起追加：`isRecoverableError` 必须是函数；`refreshLockName` 必须是非空字符串或 `false`（`new Session` 同样校验）。

装配期开发警告（非生产构建输出，同文案只输出一次，不改变注入行为、不抛错）：

- JWT 启用（`jwt !== false`）、未开启 `allowCrossOriginAuth`（实例级）、`baseURL` 是绝对 / 协议相对地址（`isAbsoluteRequestUrl(baseURL)`）且无法解析出基准 origin（`referenceOriginOf(baseURL)` 为 `undefined`，如无 `location` 的协议相对地址）时提示；相对 `baseURL` 在无 `location` 环境不告警。`baseURL` 未传时会取 `instance.defaults.baseURL` 参与判断。
- 自 `1.1.0` 起追加的装配期 / 调用期开发告警（仅提示、不抛错、不改变合法输入行为）：
  - `options.headers` 的名称不是合法 RFC 7230 token，或值含控制字符；
  - `apiKey.headerName` 不是合法 RFC 7230 token，或 `apiKey.authorizationScheme` 含控制字符；
  - `instance` 与 `refreshInstance` 是同一实例；自定义实例已被其他 `createHttp` 挂载过；
  - `Session.setTokens` / `login` 收到的 `accessToken` / `refreshToken` / `tokenType` 含控制字符（会话仍保存，但请求拦截器拒绝写入认证头并再次告警）。
- `jwt: false` 且未传 `apiKey`：客户端不会注入任何认证头，提示检查是否漏传 `apiKey`（自 `0.4.0` 起提供）。
- 显式传入非 `false` 的 `refreshLockName` 且 `storage: false`：没有跨 tab 共享状态，锁不会生效（自 `0.7.0` 起提供）。

### 认证组合

`jwt`（默认开启）与 `apiKey`（默认不启用）组合出三种接入方式：

| 组合          | 装配                                   | 注入的头                                                                              | 刷新 / 重放响应段          | 版本  |
| ------------- | -------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------- | ----- |
| 仅 JWT        | 默认                                   | `Authorization: Bearer <accessToken>`                                                 | 注册（需同时传 `refresh`） | 0.3.0 |
| JWT + API-KEY | 传 `apiKey`，`transport` 仅 `"header"` | 两者都注入                                                                            | 注册（同上）               | 0.3.0 |
| 仅 API-KEY    | `jwt: false` + `apiKey`                | `X-Api-Key: <key>`；`transport: "authorization"` 时为 `Authorization: <scheme> <key>` | 不注册                     | 0.3.0 |

两个认证插件都不启用（`jwt: false` 且无 `apiKey`）时不注入任何认证头，装配期在开发环境提示一次（见上方「装配期开发警告」）。

### 仅 API-KEY 时的会话状态

仅 API-KEY（`jwt: false` + `apiKey`）自 `0.4.0` 起在文档中明确：`Session` 实例仍然被构造，`createHttp` 的返回值形状不变。只要业务不手动调用 `session.login` / `setTokens`，且本地没有遗留的持久化 token 快照（`restore()` 仍会正常水合 `storage`，同源旧数据或跨 tab 写入会让 `session` 水合出非空快照（状态可能是 `authenticated` 或 `expired`）；但 JWT 插件未挂载，认证头仍只有 API Key，不受该会话影响），请求链路没有任何代码往会话里写 token，实例保持 **`anonymous`** 空壳状态。仅 API-KEY 项目建议 `storage: false` 或使用独立 `storage.key`。

| 成员 / 行为         | 仅 API-KEY 下的确定取值                           | 版本  |
| ------------------- | ------------------------------------------------- | ----- |
| `getStatus()`       | `"anonymous"`（无 accessToken 且无 refreshToken） | 0.4.0 |
| `isAuthenticated()` | `false`                                           | 0.4.0 |
| `getSessionId()`    | `undefined`                                       | 0.4.0 |
| `getVersion()`      | `0`                                               | 0.4.0 |
| 会话事件            | 请求链路不写入 token，因此 8 个事件不会由请求触发 | 0.4.0 |
| `localStorage`      | 请求链路不写入主 key（默认 `app.auth`）；仅手动调用 `login` / `setTokens` 才写盘 | 0.4.0 |
| HTTP `401`          | 不刷新、不重放，直接作为 `kind: "http"` 抛给业务  | 0.4.0 |

- 若同时传了 `refresh`，`session.refresh()` 仍可手动调用（刷新回调会被传入 `Session`），但结果不会被任何请求使用——JWT 响应段刷新拦截器没有挂载。
- 调用 `session.restore()` 仍会安装跨 tab 监听与过期调度，属于纯开销。

### 返回值

```ts
import { createHttp } from "@vueboot/http";

const { http, refreshHttp, session, dispose } = createHttp({ baseURL: "/api" });
```

| 字段          | 类型            | 说明                                                             | 版本  |
| ------------- | --------------- | ---------------------------------------------------------------- | ----- |
| `http`        | `AxiosInstance` | 带认证的主实例                                                   | 0.3.0 |
| `refreshHttp` | `AxiosInstance` | 无认证实例，刷新回调与特殊请求可直接使用                         | 0.3.0 |
| `session`     | `Session`       | 会话核心，token 的唯一数据源                                     | 0.3.0 |
| `dispose()`   | `() => void`    | 注销两个实例上由插件注册的全部拦截器，并调用 `session.dispose()` | 0.3.0 |

### 包入口导出

值导出只有四个：

| 导出                  | 说明                                                                             | 版本  |
| --------------------- | -------------------------------------------------------------------------------- | ----- |
| `createHttp`          | 唯一装配入口                                                                     | 0.3.0 |
| `Session`             | 会话类；`createHttp` 产出的 `session` 与 `new Session(options)` 是同一个类       | 0.3.1 |
| `toErrorText`         | 把 `NormalizedError` / `Error` 归一化为可展示文案，兜底 `"Request failed, please try again later"` | 0.3.0 |
| `jsonTokenSerializer` | 默认 token 序列化器（`JSON.stringify` / `JSON.parse`）；`deserialize` 接收任意值，非字符串返回 `undefined`；`serialize` 始终返回字符串，无法序列化的值抛 `TypeError`（自 `0.6.1` 起） | 0.3.0 |

类型导出包括：`CreateHttpOptions`、`HttpClient`、`HttpInterceptorsOptions`、`RefreshInterceptorsOptions`、`SessionOptions`、`SessionRefresh`、`SessionEventType`、`SessionEventPayload`、`SessionView`、`RestoreResult`、`RestoreOptions`、`RestoreStatus`、`RestoreRefresh`、`RefreshTokenStatus`、`SessionStorageOptions`、`RefreshTokenStrategy`、`TokenSerializer`、`JsonTokenSerializer`、`AuthTokens`、`TokenSnapshot`、`TokenStatus`、`SessionStorage`、`AuthFailure`、`RefreshContext`、`RefreshHandler`、`RefreshReason`、`RefreshWhen`、`ResponseCode`、`ResponseEnvelopeMeta`、`NormalizedError`、`HttpLogger`、`HttpLogData`、`ResponseUnwrapOptions`、`ApiEnvelope`、`ApiEnvelopeAdapter`、`ApiEnvelopeFields`、`EnvelopeFieldKeys`、`ApiKeyOptions`、`ApiKeyTransport`、`RequestFulfilled`、`RequestRejected`、`RequestInterceptor`、`RequestInterceptorSpec`、`ResponseFulfilled`、`ResponseRejected`、`ResponseInterceptor`、`ResponseInterceptorSpec`。

其中 `SessionView` 为 `0.9.0` 新增的纯类型导出；值导出仍只有上表四个。

`createSessionStorage`、各 plugin 工厂函数、`resetDevWarnings` 属内部实现，不从入口导出。

---

## `Session`

`Session` 自 `0.3.1` 起作为值导出，可用 `new Session(options)` 构造。

### `SessionOptions`

`new Session(options)` 与 `createHttp` 内部构造用的是同一份配置：

| 选项                  | 类型                     | 默认值           | 语义                                                                                                                                                                                                                               | 版本  |
| --------------------- | ------------------------ | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| `storage`             | `SessionStorage \| null` | `null`（纯内存） | 会话持久化适配器：由 `read()` / `write()` / `subscribe?()` 三个方法组成的 `SessionStorage` 接口，与浏览器 `localStorage` / `sessionStorage` 无关；默认 `null` 或省略即不持久化。`createHttp` 会按 `storage` 配置项构造适配器再传入 | 0.3.0 |
| `refresh`             | `SessionRefresh`         | 无               | `(refreshToken, signal, reason) => Promise<AuthTokens>`，**位置参数**形式（`createHttp` 的 `refresh` 是对象参数形式，已被适配）                                                                                                    | 0.3.0 |
| `cookieMode`          | `boolean`                | `false`          | refreshToken 只存在于 httpOnly cookie；只认严格 `true`，其它值按 `false`（`0.6.1`）                                                                                                                                                | 0.3.0 |
| `refreshTimeoutMs`    | `number`                 | `10_000`         | 刷新超时；超时 abort `signal` 并以 `kind: "timeout"` 拒绝                                                                                                                                                                          | 0.3.0 |
| `refreshCooldownMs`   | `number`                 | `10_000`         | `unauthorized` 失败冷却；`bootstrap` 失败不写入（`0.7.0` 起）                                                                                                                                                                       | 0.3.0 / 0.7.0 |
| `proactiveCooldownMs` | `number`                 | `3_000`          | `proactive` 失败冷却                                                                                                                                                                                                               | 0.3.0 |
| `expiringThresholdMs` | `number`                 | `60_000`         | `getStatus()` / `isExpiringSoon()` / `getRefreshTokenStatus()` 的默认阈值，也用于调度只读视图的 `expiring` 时间边界（`0.9.0`）；`createHttp` 不暴露该选项                                                                 | 0.3.0 / 0.9.0 |
| `isRecoverableError`  | `(error, reasons) => boolean` | 见 `recoverable` 说明 | `invalid` / `refresh-failed` 的 `recoverable` 判定；入参为失败错误与参与原因数组。默认 `reasons` 含 `unauthorized` → `false`，否则 network / timeout / HTTP >= 500 → `true`；只认严格 `true`，抛错按 `false` | 0.7.0 |
| `refreshLockName`     | `string \| false`        | `"vueboot:http:refresh"` | 跨 tab 刷新互斥的 Web Locks 名称，`false` 关闭；`createHttp` 会按 storage key 派生为 `vueboot:http:refresh:<key>`。没有 `storage` 适配器时锁不会启用；无 `navigator.locks` 时自动跳过 | 0.7.0 |

> 两处同名 `storage` 不要混淆：这里的 `SessionOptions.storage` 是会话持久化**适配器对象**；后面「存储」一节的 `SessionStorageOptions.storage` 是底层 **Web Storage 实例**（默认 `localStorage`）。使用 `createHttp` 时只配置后者，前者由插件内部装配。

`Session` 的入参兜底（自 `0.5.0` 起）：

- 构造器：`options` 为 `null` / 非对象（数组按非法对象）、读取属性抛错、`storage` 适配器缺少 `read` / `write`（`subscribe` 存在但不是函数同样非法）、`refresh` / `isRecoverableError` 不是函数、`refreshLockName` 不是非空字符串或 `false` 时抛 `TypeError`；通过 `new Session` 直接构造时，毫秒配置为非有限数或负数会回落默认值，避免负值导致立即超时（`createHttp` 入口则会在装配期直接抛 `TypeError`）；`expiringThresholdMs` 接受任意有限数字（负数等价于不提前判定 `expiring`），非有限数回落默认 `60_000`。
- `restore(null)` 按默认选项处理；`setTokens(tokens, null)` 按无选项处理；`updateTokens(null)` 先校验参数并抛 `TypeError`（与是否已有 token 无关）。
- 自 `0.6.1` 起，`on` 的未知事件类型抛 `TypeError`；`setTokens` / `login` 的非对象 `tokens`（含数组）抛 `TypeError`；`cookieMode` 只认严格 `true`。
- `on(type, listener)` 的 `listener` 非函数抛 `TypeError`；`reason` 非字符串回落默认原因。
- 阈值 / `now` 参数非有限数时回落默认阈值 / 当前时间，避免状态被误判为 `valid`；阈值允许负数（等价于不提前判定 `expiring`）。

注意 `SessionRefresh` 与 `RefreshHandler` 的参数形式不同（位置参数 vs 对象参数）：

```ts
import { Session } from "@vueboot/http";

// 单独实例化：只要会话状态，不装配 axios
const session = new Session({
  refreshTimeoutMs: 0, // 测试时可关掉真实定时器
  refresh: async (refreshToken, signal, reason) => {
    const res = await fetch("/auth/refresh", {
      method: "POST",
      body: JSON.stringify({ refreshToken }),
      signal,
    });
    const data = await res.json();
    return { accessToken: data.access_token, expiresIn: data.expires_in };
  },
});
```

### 单位约定

- `AuthTokens` 的 `expiresIn` / `expiresAt`、`refreshExpiresIn` / `refreshExpiresAt`，以及快照里的 `expiresAt` / `refreshExpiresAt` 单位是**秒**（`expiresAt` 是秒级绝对时间戳）。
- `refreshBeforeExpirationMs` / `refreshTimeoutMs` / `refreshCooldownMs` / `proactiveCooldownMs` / `expiringThresholdMs` 单位是**毫秒**。
- `expiresAt` 优先于 `expiresIn`；`refreshExpiresAt` 优先于 `refreshExpiresIn`。

### `TokenStatus` 五态

| 状态        | 条件                                                        | `isAuthenticated()` |
| ----------- | ----------------------------------------------------------- | ------------------- |
| `anonymous` | 无 accessToken 且无 refreshToken                            | ❌                  |
| `expired`   | 无 accessToken 但有 refreshToken；或有 accessToken 但已到期 | ❌                  |
| `valid`     | 有 accessToken，剩余时间 > 阈值                             | ✅                  |
| `expiring`  | 有 accessToken，剩余时间 ≤ 阈值                             | ✅                  |
| `unknown`   | 有 accessToken 但没有 `expiresAt`（交给 401 兜底）          | ✅                  |

`isAuthenticated()` 等价于 `valid` / `expiring` / `unknown`；`isAccessTokenValid()` 等价于「有 accessToken 且状态不为 `expired`」。

### refreshToken 自身状态

`getRefreshTokenStatus(thresholdMs?, now?)` 返回 `RefreshTokenStatus`：

| 状态       | 条件                                          |
| ---------- | --------------------------------------------- |
| `missing`  | 本地没有 refreshToken（cookie 模式或未登录）  |
| `valid`    | 有 `refreshExpiresAt` 且剩余时间 > 阈值       |
| `expiring` | 剩余时间 ≤ 阈值（默认 `expiringThresholdMs`） |
| `expired`  | 已到 `refreshExpiresAt`                       |
| `unknown`  | 有 refreshToken 但后端未下发过期时间          |

语义：

- 非 cookie 模式下 `refreshToken` 已过期时，`refresh()` 不发起网络请求，直接失败并按规则派发 `invalid`。
- `refreshExpiresAt` 与 `refreshToken` 成对维护：本次给了 refreshToken 却没给过期信息时清空旧过期时间；两者都没给（只续期 accessToken）时保留旧值。
- cookie 模式以浏览器 cookie 为准，插件不做本地过期拦截。

### 公开方法

以 `src/session.ts` 的公开成员为准：

| 签名                                                                                                        | 说明                                                                                                                                     | 版本  |
| ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| `restore(options?: RestoreOptions): Promise<RestoreResult>`                                                 | 水合 + 安装跨 tab / 过期调度 + 按状态静默恢复；可重复调用，不抛错（存储 / 刷新失败折算成结果）。`dispose()` 后直接返回当前状态；重叠并发调用共享同一恢复事务（见「边界条件」）           | 0.3.0 / 1.1.1 |
| `probe(): Promise<RestoreResult>`                                                                           | 等价于 `restore({ cookieProbe: true })`；`cookieProbe` 只在 `cookieMode` 且本地无 token 时才真正尝试刷新，其余情况等价于 `restore()`；与并发 `restore()` 共享事务并可按意图升级（见「边界条件」）     | 0.3.0 / 1.1.1 |
| `login(tokens: AuthTokens): TokenSnapshot`                                                                  | 登录成功写入 token，派发 `login`；`tokens` 非对象（数组按非法对象）或 `accessToken` 为空抛 `TypeError`；`disposed` 状态抛 `Error`；负数 `expiresIn` / `refreshExpiresIn` 抛 `RangeError` | 0.3.0 / 0.6.1 |
| `logout(reason?: string): void`                                                                             | 本地清理，派发 `clear`（`reason` 默认 `"logout"`）                                                                                       | 0.3.0 |
| `setTokens(tokens: AuthTokens, options?: { event?: "login" \| "refresh"; reason?: string }): TokenSnapshot` | `login` / 刷新的底层写入；`tokens` 非对象或缺少 `accessToken` 抛 `TypeError`，`disposed` 状态抛 `Error`；负数 `expiresIn` / `refreshExpiresIn` 抛 `RangeError`。未显式指定 `event` 时：此前有 accessToken 派发 `refresh`，否则派发 `login` | 0.3.0 / 0.6.1 |
| `updateTokens(partial: Partial<AuthTokens>, reason?: string): TokenSnapshot`                                | 局部更新（调试 / 外部续期）；先校验参数，`null` / 非对象（含数组）抛 `TypeError`；无 `accessToken` 抛 `Error`；`tokenType` / `accessToken` 非字符串抛 `TypeError`（空字符串 accessToken 按无可用 token 抛 `Error`）；派发 `refresh` | 0.3.0 / 0.6.1 |
| `clear(reason?: string): void`                                                                              | 清空本地状态并写 `null` 到存储（其他 tab 才能感知登出），派发 `clear`；不重置失败冷却                                                                              | 0.3.0 |
| `refresh(reason?: RefreshReason): Promise<TokenSnapshot>`                                                   | 刷新 token，`reason` 默认 `"proactive"`，非法原因值归为 `"proactive"`；并发调用共享同一个 inflight；启用锁时同一存储的多个 tab 串行刷新，锁内先重读存储（`0.7.0`）。冷却中 / 未配置回调 / 无凭据 / `disposed` 时以 `Error`（带 `kind: "unknown"`）拒绝；超时以 `kind: "timeout"` 拒绝；刷新回调自身抛出的错误原样拒绝。刷新返回前会话 `version` 已变化时丢弃结果并返回当前快照（不写回） | 0.3.0 / 0.7.0 |
| `markInvalid(reason?: string, error?: unknown): void`                                                       | 派发 `invalid` → `change`（不清理 token、不通知视图）。`error` 会经 `sanitizeErrorForPayload` 脱敏后写入 payload；手动调用时 `recoverable` 保持 `undefined`。供内部与高级场景使用 | 0.3.0 / 0.7.0 |
| `markExpired(reason?: string): void`                                                                        | 派发一次 `expire` → `change` 并通知视图（同一 token 生命周期内只派发一次；写入新 token 状态时重置）                                                                                     | 0.3.0 |
| `isCoolingDown(reason?: RefreshReason): boolean`                                                            | 指定原因的冷却是否仍在生效；`bootstrap` 恒为 `false`（不受冷却约束，且失败也不写入认证冷却，`0.7.0`）                                      | 0.3.0 / 0.7.0 |
| `resetCooldown(): void`                                                                                     | 清除两种失败冷却（调试 / 立即重试）                                                                                                      | 0.3.0 |
| `getStatus(thresholdMs?: number): TokenStatus`                                                              | 当前 accessToken 状态                                                                                                                    | 0.3.0 |
| `isAuthenticated(): boolean`                                                                                | 路由守卫用；`unknown` 视为已登录                                                                                                         | 0.3.0 |
| `isAccessTokenValid(): boolean`                                                                             | 有 accessToken 且未过期                                                                                                                  | 0.3.0 |
| `isExpiringSoon(thresholdMs?: number): boolean`                                                             | 有 `expiresAt` 且剩余时间 ≤ 阈值（已过期返回 `false`）                                                                                   | 0.3.0 |
| `getSnapshot(): TokenSnapshot`                                                                              | 当前状态浅拷贝；字段都是原始值，没有嵌套对象                                                                                             | 0.3.0 |
| `getViewState(): SessionView`                                                                               | 返回独立的会话视图副本（类型层字段为 `readonly`，运行时未冻结）；状态字段与对应 getter 一致，不含 `accessToken` / `refreshToken`，改写返回值不影响会话。详见「只读会话视图」 | 0.9.0 |
| `subscribeView(listener: (view: SessionView) => void): () => void`                                          | 订阅只读会话视图，返回取消函数；不立即回调，`listener` 非函数抛 `TypeError`；通知对象浅冻结并由订阅者共享，订阅者异常隔离，`dispose()` 清空视图订阅。详见「只读会话视图」 | 0.9.0 |
| `getAccessToken(): string \| undefined`                                                                     | 当前 accessToken                                                                                                                         | 0.3.0 |
| `getRefreshToken(): string \| undefined`                                                                    | 当前 refreshToken（cookie 模式下通常为 `undefined`）                                                                                     | 0.3.0 |
| `getTokenType(): string`                                                                                    | token 类型，默认 `"Bearer"`                                                                                                              | 0.3.0 |
| `getVersion(): number`                                                                                      | 状态版本号，`max(上一版本 + 1, Date.now())`                                                                                              | 0.3.0 |
| `getSessionId(): string \| undefined`                                                                       | 当前登录会话标识；`login` 时生成，`refresh` 保留，`logout` 清除，随快照持久化。用于阻止跨账号重放                                        | 0.3.0 |
| `hasAccessToken(): boolean`                                                                                 | 是否有 accessToken                                                                                                                       | 0.3.0 |
| `hasRefreshToken(): boolean`                                                                                | 是否有 refreshToken                                                                                                                      | 0.3.0 |
| `isRefreshTokenExpired(now?: number): boolean`                                                              | refreshToken 是否已过期（无 token / 无过期时间时返回 `false`）                                                                           | 0.3.0 |
| `getRefreshTokenStatus(thresholdMs?: number, now?: number): RefreshTokenStatus`                             | refreshToken 自身状态                                                                                                                    | 0.3.0 |
| `isHydrated(): boolean`                                                                                     | 是否已完成首次水合                                                                                                                       | 0.3.0 |
| `on(type: SessionEventType, listener): () => void`                                                          | 订阅事件，返回取消函数；未知事件类型或 listener 非函数抛 `TypeError`（`0.6.1`）                                                           | 0.3.0 |
| `off(type: SessionEventType, listener): void`                                                               | 取消订阅；未知事件类型或 listener 非函数静默忽略                                                                                         | 0.3.0 |
| `dispose(): void`                                                                                           | 终态。停止过期调度、注销存储订阅、中止在途刷新（显式拒绝 inflight，避免调用方永久挂起）并清空事件与视图订阅；此后再调用 `restore()` 只返回当前状态 | 0.3.0 / 0.9.0 |
| `readonly cookieMode: boolean`                                                                              | 构造时确定的 cookie 模式标记                                                                                                             | 0.3.0 |

会话事件与视图订阅者抛出的异常都会被隔离，不影响其他订阅者。

> `restore()` 期间若会话 `version` 因登出 / 重新登录 / 跨 tab 同步而变化，`refresh()` 会丢弃刷新结果并返回当前快照；`restore()` 此时仍把 `refresh` 记为 `"succeeded"`，`status` / `tokenStatus` / `authenticated` 按当前快照判定（可能为 `anonymous` 或 `expired`）。

#### 写入与事件边界

- **`refreshToken` 写入规则**：`setTokens` / `login` 中 `refreshToken: undefined`（或未传）沿用旧值；任一非 `undefined` 值只有「非空字符串」会被写入，空字符串 `""`、`null` 与其他非字符串脏值都会把 `refreshToken` 置为 `undefined`（移除旧值），避免快照里出现非字符串 token。`updateTokens` 中非字符串 `refreshToken` 按未提供处理（保留旧值），显式空字符串 `""` 移除。
- **过期时间写入**：`expiresAt` 优先于 `expiresIn`；`setTokens` 两者都未提供时会把 `expiresAt` 置为 `undefined`（退化为 `unknown`），不会沿用旧值；`updateTokens` 是局部更新，未提供有效过期信息时保留旧 `expiresAt`；`refresh()` 的「旧值仍在未来才沿用」规则仅适用于 `refresh()` 路径（见「刷新结果缺少 `expiresAt`」）。`expiresIn` / `refreshExpiresIn` 为非有限数时按未提供处理，负数抛 `RangeError`；`expiresAt` / `refreshExpiresAt` 不做负数校验（负时间戳按已过期处理）。`refreshToken` 本次提供但未给 refresh 过期信息时，旧的 `refreshExpiresAt` 会被清空（成对维护）；两者都未提供时保留旧值。
- **`refreshToken` 过期与缺失**：非 cookie 模式下，`refresh()` 在发起网络请求前先检查本地 `refreshToken` 是否过期，过期直接以 `kind: "unknown"` 失败；本地没有 `refreshToken` 同样直接失败。cookie 模式跳过本地检查。
- **`refresh()` 的事件类型**：`refresh()` 路径固定以 `setTokens(..., { event: "refresh" })` 写入，因此即使此前本地没有任何 token（如 `cookieMode` 首次 `bootstrap` / `probe` 刷新成功），派发的也是 `refresh` 而非 `login`。跨 tab 同步才按「此前是否有 accessToken」选择 `refresh` / `login`。
- **`expire` 调度**：写入时已过期的 accessToken 不会同步派发 `expire`，而是在下一个定时器 tick（延迟 0）补发一次；手动 `markExpired()` 后同一 token 不再重复派发。
- **`dispose()` 边界**：`restore` 返回当前状态，`setTokens` 抛 `Error`，`refresh` 以 `kind: "unknown"` 拒绝；`persist` / `scheduleExpiration` / `recordFailure` 内部短路。`on`、`markInvalid`、`markExpired`、`clear` 等同步方法没有 `disposed` 守卫，之后调用仍可能修改内存态或向新注册的监听器派发事件（不会写盘、不会重排定时器，视图订阅不会被通知）。业务不应在 `dispose()` 后继续使用会话。
- **`restore()` 不抛错的前提（`1.1.1` 加固）**：存储 `read` 失败、刷新失败、`cookieProbe` 读取抛错都会折算为结果；但自定义 `SessionStorage.subscribe` 自身抛出的异常不在捕获范围内，会从 `restore()` 抛出（内置存储适配器不会抛）；该次失败不会标记副作用已安装，后续 `restore()` 会重试订阅。存储 `read` 抛错时本轮不标记水合完成，后续 `restore()` 会重试读取；读取成功但无有效快照时 `isHydrated()` 为 `true`。
- **`restore()` / `probe()` 并发语义（`1.1.1` 变更）**：同一 `Session` 内重叠调用共享同一恢复事务，事务只结算一次；每个调用方返回字段值一致但各自独立的 `RestoreResult` 对象（对象引用不同；顶层字段可独立修改，`error` 为脱敏后的原对象引用，不深拷贝）。事务语义由意图集合决定，而非到达顺序：事务中存在任意 `probe()` / `restore({ cookieProbe: true })` 意图时整个事务按探测语义执行，普通 `restore()` 先发起也会被后到的 `probe()` 在决策前升级；`probe()` 先发起时并发的普通 `restore()` 也加入该探测事务；已完成决策的旧事务（即使其 Promise 尚未通知完成）不会被 `probe()` 加入，`probe()` 会发起新的探测事务。`same` 与 `cookieMode` 共用同一规则，模式只决定匿名时能否实际探测：`same` 匿名下两者均返回 `anonymous` / `not-needed` 且不刷新；`cookieMode` 匿名下事务包含探测意图时执行一次 `bootstrap` 刷新，同事务所有调用方等待并返回同一结算结果；`valid` / `expiring` / `expired` / `unknown` 下两种模式均共享同一结算，需要刷新时只发起一次 `bootstrap` 刷新且失败副作用只派发一次。并发水合共享同一次 `storage.read()`，副作用只安装一次；每次生成结算结果时只采样一次 `tokenStatus` 并派生 `status` / `authenticated`（刷新前的状态判定与刷新后的结果采样分别进行）。事务结算后立即清除，不缓存结果：结算后的新调用属于新事务，顺序调用（包括前一次 `bootstrap` 刷新失败结束后）会重新评估并可能再次刷新（`bootstrap` 不写认证冷却）。事务期间发生登录 / 登出 / 跨 tab 同步时按结算时的当前状态生成一次结果，同事务所有调用方一致；`dispose()` 中断在途刷新时所有等待方一致得到失败结算结果。

> `isAuthenticated()`：仅 API-KEY（`jwt: false` + `apiKey`）且不手动调用 `session.login` / `setTokens`、且本地没有遗留持久化 token 快照时返回 `false`，不能用作路由守卫，也不能作为登录失效的判定依据（`0.4.0`，限定条件自 `0.6.1` 起明确）。
>
> `restore()`：同上前提下，仅 API-KEY 模式只读到空快照（`status` 为 `"anonymous"`、`authenticated` 为 `false`），但仍会安装存储订阅与过期调度（`0.4.0`）；`restore()` 仍会正常水合 `storage`，若同源存在旧快照或跨 tab 写入了 token，会话会被恢复（且 JWT 插件未挂载，仅影响 `session` 状态）。

### 只读会话视图

`SessionView`、`getViewState()` 与 `subscribeView(listener)` 自 `0.9.0` 起提供。它们组成独立的只读视图通道，不改变会话事件、`change` 或刷新语义。

`getViewState()` 每次调用都返回一个新的 `SessionView` 独立副本（普通对象，运行时**未冻结**）。`SessionView` 字段在类型层声明为 `readonly`；即使通过类型断言改写返回值，也不会影响会话内部状态。字段均为原始值。视图**不包含 `accessToken` / `refreshToken`**（也不含 `tokenType`），只用于展示会话状态；需要读取 token 的底层场景继续使用各自 getter 或 `getSnapshot()`。

| 字段                 | 类型                 | 说明                                                                                     |
| -------------------- | -------------------- | ---------------------------------------------------------------------------------------- |
| `tokenStatus`        | `TokenStatus`        | 当前 accessToken 状态，等价于 `getStatus()`（默认阈值、当前时间）                        |
| `authenticated`      | `boolean`            | 等价于 `isAuthenticated()`；`valid` / `expiring` / `unknown` 为 `true`                   |
| `refreshTokenStatus` | `RefreshTokenStatus` | refreshToken 自身状态，等价于 `getRefreshTokenStatus()`（默认阈值、当前时间）            |
| `expiresAt?`         | `number`             | accessToken 过期时间，**秒**级 Unix 时间戳；未提供时为 `undefined`                      |
| `refreshExpiresAt?`  | `number`             | refreshToken 过期时间，**秒**级 Unix 时间戳；未提供时为 `undefined`                     |
| `version`            | `number`             | 状态版本号，等价于 `getVersion()`                                                        |
| `sessionId?`         | `string`             | 当前登录会话标识，等价于 `getSessionId()`；未登录时为 `undefined`                       |

`sessionId` / `version` 的生成时机、持久化与业务使用场景（识别切换账号、丢弃旧身份异步操作结果）见 [session.md](./session.md#sessionid-与-version-工作机制)。

视图内的 `tokenStatus` 与 `authenticated` 来自**同一次** token 状态采样：`getViewState()` 只调用一次 `getStatus()`，再由同一个 `tokenStatus` 派生 `authenticated`（与 `isAuthenticated()` 共用同一判定）。因此即使采样时刻跨过 `expiresAt` 边界，也不会出现 `expiring` + `authenticated: false` 的矛盾组合。`refreshTokenStatus` 仍独立调用 `getRefreshTokenStatus()`，使用独立的时间判断。

`subscribeView(listener)` 的契约：

- 注册时**不立即回调**。初始状态请先调用 `getViewState()`，再调用 `subscribeView(listener)` 接收后续变化。
- `listener` 不是函数（含 `null` / `undefined`）时抛 `TypeError`，实例已 `dispose()` 也先校验入参。
- 返回取消函数，调用后不再收到视图通知，可重复调用；同一 `listener` 重复注册只保留一份订阅。
- 每次实际通知的 `view` 在发布前经 `Object.freeze` **浅冻结**；7 个字段均为原始值，不需要深冻结。全部订阅者收到同一个冻结对象，运行时无法改写它（严格模式下改写抛 `TypeError`），改写尝试不会影响其他订阅者或被去重缓存。`getViewState()` 对外返回的副本始终未冻结；`notifyView()` 只冻结本次内部生成的通知视图。
- 订阅者抛出的异常逐个隔离，不影响其他订阅者。
- 每次通知按订阅时的监听快照投递：回调中新增的订阅者不参与本次通知；回调中取消其他订阅后其不再收到本次通知。若回调中同步写入会话状态，会立即通知最新视图，尚未收到旧视图的订阅者不会再收到已过期的旧视图。
- `dispose()` 是终态：清空全部视图订阅且不会为此补发回调；之后传入合法函数只返回一个空的取消函数，不会注册或收到通知。

通知时机与顺序：

- 状态写入完成后才通知，顺序固定为 **具体事件（`hydrate` / `login` / `refresh` / `expire` / `clear`）→ `change` → `subscribeView` 订阅者**。
- `invalid` 与 `refresh-failed` **不通知视图订阅者**；`invalid` → `change` → `refresh-failed` 的原有派发顺序不变（`invalid` 之后仍有 `change`）。
- 每次发布先生成并浅冻结新视图，再用**同一个冻结对象**与上一次实际通知的视图按 7 个字段逐一比较，完全相同则不重复回调；否则将它记录为上一次通知的视图，并把同一冻结对象传给全部订阅者。
- 时间边界不新增事件类型，也不额外派发 `change`：accessToken 的 `expiring`、refreshToken 的 `expiring` / `expired` 到点只通知视图订阅者。accessToken 实际到达 `expiresAt` 时保留原有 `expire` 语义：同一 token 仅一次 `expire` → `change` → 视图通知。多个边界同时到点在同一次调度中处理，视图仍按 7 字段去重。
- 视图时间边界使用唯一的过期定时器调度，阈值取构造时的内部 `expiringThresholdMs`（默认 `60_000` 毫秒，未新增公开 getter）；`createHttp` 不暴露该阈值。

完整的最小化接入示例与 Vue 3 最佳实践示例（唯一订阅 + `provide` / `inject`、路由守卫、清理与字段分工）见 [README](../README.md) 的「只读会话视图」一节。

### 事件

`SessionEventType` 仍共 8 个，`SessionEventPayload` 形状不变。回调参数为 `SessionEventPayload`：

```ts
interface SessionEventPayload {
  type: SessionEventType;
  snapshot: TokenSnapshot;
  previous: TokenSnapshot | null;
  /** 事件原因；refresh-failed 并发时可能是 "proactive+unauthorized" */
  reason?: string;
  /** invalid / refresh-failed 携带，已脱敏 */
  error?: unknown;
  /**
   * invalid / refresh-failed 携带：本次失败是否可能自愈（自 0.7.0 起）
   * - true：客户端主动刷新遇到瞬态失败（network / timeout / HTTP >= 500）
   * - false：权威失效（unauthorized）、本地凭据缺失或非瞬态错误
   * - undefined：未经判定（如手动 markInvalid）
   */
  recoverable?: boolean;
}
```

派发顺序固定为 `invalid` → `change`（`invalid` 的追加总汇事件）→ `refresh-failed`，`0.7.0` 与 `0.9.0` 均未调整；视图订阅不参与该序列，`invalid` / `refresh-failed` 不通知视图订阅者（见上方「只读会话视图」）。`0.9.0` 新增的视图通知不是会话事件，时间边界不会为 `SessionEventType` 增加成员。

`recoverable` 默认判定（`0.7.0`）：

| 条件 | 取值 |
| --- | --- |
| `reasons` 含 `unauthorized` | `false` |
| 错误 `kind` 为 `network` / `timeout` | `true` |
| 错误 `kind` 为 `http` 且 `status >= 500` | `true` |
| 其它（`business` / `canceled` / `unknown` / 本地无凭据） | `false` |

直接使用 `Session` 时，若刷新实现抛出的是原生 AxiosError（无归一化 `kind`），默认判定会回退读取 `response.status >= 500` 视为可自愈。

需要放宽（例如把 401 后的网络超时也视为可自愈）时传 `isRecoverableError`；回调抛错按 `false` 处理。

| 事件             | 触发时机                                                                                          | 版本  |
| ---------------- | ------------------------------------------------------------------------------------------------- | ----- |
| `hydrate`        | 从持久化恢复成功（`reason` 为 `"storage-restore"`）                                               | 0.3.0 |
| `login`          | 显式 `login` / `setTokens(..., { event: "login" })`，或 `setTokens` 未指定事件且此前没有 accessToken；也含跨 tab 同步到新登录。注意 `refresh()` 路径即使此前无 token 也派发 `refresh` 而非 `login` | 0.3.0 |
| `refresh`        | 已有 token 被替换（含跨 tab 同步）；也包括 `refresh()` 路径首次从匿名取得 token                    | 0.3.0 |
| `expire`         | accessToken 到期，按 `expiresAt` 精确调度，同一 token 只派发一次                                  | 0.3.0 |
| `invalid`        | 被判定会话失效：服务端 401 刷新失败，或 `proactive` / `bootstrap` 刷新失败且 accessToken 已不可用；`reason` 为 `"refresh failed: <reasons>"`；payload 带脱敏 `error` 与 `recoverable`（`0.7.0`） | 0.3.0 / 0.7.0 |
| `clear`          | 手动登出（`reason` 默认 `"logout"`）或外部登出（`"external-sync"`）                               | 0.3.0 |
| `change`         | 总汇事件：只对应现有会话状态事件，除 `refresh-failed` 外的每个事件之后追加派发一次（payload 为源事件 payload 的副本，仅 `type` 改为 `"change"`，保留 `reason` 及 `invalid` 时的 `error` / `recoverable`）；时间边界本身不触发 `change`，accessToken 到点仍通过原有 `expire` 事件（随后一次 `change`）体现，`0.9.0` 未改变该语义 | 0.3.0 |
| `refresh-failed` | 任意刷新失败只派发一次（共享 inflight 内），`payload` 带 `error`、`recoverable` 与 `reason`；并发原因用 `+` 汇总（`recoverable` 自 0.7.0），汇总顺序取决于调用 / 加入顺序，不要依赖固定顺序 | 0.3.0 / 0.7.0 |

### `restore()` 返回值

`RestoreOptions` 只有一个字段 `cookieProbe?: boolean`（cookie 模式下本地无 token 时也尝试一次刷新，用于按需探测会话）。

`RestoreResult`：

| 字段            | 类型                                                                    | 说明                                                                                                                                                                                                  | 版本  |
| --------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| `status`        | `"anonymous" \| "authenticated" \| "refreshed" \| "expired"`            | 身份恢复结果：`anonymous` 无任何 token；`authenticated` 有可用 token（含 `expiring` / `unknown`，或刷新失败但仍可用）；`refreshed` 启动刷新成功且结果可用；`expired` 有 token 但 accessToken 已不可用 | 0.3.0 |
| `tokenStatus`   | `TokenStatus`                                                           | 当前 token 状态：`anonymous` / `valid` / `expiring` / `expired` / `unknown`                                                                                                                           | 0.3.0 |
| `refresh`       | `"not-needed" \| "no-handler" \| "no-token" \| "succeeded" \| "failed"` | 本次刷新尝试的结果：不需要刷新 / 未配置 `refresh` / 本地无 refreshToken（非 cookie 模式）/ 成功 / 失败                                                                                                | 0.3.0 |
| `authenticated` | `boolean`                                                               | 等价于 `isAuthenticated()`；判断能否访问受保护页面应使用它                                                                                                                                            | 0.3.0 |
| `error?`        | `unknown`                                                               | `refresh` 为 `failed` / `no-handler` / `no-token` 时的原始错误，已脱敏                                                                                                                                | 0.3.0 |

> `status` **不等于**刷新结果。刷新失败但 token 仍在有效期时，`status` 是 `authenticated`、`refresh` 是 `failed`，会话继续可用，等真正过期后由 401 兜底。不要用 `status === "expired"` 推断「刷新失败」。
>
> 刷新成功但后端返回了已过期的 token 时，`refresh` 是 `succeeded` 而 `status` 是 `expired`。

---

## 刷新契约

### `refreshWhen`

```ts
interface AuthFailure {
  /** HTTP 状态码；业务码失败时为 undefined */
  status?: number;
  /** 解包后的业务码；HTTP 错误时为 undefined */
  code?: number | string;
  message: string;
  /** 原始响应体（HTTP 错误）或信封（业务错误） */
  data?: unknown;
  config: InternalAxiosRequestConfig;
}

type RefreshWhen = (failure: AuthFailure) => boolean | Promise<boolean>;
```

`refreshWhen` 自 `0.3.0` 起提供；只有同时启用 JWT（`jwt !== false`）且传入 `refresh` 时才注册响应段刷新拦截器，否则 `refreshWhen` 不会被调用。

默认规则：`status === 401` 或业务码 `401`（数字 / 字符串都算，按 `String()` 比较）。

`AuthFailure.message` 取自原始错误（HTTP 错误是 axios 的 `message`，业务错误优先信封 `message` 或兜底文案），不是归一化后的展示文案；需要后端文案时读 `data`。`data` 在 HTTP 错误时是原始响应体，在业务错误时是解包前的原始信封。

自定义示例：

```ts
// 自定义业务码
refreshWhen: ({ status, code }) =>
  status === 401 || code === 10001 || code === "TOKEN_EXPIRED",

// 网关：HTTP 200 + 特定标记（信封装配器把该响应判为失败时）
refreshWhen: ({ status, data }) =>
  status === 401 || (data as { relogin?: boolean })?.relogin === true,
```

**不会进入判定**的情况：

- 网络错误、超时、取消（没有拿到响应）。
- `skipAuth`、`skipRefresh`、已标记 `_retry` 的请求。
- 跨域绝对 URL 的失败（`allowCrossOriginAuth` 未开启时，与本地会话无关）。
- `jwt: false` 或未传 `refresh`（响应段 JWT 刷新拦截器不会注册）。

判定回调自身抛错按 `false` 处理，且不覆盖原始错误；判定返回值只认严格 `true`（真值字符串 / 数字不会触发刷新）。

### 刷新流程

1. 判定为 `true` 后先标记 `config._retry = true`（每个请求最多重放一次）。
2. 若已有刷新在途，合并到同一 inflight（单飞），并把本次原因记入参与原因集合。
3. 刷新成功：写回 token、派发 `refresh`，幂等请求带新 token 重放。
4. 刷新失败：**保留原始错误**交给业务，按规则派发 `invalid` / `refresh-failed`，并记录冷却。
5. 刷新请求走独立的 `refreshHttp` 实例（不挂认证插件），不会因为刷新请求再次 401 而递归。
6. 刷新返回时会话版本（`version`）已变化（登出 / 重新登录 / 跨 tab 同步）时丢弃结果。

#### 跨 tab 刷新协调（0.7.0）

启用条件：`Session` 传入了 `storage`、`refreshLockName !== false`，且环境支持 `navigator.locks`
（SecureContext：https / localhost；不支持时行为与旧版完全一致）。

1. 刷新请求段外层获取同名 Web Lock；`createHttp` 按 `storage.key` 派生名称，
   同源下不同 key 的客户端互不阻塞。
2. 锁内先重读存储：若快照 `version > 本次 versionBefore` 且含可用 `accessToken`
   （无 `expiresAt` 视为可用），按跨 tab 同步语义采纳（派发 `refresh` / `login`，
   `reason` 为 `"external-sync"`，并清空冷却），**不再发起请求**。
3. 锁内发现本实例 `version` 已变化（登录 / 登出 / 同步）时直接返回当前快照，不请求。
4. 锁等待受 `refreshTimeoutMs` 约束（`refreshTimeoutMs: 0` 表示不设置等待超时）；超时或获取失败时先重读一次存储，
   仍未命中则**降级为无锁执行**（可用性优先）。
5. 刷新成功后等待持久化写入完成再释放锁（兼容异步 `write`），其他 tab 才能读到新快照。
6. `dispose()` 会中止仍在等待的锁。

刷新回调拿到的是对象参数：

```ts
refresh: async ({ http, refreshToken, signal, reason }) => {
  // http 是 refreshHttp；reason: 'bootstrap' | 'proactive' | 'unauthorized'
  // cookieMode 下 refreshToken 为 undefined
  const { data } = await http.post(
    "/auth/refresh",
    { refreshToken },
    { signal },
  );
  return { accessToken: data.access_token, expiresIn: data.expires_in };
};
```

刷新回调必须返回对象（`AuthTokens`）。当前实现直接读取返回值的 `expiresAt` / `expiresIn`，返回 `null` / 非对象时会抛 `TypeError` 并走刷新失败流程（没有专门的入参校验错误类型）。

**主动刷新（`proactive`）不经过 `refreshWhen`**：在 JWT 请求段内，临近 `expiresAt`（`refreshBeforeExpirationMs`，默认 60s）且不处于 `proactive` 冷却时由插件自行决定；失败时以当前会话状态为准（通常降级为当前 token；若期间已登出则不再注入），不影响本次请求。`skipAuth` 请求在检查前直接返回，不会触发主动刷新。

### 重放与幂等 method

自动重放只默认对幂等 method（`GET` / `HEAD` / `OPTIONS`）开启。

| 场景                                                                  | 行为                                                                                    |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 幂等请求 + 判定为刷新                                                 | 刷新后带新 token 重放一次                                                               |
| 非幂等请求，`retryOnUnauthorized` / `retryUnauthorized` 未开启        | 不重放                                                                                  |
| 非幂等请求 + HTTP 401（默认规则）                                     | 仍会刷新 token（`unauthorized`），但不重放，原错误返回                                  |
| 非幂等请求 + 默认规则命中的业务码 401（HTTP 200 + `code: 401`）       | 既不刷新也不重放（更可能是业务拒绝）；自定义 `refreshWhen` 明确判定时才刷新，依旧不重放 |
| 请求级 `retryUnauthorized: true` 或实例级 `retryOnUnauthorized: true` | 允许非幂等重放                                                                          |

其他重放守卫：

- **body 不可重放 / 已取消**：`ReadableStream`、Node Readable（同时具备 `pipe` 与 `read`）或请求已 abort（`config.signal.aborted`）时放弃重放并返回原始错误。注意：对允许重放的请求（幂等 method 或显式开启重放），当前实现会先完成 `unauthorized` 刷新再检查 body，因此 token 仍可能已刷新（测试固化 `refresh` 调用一次）；而「版本已变化」分支在刷新前就直接放弃。
- **`sessionId` 守卫**：请求发送时绑定 `config._sessionId`；刷新返回后 `session.getSessionId()` 变化（跨 tab 重新登录 / 切换账号）则放弃重放，避免拿新账号的 token 执行旧请求。未绑定 `sessionId` 的冷启动请求（发送时没有任何 `Authorization` 头）允许跟随新会话重放；静态或请求级 `Authorization` 不算冷启动。
- **版本守卫**：`config._tokenVersion` 与会话当前 `version` 不同时，说明其他请求已经刷新或会话已变化——不再发起刷新；若可重放且有可用 token、同一会话且 body 可重放，则直接用新 token 重放。
- 刷新后快照没有 `accessToken`（会话已被清空）时不重放，避免拼出 `Bearer undefined`。
- 非幂等请求在「版本已变化」分支同样受 `canReplay` 限制：未开启 `retryOnUnauthorized` / `retryUnauthorized` 时直接返回原始错误。

### 冷却

| 失败原因        | 冷却                           | 说明                                                       |
| --------------- | ------------------------------ | ---------------------------------------------------------- |
| `proactive`     | `proactiveCooldownMs`，默认 3s | 不阻塞 401 刷新                                            |
| `unauthorized`  | `refreshCooldownMs`，默认 10s  | 只由 `unauthorized` 失败写入                               |
| `bootstrap`     | 无                             | 失败不写入认证冷却（`0.7.0`）；本身可绕过冷却重试          |

- 冷却期内再次调用 `refresh()` 会立即以 `Error`（`kind: "unknown"`，文案「Session expired, please try again later」）拒绝；`bootstrap` 可绕过冷却。
- 并发刷新共享同一次请求，失败时按**所有参与原因**记录冷却，`refresh-failed` 的 `reason` 用 `+` 汇总（如 `proactive+unauthorized`，顺序取决于调用 / 加入顺序）。纯 `bootstrap` 失败不再影响 `unauthorized` 刷新；`bootstrap+unauthorized` 并发失败仍记 unauthorized 冷却。
- `session.refresh()` 成功、显式 `login`（或 `setTokens` 以 `login` 事件写入）、跨 tab 同步到新 token 都会清空冷却；`clear()` / `logout()` 与以 `refresh` 事件写入的手动 `setTokens` 不重置冷却。
- 是否派发 `invalid`：`unauthorized` 视为服务端权威失效，只要本地还有 token 就派发；`proactive` / `bootstrap` 只在 accessToken 已不可用时（`isAccessTokenValid()` 为 `false`）且本地仍有 token 时才派发，避免网络抖动把仍可用的会话踢下线。本地已无任何 token 时不派发。业务可用 payload 的 `recoverable` 决定是否软登出（`0.7.0`）。

### 刷新结果缺少 `expiresAt`

刷新回调最好返回 `expiresIn` / `expiresAt`。若两者都没有：

- 上一次的 `expiresAt` 仍在未来 → 沿用旧值，避免会话退化为 `unknown` 后不再主动刷新。
- 旧值已经过去 → 保留 `unknown`，不会在刷新成功后立即派发 `expire`。
- 该沿用规则只作用于 `refresh()` 路径；`setTokens` 省略过期信息会清空旧 `expiresAt`，`updateTokens` 省略则保留旧 `expiresAt`（局部更新语义）。

---

## 拦截器

业务不要直接往 axios 实例上注册拦截器，改为在初始化时声明插槽。单个插槽支持三种写法：函数、函数数组、`{ onFulfilled, onRejected }` 对象（数组元素也可以是对象）；插槽值为 `undefined` / `null` 按未配置处理，非法条目在装配期抛带路径的 `TypeError`。

```ts
createHttp({
  interceptors: {
    request: {
      beforeAuth: (config) => config, // 认证头写入前
      afterAuth: (config) => config, // 认证头写入后、发送前；重放时 config._retry === true
    },
    response: {
      beforeUnwrap: (response) => response, // 原始 AxiosResponse，早于解包
      afterSettled: (response) => response, // 解包后的 data / NormalizedError
    },
  },
});
```

`HttpInterceptorsOptions` 插槽：

| 插槽                    | 形态                                           | 看到什么                                                                            | 版本  |
| ----------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------- | ----- |
| `request.beforeAuth`    | `RequestInterceptor \| RequestInterceptor[]`   | 尚未写入认证头的 config；适合按域改写 header                                        | 0.3.0 |
| `request.afterAuth`     | 同上                                           | 已写入认证头的 config；重放时 `config._retry === true`                              | 0.3.0 |
| `response.beforeUnwrap` | `ResponseInterceptor \| ResponseInterceptor[]` | 原始 `AxiosResponse`（`onRejected` 收到未归一化的原始错误，如 `AxiosError` 或解包前错误），会看到**将被刷新的 401**（在刷新判定之前）；按 HTTP 尝试次数调用，也会看到重放结果 | 0.3.0 |
| `response.afterSettled` | 同上                                           | 最终结果：解包后的 `response`，或 `NormalizedError`（`onRejected` 收到的已是归一化错误）；重放时同一逻辑请求只回调一次（内层重放链结算后外层链跳过） | 0.3.0 / 1.1.1 |

`RefreshInterceptorsOptions` 插槽：`request`、`response.beforeUnwrap`、`response.afterSettled`，没有认证段（刷新实例不挂认证插件）。该选项自 `0.3.2` 起提供。

### 主实例执行顺序

```text
静态 headers 作为实例 defaults 在拦截器前合并
请求：logger → request.beforeAuth → api-key → jwt → request.afterAuth
响应：response.beforeUnwrap → unwrap → jwt → error-normalizer → logger → response.afterSettled
```

- 请求段 `jwt` 仅在 `jwt !== false` 时注册；响应段 `jwt` 仅在 `jwt !== false` 且传入 `refresh` 时注册。
- `api-key` 仅在传入 `apiKey` 时注册；`logger` 仅在传入 `logger` 时注册。

### 刷新实例执行顺序

```text
请求：logger → refreshInterceptors.request
响应：refreshInterceptors.response.beforeUnwrap → unwrap → error-normalizer → logger → refreshInterceptors.response.afterSettled
```

注册顺序由插件计算：axios 请求拦截器是 LIFO，插件按执行顺序**倒序**注册；响应拦截器是 FIFO，按执行顺序**正序**注册。业务不需要关心 LIFO / FIFO。

### 插槽在重放 / 401 场景能看到什么

- `response.beforeUnwrap` 先于 JWT 刷新判定，因此能看到那个将被刷新的 401（或其业务错误）；它按 HTTP 尝试次数执行（401 一次、重放结果一次）。
- 刷新成功后的重放会**再走一遍**完整请求链与响应链：`request.beforeAuth` / `afterAuth` 会被再次调用，`config._retry === true`，非幂等副作用逻辑应据此跳过。
- `response.afterSettled` 只看到最终结果，且**同一逻辑请求只回调一次（`1.1.1` 变更）**：重放调用 `http(config)` 时由内层重放链完成最终结算（成功结果或归一化错误），外层链检测到已结算结果后跳过；最终失败时 `onRejected` 也只收到一次 `NormalizedError`。`logger` 的请求日志按每次 HTTP 尝试输出（原始请求 + 重放请求），最终响应日志只输出一次。
- `logger` 排在归一化之后，失败分支拿到的是 `NormalizedError`。

### 为什么刷新实例不挂认证插件

`refreshHttp` 不挂 JWT / API Key 注入与 JWT 刷新拦截器，否则刷新请求返回 401 时会再触发一次刷新，形成 401 递归。它只挂 `unwrap` / `error-normalizer` / logger 与 `refreshInterceptors` 插槽。`dispose()` 会一并注销这些拦截器。

### 插槽抛错的后果

- 主实例请求插槽抛错 → 该请求失败，经错误归一化后以 `NormalizedError`（通常 `kind: "unknown"`）拒绝。
- 刷新实例插槽抛错 → 刷新失败，按规则派发 `refresh-failed`；非 `bootstrap` 原因会写入对应失败冷却（`bootstrap` 不写认证冷却）。
- **不要在 `refreshInterceptors.response.afterSettled.onRejected` 里吞掉错误或改写成成功响应**：刷新结果会被当作 `AuthTokens` 解析，改写会污染会话。
- 刷新链上的插槽只适合加 header、埋点这类轻量处理；`afterSettled` 位于刷新链末端，其抛出的错误不会再经过 `error-normalizer`。

### 自定义实例

传入自定义 `instance` 时，该实例上已有的拦截器不受插件控制，也可能先于 / 晚于插件链执行，推荐传干净实例。同一实例不要共享给 `headers` 不同的多个客户端，否则静态头会互相覆盖。

---

## 存储

`createHttp` 的 `storage` 接受 `SessionStorageOptions`：

表中的 `storage` 是 `SessionStorageOptions` 的字段，类型 `Storage`，即原生 Web Storage 实例（`localStorage` / `sessionStorage`）；它与 `Session` 一节的 `SessionOptions.storage`（`SessionStorage` 适配器）同名但不同物。`createHttp` 的顶层 `storage` 是配置对象，因此自定义底层存储写作 `createHttp({ storage: { storage: window.sessionStorage } })`——外层是配置，内层才是存储实例。

| 字段         | 类型                   | 默认值                | 语义                                                                                                                                                                                 | 版本  |
| ------------ | ---------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----- |
| `key`        | `string`               | `"app.auth"`          | 主 key，必须是非空字符串（`0.6.1`）                                                                                                                                                 | 0.3.0 |
| `refreshKey` | `string`               | `` `${key}.rt` ``     | `separate` 策略下 refreshToken 的 key，必须是非空字符串（`0.6.1`）；与 `key` 相同时 `separate` 退化为单 key 存储                                                                     | 0.3.0 |
| `storage`    | `Storage`              | `localStorage`        | 底层 Web Storage 实例（`localStorage` / `sessionStorage` 均可传）；必须实现 `getItem` / `setItem` / `removeItem`（`0.6.1`）。不传时取 `localStorage`，取不到（SSR / 隐私模式）则静默降级为不持久化。不是 `SessionOptions.storage` 的会话适配器 | 0.3.0 |
| `maxAgeMs`   | `number`               | 30 天                 | 持久化兜底有效期；`0` 表示不校验；装配期只接受非负有限数字（`0.6.1`）                                                                                                                | 0.3.0 / 0.6.1 |
| `strategy`   | `RefreshTokenStrategy` | `"same"`              | `same` / `omit` / `separate`                                                                                                                                                         | 0.3.0 |
| `serializer` | `TokenSerializer`      | `jsonTokenSerializer` | 自定义序列化（如加密）；`deserialize` 抛错或返回非普通对象一律视为无数据                                                                                                             | 0.3.0 |

### 三种策略

一个 key 里存一个 JSON 快照对象；`accessToken` / `refreshToken` / `expiresAt` 等都是快照里的字段，不是各自独立的 key。

| 策略           | 落盘内容                                                                 | 说明                                                                                                            |
| -------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `same`（默认） | token 快照整体写入主 key，accessToken 与 refreshToken 是快照里的不同字段 | 简单直接，refreshToken 明文持久化                                                                               |
| `omit`         | 只落 accessToken，剔除 `refreshToken` / `refreshExpiresAt`               | refreshToken 走 httpOnly cookie；自动推导 `cookieMode`（进而 `withCredentials`），匿名时可用 `probe()` 尝试刷新 |
| `separate`     | 快照去掉 refreshToken 写主 key，refreshToken 单独写 `refreshKey`         | 主 key 失效时仍可用遗留 refreshToken 恢复；写入 `null` 时两个 key 都删除；`refreshKey === key` 时退化为单 key 存储（不单独写 refresh key） |

- `same` / `omit` 写入主 key 时，若 `refreshKey` 与主 key 不同且存在遗留独立 key，会顺带移除该 key；`separate` 在本次快照没有 `refreshToken` 时也会移除独立 key。
- `separate` 下主 key 缺失或已超过 `maxAgeMs`、但独立 key 能通过存储 maxAge 校验且含 `refreshToken` 时，`read()` 返回只含 `refreshToken` / `refreshExpiresAt` 的兜底快照（`tokenType: "Bearer"`、`version: 0`、无 `accessToken`）；存储层不校验 refreshToken 自身过期时间，由 `Session` 刷新前检查。`Session` 水合时会把它规范化为 `version >= 1` 并补发 `sessionId`。

### 仅 API-KEY 时不写盘

自 `0.4.0` 起明确：写盘只由 `setTokens` / `clear` 触发；仅 API-KEY（`jwt: false` + `apiKey`）且不手动调用这两个方法时没有 token 写入，主 key（默认 `app.auth`）不会被创建。存储适配器照样构造，但只在调用 `setTokens` / `clear` 时才真正落盘。

- 调用 `restore()` 仍会读一次（读到空数据），随后 `isHydrated()` 即为 `true`。
- 副作用提醒：`strategy: "omit"` 仍会推导 `cookieMode: true` 与 `withCredentials: true`；仅 API-KEY 模式下该策略没有意义。

### `serializer` 必须同步

`TokenSerializer` 是 `{ serialize(value): string; deserialize(raw: string): unknown }`。必须**同步**实现：跨 tab 的 `storage` 事件回调需要在回调内同步完成反序列化。加解密交给业务（`serialize` 加密、`deserialize` 解密），失败或格式损坏一律视为无数据。

- `serialize` 必须返回字符串；抛错或返回 `undefined` 都会让本次落盘静默降级（内置 `jsonTokenSerializer` 对 `undefined` / 函数 / Symbol / 循环引用显式抛 `TypeError`）。
- 存储层始终向 `deserialize` 传字符串；内置 `jsonTokenSerializer.deserialize` 额外接受任意值，非字符串返回 `undefined`，便于 JS 调用方直接传 `null`。

### `maxAgeMs` 与 `_savedAt`

- 每次写入附带 `_savedAt`（`Date.now()`）；`_savedAt` 是存储内部元数据，`read()` 返回的快照里会被剔除。
- `maxAgeMs > 0` 时：缺少 `_savedAt`、`now - _savedAt > maxAgeMs`，或 `_savedAt` 比当前时间晚超过 60s（时钟偏移上界，防未来时间戳长期生效）的数据按无效处理。
- `maxAgeMs: 0` 表示完全不校验写入时间。

### 无 `localStorage` 的降级

- `localStorage` 不可用（SSR、隐私模式）时静默降级为不持久化，不影响内存态。
- 配额满、序列化失败、存储不可读同样静默降级。
- 读取与跨 tab 同步共用同一套逻辑（含 `separate` 的遗留 refresh key），因此其他 tab 看到的状态与本 tab 一致。

### 跨 tab 同步与 `storageArea` 过滤

- 只监听 `window` 的 `storage` 事件，且只处理同 key（主 key / `refreshKey`）与 `key === null`（其他 tab 调用 `storage.clear()`）的通知。
- 按 `event.storageArea` 过滤：只处理本适配器绑定的存储区域，`localStorage` / `sessionStorage` 同名 key 不会互相触发；`event.storageArea` 为 `null` 或与其他存储不一致时忽略事件（`1.1.0` 加固）。
- 外部快照仅在 `version` 更大时采纳，旧状态不会把新会话回退；写入 `null` 时派发 `clear`（`reason` 为 `"external-sync"`），否则按「之前是否有 accessToken」派发 `refresh` 或 `login`，并清空冷却。快照 `version` 必须是小于 `Number.MAX_SAFE_INTEGER` 的安全整数（`1.1.0` 加固），异常值按 `0` 处理，避免极大值使 `nextVersion()` 饱和导致跨 tab 同步永久失效。
- 快照 `version` 取 `max(上一版本 + 1, Date.now())`；跨 tab 冲突检测依赖各端系统时间大致同步。持久化读取到的 `version` 必须是 `< Number.MAX_SAFE_INTEGER` 的安全整数，否则回落为 `0`（`1.1.0`）。

---

## 响应与错误

### unwrap 规则

默认信封 `{ code, message, data }`：

| 项       | 规则                                                                                                                                                                                                              |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 候选字段 | `code`：`code` / `CODE`；`message`：`message` / `msg` / `MSG`；`data`：`data` / `DATA`。按顺序取第一个存在且非 `undefined` 的键；`code` / `message` 的 `null` 会继续尝试下一个候选，`data` 的 `null` 是合法业务值 |
| 成功码   | 默认 `0` / `"0"` / `200` / `"200"`；可用 `isSuccess(code)` 覆盖                                                                                                                                                   |
| 无业务码 | 解码不出数字 / 字符串 `code`（流、第三方接口、纯文本）时原样透出 `response.data`                                                                                                                                  |
| 成功     | `response.data` 替换为信封的 `data`；原始 `{ code, message }` 保存在**不可枚举**的 `response.envelope`                                                                                                            |
| 业务失败 | 抛出带 `__business__` / `code` / `raw` / 非枚举 `config` 的 `Error`，交给 JWT 响应段判定，最终归一化为 `kind: "business"`                                                                                         |

不参与解包的响应：`responseType` 为 `blob` / `arraybuffer` / `stream`；响应体本身是 `Blob` / `ArrayBuffer` / TypedArray / `ReadableStream`；`config.skipUnwrap === true`。同一响应对象因重放再次经过拦截器时只会解包一次。

```ts
createHttp({
  unwrap: {
    isSuccess: (code) => code === 0 || code === "SUCCESS",
    fields: {
      code: ["code", "CODE"],
      message: ["message", "msg"],
      data: "data",
    },
    // 或函数适配：返回 null 表示该响应不是业务信封，按原始响应透出
    // adapter: (body) => (isEnvelope(body) ? body : null),
  },
});
```

`adapter` 必须返回信封对象（含数字或字符串 `code`）或 `null`；返回对象但 `code` 非数字 / 字符串时抛错并归一化为 `kind: "unknown"`，返回非 `null` 非对象时会在读取 `code` 处抛错（同样归一化为 `unknown`）。`isResponseCode` 只按 `typeof` 判定，`NaN` / `Infinity` 也会被视为合法数字业务码（不会落入「无业务码原样透出」），后端可能返回非有限数字时请在 `isSuccess` 或 `adapter` 中自行收窄。

自 `0.6.1` 起，`unwrap` 的配置在装配期校验：`isSuccess` / `adapter` 必须是函数，`fields` 必须是普通对象，`fields.code` / `fields.message` / `fields.data` 必须是字符串或字符串数组；非法配置直接抛带路径的 `TypeError`，不再静默回落到默认实现。

### `NormalizedError`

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

| `kind`     | 触发条件                                                        |
| ---------- | --------------------------------------------------------------- |
| `canceled` | `AbortSignal` 取消（axios `ERR_CANCELED`）                      |
| `timeout`  | axios 超时（`ECONNABORTED` / `ETIMEDOUT` / 消息含 `timeout`）   |
| `network`  | 没有响应（断网 / DNS / CORS）                                   |
| `http`     | 收到非 2xx 响应                                                 |
| `business` | HTTP 2xx 但业务码失败（由 `unwrap` 抛出的 `__business__` 错误） |
| `unknown`  | 非 axios 错误，或拦截器 / 插槽内部错误                          |

`raw` 是脱敏副本：axios 错误只保留 `isAxiosError` / `name` / `message` / `code` / `status` / `response.{ status, statusText, data }`，不会带出 `config.headers` 里的 Authorization；`raw.response.data` 保留供业务读取。归一化是幂等的，重放产生的新请求再次经过也不会重复包装。属性读取抛错的外部错误（Proxy / 抛错 getter）按 `kind: "unknown"` 兜底，消息无法读取时为 `"Unknown error"`，不会让原生属性读取异常穿透归一化通道。

> **异常对象兜底（`1.1.0` 加固）**：`Error` 实例的 `__business__` getter 抛错、业务错误字段 getter 抛错、`hideConfig` 读取 `config` 抛错、`toErrorText(error)` 读取 `message` 抛错、`logger` 失败分支读取 `normalized.raw?.config` / `message` 抛错均已包 `try/catch`：归一化按 `kind: "unknown"` / `"Unknown error"` 兜底，`toErrorText` 返回默认文案，日志跳过异常字段并保留原始 `NormalizedError`。`sanitizeErrorForPayload` 对读取属性抛错的外部对象仍按普通错误原样透传（不脱敏、不包装），详见 [AGENTS](../AGENTS.md)。

### `afterSettled` 各场景可读字段

| 场景                               | 可读字段                                                                                                                           |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 成功                               | `response.data` 是解包后的业务数据；原始信封在不可枚举的 `response.envelope = { code, message }`                                   |
| 业务失败（HTTP 2xx + code 非成功） | `NormalizedError.kind = "business"`、`code`、`message`、`raw`（原始信封）                                                          |
| HTTP 失败                          | `kind = "http"`、`status`、`message`（二进制错误体会先尝试解析 JSON）；`code` 通常为 `undefined`，原始响应体在 `raw.response.data` |
| 二进制 / 流响应                    | `response.data` 为原始 `Blob` / `ArrayBuffer`；没有 `envelope`                                                                     |
| 请求被跳过解包                     | `skipUnwrap` 或 `adapter` 返回 `null` 时，`response.data` 是原始响应体                                                             |

### 二进制错误体解析

`responseType: "blob"` / `"arraybuffer"` 的 4xx / 5xx：

- `Blob` 只在 type 为空、含 `json` 或以 `text/` 开头时被当作文本：能解析 JSON 就用其中的 `message` / `msg` / `MSG`，解析失败则用纯文本；图片等非文本 Blob 不参与，回退为 `Request failed (status)`。
- `ArrayBuffer` / TypedArray 用 `TextDecoder` 尝试解析 JSON，解析失败保持原始错误体。

---

## 请求级开关

都在 axios `config` 上声明（类型通过 `declare module "axios"` 扩展）：

| 开关                   | 作用                                                                                                                                   | 适用场景                                                 | 版本  |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ----- |
| `skipAuth`             | 不注入 JWT，且失败不触发刷新 / 重放；仅作用于 JWT，不影响 API Key；跳过 API Key 用 `skipApiKey`                                        | 公开接口、登录、刷新令牌这类不需要携带旧 token 的请求    | 0.3.0 |
| `skipRefresh`          | 仍注入 JWT，但失败不触发刷新 / 重放                                                                                                    | 需要认证但失败不应改变会话的请求（探活、预检、单次校验） | 0.3.0 |
| `skipApiKey`           | 不注入 API Key                                                                                                                         | 面向第三方 / 公开端点的请求                              | 0.3.0 |
| `skipUnwrap`           | 跳过信封解包，按原始响应体透出                                                                                                         | 第三方接口或文件流，响应里恰好有 `code` 字段但不是信封   | 0.3.0 |
| `retryUnauthorized`    | 允许该请求在 401 后重放（优先于实例级 `retryOnUnauthorized`）                                                                          | 显式可重放的非幂等写操作（如幂等 PUT）                   | 0.3.0 |
| `allowCrossOriginAuth` | 该请求允许向跨域绝对 URL 注入 JWT / API Key，并允许其 401 触发刷新；优先于实例级 `allowCrossOriginAuth`，显式 `false` 可收紧实例级放行 | 仅个别可信第三方接口需要带凭据，其余跨域请求仍需隔离     | 0.4.2 |

以上开关必须是严格 `boolean`（自 `0.5.0` 起）：真值字符串（如 `"false"`）不会生效，按默认策略处理。`skipAuth` / `skipApiKey` 只控制插件是否**注入**，不会删除请求上已有的同名头（例如静态 `headers` 或请求级 `headers` 里的 `Authorization` / `X-Api-Key`）；需要完全匿名请同时移除这些静态头。

> 类型声明中的 `_retry` / `_tokenVersion` / `_sessionId` / `_authedAtSend` 是插件内部状态字段，业务不要读写或复用。

```ts
http.get("/public", { skipAuth: true }); // 不注入 JWT，也不触发刷新
http.get("/probe", { skipRefresh: true }); // 注入 JWT，但 401 不刷新
http.get("/machine", { skipApiKey: true }); // 不注入 API Key
http.get("/third-party", { skipUnwrap: true }); // 响应里有 code 字段但不是信封
http.post("/orders", data, { retryUnauthorized: true }); // 显式允许非幂等重放
http.get("https://trusted.example.com/x", { allowCrossOriginAuth: true }); // 仅该请求放行跨域认证
```

公开接口（`skipAuth`）与 `skipRefresh` 的请求不进入 `refreshWhen` 判定，也不会被重放。

### 业务场景：跨域认证与重放

`allowCrossOriginAuth` 与 `retryUnauthorized` 都用于「默认安全策略」之外的例外，区别在**例外的方向**：

- `allowCrossOriginAuth` 是**放宽 origin 限制**：实例默认不向与 `baseURL` 不同源的绝对 URL 注入认证头，也不让它们的 401 触发刷新。
- `retryUnauthorized` 是**放宽 method 限制**：实例默认只重放幂等请求（`GET` / `HEAD` / `OPTIONS`），非幂等请求即使刷新成功也不会重放。

**`allowCrossOriginAuth` 的典型场景**

1. **对接可信的独立服务域名**：主站 `https://app.example.com` 调用文件服务 `https://files.example.com/api`，两者不同源但同属公司基础设施。给该请求传 `allowCrossOriginAuth: true`，避免为整个实例放开跨域注入。
   ```ts
   await http.post("https://files.example.com/api/upload", form, {
     allowCrossOriginAuth: true,
   });
   ```
2. **灰度 / 迁移期双域名**：服务从 `api.old.example.com` 迁到 `api.example.com`，实例 `baseURL` 指向新域名，迁移期仍需访问旧域名的个别接口。
3. **共享实例收紧特例**：实例已经为内部网关开启 `allowCrossOriginAuth: true`，但某个第三方埋点 / 回调请求明确不该带 token，可在该请求上传 `allowCrossOriginAuth: false` 收紧。
4. **API Key 场景**：仅 API-KEY 客户端（`jwt: false` + `apiKey`）需要访问白名单内的第三方接口时，请求级放行的语义同样生效。

注意：放行后请求会真实携带 `Authorization` 或 `X-Api-Key`，目标域名必须可信；`options.headers` 中的静态头不受 origin 过滤，见「安全边界」。

**`retryUnauthorized` 的典型场景**

1. **幂等的写接口**：`PUT /profile`、`PUT /settings`、按业务主键的 `DELETE /cart/{id}` 重复执行结果一致，token 过期时让 401 自动刷新并重放，用户无感。
   ```ts
   await http.put("/profile", data, { retryUnauthorized: true });
   ```
2. **带幂等键的创建接口**：`POST /orders` 配合后端 `Idempotency-Key`，重复提交不会产生重复订单，可显式开启重放。
3. **避免全局放开**：实例级 `retryOnUnauthorized: true` 会让所有非幂等请求都可重放，风险面较大；只在确认幂等的单个请求上传 `retryUnauthorized: true` 更安全。
4. **流式 body 仍不重放**：`data` 是 `ReadableStream` / Node Stream，或请求已 `abort` 时，即使开启也不会重放（body 无法二次发送）。

两个开关互相独立：跨域的 `POST` 要「既放行认证、又允许重放」，需要同时传 `allowCrossOriginAuth: true` 与 `retryUnauthorized: true`。

---

## 安全边界

- **跨域绝对 URL**：`http.get("https://other.example.com/x")` 会绕过 `baseURL`。绝对 / 协议相对 / 网络路径 URL 与实例基准（装配期固定的 `baseURL` 或浏览器 `location.origin`）不同源时，不注入 JWT / API Key，也不因它的 401 触发刷新。确需携带认证时可传实例级 `allowCrossOriginAuth: true`，或只在单个请求上传 `allowCrossOriginAuth: true`（自 `0.4.2` 起；先确认目标可信）。请求级显式 `false` 可覆盖实例级放行。
- **请求级 `baseURL` 不是信任锚（`1.1.0` 加固）**：`http.get("/x", { baseURL: "https://attacker.example" })` 的 `config.baseURL` 会参与 axios 合并，但认证判定仍以装配期固定的实例基准为准；请求级 `baseURL` 与基准不同源（含协议相对地址，或 SSR 下无法判定 origin）时按跨域处理，不注入认证头。非字符串 `url`（如 `new String(...)`、带 `toString` 的对象）按跨域 fail-closed 处理，不注入认证头。
- **Node / SSR 重定向（`1.1.0` 加固）**：`createHttp` 为实例默认配置 `sensitiveHeaders`（`Authorization`、`Cookie`、`Proxy-Authorization`、`X-Api-Key`、`apiKey.headerName` 以及 `options.headers` 的全部头名）与 `beforeRedirect` 兜底：跨源（或无法判定 origin）重定向时清理上述敏感头，避免 API Key 等自定义认证头随 3xx 转发。浏览器 XHR / fetch 按规范自行剥离 `Authorization`；Node 下建议同时使用 axios `>= 1.18`（支持 `sensitiveHeaders`）并自行评估是否设置 `maxRedirects: 0`。
- **无法判定 origin**：`instance` 未设置 `baseURL` 且 SSR 没有 `location` 时，绝对 URL 无法判定同源，按跨域处理（认证头静默不注入）。这类接入请显式设置 `baseURL`，或确认目标可信后开启 `allowCrossOriginAuth`。
- **静态 `headers` 不过滤 origin**：`options.headers` 是实例默认头，会随包括跨域绝对 URL 在内的所有请求发送。不要把长期凭据放在这里；需要按域控制请改用 `request.beforeAuth`。
- **开发期警告**：
  - 装配期提示配置缺陷：「`jwt !== false`、未开启实例级 `allowCrossOriginAuth`、`baseURL` 是绝对 / 协议相对地址且解析不出 origin」（相对 `baseURL` 在无 `location` 环境是正常配置，不提示）、「`jwt: false` 且未传 `apiKey`」、「显式 `refreshLockName` 且 `storage: false`」。
  - 请求期仅在 JWT 请求段、JWT 启用且未 `skipAuth`、`allowCrossOriginAuth`（请求级优先于实例级）未放行、`isSameOriginRequest(config)` 为 `false`、`isAbsoluteRequestUrl(config.baseURL)` 为 `false` 且会话确有 accessToken 时提示「`Cross-origin absolute URL did not receive auth headers`」。仅有 API Key 时跳过跨域不触发该警告。
  - 都在非生产构建输出一次（同文案去重），不改变注入行为。
- **持久化**：`strategy: "same"`（默认）会把 refreshToken 明文写入 `localStorage`，默认有效期 30 天。部署环境存在 XSS / 第三方脚本时，优先使用 `strategy: "omit"` + httpOnly cookie。持久化快照必须当作**不可信输入**：同源脚本可以改写它。
- **CSRF**：`cookieMode` 会自动开启 `withCredentials`，本包不做 CSRF 防护；使用 cookie 方案时需由后端 / 网关约定 `SameSite`、双提交 token 或 `Origin` 校验。
- **错误脱敏**：`NormalizedError.raw` 已脱敏（丢弃 `config` / `request`），保留 `raw.response.data`；`config` 本身不可枚举但代码仍可访问，不要把整个 error 直接序列化或上报。
- **会话事件 payload（`1.1.0` 警示）**：`SessionEventPayload.snapshot` / `previous` 是完整 `TokenSnapshot`，订阅者（`session.on(...)`）会收到 `accessToken` / `refreshToken` 原文；不要把整个 payload 交给埋点、错误上报或 `console.log`。只读界面状态请使用不含凭据的 `getViewState()` / `subscribeView()`；`2.0.0` 再评估拆分脱敏事件视图。
- **冷启动匿名请求重放（已有边界）**：未登录时发出的幂等请求（`_sessionId` 为 `undefined` 且发送时无 `Authorization`）在响应前登录 / 切号完成且开启 `refresh` 时，会以新账号 token 重放（`1.x` 保持既有行为，见 [session.md](./session.md)）。对带副作用的“幂等”接口请改用 `skipRefresh` 或避免匿名调用。
- **日志字段限制**：只记录 method、去掉 userinfo 与 query / hash 的 path、去掉 userinfo 与 query / hash 的 `baseURL`、耗时、参数键名、状态码 / 业务码、归一化文案与 `kind`、`skipAuth`、`timeout`、`hasData`。禁止记录请求体、query 值、headers、`Authorization`。自 `1.1.0` 起库内会对 `apiPath` / `baseURL` 剥离 `user:pass@` 并截掉 query / hash，对 `apiMsg` 与 `statusText` 做控制字符清洗（换行 / 制表折叠为空格，其余 C0 控制字符移除），防止日志注入；文案过长时仍建议业务日志侧截断。
- **token 细节**：
  - `accessToken` 为空字符串时：`setTokens` / `login` 抛 `TypeError`；从快照水合时视为缺失。
  - `tokenType` 为空字符串时回落旧值或 `"Bearer"`，不会生成 `Authorization: "Bearer "`。
  - 自 `1.1.0` 起，`accessToken` / `refreshToken` / `tokenType` 或 API Key 含 CR / LF 等控制字符时发出开发告警，请求拦截器拒绝写入对应认证头（`1.x` 不收紧入参校验，不抛错）。
  - `refreshToken`：`setTokens` 中 `undefined` 沿用旧值；空字符串、`null` 或非字符串会移除旧值（快照中不保留非字符串 token）。从快照水合时空字符串 / 非字符串视为缺失。
  - 刷新失败只派发 `invalid` / `refresh-failed`，**不自动登出**，是否跳转由业务订阅决定。
