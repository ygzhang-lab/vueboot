<p align="center">
  <img src="https://raw.githubusercontent.com/ygzhang-lab/vueboot/main/assets/logo.svg" width="88" height="88" alt="VueBoot" />
</p>

# VueBoot Vant Skeleton

<p align="center">
  <a href="https://ygzhang-lab.github.io/vueboot/"><img src="https://img.shields.io/badge/demo-online-42b883" alt="Online Demo" /></a>
  <a href="https://github.com/ygzhang-lab/vueboot/actions/workflows/ci.yml"><img src="https://github.com/ygzhang-lab/vueboot/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/ygzhang-lab/vueboot/blob/main/LICENSE"><img src="https://img.shields.io/github/license/ygzhang-lab/vueboot" alt="License" /></a>
  <img src="https://img.shields.io/badge/Vue-3-42b883" alt="Vue 3" />
  <img src="https://img.shields.io/badge/Vite-7-646cff" alt="Vite 7" />
  <img src="https://img.shields.io/badge/Vant-4-ee0a24" alt="Vant 4" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178c6" alt="TypeScript" />
  <img src="https://img.shields.io/badge/node-%3E%3D20.19-339933" alt="Node >=20.19" />
</p>

← [VueBoot](../../README.md)

VueBoot 1.0.x 的移动端骨架示例：Vite 7 + Vue 3（Composition API）+ Vue Router + Pinia + Vant 4。
五个 `@vueboot/*` 包均从 npm 安装（`^1.0.0`），不使用 monorepo 内的 workspace 软链。

在线 Demo：<https://ygzhang-lab.github.io/vueboot/>（演示账号 `demo` / `vueboot`）。
底部「文档」入口内置包介绍页（`#/docs`）与五个子包介绍页（`#/docs/:id`，如 `#/docs/http`），
内容与各包 README 保持同步，并链接到 GitHub 完整文档与 npm 页面。

## 快速开始

```bash
cd example/vueboot-vant-skeleton
pnpm install
pnpm dev
```

- 开发地址：<http://localhost:5174>（hash 路由，如 `http://localhost:5174/#/docs`）
- 演示账号：`demo` / `vueboot`
- 其他命令：`pnpm test`、`pnpm build`、`pnpm preview`、`pnpm typecheck`

> 本目录是独立项目，依赖与锁文件都在目录内。根目录的 `pnpm-workspace.yaml` 只包含
> `packages/*`，因此这里的 `@vueboot/*` 会解析到 npm 上的 1.0.x 版本（当前 `^1.0.0`）。

## 这个示例演示了什么

