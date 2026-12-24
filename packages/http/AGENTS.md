# AGENTS.md — @vueboot/http

状态化 HTTP 客户端。先读 [`README.md`](README.md)；本文件只列 agent 必须知道的内部契约与易错点。

## 文档地图

| 文档 | 面向 | 内容边界 |
| --- | --- | --- |
| `README.md` | 使用者 | 按 1 介绍 → 2 安装 → 3 使用（Vue 3 工作流程：3.1 定义客户端 / 3.2 Session 恢复与管理 / 3.3 登录登出与路由守卫 / 3.4 业务落地方案）→ 4 QA → 5 API 链接组织；保留安全实践、覆盖率和速查 |
| `docs/design.md` | 使用者 / 协作者 | 设计取舍、约束、依赖、适用于 / 不适用场景 |
| `docs/client.md` | 使用者 / 协作者 | 自定义客户端：认证组合、自定义实例、刷新实例、拦截器插槽、unwrap、错误归一化、日志、开发期警告与装配校验 |
| `docs/session.md` | 使用者 / 协作者 | Session 状态模型、写入方法、`restore`、刷新编排、冷却、`recoverable`、过期调度、只读视图、`dispose` |
| `docs/events.md` | 使用者 / 协作者 | 8 个会话事件、派发顺序、`recoverable`、订阅清理与 Vue 集成 |
| `docs/cross-tab.md` | 使用者 / 协作者 | 存储策略、跨 tab 同步、`sessionId`、Web Locks 刷新单飞、降级与排查 |
| `docs/API.md` | 使用者 | 完整选项表、签名、返回值、事件、执行顺序、边界条件与版本标注 |
| `docs/CHANGELOG.md` | 使用者 / 协作者 | 版本变更记录与发布说明 |

包根目录只保留 `README.md` 与 `AGENTS.md` 两份文档，其余文档（含 `API.md`、`CHANGELOG.md`）统一放在 `docs/` 下，避免根目录膨胀。

- `docs/` 目录已加入 `package.json` 的 `files`，随 npm 产物发布；新增文档必须同步加入。
- 公共 API / 选项 / 事件 / 拦截器顺序变化 → 同步 `docs/API.md`，并按影响面更新 `README.md` 对应章节与 `docs/*.md`；
- 用户可见用法或示例变化 → 同步 `README.md`（必要时 `docs/*.md`）；
- 仅内部实现 / 不变量变化 → 只更新本文件；
- 版本变更记录维护在 `docs/CHANGELOG.md`（Changesets 版本 PR 可能仍会在包根生成标准 `CHANGELOG.md`，发布前需与 `docs/CHANGELOG.md` 合并并保持仅 `docs/` 一份）。
- 文档中提到的版本号必须与已发布状态一致：当前包版本为 `1.1.2`（随 `fixed` 组同步版本，本包无功能变更）；`1.1.1`（维护性加固：`restore/probe` 并发语义、`hydrate` 登出竞态、`subscribe` 重试、重放结果去重）、`1.1.0` 与 `1.0.0` 均已发布，不得把已发布版本标成未发布。

## 公共面

- 唯一装配入口 `createHttp(options)`，返回 `{ http, refreshHttp, session, dispose }`。
- `index.ts` 的值导出只有 `createHttp` / `Session` / `toErrorText` / `jsonTokenSerializer`；
  `SessionView` 仅为纯类型导出（`export type`，`0.9.0` 新增），不增加运行时值导出；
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
  **绝不能挂认证插件**，避免 401 递归。刷新链插槽抛错会让刷新失败，非 `bootstrap` 原因会进入对应冷却；
  `afterSettled.onRejected` 不得吞错或改写成成功响应（刷新结果会被当作 `AuthTokens` 解析），
  且它位于刷新链末端，抛出的错误不会再经过 `error-normalizer`。
- 重放由 jwt 响应段内调用 `http(config)` 完成：完整请求链与内层响应链会重跑，`beforeUnwrap` 按每次
  HTTP 尝试触发一次。内层链完成后 jwt 通过 `markReplayedResult` 把最终结果（response / error 对象）
  登记到 `createHttp` 闭包内的 `WeakSet`，主实例 `logger` 响应段与 `response.afterSettled` 在包装层
  检测到已结算结果后跳过外层重复回调；`error-normalizer` 包装层负责在归一化生成新错误对象时传递标记。
  因此每个逻辑请求 `afterSettled` 只触发一次，`logger` 请求日志按每次尝试输出、最终响应日志只输出一次。
  `client.test.ts` 覆盖成功 / 失败 / 改写响应 / 抛出新错误路径；业务插槽无需为重复回调去重。
