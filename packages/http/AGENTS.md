# AGENTS.md — @vueboot/http

会话化 HTTP 客户端。先读 [`README.md`](README.md)；本文件只列 agent 必须知道的内部契约与易错点。

## 公共面

- 唯一装配入口 `createHttp(options)`，返回 `{ http, refreshHttp, session, dispose }`。
- `index.ts` 的值导出只有 `createHttp` / `Session` / `toErrorText` / `jsonTokenSerializer`；
  `Session` 是 **值导出**：`createHttp` 产出的 `session` 与 `new Session(options)` 是同一个类
  （d.ts 之前就把它当值导出，运行时缺导出属产物缺陷，本次补齐），构造参数类型为
  `SessionOptions`；`createSessionStorage`、各 plugin 工厂函数属于内部实现。
- 新增导出前先问：它是否必须暴露？业务不应绕过 `session` 直接操作 axios。

## 装配顺序（不可随意调整）

```text
静态 headers 作为实例 defaults 在拦截器前合并
主实例请求：logger → business.beforeAuth → api-key → jwt → business.afterAuth
主实例响应：business.beforeUnwrap → unwrap → jwt → error-normalizer → logger → business.afterSettled
刷新实例请求：logger → refreshInterceptors.request
刷新实例响应：refreshInterceptors.response.beforeUnwrap → unwrap → error-normalizer → logger → refreshInterceptors.response.afterSettled
```

- axios 请求拦截器是 LIFO、响应是 FIFO；`client.ts` 已按执行顺序倒序/正序注册。
- `unwrap` 必须在 `error-normalizer` **之前**，否则业务错误拿不到 `kind: "business"`。
- `logger` 的响应段必须在归一化之后，失败分支才能拿到 `NormalizedError`。
- `refreshHttp` 只挂 `unwrap` / `error-normalizer` / logger 与 `refreshInterceptors` 业务插槽，
  **绝不能挂认证插件**，避免 401 递归。刷新链插槽抛错会让刷新失败并进入冷却；
  `afterSettled.onRejected` 不得吞错或改写成成功响应（刷新结果会被当作 `AuthTokens` 解析）。

## 会话与刷新不变量

- `session` 是 token 唯一数据源；Pinia / 页面只能镜像，不得另存 accessToken。
- `expiresAt` / `expiresIn` / `refreshExpiresAt` / `refreshExpiresIn` 单位是 **秒**；
  `refreshTimeoutMs` / `refreshCooldownMs` / `expiringThresholdMs` 单位是 **毫秒**。
- 刷新单飞：并发调用共享同一个 `inflight`；失败副作用（`invalid` / `refresh-failed`）只执行一次。
  并发调用方的原因要记录在 `inflightReasons` 中，失败时按所有参与原因分别进入冷却；
  `refresh-failed.reason` 可能是 `proactive+unauthorized` 这样的汇总值。
- 会话代际守卫：刷新返回时会话 `version` 变化则丢弃结果。
- **登出竞态**：
  - 版本已变化且没有可用 accessToken 时，不得再发起刷新或重放；
  - `refresh` 返回空快照时，不得拼出 `Bearer undefined` 重放。
- `refreshWhen` 只会收到「拿到响应」的失败（HTTP 错误或解包业务错误）；
  网络 / 超时 / 取消不进入判定。
- `skipAuth` 不注入 token、不刷新；`skipRefresh` 注入 token 但不刷新；
  `_retry` 保证每个请求最多重放一次。
- `jwt: false` 时 `Session` 仍被构造；只要不手动调用 `login` / `setTokens`，请求链路保持空快照：
  `anonymous`、不派发事件、不写 storage；
  认证判定与实际请求脱钩，仅 API-KEY 下 `isAuthenticated()` 不可用作守卫，401 不刷新不重放。
- 认证头 origin 约束：绝对 / 协议相对 URL 与 `baseURL`（或浏览器 `location.origin`）不同源时，
  不注入 JWT / API Key，也不因它的 401 触发刷新；`allowCrossOriginAuth` 才能放行。
  请求级 `config.allowCrossOriginAuth` 优先于实例级（`??` 合并，显式 `false` 可收紧），
  三个读取点必须保持一致：api-key 注入、jwt 注入、jwt 401 刷新判定。
  SSR 无法确定基准 origin 时按跨域处理；`instance` 没有 `baseURL` 的接入方需要在
  README 中引导显式设置 `baseURL` 或 `allowCrossOriginAuth`。
