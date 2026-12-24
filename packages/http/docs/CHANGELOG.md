# @vueboot/http

## 1.1.2

> 随 Changesets `fixed` 组与其他包同步升至 `1.1.2`；本包无功能变更。

## 1.1.1

> `1.1.1` 维护性加固（仅本包有功能变更，其余四包随 `fixed` 组同步版本）：不新增公开接口、不改函数签名、不收紧已接受入参；公共入口与拦截器顺序保持不变。

### Patch Changes

- `restore()` / `probe()` 并发语义加固：同一 `Session` 内重叠调用共享内部恢复事务，语义由意图集合而非到达顺序决定；`probe` 意图在决策前可升级事务，已完成决策的旧事务不会被 `probe` 加入；`same` 与 `cookieMode` 共用同一规则，每个调用方返回字段一致但各自独立的 `RestoreResult` 副本。
- `hydrate` 竞态加固：慢存储读取期间版本已前进（含登录后登出 / 跨 tab 清空）时，旧持久化快照不再覆盖当前状态。
- `installSideEffects` 加固：自定义 `storage.subscribe` 首次同步抛错后不再标记副作用已安装，后续 `restore()` 会重试订阅。
- 重放结果去重：重放链完成最终结算后登记结果，外层 `logger` 响应段与 `response.afterSettled` 跳过重复结算；`afterSettled` 每个逻辑请求只触发一次，`logger` 请求日志按每次尝试输出、最终响应日志只输出一次。

## 1.1.0

> `1.1.0` 预防性兜底加固（仅加固与文档，不新增公开接口、不改函数签名、不收紧已接受入参）。公共入口、类型与拦截器顺序保持不变。

### Patch Changes

- **认证头 origin 隔离加固（HTTP-01 / HTTP-03）**：认证头注入的基准 origin 在装配期固定为实例 `baseURL`（`options.baseURL ?? instance.defaults.baseURL`，相对地址取 `location.origin`），不再以请求级 `config.baseURL` 作为信任锚；请求级 `baseURL` 覆盖为不同源、相对 baseURL 落在不同页源、非字符串 `url`（`new String(...)` / 带 `toString` 对象）时按跨域 fail-closed，不注入 JWT / API Key，也不触发 401 刷新重放。
- **Node / SSR 跨源重定向防护（HTTP-02）**：`createHttp` 为内部实例与自定义实例（`defaults` 未显式配置时）设置 `sensitiveHeaders`（`Authorization`、`Cookie`、`Proxy-Authorization`、`X-Api-Key`、`apiKey.headerName` 与 `options.headers` 全部头名）及 `beforeRedirect` 兜底，跨源或无法判定 origin 的重定向会清理上述敏感头，避免 API Key 等自定义认证头泄露。建议配合 `axios >= 1.18`（`sensitiveHeaders` 支持）使用，高风险场景可自行设置 `maxRedirects: 0`。
- **401 重放认证头竞态修复（HTTP-04）**：jwt 响应段不再预写 `Authorization`，重放统一由请求段在真正发送前按当前会话注入；`_retry` 重放且当前已登出 / token 非法时移除旧 `Authorization`，避免登出或切号竞态窗口内残留 / 预写 token 仍被发出。
- **日志脱敏与控制字符清洗（HTTP-06）**：`apiPath` / `baseURL` 剥离 URL userinfo 并截掉 query / hash；`apiMsg` / `statusText` 将换行 / 制表折叠为空格并移除其余 C0 控制字符，防止日志注入与凭据进入日志。
- **异常对象兜底补齐（HTTP-11）**：`Error` 实例 `__business__` getter、业务错误字段、`hideConfig` 读取 `config`、`toErrorText` 读取 `message`、`logger` 失败分支读取 `normalized.config` / `raw.config` / `message` 以及 jwt 响应段读取 `error.config` / `response` 均包 `try/catch`；抛错 getter / Proxy 不再穿透、覆盖 `NormalizedError` 或中断日志。
- **版本号上界与跨 tab 健壮性（HTTP-08）**：持久化 / 跨 tab 快照的 `version` 必须是 `< Number.MAX_SAFE_INTEGER` 的非负安全整数，异常值（如 `Number.MAX_VALUE`）回落 `0`，`nextVersion()` 接近上限时回落 `Date.now()`，避免版本饱和导致跨 tab 同步 / 登出同步永久失效；`storageArea` 为 `null` 或与其他存储不一致时忽略 storage 事件。
- **请求头与凭据控制字符防护（HTTP-09）**：新增内部 RFC 7230 token 头名校验与 C0 控制字符检测。`options.headers` 非法头名 / 含控制字符的值、`apiKey.headerName` 非法头名、`apiKey.authorizationScheme` 或 `getApiKey` 返回值含控制字符、`setTokens` / `login` / 刷新结果中的 `accessToken` / `refreshToken` / `tokenType` 含控制字符时输出开发期告警（1.x 不抛错），且请求拦截器拒绝把非法头名或含控制字符的凭据写入认证头。
- **开发期生产环境判断修复（HTTP-10）**：`isProductionEnv()` 改为在 `try` 内读取字面量 `process.env.NODE_ENV`，修复打包器静态替换后浏览器残留裸 `process` 引用导致生产构建仍输出 `warnDev` 警告的问题。
- **实例误用告警（HTTP-12）**：`instance` 与 `refreshInstance` 为同一实例、或同一自定义实例被多个 `createHttp` 复用时输出开发期告警（不抛错，告警中说明实际后果），文档明确 `refreshInstance` 必须是独立无认证实例。
- **文档与警示**：`docs/API.md`、`docs/client.md`、`docs/session.md`、`docs/events.md`、`docs/cross-tab.md`、`docs/design.md`、`README.md` 与 `AGENTS.md` 同步上述改动；强化 `SessionEventPayload.snapshot` / `previous` 含完整 token 的警示（HTTP-07）与冷启动匿名请求可能在登录 / 切号后以新账号 token 重放的既有边界说明（HTTP-05，1.x 保持行为不变）。新增 `client-edge.test.ts`、`errors-edge.test.ts`、`session-edge.test.ts`、`storage-edge.test.ts` 对应用例。