- 重放守卫的检查时机不同：`canReplay` 为 true 的请求遇到不可重放 body（流 / 已 abort）时，当前实现**先完成**
  `unauthorized` 刷新再放弃重放（`client-edge.test.ts` 固化 `refresh` 调用一次）；而「版本已变化」
  分支在刷新前直接放弃，非幂等请求在该分支同样受 `canReplay` 限制。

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
  `_retry` 保证每个请求最多重放一次。`skipAuth` / `skipApiKey` 只跳过注入，不剥离静态或请求级
  已存在的同名头（`client.test.ts` 固化 `skipAuth` 保留静态 `Authorization`）。
- `jwt: false` 时 `Session` 仍被构造；只要不手动调用 `login` / `setTokens`，且本地没有遗留持久化
  token 快照（`restore()` 仍会水合 `storage`），请求链路保持空快照：
  `anonymous`、不派发事件、不写 storage；
  认证判定与实际请求脱钩，仅 API-KEY 下 `isAuthenticated()` 不可用作守卫，401 不刷新不重放。
- 认证头 origin 约束（`1.1.0` 加固）：基准 origin 在装配期由 `createRequestOriginChecker(baseURL)`
  固定（`options.baseURL ?? instance.defaults.baseURL`，相对地址取 `location.origin`），
  **不得**随请求级 `config.baseURL` 漂移；请求级 `baseURL` 覆盖为不同源、相对 baseURL 落在不同页源、
  非字符串 `url`（`new String` / 带 `toString` 对象）一律 fail-closed 不注入认证头。
  绝对 / 协议相对 URL 与基准不同源时不注入 JWT / API Key，也不因它的 401 触发刷新；`allowCrossOriginAuth` 才能放行。
  请求级 `config.allowCrossOriginAuth` 优先于实例级（`??` 合并，显式 `false` 可收紧），
  三个读取点必须保持一致：api-key 注入、jwt 注入、jwt 401 刷新判定。
  SSR 无法确定基准 origin 时按跨域处理；`instance` 没有 `baseURL` 的接入方需要在
  README 中引导显式设置 `baseURL` 或 `allowCrossOriginAuth`。
- 开发期警告：装配期仅当 `jwt !== false`、未开启 `allowCrossOriginAuth`、
  `isAbsoluteRequestUrl(baseURL)` 为 true 且 `referenceOriginOf(baseURL)` 为 undefined 时提示
  （`baseURL` 未传时取 `instance.defaults.baseURL`；相对 baseURL 在无 location 环境**不得**告警，
  否则 SSR / 单测噪声回归）；请求期在 `skipAuth` 不为 true、未放行 `allowCrossOriginAuth`、
  `isSameOriginRequest(config)` 为 false、`isAbsoluteRequestUrl(config.baseURL)` 为 false 且确有
  accessToken 时提示（仅 JWT 请求段触发，仅 API-KEY 模式跳过跨域不会告警）；
  工具在本包自建 `src/dev-warning.ts`（`isProductionEnv` / `warnDev` / `resetDevWarnings`），
  生产判断必须用 `process.env.NODE_ENV` 字面量、禁止 `typeof process` 守卫；文案静态
  （不拼 URL / token）以便按文案去重；`resetDevWarnings` 仅供测试、不得从 `index.ts` 导出；
  警告不抛错、不改注入判定。
  另：装配期当 `options.jwt === false` 且未传 `options.apiKey` 时提示「不会注入任何认证头」
  （公开客户端也命中，因此只提示、不抛错）；显式 `refreshLockName` + `storage: false` 时提示锁不会生效。
- `options.headers` 属于实例默认头，**不经过 origin 过滤**，会随跨域绝对 URL 发送；
  安全文档必须明确不要把长期凭据放在静态 headers 里。
- Node / SSR 重定向防护（`1.1.0`）：`createHttp` 为内部实例与自定义实例（`defaults` 未显式配置时）
  设置 `sensitiveHeaders`（`Authorization` / `Cookie` / `Proxy-Authorization` / `X-Api-Key` /
  `apiKey.headerName` / `options.headers` 全部头名）与 `beforeRedirect`（目标 origin 与当前请求
  不同或无法判定时清理上述头）。不得移除或改成仅在「host 变化」时清理；不要默认强制
  `maxRedirects: 0`（改变既有行为）。
- 请求头 / 凭据控制字符（`1.1.0`）：`header-safety.ts` 提供 RFC 7230 token 头名校验与 C0 控制字符检测。
  1.x 不收紧已接受入参——装配期 / `setTokens` 只 `warnDev` 不抛错；但 jwt / api-key 请求段在写入前
  拒绝控制字符并跳过注入（token/tokenType 控制字符时重放路径移除旧 `Authorization`）。
- 日志脱敏（`1.1.0`）：`requestPath` / `baseURL` 剥离 userinfo 并截掉 query / hash；`apiMsg` /
  `statusText` 折叠换行 / 制表并移除其余 C0 控制字符。不得把原始 `baseURL` 或含换行的后端文案直接输出。