- 开发期警告：装配期仅当 `isAbsoluteRequestUrl(baseURL)` 为 true 且
  `referenceOriginOf(baseURL)` 为 undefined 时提示（相对 baseURL 在无 location 环境
  **不得**告警，否则 SSR / 单测噪声回归）；请求期在 `isSameOriginRequest(config)` 为 false、
  `isAbsoluteRequestUrl(config.baseURL)` 为 false 且确有 accessToken 时提示；
  工具在本包自建 `src/dev-warning.ts`（`isProductionEnv` / `warnDev` / `resetDevWarnings`），
  生产判断必须用 `process.env.NODE_ENV` 字面量、禁止 `typeof process` 守卫；文案静态
  （不拼 URL / token）以便按文案去重；`resetDevWarnings` 仅供测试、不得从 `index.ts` 导出；
  警告不抛错、不改注入判定。
  另：装配期当 `options.jwt === false` 且未传 `options.apiKey` 时提示「不会注入任何认证头」
  （公开客户端也命中，因此只提示、不抛错）。
- `options.headers` 属于实例默认头，**不经过 origin 过滤**，会随跨域绝对 URL 发送；
  安全文档必须明确不要把长期凭据放在静态 headers 里。
- 重放只默认对幂等 method（GET / HEAD / OPTIONS）开启；非幂等请求需
  `retryOnUnauthorized`（实例）或 `retryUnauthorized`（请求）显式开启。
  默认规则命中的业务码 401 在非幂等请求上不刷新；HTTP 401 或自定义 `refreshWhen`
  明确判定时刷新但不重放。
- 重放守卫：`sessionId` 变化（跨 tab 重新登录）或 body 是流 / 已 abort 时放弃重放。
  `sessionId` 在 `login` 生成；cookieMode 下首次写入 token（bootstrap / refresh）也会补发，
  水合旧快照时同样补发，后续 refresh 保留、logout 清除，并随快照持久化。
  未绑定 `sessionId` 的请求只有在发送时没有任何 Authorization 头（冷启动）时，才允许
  跟随刷新后的新会话重放；静态 / 请求级 Authorization 不算冷启动。
- 刷新结果缺 `expiresAt` / `expiresIn` 时，仅当旧 `expiresAt` 仍在未来才沿用；只有
  `refresh()` 路径如此，`setTokens` 的公开语义不变。旧值已过期时保持 `unknown`，
  不能刷新成功后立即判过期。
- `options.headers` 写入实例 defaults（内部实例走 `axios.create`，自定义实例合并进
  `defaults.headers.common`）；请求级同名头优先，认证头仍由 jwt 插件覆盖。
- `dispose()` 后 `restore()` 直接返回当前状态，不再水合或安装订阅。
- `dispose()` 是终态：置 disposed、abort 在途刷新、清理刷新定时器，并显式 reject inflight
  （不能依赖刷新实现响应 abort，否则会永久挂起）；`setTokens` / `refresh` / `persist` /
  `scheduleExpiration` / `recordFailure` 均短路。
- 主动刷新（`proactive`）在请求拦截器内完成；失败只降级为旧 token，不影响请求。
- 冷却：proactive 默认 3s，unauthorized 默认 10s；**bootstrap 失败不写认证冷却**，
  `isCoolingDown("bootstrap")` 恒为 `false`（bootstrap 本身可绕过冷却重试）。
  `lastUnauthorizedFailedAt` 只由 `unauthorized` 参与失败写入，避免启动恢复的瞬态失败
  阻塞随后同 tab 的 401 刷新；并发 `bootstrap+unauthorized` 失败仍记 unauthorized 冷却。
  刷新成功、重新登录、跨 tab 同步到新 token 都会清空冷却。
- 刷新失败只派发 `invalid` / `refresh-failed`，**不自动登出**；跳转由业务订阅决定。
  其中 `unauthorized` 是服务端权威失效；`proactive` / `bootstrap` 只在 accessToken 已不可用时才 `invalid`，
  避免网络抖动把仍可用的会话踢下线。