| 能力 | 所在位置 | 说明 |
| --- | --- | --- |
| HTTP / 会话 | `src/api/http.ts` | `createHttp` 一次装配 `http`、`refreshHttp`、`session`；响应信封自动解包 |
| JWT 刷新 | `src/api/http.ts` | 视图传入 `refresh` 回调，插件负责 401 / 临期刷新、并发去重与重放 |
| 启动恢复 | `src/main.ts` | 挂载前 `session.restore()`，路由守卫读取已水合状态 |
| 事件总线 | `src/events.ts`、`src/App.vue` | 类型化 `AppEvents`，`useEvent` / `useEventOnce` 自动清理，事件汇总到启动台 |
| 主题 / 方向 / UA | `src/views/HomeView.vue`、`src/views/ProfileView.vue` | `setupEnvironment` 同步 Vant 暗色 class；`useUserAgent` 展示设备能力 |
| 实体映射 | `src/api/schemas.ts` | `Mapper.define` 用候选键兼容 snake_case / camelCase 的 mock 数据 |
| 链式必填与转换 | `src/api/http-helpers.ts`、`src/views/LabView.vue` | `MapperQuery(...).required()` 缺字段直接抛 `MapperError`；`{ map }` 归一化有效期 |
| 跨域认证放行 | `src/api/lab.ts`、`src/views/LabView.vue` | 请求级 `allowCrossOriginAuth` 放行跨域绝对 URL 的 `Authorization` 注入 |
| 通用工具 | `src/views/ProfileView.vue`、`src/views/LabView.vue` | `@vueboot/helper`：手机号脱敏、断言错误、颜色解析 / OKLCH / 对比度 / 色差 |
| Mock 路由 | `mocks/` | `vite-plugin-mock` 在开发环境拦截 `/api/*` |
| 实验台 `/lab` | `src/views/LabView.vue` | 十二个区块集中演示五个包的高频接口，不改变既有页面主流程 |
| HTTP 日志与拦截器 | `src/api/logger.ts`、`src/api/http.ts` | `HttpLogger` 按 scope 记日志；`beforeAuth` / `afterAuth` / `afterSettled` 分别注入 trace、统计认证头与成功失败数 |
| 会话事件与只读视图 | `src/stores/auth.ts`、`src/main.ts` | 订阅 7 种会话事件成账本（restore 前注册）；`getViewState()` / `subscribeView()` 作为 Pinia 唯一镜像源；`refresh('proactive')` / `probe()` / `updateTokens()` 手动驱动 |
| 权威失效清理 | `src/stores/auth.ts`、`src/main.ts` | `invalid.recoverable !== true` 时不自动登出的策略由业务落地：清理本地会话并跳转登录页，携带回跳地址 |
| 瞬态失败分级（0.7.0） | `src/api/http.ts`、`src/stores/auth.ts`、`src/views/LabView.vue` | `isRecoverableError` 覆盖判定；`invalid.recoverable` 驱动 `degraded` 登录态，避免网络抖动踢人 |
| 冷却按原因隔离（0.7.0） | `src/views/LabView.vue` | `bootstrap` 失败不写 `unauthorized` 冷却，实验中可立即重试并观察 `isCoolingDown` |
| 跨 Tab 刷新单飞（0.7.0） | `src/api/http.ts` | 有持久化时自动启用 Web Locks；锁内重读并采纳其他 Tab 的新快照，无 `navigator.locks` 自动回退 |
| 适配层单测 | `src/api/__tests__/http-helpers.test.ts` | 覆盖刷新响应映射、瞬态判定与错误摘要；Node 环境，不加载 Vite / mock |
| Mapper 错误聚合 | `src/api/schemas.ts`、`src/api/lab.ts` | `required()` 缺字段时抛 `MapperError`，`error.api` 与 `error.issues` 一次收齐 |
| 事件调试与错误隔离 | `src/events.ts`、`src/views/LabView.vue` | `eventBus` 门面 + `useEventManager`；监听器抛错只写日志，不影响后续监听器 |

## 实验台 /lab

底部导航的「实验台」（`/lab`，无登录校验）把五个包的高频接口按 12 个区块排开：

1. **HTTP 流水与统计**：`httpStats`（`requests` / `failures` / `authHeaders` / `lastError`）与 `httpLogs` 面板，
   展示拦截器与 `logger.child(scope)` 写入的记录，可一键清空。`requests` / `failures` 按 config 去重，
   重放一次逻辑请求只计一次最终结果。
2. **信封与 skipUnwrap**：`fetchHealth` 解包后仍有 `response.envelope`（`code` / `message`）；
   `fetchHealthRaw` 用 `skipUnwrap` 拿原始响应体，此时 `response.envelope` 为 `undefined`；
   `fetchPublicHealth` 走 `refreshHttp` 直连公开接口。
3. **认证请求与被动刷新**：`GET /secure/secret` 需要有效 accessToken；「模拟 token 失效」把 accessToken
   改成 `invalid-token`，再请求时返回的业务 401 会被 jwt 拦截器消费并触发 `refresh` 回调，
   原请求随后重放成功；被消费的 401 本身不会进入日志。只有刷新本身失败时才会派发
   `invalid` / `refresh-failed`（0.7.0 起 payload 带 `recoverable`）。
   注意 1.0 的实现边界：重放会重跑拦截器链，`logger` 日志可能出现两轮请求 / 响应记录，属预期行为。
4. **业务 500 归一化错误**：`GET /lab/error` 返回 HTTP 200 + `code: 500`，视图展示 `NormalizedError` 的
   `kind` / `status` / `code` / `message`，文案可用 `toErrorText` 直接取。
5. **Mapper 错误聚合**：解析缺 `id` 的列表项，`MapperError.issues` 逐条列出失败字段。
6. **MapperQuery required / map**：对缺 token 的 health 响应调用 `required().string()`，终结时抛
   `MapperError`（`api` 为 `<query>`，恰好一条 issue）；刷新链路同时用 `{ map }` 把负有效期归一为 0。
7. **会话面板与三个动作**：`tokenStatus`、`sessionVersion`、`sessionId`、`refreshTokenStatus`、
   `refreshExpiresAt`、`isRefreshTokenExpired`、`degraded` 以及会话事件账本；动作为
   `refreshSession` / `probeSession` / `simulateInvalidToken`。