- 重放只默认对幂等 method（GET / HEAD / OPTIONS）开启；非幂等请求需
  `retryOnUnauthorized`（实例）或 `retryUnauthorized`（请求）显式开启。
  默认规则命中的业务码 401 在非幂等请求上不刷新；HTTP 401 或自定义 `refreshWhen`
  明确判定时刷新但不重放。
- 重放守卫：`sessionId` 变化（跨 tab 重新登录）或 body 是流 / 已 abort 时放弃重放。
  `sessionId` 在 `login` 生成；cookieMode 下首次写入 token（bootstrap / refresh）也会补发，
  水合旧快照时同样补发，后续 refresh 保留、logout 清除，并随快照持久化。
  未绑定 `sessionId` 的请求只有在发送时没有任何 Authorization 头（冷启动）时，才允许
  跟随刷新后的新会话重放；静态 / 请求级 Authorization 不算冷启动。该行为（匿名幂等请求在途时
  登录 / 切号后以新账号 token 重放）在 `1.x` 保留不做行为变更，文档（API / session / README）已明确警示。
- 刷新结果缺 `expiresAt` / `expiresIn` 时，仅当旧 `expiresAt` 仍在未来才沿用；只有
  `refresh()` 路径如此（`setTokens` 省略过期信息会清空旧 `expiresAt`，`updateTokens` 作为局部更新保留旧值）。
  旧值已过期时保持 `unknown`，不能刷新成功后立即判过期。
- `options.headers` 写入实例 defaults（内部实例走 `axios.create`，自定义实例合并进
  `defaults.headers.common`）；请求级同名头优先，认证头仍由 jwt 插件覆盖。
- `dispose()` 后 `restore()` 直接返回当前状态，不再水合或安装订阅。
- `dispose()` 是终态：置 disposed、abort 在途刷新、清理刷新定时器与过期调度，并显式 reject inflight
  （不能依赖刷新实现响应 abort，否则会永久挂起）；`setTokens` / `refresh` / `persist` /
  `scheduleExpiration` / `recordFailure` 均短路；`listeners` 与 `viewListeners` 一并清空。
  注意 `on` / `markInvalid` / `markExpired` / `clear` 没有 `disposed` 守卫：之后调用仍可能修改内存态
  或向新注册的监听器派发事件（但不写盘、不重排定时器、不通知视图）；业务不得在 dispose 后继续使用会话。
- `restore()` 的「不抛错」只覆盖存储 `read` 失败、刷新失败与 `cookieProbe` 读取抛错；
  `installSideEffects()` 调用自定义 `SessionStorage.subscribe` 时没有 `try/catch`，
  `subscribe` 自身同步抛错会从 `restore()` 抛出（内置适配器不抛）；但必须先成功完成
  `subscribe` 再置 `sideEffectsInstalled = true`，允许后续 `restore()` 重试安装订阅。
- `restore()` / `probe()` 并发安全由内部恢复事务提供：同一 `Session` 内重叠调用共享一次水合、
  副作用安装、状态判定与可选 bootstrap 刷新，事务只结算一次；每个调用方返回独立 `RestoreResult`
  副本（对象引用不同、字段一致；顶层字段可独立修改，`error` 不深拷贝）。事务语义由意图集合决定
  而非到达顺序：决策前任意调用方带 `cookieProbe: true`（含 `probe()`）即升级整个事务；已完成决策
  的旧事务（即使 Promise 尚未通知完成）不会被 `probe()` 加入，`probe()` 会发起新事务。`same` 与
  `cookieMode` 共用同一规则，模式只决定匿名时能否实际探测（`same` 匿名均返回 `anonymous` /
  `not-needed` 且不刷新；`cookieMode` 匿名包含探测意图时执行一次 bootstrap 刷新，同事务调用方等待
  同一结果）。事务结算后立即清除、不缓存结果，顺序调用（包括前一次 bootstrap 失败结束后）会重新
  评估并可能再次刷新（无认证冷却）。每次生成结算结果时只采样一次 `tokenStatus` 并派生 `status` /
  `authenticated`（刷新前判定与刷新后采样分别进行）。`dispose()` 中断在途刷新时所有等待方一致结算；
  `session-edge.test.ts` 固化这些行为。
- 慢存储读取期间会话版本已前进（包括登录后登出、跨 tab 清空使状态变空）时，更旧的持久化快照
  不得回写覆盖当前状态；仅比较 `previous.version > versionAtStart && normalized.version < previous.version`，
  不得再附加「当前是否有 token」条件。