- `invalid` / `refresh-failed` 的 payload 带已脱敏的 `error` 与 `recoverable`：
  默认 `reasons` 含 `unauthorized` → `false`，否则 network / timeout / HTTP >= 500 → `true`；
  `SessionOptions.isRecoverableError(error, reasons)` 可覆盖（抛错按 `false`）。
  手动 `markInvalid(reason, error?)` 不判定 `recoverable`（保持 `undefined`）。
  派发顺序固定为 `invalid` → `change` → `refresh-failed`，不得调换。
- 跨 tab 刷新单飞（0.7.0）：`SessionOptions.refreshLockName`（`false` 关闭）启用 Web Locks；
  `createHttp` 按 `storage.key` 派生 `vueboot:http:refresh:<key>`，`storage: false` 时默认关闭。
  锁内先重读存储：`stored.version > versionBefore` 且有可用 accessToken 时按
  `hydrateFromExternal` 语义采纳（含 `external-sync` 事件）并跳过请求；
  无 `navigator.locks`（SSR / 非安全上下文 / 旧浏览器）时行为与旧版一致（不重读）。
  锁等待受 `refreshTimeoutMs` 约束，超时/获取失败先重读一次，仍未命中则降级无锁执行；
  锁内刷新成功后必须 `await` 持久化写入（含异步适配器）再释放锁；`dispose()` 会中止锁等待。
  没有 `storage` 适配器（`storage: false` / `Session` 未传 storage）时锁不会启用；
  `createHttp` 对「显式 `refreshLockName` + `storage: false`」给开发期提示，不抛错。
- `restore()` 的 `status` 只表示身份：`authenticated` 允许“刷新失败但 token 仍可用”；
  刷新结果看 `refresh`，业务判断用 `authenticated` / `isAuthenticated()`，不要用 `status === "expired"` 推断刷新失败。
- token / snapshot 脏数据在入口归一化：空字符串视为缺失，`version` 必须是非负有限数。
- `setTokens` / `login` 对非对象 `tokens` 抛 `TypeError`；负数 `expiresIn` / `refreshExpiresIn`
  抛 `RangeError`（非数字仍按未提供处理）。`updateTokens` 先校验参数对象、再校验是否已有
  token；`tokenType` 非字符串抛 `TypeError`。`cookieMode` 只认严格 `true`。
- `Session.on` 对未知事件类型抛 `TypeError`；`off` 对未知类型 / 非函数 listener 静默忽略。
- `getSnapshot()` 是浅拷贝（字段均为原始值），文档不得写成深拷贝。

## 存储

- 策略：`same`（默认）/ `omit`（httpOnly cookie，自动 `withCredentials` + `cookieMode`）/ `separate`。
- 命名易混：`SessionStorage` 是会话持久化适配器（`read` / `write` / `subscribe?`，由
  `SessionOptions.storage` 使用），与 DOM `sessionStorage` 无关；`SessionStorageOptions.storage`
  才是原生 `Storage`（默认 `localStorage`）。改名属破坏性变更，当前保留原名，靠文档消歧，
  不要合并这两个概念。
- 写入带 `_savedAt`，默认 30 天有效；缺失、过期，或比当前时间晚超过 60s（时钟偏移上界）
  视为无数据。持久化快照必须当作不可信输入：同源脚本可以改写它，不能把 storage
  的内容当作可信会话来源。
- `read()` 与跨 tab `subscribe` 共用同一套读取逻辑（含 separate 的遗留 refresh key）。
- 订阅按 `event.storageArea` 过滤：localStorage / sessionStorage 同名 key 不能互相触发。
- 存储不可用、配额满、序列化失败都要静默降级，不能影响内存态。
- `serializer` 必须 **同步**（storage 事件回调里同步反序列化）。
- 装配期校验：`options` 在入口一次性浅拷贝到普通对象，Proxy / 抛错 getter 转成
  `TypeError("options 读取失败")`；`headers` 名称非空、每个值必须是字符串；
  `storage.key` / `refreshKey` 必须非空；`storage.storage` 必须实现 `getItem` / `setItem` /
  `removeItem`；`unwrap.isSuccess` / `adapter` 必须是函数，`fields` 各字段必须是字符串或字符串数组。