## 1.0.0

> 本包随 Changesets `fixed` 组与其他四包同步升至 `1.0.0`。

### Major Changes

- **运行时错误与开发期警告文案统一改为英文**：`createHttp` / `Session` / 存储 / 解包 / JWT / 错误归一化的全部抛出错误 message（前缀 `[createHttp]`、`[session]`、`[response-unwrap]`、`[http]`）以及开发期警告（`warnDev`）均改为英文；`NormalizedError` 兜底文案改为 `Business request failed`、`Request failed`、`Timed out`、`Request canceled`、`Unknown error` 等。若业务按错误 message 文本做匹配，请改用 `NormalizedError.kind` / `code` 等结构化字段，并按新英文文案调整；文档引用与测试断言已同步。

### Patch Changes

- 文档与测试整理：
  - README 按 Vue 3 项目工作流程重构（1 介绍 → 2 安装 → 3 使用：定义客户端 / Session 恢复与管理 / 登录登出与路由守卫适配 / 业务层落地方案 → 4 QA → 5 API 链接），补充渐进式示例、Pinia 镜像会话、路由守卫与错误分流方案。
  - 新增 `docs/` 专题文档：`design.md`、`client.md`、`session.md`、`events.md`、`cross-tab.md`；`package.json` 的 `files` 改为发布 `dist`、`docs`、`README.md`。
  - 同步 `docs/API.md` 与源码逐条核查：修正选项默认值、装配期校验与开发警告条件、公共类型导出清单，补充写入 / 事件 / 重放 / 存储 / 只读视图的边界说明与已知源码边界。
  - 测试规范化与补强：统一中文行为命名、移除空 `catch` 吞异常写法（新增 `rejectionOf` 显式断言拒绝），补齐跨 tab 锁失败、锁内过期快照、等待锁期间版本变化、异常对象归一化、storage / storage.subscribe、logger 数字业务码、unwrap 候选键、重放时响应插槽 / 日志调用次数等边界用例；http 包 9 个测试文件 / 415 个用例，覆盖率语句 98.26% / 分支 95.37% / 函数 98.72% / 行 99.29%。
  - 整理 `AGENTS.md`：补充文档地图、文档同步规则、存储与装配校验不变量、已知实现边界与测试编写约束。