- `refresh()` 路径固定以 `event: "refresh"` 写入，即使此前没有任何 token（如 `cookieMode` 首次
  `bootstrap` / `probe` 成功）也派发 `refresh` 而非 `login`；`setTokens` 未显式指定事件时按
  「此前是否有 accessToken」选择 `refresh` / `login`；跨 tab 同步同样按此前 accessToken 判断。
- `setTokens` 的写入语义：`refreshToken` 为 `undefined` 沿用旧值；空字符串、`null` 或其他非字符串
  会把旧值清为 `undefined`（`updateTokens` 中非字符串则按未提供保留旧值，空字符串移除）；
  `expiresAt` 优先 `expiresIn`，两者均未提供时把旧 `expiresAt` 清为 `undefined`（`updateTokens`
  作为局部更新会保留旧 `expiresAt`；只有 `refresh()` 路径会在旧值仍在未来时沿用）。`expiresIn` / `refreshExpiresIn` 非有限数按未提供、负数抛 `RangeError`；
  `expiresAt` 不做负数校验。
- `refresh-failed.reason` 的 `+` 汇总顺序取决于 `Set` 插入顺序（首个调用 + 并发加入顺序），
  不要按固定顺序解析。`refresh()` 的非法 / `null` reason 归为 `"proactive"`。
- 主动刷新（`proactive`）在请求拦截器内完成；失败时以当前会话状态为准（通常仍用旧 token；
  若期间已登出则不再注入），不影响本次请求。
- 冷却：proactive 默认 3s，unauthorized 默认 10s；**bootstrap 失败不写认证冷却**，
  `isCoolingDown("bootstrap")` 恒为 `false`（bootstrap 本身可绕过冷却重试）。
  `lastUnauthorizedFailedAt` 只由 `unauthorized` 参与失败写入，避免启动恢复的瞬态失败
  阻塞随后同 tab 的 401 刷新；并发 `bootstrap+unauthorized` 失败仍记 unauthorized 冷却。
  刷新成功（`session.refresh()` 写回）、显式 `login` / 以 `login` 事件调用 `setTokens`、跨 tab 同步到新 token 都会清空冷却；
  `clear()` / `logout()` 与以 `refresh` 事件写入的手动 `setTokens` 不重置冷却。
- 刷新失败只派发 `invalid` / `refresh-failed`，**不自动登出**；跳转由业务订阅决定。
  其中 `unauthorized` 是服务端权威失效；`proactive` / `bootstrap` 只在 accessToken 已不可用时才 `invalid`，
  避免网络抖动把仍可用的会话踢下线。
- `invalid` / `refresh-failed` 的 payload 带已脱敏的 `error` 与 `recoverable`：
  默认 `reasons` 含 `unauthorized` → `false`，否则 network / timeout / HTTP >= 500 → `true`；
  `SessionOptions.isRecoverableError(error, reasons)` 可覆盖（抛错按 `false`）。
  手动 `markInvalid(reason, error?)` 不判定 `recoverable`（保持 `undefined`）。
  派发顺序固定为 `invalid` → `change` → `refresh-failed`，不得调换。
- 跨 tab 刷新单飞（0.7.0）：`SessionOptions.refreshLockName`（`false` 关闭）启用 Web Locks；
  `createHttp` 按 `storage.key` 派生 `vueboot:http:refresh:<key>`，`storage: false` 时默认关闭；
  直接 `new Session` 默认 `"vueboot:http:refresh"`。
  锁内先重读存储：`stored.version > versionBefore` 且有可用 accessToken 时按
  `hydrateFromExternal` 语义采纳（含 `external-sync` 事件）并跳过请求；
  无 `navigator.locks`（SSR / 非安全上下文 / 旧浏览器）时行为与旧版一致（不重读）。
  锁等待受 `refreshTimeoutMs` 约束（`0` 表示不设等待超时），超时/获取失败先重读一次，
  仍未命中则降级无锁执行；锁内刷新成功后必须 `await` 持久化写入（含异步适配器）再释放锁；
  `dispose()` 会中止锁等待。
  没有 `storage` 适配器（`storage: false` / `Session` 未传 storage）时锁不会启用；
  `createHttp` 对「显式 `refreshLockName` + `storage: false`」给开发期提示，不抛错。
- `restore()` 的 `status` 只表示身份：`authenticated` 允许“刷新失败但 token 仍可用”；
  刷新结果看 `refresh`，业务判断用 `authenticated` / `isAuthenticated()`，不要用 `status === "expired"` 推断刷新失败。
- token / snapshot 脏数据在入口归一化：空字符串视为缺失，`version` 必须是 `< Number.MAX_SAFE_INTEGER`
  的非负安全整数（否则回落 `0`，`1.1.0`）；`nextVersion()` 接近上限时回落 `Date.now()`，不得饱和。