- `isRecoverableError` 必须是函数，`refreshLockName` 必须是非空字符串或 `false`；
  `createHttp` 与 `new Session` 两处都在构造期校验。
- 自定义 `instance` 的 `defaults.headers` / `headers.common` 可能缺失，写静态头前必须
  安全初始化，直接 `Object.assign` 会抛原生 `TypeError`。
- 内置 `jsonTokenSerializer.serialize` 必须保证返回 `string`：`JSON.stringify` 返回
  `undefined` 的情况要显式抛 `TypeError`。`deserialize` 的放宽签名只加在
  `JsonTokenSerializer` 上，`TokenSerializer` 接口仍收 `string`，避免破坏自定义实现。

## 错误与日志

- 所有失败统一为 `NormalizedError`：`network | timeout | http | business | canceled | unknown`。
- `config` 含 Authorization，必须是 **不可枚举** 属性；不要在日志/序列化里整体输出 error。
- axios 错误的 `raw` 必须是脱敏副本（只保留 `name` / `message` / `code` / `status` /
  `response.{status,statusText,data}`）。不能直接把 AxiosError 挂上去：axios 的
  `toJSON()` 会主动序列化 `config.headers`。`refresh-failed.payload.error` 同样经过脱敏。
- 业务错误由 unwrap 抛出（带 `__business__` / `code` / `raw` / 非枚举 `config`）。
- 二进制响应（blob / arraybuffer / stream / TypedArray / ReadableStream）不参与解包；
  二进制错误体会尝试解析 JSON 文案，失败则回退状态码文案。
- 日志只记录 method、去 query 的 path、耗时、参数 **键名**、状态码/业务码、归一化文案；
  禁止记录请求体、query 值、headers、Authorization。
- 业务注入的 logger 抛错必须被隔离，不能中断请求链路。
- `unwrap` 的 `code` / `message` 候选会跳过 `null`；`data` 的 `null` 是合法业务值。

## 测试方式

现有测试在 `__tests__/`，新增用例优先追加到对应文件，不要另起重复套件：

| 文件 | 覆盖 |
| --- | --- |
| `client.test.ts` | 装配、插槽顺序、基础刷新重放、API Key、日志 |
| `client-edge.test.ts` | 登出/跨 tab 竞态、主动刷新、refreshWhen 边界、超时、dispose、日志隔离 |
| `session.test.ts` / `session-edge.test.ts` | 状态/事件/持久化/恢复/冷却/水合竞态/过期调度 |
| `storage.test.ts` / `storage-edge.test.ts` | 三种策略、maxAge、serializer、storageArea、损坏数据 |
| `unwrap.test.ts` | 信封解码、adapter、非 JSON、业务错误形状 |
| `errors.test.ts` / `errors-edge.test.ts` | 归一化分类、文案、二进制错误体 |

写法约定：

```ts
const client = createHttp({ baseURL: "/api", storage: false, refresh, refreshTimeoutMs: 0 });
client.http.defaults.adapter = async (config) => { ... }; // 或 helpers.okAdapter / httpError
// 结束必须 dispose()，避免定时器与监听残留
client.dispose();
```

- 直接测 `Session` 时传 `refreshTimeoutMs: 0`，避免 10s 真实定时器。
- 并发/超时用 deferred Promise + `vi.useFakeTimers()`；不要依赖真实网络或 sleep。
- 断言刷新次数、Authorization 头、事件次数，而不是只断言最终错误。

## 命令

```bash
pnpm test
pnpm typecheck
```

## 改动检查清单

1. 新增/调整拦截器顺序是否同步更新 `API.md` 的拦截器一节与 `client.ts` 顶部注释？
2. 是否覆盖了失败路径（刷新失败、超时、登出竞态、存储异常、业务码 401）？
3. 是否可能生成空 token 重放、无限重放或 401 递归？
4. 是否泄露 token / Authorization 到日志或可枚举字段？
5. `dispose()` 是否仍然能注销新增的定时器、订阅、拦截器？
6. 新增公开入口 / 选项是否在装配期或调用期校验入参类型？非法值必须抛带路径的
   `TypeError` 或按文档兜底，不得延迟到请求期才崩。请求级布尔开关只认严格 `boolean`。