8. **瞬态失败分级（0.7.0）**：「模拟刷新网络失败」把 accessToken 置为过期，再让刷新回调抛出
   network 错误，观察 `invalid.recoverable`、`error.kind`、`isCoolingDown('bootstrap' /
   'unauthorized')`；随后「立即 unauthorized 重试」验证 bootstrap 失败没有阻塞 401 刷新。
   面板同时展示当前环境是否支持 Web Locks。
9. **事件调试**：`eventBus.emit` 触发 `lab:demo`，配合 `on` / `once` / `off` / `clear` / `listenerCount` /
   `hasListeners` 观察注册与清理；`lab:demo:boom` 故意让首个监听器抛错，验证错误隔离。
10. **环境与设备**：`useEnvironment` 的方向字段与视口、`useUserAgent` 的品牌 / 内核 / 浏览器 / 触摸能力，
    以及子路径导入的 `isVersionKnown` / `isVersionAtLeast`；`refreshUserAgent()` 可重新解析。
11. **跨域认证放行**：对同一跨域绝对 URL 发两次请求，由请求级 `adapter` 捕获实际请求头；
    默认不注入 `Authorization`，传 `allowCrossOriginAuth: true` 后注入，`X-Trace-Id` 两次都在。
    默认分支会触发一次 `@vueboot/http` 的开发期警告（同文案只提示一次），属预期行为。
12. **Helper 工具与颜色**：输入 HEX / `rgb()` 颜色，实时查看 `colorToHex` / `colorToRgb` / `rgbToOklch`、
    亮度调整、反色、WCAG 对比度和 CIEDE2000 色差；「运行断言演示」展示 `assertRecord`
    的 `TypeError` / `RangeError`。

推荐操作顺序：先登录 → 打开 `/lab` → 点「模拟 token 失效」→ 再请求 secret，
在「HTTP 流水与统计」里观察 `http.refresh` 刷新记录与重放成功；被消费的 401 不会出现在流水里，
`failures` 保持 0，终态错误（如业务 500）才会让 `failures` 与 `lastError` 增加。
会话面板会多出 `refresh` 事件；接着点「模拟刷新网络失败」，可看到带 `recoverable` 的
`invalid` / `refresh-failed`，以及冷却与手动重试的结果。

## 适配层测试

```bash
pnpm test
```

- 只测与 Vue / axios 解耦的纯函数（`src/api/http-helpers.ts`），Node 环境，不加载 Vite 插件与 mock。
- 覆盖刷新响应映射（snake_case / camelCase、负数有效期、缺失 accessToken）、
  `recoverable` 瞬态判定矩阵（network / timeout / 5xx / 4xx / business）与错误摘要。
- 刷新、重放、跨 Tab 等交互行为通过 `/lab` 手工验证，不引入浏览器测试环境。

## 接口覆盖表

### @vueboot/http