- 重放（`1.1.0`）：jwt 响应段不得预写 `Authorization`，由请求段在发送前按当前会话注入；
  `_retry === true` 且当前无 token / token 非法时移除已有 `Authorization`。
- `setTokens` / `login` 对非对象 `tokens` 抛 `TypeError`；负数 `expiresIn` / `refreshExpiresIn`
  抛 `RangeError`（非数字仍按未提供处理）。`updateTokens` 先校验参数对象、再校验是否已有
  token；`tokenType` 非字符串抛 `TypeError`。`cookieMode` 只认严格 `true`。
- `Session.on` 对未知事件类型抛 `TypeError`；`off` 对未知类型 / 非函数 listener 静默忽略。
- `getSnapshot()` 是浅拷贝（字段均为原始值），文档不得写成深拷贝。

## 只读会话视图与过期调度（0.9.0）

- **凭据边界**：`SessionView` 只含 7 个原始值字段 `tokenStatus` / `authenticated` /
  `refreshTokenStatus` / `expiresAt` / `refreshExpiresAt` / `version` / `sessionId`，
  **不得**加入 `accessToken` / `refreshToken`（也不要为方便再加 `tokenType` 等凭据相关字段）。
  `getViewState()` 每次返回新的独立普通对象副本，类型层字段为 `readonly`、运行时未冻结且对外
  返回值**不得冻结**（文档需明确“类型只读、运行时未冻结”，不能承诺类型层可直接赋值），不得直接返回
  `this.state` 或缓存复用同一对象；`expiresAt` / `refreshExpiresAt` 是秒级时间戳，其余状态字段
  必须与 `getStatus()` / `isAuthenticated()` / `getRefreshTokenStatus()` 的当前语义与默认阈值一致，
  不能另写一套判定。每次调用只采样一次 token 状态：`tokenStatus` 取自单次 `getStatus()`，
  `authenticated` 必须由同一个 `tokenStatus` 经未导出的共用派生函数得出（`isAuthenticated()`
  也用该函数），不得另行调用 `getStatus()` / `isAuthenticated()` 二次采样；`refreshTokenStatus`
  仍独立调用 `getRefreshTokenStatus()`，使用独立的时间判断。`getSnapshot()` 仍含 token，
  不能拿来充当视图。
- **subscribeView 生命周期**：`subscribeView(listener)` 先校验 `typeof listener === "function"`
  （已 `dispose()` 也先抛 `TypeError`）；合法订阅**不立即回调**，初始值由调用方先调
  `getViewState()`。`viewListeners` 是 Set，同一 listener 重复注册只保留一份回调；返回的取消函数
  从 Set 删除且可重复调用。`dispose()` 清空 `listeners` 与 `viewListeners` 并递增通知代次、
  清空去重基准，之后合法调用只返回空取消函数、不注册也不通知，清理时不得补发最终视图。
  通知对象不可改写，每次通知对每个 listener 单独 `try/catch` 隔离异常，与事件订阅一致。
  通知按监听快照投递并带代次守卫：回调中新增的订阅者不参与本次通知，回调期间被取消的订阅者
  跳过；回调同步写入状态触发嵌套 `notifyView()` 时，嵌套通知递增代次并投递新视图，外层循环
  发现代次变化必须立即停止，不得再把旧视图交给剩余订阅者；`dispose()` 同样递增代次以截断外层。
- **通知顺序与 change 语义**：状态写入完成后才发布视图，顺序为具体事件 → `change` →
  `subscribeView`；只有走 `emit()` 的 `hydrate` / `login` / `refresh` / `expire` / `clear` 会调用
  `notifyView()`。`invalid` 仍按 `invalid` → `change` → `refresh-failed` 派发但不通知视图；
  `refresh-failed` 直接 `dispatch`，既不触发 `change` 也不通知视图。`SessionEventType` 保持 8 个、
  `SessionEventPayload` 形状不变；时间边界不得新增事件类型，不得用 `emit("change")` 或
  `markExpired()` 来通知 `expiring` 或 refresh 边界，`change` 只沿用现有会话状态事件语义。
  accessToken 到 `expiresAt` 仍走 `markExpired()` 原有的 `expire` → `change` → 视图通知
  （同一 token 只一次），其余时间边界只调用 `notifyView()`。