- 入参兜底与异常安全加固（不改变合法输入的默认行为）：
  - 错误归一化与事件 payload 脱敏对属性读取抛错的异常对象按兜底处理：Proxy / AxiosError 字段 getter 抛错按 `kind: "unknown"`，`sanitizeErrorForPayload` / `safeAxiosRaw` 读取异常不再中断刷新失败事件派发或覆盖原始错误。
  - 文档如实记录重放时 `beforeUnwrap` 按尝试调用、`afterSettled` / `logger` 对最终结果各触发两次，`refresh()` 路径固定派发 `refresh` 事件、`refreshToken` 空字符串移除语义、`setTokens` 省略过期信息会清空 `expiresAt`、不可重放 body 仍会先完成刷新、跨 tab 锁等待超时 `0` 语义、`separate` 的 `refreshKey === key` 退化、`skipAuth` 不剥离已有静态头、开发期 origin 警告精确条件与仅 API-KEY 模式对遗留持久化快照的前提。
  - 已知残留边界（`Error` 实例的 `__business__` getter 抛错、`toErrorText` 读取抛错 Proxy 的 `message`、开启 `logger` 时读取抛错 Proxy 的 `raw.config`、自定义 `SessionStorage.subscribe` 同步抛错）已在 `docs/API.md` / `docs/design.md` / `AGENTS.md` 如实标注。

## 0.9.0

### Minor Changes

- 288e5c8: 为 `@vueboot/http` 的 Session 新增只读视图：新增 `SessionView` 类型、`getViewState()` 与 `subscribeView()`。仅由时间推移跨过边界时（accessToken `expiring`、refreshToken 的 `expiring` / `expired`）只通知视图订阅，不派发 `change` 事件；accessToken 实际到期仍按原语义派发 `expire` → `change` 并通知视图。本次改动不引入 Vue 依赖。

## 0.8.0

No changes in this release.

## 0.7.0

### Minor Changes

- 0b2735f: `@vueboot/http` 会话刷新可靠性加固（0.7.0）：
  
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

## 0.6.1

### Patch Changes

- a9ee0b3: http 入参兜底与文档加固：`options` 安全浅拷贝，`headers` 名称/值、`storage.key`/`storage.storage`、`unwrap` 字段在装配期校验；自定义 `instance` 缺失 `defaults.headers` 时安全合并；`Session` 校验 `tokens`、事件类型、`tokenType`、负数有效期与严格 `cookieMode`，嵌套适配器读取统一转文档化 `TypeError`；`jsonTokenSerializer.serialize` 保证返回字符串，`JsonTokenSerializer` 类型从入口导出；补全 JSDoc 与 API 边界说明。

## 0.6.0

No changes in this release.

## 0.5.0

### Patch Changes

- 0fd5701: 加固全部公共导出函数的入参校验：`null`、`undefined`、错误类型、`Symbol`、畸形对象不再触发原生 `TypeError`，改为文档化的兜底值、显式 `TypeError` 或既有业务错误；补齐每个包对应测试。

## 0.4.2

### Patch Changes

- 新增请求级 `allowCrossOriginAuth`：可对单个请求放行跨域绝对 URL 的 JWT / API Key 注入与 401 刷新；
  请求级优先于实例级 `allowCrossOriginAuth`，显式 `false` 可收紧实例级放行。

## 0.4.1

No changes in this release.

## 0.4.0

### Patch Changes

- 文档补充仅 API-KEY 模式（`jwt: false` + `apiKey`）的会话状态说明：`session` 恒为 `anonymous`、不派发会话事件、不写 storage，`isAuthenticated()` 恒 `false` 不可用作路由守卫，401 不刷新不重放；README 的路由守卫示例标注为仅 JWT 模式并补两种仅 API-KEY 的写法，API.md 新增对应小节与 `isAuthenticated()` / `restore()` / 存储注记，AGENTS.md 补该不变量。
- 新增装配期开发警告：`jwt: false` 且未传 `apiKey` 时客户端不会注入任何认证头（生产构建不输出，同文案只提示一次，不抛错、不改变注入判定）；README / API.md 补全「仅 JWT」「JWT + API KEY」「仅 API KEY」三种认证组合的说明与快速开始，并明确 `skipAuth` 不影响 API Key。

## 0.3.3

### Patch Changes

- 8a6824d: `@vueboot/event`：`once` 返回的卸载函数改为复用 `on` 的 O(1) 定向删除，`off(event, handler)` 改为直接遍历 `Set` 边删，去掉快照数组分配；公开 API、派发快照与错误上报语义不变。
- 1457728: 文档分层：每个包的 README 聚焦用户用法与 FAQ，实现级接口细节拆到同目录 API.md，README/API 顶部回链项目根 README；API.md 一并加入各包发布产物（`files`）。

## 0.3.2

### Patch Changes