| 接口 / 能力 | 所在文件 |
| --- | --- |
| `createHttp` 一次拿到 `http` / `refreshHttp` / `session` | `src/api/http.ts` |
| 静态 `headers`（`Accept`、`X-Client`） | `src/api/http.ts` |
| `logger` + `logger.child(scope)`（`http` / `refresh` 两套 scope） | `src/api/logger.ts`、`src/api/http.ts` |
| `interceptors.request.beforeAuth` 写入 `X-Trace-Id` | `src/api/http.ts` |
| `interceptors.request.afterAuth` 统计携带 `Authorization` 的请求 | `src/api/http.ts` |
| `interceptors.response.afterSettled`（成功 / 失败计数、`lastError`） | `src/api/http.ts` |
| `refresh` 回调（使用 `refreshHttp` 无认证实例直发） | `src/api/http.ts` |
| 登录请求 `skipAuth: true`（不携带旧 token、不触发刷新） | `src/api/auth.ts` |
| `isRecoverableError`（0.7.0）：network / timeout / 5xx 判为可自愈 | `src/api/http.ts`、`src/api/http-helpers.ts` |
| `session.getViewState()` / `session.subscribeView()`：Pinia 响应式镜像（不含 token，覆盖时间边界） | `src/stores/auth.ts` |
| `dispose()`：HMR 卸载时注销拦截器、定时器与订阅 | `src/main.ts` |
| `invalid` / `refresh-failed` 的 `recoverable` 与脱敏 `error`（0.7.0） | `src/stores/auth.ts`、`src/views/LabView.vue` |
| `degraded` 登录态：可自愈失败不清 token / 用户，路由守卫放行 | `src/stores/auth.ts`、`src/router/index.ts` |
| `isCoolingDown()` 按原因隔离（0.7.0） | `src/views/LabView.vue` |
| 跨 Tab 刷新锁：Web Locks 自动启用 / 无锁回退（0.7.0） | `src/api/http.ts`（createHttp 默认行为） |
| `MapperQuery` 解析刷新响应（`keys` / `string` / `integer` / `emptyAsInvalid`） | `src/api/http-helpers.ts` |
| `refreshHttp` 直连公开接口（不注入 JWT） | `src/api/lab.ts` |
| `skipUnwrap` 取原始响应体 | `src/api/lab.ts` |
| `session.restore()` | `src/main.ts` |
| `session.login()` / `session.logout()` | `src/stores/auth.ts` |
| `session.refresh('proactive')` / `session.probe()` | `src/stores/auth.ts` |
| `session.updateTokens()` | `src/stores/auth.ts` |
| `session.on()` 7 种会话事件（`hydrate` / `login` / `refresh` / `expire` / `invalid` / `clear` / `refresh-failed`） | `src/stores/auth.ts` |
| `session.getStatus()` / `getSnapshot()` / `getVersion()` / `getSessionId()` | `src/stores/auth.ts` |
| `session.getRefreshTokenStatus()` / `isRefreshTokenExpired()` | `src/stores/auth.ts` |
| `session.isAuthenticated()`（路由守卫与 store 初值） | `src/router/index.ts`、`src/stores/auth.ts` |
| `toErrorText()` | `src/stores/auth.ts`、`src/events.ts`、`src/views/LabView.vue` |
| `NormalizedError`（`kind` / `status` / `code` / `message`） | `src/api/http.ts`、`src/views/LabView.vue` |
| `ResponseEnvelopeMeta`（解包后的 `response.envelope`） | `src/api/lab.ts` |
| 请求级 `allowCrossOriginAuth`（0.4.2+） | `src/api/lab.ts`、`src/views/LabView.vue` |

### @vueboot/event

| 接口 / 能力 | 所在文件 |
| --- | --- |
| `createEventManager({ logger, onError })` | `src/events.ts` |
| `EventPlugin`（安装时只传 `{ manager }`） | `src/main.ts` |
| `useEvent` / `useEventOnce`（随组件卸载自动清理） | `src/App.vue` |
| `useEventManager()` 取当前 manager | `src/views/LabView.vue` |
| `eventBus.emit` / `once` / `off` / `clear` / `listenerCount` / `hasListeners` | `src/views/LabView.vue` |
| 错误隔离（一个监听器抛错不中断后续监听器） | `src/views/LabView.vue`（`lab:demo:boom`） |

> `EventPlugin` 的选项只有 `manager` / `isolate` / `logger`，没有 `onError`；
> 日志出口与 `onError` 都属于 `createEventManager` 的选项，因此示例在 `src/events.ts` 里配置。

### @vueboot/composables

| 接口 / 能力 | 所在文件 |
| --- | --- |
| `setupEnvironment`（`storageKey`、Vant 亮 / 暗 class） | `src/main.ts` |
| `useEnvironment` 的 `colorMode` / `colorTheme` / `setThemeMode` | `src/views/HomeView.vue` |
| `useEnvironment` 的 `width` / `height` / `isPortrait` | `src/views/HomeView.vue`、`src/views/ProfileView.vue` |
| `useEnvironment` 的 `resolvedOrientation` / `orientationSource` / `orientation` / `orientationSupported` / `angle` | `src/views/LabView.vue` |
| `useUserAgent` 的 `isMobile` / `isTablet` / `isDesktop` | `src/views/HomeView.vue`、`src/views/ProfileView.vue` |
| `useUserAgent` 的 `osName` / `osVersion` | `src/views/ProfileView.vue` |
| `useUserAgent` 的 `isWeChat` / `deviceBrand` / `kernelName` / `browserName` / `browserVersion` / `isTouch` | `src/views/HomeView.vue`、`src/views/LabView.vue` |
| `useUserAgent().refreshUserAgent()` | `src/views/LabView.vue` |
| 子路径 `@vueboot/composables/user-agent` 的 `isVersionKnown` / `isVersionAtLeast` | `src/views/LabView.vue` |

### @vueboot/mapper