- **单定时器与四类边界**：只保留一个 `expirationTimer`，不要另建第二套调度器或公开阈值 getter。
  `scheduleExpiration()` 先取消旧定时器，再用内部 `expiringThresholdMs`（默认 `60_000` 毫秒，
  与状态 getter 共用）计算下一个未来边界；候选仅在存在对应 token 与过期时间时加入：
  - accessToken：`expiresAt`（已过期且尚未派发 `expire` 时仍排到下个 tick 补发一次；
    `expiredEmitted` 后即使到达该点也不再重复派发）与 `expiresAt - threshold`（`expiring`）；
  - refreshToken：`refreshExpiresAt`（`expired`，只排未来点，已过去的不补排）与
    `refreshExpiresAt - threshold`（`expiring`）；
  - `expiring` 候选要求 `threshold > 0` 且严格落在未来、早于对应到期点；取最早候选，
    延迟继续受 `MAX_TIMEOUT_MS`（`2_147_483_647`）截断并保留 `unref?.()`。
  到点回调：已 `dispose()` 直接返回；因截断尚未到点（`firedAt < nextBoundary`）只重排、不通知；
  到达 accessToken 实际到期点且尚未 `expiredEmitted` 时调用 `markExpired("access token expired")`
  （其 `emit` 已含视图通知，不得再额外 `notifyView()` 造成重复）；其余情况（accessToken
  `expiring`、refreshToken `expiring` / `expired`，以及已派发过 `expire` 的到期点）只
  `notifyView()`；随后必须重排下一个边界。
- **去重与重排清理**：`notifyView()` 通过 `getViewState()` 生成独立视图后，只冻结本次内部生成的
  通知对象：先执行 `Object.freeze` **浅冻结**（7 个字段均为原始值，不需要深冻结），再用于去重、
  缓存与分发；`getViewState()` 对外返回的副本不得冻结。拿这个同一个冻结对象与
  `lastNotifiedView` 按全部 7 个字段逐一比较，完全一致则直接返回；否则把该冻结对象记录为
  `lastNotifiedView`，并将同一对象传给全部 `subscribeView` 订阅者，不得为各订阅者另造可变
  副本。订阅者运行时无法改写通知对象（严格模式下抛 `TypeError`），一个订阅者的改写尝试
  不得影响其他订阅者或污染 `lastNotifiedView` 去重；回调抛错仍逐个隔离。首次通知没有
  基准必须发出；同时到点的边界或状态未变化时不能重复回调；不要只比较部分字段。
  `scheduleExpiration()` 自身先 `cancelExpiration()`，在 token 写入、水合、跨 tab 采纳后重排；
  `installSideEffects()` 只在 `expirationTimer` 为空时调用 `scheduleExpiration()`，不得取消已排
  但尚未触发（可能已跨过 `expiring` 边界）的定时器，否则首次 `restore()` 会永久丢失该次
  `expiring` 通知；`clear()` 与 `dispose()` 取消定时器，`dispose()` 后回调即使被触发也直接
  返回且不重排。
  token 状态写入时要重置 `expiredEmitted`，否则同一个 token 的 `expire` 会丢失或重复；
  新增任何写入 token 状态的路径都要调用 `scheduleExpiration()` 并让随后的 `emit` 负责视图通知。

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
- `separate` 且 `refreshKey === key` 时退化为单 key 存储（主快照整体写入，不单独写 refresh key）；
  主 key 缺失 / 超过 maxAge 而独立 refresh key 仍能通过 maxAge 校验时，`read()` 返回只含 `refreshToken` /
  `refreshExpiresAt` 的兜底快照（`tokenType: "Bearer"`、`version: 0`），由 `Session` 水合补齐版本与 `sessionId`；
  存储层不校验 refreshToken 自身过期时间。
- `same` / `omit` 写入主 key 时若存在不同名的遗留 `refreshKey` 会顺带移除；`separate` 无 `refreshToken`
  时移除独立 key；`read()` 返回的快照会剔除内部 `_savedAt`。
- 订阅按 `event.storageArea` 过滤：localStorage / sessionStorage 同名 key 不能互相触发；
  `storageArea` 为 `null` 或与其他存储不一致时忽略（`1.1.0`），仅 `undefined`（缺 source 的桩事件）放行。
- 存储不可用、配额满、序列化失败都要静默降级，不能影响内存态；`deserialize` 抛错或返回非普通对象
  （`null` / 数组 / 原始值）一律视为无数据。
- `serializer` 必须 **同步**（storage 事件回调里同步反序列化）。
- 装配期校验：`options` 在入口一次性浅拷贝到普通对象，Proxy / 抛错 getter 转成
  `TypeError("failed to read options")`；`baseURL` / `timeout` / 毫秒配置 / 布尔开关类型与取值在入口校验；
  `headers` 非普通对象、名称非空、每个值必须是字符串；`instance` / `refreshInstance` 必须有
  `defaults` 与 `interceptors.request/response.use`；`interceptors` / `refreshInterceptors` 必须是对象，
  插槽条目必须是函数或 `{ onFulfilled, onRejected }`（`null` / `undefined` 槽按空处理）；
  `storage.key` / `refreshKey` 必须非空；`storage.storage` 必须实现 `getItem` / `setItem` /
  `removeItem`；`storage.maxAgeMs` 非负有限、`storage.strategy` 三选一、`storage.serializer` 有
  `serialize` / `deserialize`；`unwrap.isSuccess` / `adapter` 必须是函数，`fields` 各字段必须是字符串或字符串数组；
  `apiKey.getApiKey` 必须是函数、`transport` 二选一、`headerName` 非空、`authorizationScheme` 是字符串；
  `logger` 需有 `debug` / `info` / `warn` / `error`，`child` 存在时必须是函数。