- 新增 `refreshInterceptors` 选项：为 `refreshHttp` 刷新实例提供声明式请求 / 响应插槽
  （`request`、`response.beforeUnwrap`、`response.afterSettled`），并导出 `RefreshInterceptorsOptions`
  类型。刷新实例仍不挂 JWT / API Key，避免 401 递归；插槽随 `dispose()` 一并注销。

## 0.3.1

### Patch Changes

- 补齐 `Session` 的运行时导出：`@vueboot/http` 的入口现在把 `Session` 作为值导出，并补 `SessionOptions` / `SessionRefresh` 类型导出，与 `index.d.ts` 保持一致；`createHttp` 产出的 `session` 与 `new Session(options)` 是同一个类，构造参数类型为 `SessionOptions`。
- 收窄 `@vueboot/http` 的装配期 origin 警告：只有 `baseURL` 本身是绝对 / 协议相对地址却解析不出 origin（属配置缺陷）时才提示；相对 `baseURL`（如 `/api`）在没有 `location` 的 node / SSR / 测试环境属正常配置，不再告警。生产构建不输出，且不改变认证头注入行为。

## 0.3.0

### Patch Changes

- 19d2714: 为 origin 无法判定 / 跨域跳过注入导致认证头被静默丢弃的情形补充开发期警告：非生产构建各输出
  一次（同文案去重），提示显式设置 `baseURL` 或开启 `allowCrossOriginAuth`；生产构建不输出，
  不改变认证头注入行为。
- f54e70d: 关闭 esbuild / tsup 的 sourcemap 输出：四个包的 `dist` 不再附带 `*.js.map`，构建产物不包含任何源码映射或源码文本
  （此前仅去掉 `sourcesContent`，仍会发布行列映射文件）。包体积与发布内容随之收敛。
- f54e70d: 补齐 `main` 字段（指向 `./dist/index.js`）：让忽略 `exports` 的旧解析器（webpack 4、
  旧 Jest resolver）落到确定入口，而不是报 "Cannot find module"。

## 0.2.0

### Minor Changes

- 4522306: 安全与行为修复：
  
  - `NormalizedError.raw` 脱敏，避免 Authorization 随错误序列化泄露；`refresh-failed` 事件同样处理
  - 跨域绝对 URL 默认不注入 JWT / API Key，新增 `allowCrossOriginAuth`
  - 非幂等请求默认不自动重放，新增 `retryOnUnauthorized` / `retryUnauthorized`；流式 body 不重放
  - 新增 `sessionId` 会话守卫，跨 tab 重新登录后不再用新账号 token 重放旧请求；
    cookieMode 下 bootstrap / refresh 首次拿到 token、以及水合旧快照时都会补发
  - `dispose()` 中止并显式结算在途刷新，销毁后不再写回存储或水合
  - `options.headers` 写入实例 defaults，请求级同名头按 axios 规则优先覆盖
  - 刷新结果缺过期信息时，仅在旧 `expiresAt` 仍在未来时沿用；已过期时保持 `unknown`
  - 存储拒绝超过 60s 时钟偏移的未来 `_savedAt`；传入 `instance` 时 `adapter` 生效
  - 发布脚本增加 test / typecheck / build 校验
  
  ### 迁移提示
  
  - `POST` / `PUT` / `PATCH` / `DELETE` 遇到 401 默认不再自动重放：
    - HTTP 401 会刷新 token，但原请求返回 401；
    - 默认规则命中的业务码 401（HTTP 200 + `code: 401`）既不刷新也不重放。
    依赖自动重放的接入方需显式开启 `retryOnUnauthorized`（实例级）或
    `retryUnauthorized`（请求级），并自行确认接口幂等。
  - `options.headers` 现在是实例默认头，不再强制覆盖请求级同名头。需要强制头的接入方
    请在 `request.beforeAuth` 中显式 `config.headers.set(...)`。
  - 静态 `options.headers` 不经过 origin 过滤，会随跨域绝对 URL 发送；不要把长期凭据
    放在这里，需要按域控制请改用 `request.beforeAuth`。
  - `refresh-failed` / `RestoreResult.error` 中的 AxiosError 已脱敏为普通对象
    （不再保留 `stack` / `config` / `request`）；依赖 `instanceof AxiosError` 的订阅方需调整。
  - 绝对 URL 指向与 `baseURL` 不同源时不再携带认证头；确需跨域携带请传
    `allowCrossOriginAuth: true`。
  - `instance` 未设置 `baseURL` 且 SSR 无 `location` 时，绝对 URL 会按跨域处理；请显式设置
    `baseURL`，否则认证头不会注入。