| 接口 / 能力 | 所在文件 |
| --- | --- |
| `Mapper.define` | `src/api/schemas.ts` |
| `keys()` / `required()` / `optional()` 候选键与必填 | `src/api/schemas.ts` |
| `Mapper.oneOf`（`level` 白名单） | `src/api/schemas.ts` |
| `.map()` 派生 `levelLabel` | `src/api/schemas.ts` |
| `Mapper.raw`（`attachments` 原样透传） | `src/api/schemas.ts` |
| `Mapper.integer(..., { coerce: true })`（`views` / `uptimeMs` 接受字符串数字） | `src/api/schemas.ts` |
| `MapperQuery` 取值（刷新响应、列表容器） | `src/api/http-helpers.ts`、`src/api/lab.ts` |
| `MapperQuery.required()`（0.4.1+） | `src/api/http-helpers.ts`、`src/api/lab.ts`、`src/views/LabView.vue` |
| 终结器 `{ map }` 选项（0.4.1+） | `src/api/http-helpers.ts` |
| `MapperError`：`isMapperError` 收窄后读 `error.api` 与 `error.issues` | `src/api/lab.ts`、`src/views/LabView.vue` |

### @vueboot/helper

| 接口 / 能力 | 所在文件 |
| --- | --- |
| `maskSensitive`（手机号保留前 3 后 4） | `src/views/ProfileView.vue` |
| `isValidColor` / `colorToHex` / `colorToRgb` | `src/views/LabView.vue` |
| `rgbToOklch` / `adjustLightness` / `invertColor` | `src/views/LabView.vue` |
| `getContrastRatio`（WCAG）/ `getDeltaE`（CIEDE2000） | `src/views/LabView.vue` |
| `assertRecord` 的 `TypeError` / `RangeError` 与 `{ from, allowEmpty }` 选项（0.6.0） | `src/views/LabView.vue` |
| `isHex` / `parseInteger`（0.6.0） | `src/views/LabView.vue` |

## 目录结构

```text
vueboot-vant-skeleton/
├─ mocks/                 # 开发环境 mock 路由（登录 / 资料 / 通知 / 实验台）
│  └─ lab.ts              # /meta/health、/secure/secret、/notice-broken、/lab/error
├─ src/
│  ├─ api/                # createHttp 装配 + 接口函数 + Mapper schema
│  │  ├─ http.ts          # createHttp：headers、logger、拦截器、refresh 回调、统计
│  │  ├─ http-helpers.ts  # 纯函数：刷新响应映射、recoverable 判定、错误摘要
│  │  ├─ __tests__/       # Node 环境单测（纯函数，无 Vue / axios 依赖）
│  │  ├─ logger.ts        # httpLogger（含 child）/ eventLogger，写入日志面板
│  │  ├─ lab.ts           # envelope / skipUnwrap / required / 跨域认证 / MapperError 演示
│  │  ├─ auth.ts          # 登录、资料、登出
│  │  ├─ notices.ts       # 通知列表
│  │  └─ schemas.ts       # Mapper 定义（候选键、oneOf、map、raw、coerce）
│  ├─ router/             # 路由与登录守卫（degraded 期间放行受保护页）
│  ├─ stores/             # Pinia：auth（SessionView 镜像 + 用户资料 + degraded）、activity 事件账本
│  ├─ views/              # 启动台 / 登录 / 通知 / 实验台 / 我的
│  │  └─ LabView.vue      # 实验台：12 个演示区块
│  ├─ App.vue             # 底部导航 + App 级事件监听
│  ├─ events.ts           # 类型化 EventManager（logger + onError）
│  └─ main.ts             # 主题初始化、restore 前绑定视图与事件、插件安装、权威失效跳转与 HMR 清理
├─ vite.config.ts         # Vue、Vant 按需导入、Mock 插件
├─ vitest.config.ts       # 适配层单测（node 环境）
└─ src/components.d.ts    # unplugin-vue-components 生成的组件类型
```

## Mock 说明

- Mock 默认仅在 `pnpm dev` 时由 Vite 中间件生效；`pnpm build` 的产物请求真实 `/api`，不包含 mock。
- 线上 demo（GitHub Pages）构建时设置 `VITE_ENABLE_MOCK=1`，`src/main.ts` 动态加载 `src/mock-prod.ts`，
  通过 `createProdMockServer` 在浏览器端拦截 XHR；同时用 `VITE_BASE_PATH=/vueboot/` 指定子路径。
- 实验台的「模拟刷新网络失败」不经过 mock：它由 `src/api/http.ts` 的 `setLabTransientFailure`
  在刷新回调发出请求前注入 network 错误，用于演示 0.7.0 的 `recoverable` 分级。