- `isRecoverableError` 必须是函数，`refreshLockName` 必须是非空字符串或 `false`；
  `createHttp` 与 `new Session` 两处都在构造期校验；直接 `new Session` 的毫秒配置非法时回落默认值，
  `createHttp` 则在装配期抛 `TypeError`。
- 自定义 `instance` 的 `defaults.headers` / `headers.common` 可能缺失，写静态头前必须
  安全初始化，直接 `Object.assign` 会抛原生 `TypeError`。
- 内置 `jsonTokenSerializer.serialize` 必须保证返回 `string`：`JSON.stringify` 返回
  `undefined` 的情况要显式抛 `TypeError`。`deserialize` 的放宽签名只加在
  `JsonTokenSerializer` 上，`TokenSerializer` 接口仍收 `string`，避免破坏自定义实现。

## 错误与日志

- 所有失败统一为 `NormalizedError`：`network | timeout | http | business | canceled | unknown`。
- 属性读取抛错的错误（Proxy / 抛错 getter）必须按 `kind: "unknown"` 兜底（消息无法读取时为
  `"Unknown error"`），不得让原生属性读取异常穿透归一化通道；`sanitizeErrorForPayload` 读取属性也要
  `try/catch`，否则刷新失败事件派发会被异常中断、覆盖原始错误。`safeAxiosRaw` 同理只保留最小标识。
  **`1.1.0` 已补齐**：`normalize` 的 `__business__` 判定与业务错误字段读取、`hideConfig` 读取 `config`、
  `toErrorText` 读取 `message`、`logger` 失败分支读取 `normalized.config` / `raw.config` / `message`
  全部包 `try/catch`，抛错 getter / Proxy 不得透出或覆盖 `NormalizedError`；jwt 响应段读取
  `error.config` / `response` / 业务标记同样兜底。
- `sanitizeErrorForPayload` 对读取属性抛错的对象按普通错误**原样透传**（不脱敏、不包装），
  `refresh-failed.payload.error` 与 `RestoreResult.error` 可能因此拿到原始对象。
- `refreshWhen` 的 `AuthFailure.message` 来自原始错误（AxiosError 的 message 或业务 Error 的 message），
  不是归一化后的展示文案；`data` 是原始响应体或解包前信封。
- `refresh-failed.reason` 的并发原因顺序取决于调用 / 加入顺序，不要依赖固定顺序。
- `config` 含 Authorization，必须是 **不可枚举** 属性；不要在日志/序列化里整体输出 error。
- axios 错误的 `raw` 必须是脱敏副本（只保留 `name` / `message` / `code` / `status` /
  `response.{status,statusText,data}`）。不能直接把 AxiosError 挂上去：axios 的
  `toJSON()` 会主动序列化 `config.headers`。`refresh-failed.payload.error` 同样经过脱敏。
- 业务错误由 unwrap 抛出（带 `__business__` / `code` / `raw` / 非枚举 `config`）。
- 二进制响应（blob / arraybuffer / stream / TypedArray / ReadableStream）不参与解包；
  二进制错误体会尝试解析 JSON 文案，失败则回退状态码文案。
- 日志只记录 method、去 query / hash 的 path、耗时、参数 **键名**、状态码/业务码、归一化文案；
  禁止记录请求体、query 值、headers、Authorization。`logger` 请求用 `info`、成功响应用 `info`、
  失败用 `warn`（`canceled` 用 `debug`）；`logger.child` 存在时刷新实例作用域为 `"refresh"`，否则复用原 logger。
- 业务注入的 logger 抛错必须被隔离，不能中断请求链路；`logger.child` 抛错不在装配期 `runAssertion` 包内，
  当前会直接导致 `createHttp` 抛出，需注意自定义 logger 实现。
- 开发期环境判断（`1.1.0`）：`isProductionEnv()` 必须直接读取字面量 `process.env.NODE_ENV`（放在 `try` 内），
  禁止写成 `process ? process?.env?.NODE_ENV : ""`，否则打包器 define 后浏览器残留裸 `process` 引用，
  ReferenceError 被 catch 成非生产环境。
- 实例边界（`1.1.0`）：`instance === refreshInstance` 或同一自定义实例被多个 `createHttp` 复用时只
  `warnDev`（1.x 不抛错），不得改为装配期抛错直到 2.0。