- 路由分别位于 `mocks/auth.ts`、`mocks/user.ts`、`mocks/notices.ts`、`mocks/lab.ts`，修改后自动重载。
- 全部接口返回 `{ code, message, data }` 信封；业务失败统一用 HTTP 200 + 非 0 `code` 表达
  （`vite-plugin-mock` 的 `statusCode` 是方法级静态值，无法按请求变化）。

| 方法 | 路径 | 用途 / 触发条件 |
| --- | --- | --- |
| POST | `/api/auth/login` | 校验 `demo` / `vueboot`，返回 access / refresh token 与用户；账号错误返回 `code: 401` |
| POST | `/api/auth/refresh` | 需要 `refresh_token`，返回新 token 对；缺失时 `code: 401`，被动 / 主动刷新都走这里 |
| POST | `/api/auth/logout` | 恒返回 `code: 0`；退出接口失败不阻塞本地清理 |
| GET | `/api/user/profile` | snake_case 用户资料，交给 Mapper 候选键统一成前端形状 |
| GET | `/api/notices` | 列表包在 `data.list`；字段混用 snake_case / camelCase，含 `attachments` 与字符串 `views` |
| GET | `/api/meta/health` | 回显请求头 `X-Trace-Id`；`uptime_ms` 为字符串 `"1234"`，演示 `Mapper.integer(..., { coerce: true })` |
| GET | `/api/secure/secret` | 仅 `Authorization` 以 `Bearer mock-access-` 开头才返回 secret，否则返回业务 401（HTTP 200） |
| GET | `/api/notice-broken` | 列表项缺 `id`，触发 `MapperError` 的 `issues` 聚合 |
| GET | `/api/lab/error` | 返回业务码 500，演示 `NormalizedError` 的归一化结果 |

## 接入真实后端

1. 修改 `src/api/http.ts` 的 `baseURL`，或通过 Vite `server.proxy` 转发 `/api`。
2. 按后端信封调整 `unwrap` 的 `isSuccess` / `fields`。
3. 生产环境默认不启用 mock；如需联调真实接口，直接 `pnpm build && pnpm preview` 并配置代理。
   仅在显式设置 `VITE_ENABLE_MOCK=1` 的 demo 构建中才启用浏览器端 mock。
4. 登录响应字段若与 `src/api/schemas.ts` 不一致，补 `.keys()` 候选键即可，不需要改动视图。
5. 若真实接口不带 `refresh_token`，`session.restore()` 仍按匿名启动，刷新失败只写日志不影响首屏。

## 版本对齐

示例锁定五个 `@vueboot/*` 包为 `^1.0.0`。五个包通过 Changesets `fixed` 共用版本号：任一条 changeset 会把
`@vueboot/http`、`@vueboot/event`、`@vueboot/composables`、`@vueboot/mapper`、`@vueboot/helper`
一起升到同一版本。

本示例接入全部五个包；本目录自己的 `pnpm-lock.yaml` 已解析到 `1.0.0`（不是 workspace 软链），
与 npm 上已发布的 `1.0.0` 一致。升级时把示例 `package.json` 里这五个包的版本统一改成同一版本，
同步 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude`，再重新安装。

相对 0.4.0，本示例额外覆盖：`MapperQuery.required()` / `{ map }`（0.4.1）、请求级
`allowCrossOriginAuth`（0.4.2）、`@vueboot/helper` 颜色函数（0.5.0）、断言选项 `{ from, message, allowEmpty }`
与 `isHex` / `parseInteger`（0.6.0）。0.7.0 新增：`invalid` / `refresh-failed` 的 `recoverable` 分级、
`isRecoverableError` 覆盖、`bootstrap` 冷却隔离、跨 Tab Web Locks 单飞，以及适配层纯函数单测；
这些能力均为向后兼容扩展，唯一行为变化是 `isCoolingDown('bootstrap')` 恒为 `false`。

1.0.0 为五个包首个稳定版本并冻结 `1.x` 公开接口：本示例使用的公开 API 无破坏性变更；
`1.0.0` 的破坏性调整（运行时错误与开发期告警文案统一英文、`MapperError.issues[].kind` 改为
`"field missing"` / `"type mismatch"`、`@vueboot/helper` 断言收紧与 `randomInt` / `randomFloat`
改名为 `randomIntegerWith` / `randomFloatWith`）本示例均未依赖旧行为，可平滑升级。