- `unwrap` 的 `code` / `message` 候选会跳过 `null`；`data` 的 `null` 是合法业务值；
  `isResponseCode` 只按 `typeof` 判定，`NaN` / `Infinity` 也算数字业务码；`adapter` 返回非 `null` 非对象时
  读取 `code` 会抛错并归一化为 `unknown`。
- **日志异常兜底（`1.1.0` 已补齐）**：`logger` 失败分支的全部读取与输出都在 `safeLog` 内，
  `raw.config` 为抛错 Proxy 时跳过该字段并保留原始错误；不得把读取移回 `safeLog` 之外。

## 测试方式

现有测试在 `__tests__/`，新增用例优先追加到对应文件，不要另起重复套件：

| 文件 | 覆盖 |
| --- | --- |
| `helpers.ts` | 共享 adapter / error 工厂、内存存储、跨 tab 存储、假 Web Locks、`rejectionOf` |
| `client.test.ts` | 装配、插槽顺序、基础刷新重放、API Key、日志 |
| `client-edge.test.ts` | 登出/跨 tab 竞态、主动刷新、refreshWhen 边界、超时、dispose、日志隔离、origin 约束、开发期警告、装配期校验 |
| `session.test.ts` / `session-edge.test.ts` | 状态/事件/持久化/恢复/冷却/水合竞态/过期调度/跨 tab 刷新单飞/只读视图与时间边界/异常兜底/会话标识与版本机制（sessionId / version）/基于 sessionId 的业务身份隔离 |
| `storage.test.ts` / `storage-edge.test.ts` | 三种策略、maxAge、serializer、storageArea、损坏数据、Storage 读取异常 |
| `unwrap.test.ts` | 信封解码、adapter、非 JSON、业务错误形状、脏值兜底 |
| `errors.test.ts` / `errors-edge.test.ts` | 归一化分类、文案、二进制错误体、Proxy / 抛错 getter 兜底、`toErrorText` 边界 |

写法约定：

```ts
const client = createHttp({ baseURL: "/api", storage: false, refresh, refreshTimeoutMs: 0 });
client.http.defaults.adapter = async (config) => { ... }; // 或 helpers.okAdapter / httpError
// 结束必须 dispose()，避免定时器与监听残留
client.dispose();
```

- 用例命名使用简体中文描述行为与边界，禁止「复核回归」「（回归）」这类无信息量前缀；相关回归场景按行为命名。
- **不得用 `try/catch` 吞掉或隐藏测试异常**：期望拒绝用 `await expect(promise).rejects...` 或
  `helpers.rejectionOf(promise)`（成功时会显式失败），不要写空 catch / 忽略 `.catch`；
  断言「应抛错」用 `expect(() => ...).toThrow(...)`；需要验证冻结对象改写尝试时优先用
  `Reflect.set(...)` 返回布尔值，避免在回调中 try/catch。
- `try/finally` 只用于还原全局 stub（`vi.stubGlobal` / `defineProperty`）；文件级 `afterEach`
  负责 `dispose()` / `vi.useRealTimers()` / `vi.restoreAllMocks()`。
- 直接测 `Session` 时传 `refreshTimeoutMs: 0`，避免 10s 真实定时器。
- 并发/超时用 deferred Promise + `vi.useFakeTimers()`；不要依赖真实网络或 sleep。
- 断言刷新次数、Authorization 头、事件次数，而不是只断言最终错误。
- 新增公共导出 / 选项 / 兜底分支必须同时补测试：包括 `null` / `undefined` / 非对象 / 数组、
  非有限数字、Proxy / 抛错 getter、自定义实例缺字段、跨 tab / 异步竞态与清理路径。
- 当前 http 包基线：476 个用例（9 个测试文件）；覆盖率不低于语句 98% / 分支 95% / 函数 98% / 行 99%
  （最近一次全量 `pnpm test:coverage`：语句 98.71% / 分支 95.31% / 函数 98.91% / 行 99.64%；
  实际值以输出为准，并同步更新 `README.md` 覆盖率表）。

## 命令

```bash
pnpm test
pnpm typecheck
```

## 改动检查清单

1. 新增/调整拦截器顺序是否同步更新 `docs/API.md` 的拦截器一节与 `client.ts` 顶部注释？
2. 是否覆盖了失败路径（刷新失败、超时、登出竞态、存储异常、业务码 401）？
3. 是否可能生成空 token 重放、无限重放或 401 递归？
4. 是否泄露 token / Authorization 到日志或可枚举字段？
5. `dispose()` 是否仍然能注销新增的定时器、订阅、拦截器？
6. 新增公开入口 / 选项是否在装配期或调用期校验入参类型？非法值必须抛带路径的
   `TypeError` 或按文档兜底，不得延迟到请求期才崩。请求级布尔开关只认严格 `boolean`。
