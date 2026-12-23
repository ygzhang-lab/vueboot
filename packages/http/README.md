<p align="center">
  <img src="https://raw.githubusercontent.com/ygzhang-lab/vueboot/main/assets/logo.svg" width="88" height="88" alt="VueBoot" />
</p>

# @vueboot/http — 状态化 HTTP 客户端

<p align="center">
  <a href="https://www.npmjs.com/package/@vueboot/http"><img src="https://img.shields.io/npm/v/@vueboot/http" alt="npm" /></a>
  <a href="https://github.com/ygzhang-lab/vueboot/actions/workflows/ci.yml"><img src="https://github.com/ygzhang-lab/vueboot/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/ygzhang-lab/vueboot/blob/main/LICENSE"><img src="https://img.shields.io/github/license/ygzhang-lab/vueboot" alt="License" /></a>
  <img src="https://img.shields.io/badge/module-ESM%20only-f9a03c" alt="ESM only" />
  <img src="https://img.shields.io/badge/node-%3E%3D18-339933" alt="Node 18+" />
  <img src="https://img.shields.io/badge/tree--shaking-yes-42b883" alt="Tree-shaking" />
  <img src="https://img.shields.io/badge/peer-axios%20%5E1.7-5a67d8" alt="peer axios ^1.7" />
</p>

← [VueBoot](../../README.md) · [HTTP 接口参考（API）](./docs/API.md) · [设计说明](./docs/design.md)

**Tree-shaking**：支持（ESM only + `sideEffects: false`，模块求值无副作用，按名导入即可移除未使用的导出）。

基于 Axios 的状态化 HTTP 客户端，负责会话事件、状态、持久化与刷新管理；业务层只需负责接口配置、刷新请求与 token 字段适配。依赖 `axios` 1.x，不依赖 Vue。

HTTP 包支持 JWT / JWT + API-KEY / API-KEY 三种认证方式。

## 1 介绍

### 1.1 简介

`@vueboot/http` 把前端接入后端时最易出错的登录态逻辑收口到一个可装配的客户端里：

- 一个入口 `createHttp(options)` 同时创建认证实例 `http`、无认证刷新实例 `refreshHttp`、会话核心 `session` 与清理函数 `dispose`；
- `Session` 是 token 的唯一数据源，管理登录 / 刷新 / 过期 / 登出状态与事件；
- 支持持久化（`localStorage` / `sessionStorage` / 自定义适配器）、跨标签页同步与 Web Locks 刷新互斥；
- 统一处理后端响应信封解包、错误归一化与请求日志，并默认做安全隔离与脱敏。

### 1.2 特性

- **三种认证组合**：仅 JWT（默认）、JWT + API-KEY、仅 API-KEY（`jwt: false` + `apiKey`）。
- **自动刷新编排**：临近过期主动刷新（`proactive`）、401 被动刷新（`unauthorized`）、启动静默恢复（`bootstrap`）；并发共享 inflight（单飞），失败副作用只执行一次。
- **重放安全**：默认只重放幂等请求（`GET` / `HEAD` / `OPTIONS`）；非幂等需显式开启；流式 body、已 abort、跨账号、空 token 均放弃重放。
- **跨 Tab 状态管理**：`storage` 事件同步登录 / 刷新 / 登出；同源多 tab 通过 Web Locks 串行刷新，锁内采纳其他 tab 的新快照；无 `navigator.locks` 自动降级。
- **持久化策略**：`same`（整份快照）/ `omit`（refreshToken 交给 httpOnly cookie）/ `separate`（refreshToken 独立 key）；支持 `maxAgeMs`、自定义 `serializer` 与 `_savedAt` 校验。
- **统一响应信封解包**：默认 `{ code, message, data }`，可通过 `fields` / `isSuccess` / `adapter` 适配；`blob` / `arraybuffer` / 流等二进制响应自动跳过。
- **统一错误形状 `NormalizedError`**：`network` / `timeout` / `http` / `business` / `canceled` / `unknown`；`raw` 已脱敏、`config` 不可枚举，事件 payload 的 `error` 已脱敏（`snapshot` / `previous` 仍含完整 token，见安全边界）。
- **声明式拦截器插槽**：`beforeAuth` / `afterAuth` / `beforeUnwrap` / `afterSettled` 与刷新实例插槽，插件按固定顺序注册，业务无需关心 LIFO / FIFO。
- **失败分级 `recoverable`**：区分瞬态网络失败与服务端权威失效，刷新失败不自动登出，跳转由业务决定；支持 `isRecoverableError` 自定义。
- **只读会话视图（`0.9.0`）**：`getViewState()` / `subscribeView()` 提供不含凭据、按 7 字段去重、覆盖时间边界的状态视图。
- **安全默认值**：跨域绝对 URL 不注入认证头；错误与日志脱敏；持久化快照按不可信输入处理；公开入口装配期 / 调用期校验入参。
- **ESM only、可 Tree-shaking、不依赖 Vue、SSR 安全**；所有浏览器 API 访问前均有守卫。

### 1.3 应用场景

- **Vue 3 后台管理系统 / SPA**：需要登录态、自动续期、401 无感重放与路由守卫。
- **同源多标签页应用**：多个 tab 共享登录态，退出登录同步生效，过期时只刷新一次。
- **统一后端信封与错误提示**：中后台项目希望把 `{ code, message, data }` 解包、业务码判定与错误文案统一收口。
- **移动端 H5 / Vant 项目**：网络抖动频繁，需要区分可自愈失败与权威失效，避免把用户踢下线。
- **仅 API Key 的开放客户端**：不需要用户会话，只注入 API Key（`jwt: false`）。
- **SSR / Nuxt 类应用**：需要显式恢复会话、无 DOM 环境安全降级与可控的资源清理。

### 1.4 详细设计、约束与依赖

更详细的子包介绍（设计取舍、关键约束、依赖边界、适用于 / 不适用于哪些场景）见 [docs/design.md](./docs/design.md)。

| 子文档 | 内容 |
| --- | --- |
| [设计说明](./docs/design.md) | 核心设计、约束、依赖、适用于 / 不适用场景 |
| [自定义 HTTP 客户端](./docs/client.md) | 认证组合、自定义实例、刷新实例、拦截器插槽、响应信封、错误归一化、日志 |
| [Session 状态恢复与管理](./docs/session.md) | 状态模型、`restore()`、刷新编排、冷却、过期调度、只读视图、生命周期 |
| [事件订阅管理](./docs/events.md) | 8 个会话事件、派发顺序、`recoverable`、订阅清理与 Vue 集成 |
| [跨 Tab 状态管理](./docs/cross-tab.md) | 存储策略、跨 tab 同步、`sessionId`、Web Locks 刷新单飞、降级 |

## 2 安装

```bash
pnpm add @vueboot/http axios
```

- `axios` 是 peer 依赖（`^1.7.0`），需随项目一起安装；
- 本包 ESM only，不引入 Node 内置模块，与其他 `@vueboot/*` 包互不依赖；
- 项目需要支持 `AbortController` / `Promise.finally`（现代浏览器 / Node 18+）。

## 3 使用（Vue 3 项目）

下面按一个 Vue 3 项目接入 HTTP 插件的真实工作流程展开：

```text
定义 HTTP 客户端（createHttp）
  → 启动时恢复 Session（restore）
  → 登录 / 登出 / 路由守卫适配
  → 业务层请求封装、状态镜像与错误处理落地方案
```

每一部分都由浅入深给出可落地示例，并说明适配方式与事件 / 状态处理。

### 3.1 定义 HTTP 客户端

#### 3.1.1 最小可运行客户端

示例假设后端信封是 `{ code, message, data }`、token 字段是 snake_case；字段适配放在业务侧。

```ts
// src/api/http.ts
import { createHttp } from "@vueboot/http";

const client = createHttp({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? "/api",
  timeout: 15_000,
  // 默认：token 快照写入 localStorage；false = 纯内存；也可传 { key, strategy, ... }
  storage: { key: "app.auth", strategy: "same" },
  // refresh 回调拿到的 http 就是无认证的刷新实例，直接用它
  refresh: async ({ http: refreshHttp, refreshToken, signal }) => {
    const { data } = await refreshHttp.post(
      "/auth/refresh",
      { refresh_token: refreshToken },
      { signal },
    );
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresIn: data.expires_in, // 单位：秒
    };
  },
});

export const { http, refreshHttp, session, dispose } = client;
export default client;
```

- `http` 带认证：自动注入 `Authorization`，响应按信封解包为 `data`。
- `refreshHttp` 不带认证，适合刷新这类不应携带旧 token 的请求；登录等单次请求也可以用请求级 `skipAuth` 关闭注入（见 3.3）。
- 未传 `instance` 时 `baseURL` 必填，否则装配直接抛错。`dispose()` 是终态清理，SSR / 单测里记得调用。

#### 3.1.2 返回的四个成员

```ts
const { http, refreshHttp, session, dispose } = createHttp({ baseURL: "/api" });
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `http` | `AxiosInstance` | 带认证的主实例，已挂解包 / 归一化 / 日志 / 认证插件 |
| `refreshHttp` | `AxiosInstance` | 无认证实例，刷新回调与特殊请求可直接使用 |
| `session` | `Session` | 会话核心，token 的唯一数据源 |
| `dispose()` | `() => void` | 注销两个实例上由插件注册的全部拦截器，并调用 `session.dispose()` |

#### 3.1.3 持久化与 token 存放策略

```ts
storage: { key: "app.auth", strategy: "same" } // 默认：accessToken 和 refreshToken 一起存在主 key 的同一个快照里
storage: { key: "app.auth", strategy: "omit" } // 只把 accessToken 写入快照，refreshToken 交给 httpOnly cookie
storage: { key: "app.auth", strategy: "separate" } // refreshToken 单独存到 `${key}.rt`
storage: false // 纯内存，不持久化
```

| 策略 | 落盘内容 | 说明 |
| --- | --- | --- |
| `same`（默认） | token 快照整体写入主 key | 简单直接，refreshToken 明文持久化 |
| `omit` | 只落 accessToken，剔除 `refreshToken` / `refreshExpiresAt` | refreshToken 走 httpOnly cookie；自动推导 `cookieMode` 与 `withCredentials`；匿名时可用 `probe()` 尝试刷新 |
| `separate` | 快照去掉 refreshToken 写主 key，refreshToken 单独写 `refreshKey` | 主 key 失效时仍可用遗留 refreshToken 恢复 |

- `cookieMode` 会自动开启 `withCredentials`，本包不做 CSRF 防护，`SameSite` / 双提交 token / `Origin` 校验由后端或网关约定。
- 存储不可用（SSR、隐私模式）、配额满、序列化失败均静默降级，不影响内存态；完整存储契约与跨 tab 同步见 [docs/cross-tab.md](./docs/cross-tab.md)。

#### 3.1.4 认证方式

由两个开关决定：`jwt`（默认开启）与 `apiKey`（默认不启用）。三种组合注入的头与刷新行为不同：

| 组合 | 装配方式 | 注入的头 | 401 刷新 / 重放 |
| --- | --- | --- | --- |
| 仅 JWT（默认） | 不传 `apiKey` | `Authorization: Bearer <accessToken>` | 有（需传 `refresh`） |
| JWT + API-KEY | 传 `apiKey`，`transport` 只能用 `"header"` | 两个头同时注入 | 有（同上） |
| 仅 API-KEY | `jwt: false` + `apiKey` | `X-Api-Key: <key>`，或 `Authorization: [<scheme> ]<key>` | 无 |

```ts
// 1. 仅 JWT（默认）：登录后自动注入 Authorization，401 自动刷新并重放
export const { http } = createHttp({ baseURL: "/api", refresh });

// 2. JWT + API-KEY：网关要 key、业务接口要 JWT 时同时带上
export const { http } = createHttp({
  baseURL: "/api",
  refresh,
  apiKey: { getApiKey: () => import.meta.env.VITE_API_KEY },
});

// 3. 仅 API-KEY：显式关闭 JWT，没有 token、没有刷新
export const { http } = createHttp({
  baseURL: "/api",
  jwt: false,
  apiKey: { getApiKey: () => import.meta.env.VITE_API_KEY },
});

// 3'. 仅 API-KEY 且服务端要求放在 Authorization 头（只有 jwt: false 时才允许）
export const { http } = createHttp({
  baseURL: "/api",
  jwt: false,
  apiKey: {
    getApiKey: () => import.meta.env.VITE_API_KEY,
    transport: "authorization",
    authorizationScheme: "ApiKey",
  },
});
```

- 仅 API-KEY 没有刷新与重放：`jwt: false` 时不注册响应侧的刷新拦截器，401 直接作为 `kind: "http"` 抛给业务。
- `apiKey.transport: "authorization"` 与 JWT 同时启用会在装配期抛错——两个插件都写 `Authorization`。
- 跨域绝对 URL 默认不注入任何认证头，确需携带时可开实例级 `allowCrossOriginAuth`，或只给单个请求传 `allowCrossOriginAuth: true`（先确认目标可信）。
- `skipAuth` 只关闭 JWT，**不影响 API Key**；跳过 API Key 用 `skipApiKey`。
- `apiKey.getApiKey` 每次请求时读取，支持异步；返回空值 / 非字符串不注入；抛错时请求以 `kind: "unknown"` 失败。
- 写了 `jwt: false` 却忘了传 `apiKey` 时不会注入任何认证头，开发环境会打一条 `[@vueboot/http]` 警告提示。

**仅 API-KEY 时没有会话状态**：API Key 是**客户端身份**，不是用户会话，所以不存在「已登录 / 未登录」的状态迁移。

- `createHttp` 返回的 `session` 仍是完整实例。只要不手动调用 `session.login` / `setTokens`，它就保持 `anonymous`：`isAuthenticated()` 为 `false`、`getSessionId()` 为 `undefined`，8 个会话事件不会由请求链路派发，因此**不能**用作路由守卫或登录失效跳转的依据。
- 上述「保持 `anonymous`」的前提是本地没有遗留的持久化 token 快照：`restore()` 仍会正常水合 `storage`，若同源旧数据（或跨 tab 写入）里已有 token，`session` 会被水合出非空快照（`isAuthenticated()` 可能不再为 `false`）；但 `jwt: false` 未挂载 JWT 插件，`http` 的认证头仍只有 API Key。仅 API-KEY 项目建议配置 `storage: false` 或使用独立 `storage.key`，避免复用历史 token 快照。
- 没有 token 写入时，`localStorage` 里不会出现主 key（默认 `app.auth`）；写盘只发生在 `setTokens` / `clear`。若业务在 API-KEY 模式下仍手动调用这两个方法，会话状态会正常变化。
- `getStatus()` / `isAuthenticated()` 的完整五态与各方法的确切取值见 [API.md 的「仅 API-KEY 时的会话状态」](./docs/API.md)。

#### 3.1.5 响应解包与错误归一化

```ts
import { toErrorText, type NormalizedError } from "@vueboot/http";
import { http } from "./http";

try {
  // 已注入 Authorization；这里拿到的直接是解包后的 data
  const { data } = await http.get<User>("/user/me");
  currentUser.value = data;
} catch (error) {
  const { kind, status, message } = error as NormalizedError;
  if (kind === "business") toast(message); // HTTP 2xx，业务码失败
  else if (kind === "http" && status === 404) toast("用户不存在");
  else if (kind === "timeout") toast("请求超时，请稍后重试");
  else toast(toErrorText(error)); // 兜底文案
}
```

默认信封 `{ code, message, data }`，成功码 `0` / `"0"` / `200` / `"200"`。字段不同或需要函数适配时：

```ts
createHttp({
  baseURL: "/api",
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

> **TypeScript 泛型**：`http.get<T>` 的 `T` 是**解包后**的 `data` 类型，不是后端信封类型。例如后端返回 `{ code, message, data: User }` 时写 `http.get<User>("/user/me")`；只有 `skipUnwrap: true` 或未被识别为信封的响应才需要传原始响应体类型。

`catch` 变量类型是 `unknown`，业务侧建议写一个类型守卫，避免每处 `as NormalizedError`：

```ts
import type { NormalizedError } from "@vueboot/http";

export function isNormalizedError(error: unknown): error is NormalizedError {
  if (!error || typeof error !== "object") return false;
  const candidate = error as Partial<NormalizedError>;
  return (
    typeof candidate.kind === "string" &&
    typeof candidate.message === "string"
  );
}
```

`kind` 取值：`network` / `timeout` / `http` / `business` / `canceled` / `unknown`。

| `kind` | 触发条件 |
| --- | --- |
| `canceled` | `AbortSignal` 取消 |
| `timeout` | axios 超时 |
| `network` | 没有响应（断网 / DNS / CORS） |
| `http` | 收到非 2xx 响应 |
| `business` | HTTP 2xx 但业务码失败 |
| `unknown` | 非 axios 错误，或拦截器 / 插槽内部错误 |

可通过 `adapter` 注入测试 / 特殊传输（同时作用于主实例与内部刷新实例；传入 `instance` 时写入 `instance.defaults.adapter`）；二进制响应（`blob` / `arraybuffer` / `stream` / `Blob` / `ArrayBuffer` / TypedArray / `ReadableStream`）自动跳过解包；`skipUnwrap: true` 可强制跳过。解包细节、`afterSettled` 各场景字段与二进制错误体解析见 [docs/client.md](./docs/client.md)。

#### 3.1.6 拦截器插槽与刷新实例定制

不要直接往 axios 实例上注册拦截器，改用 `interceptors` 插槽；每个插槽可传单个函数、函数数组或 `{ onFulfilled, onRejected }`（数组元素同理）：

```ts
createHttp({
  interceptors: {
    request: {
      beforeAuth: (config) => config, // 认证头写入前
      afterAuth: (config) => config, // 认证头写入后、发送前；重放时 config._retry === true
    },
    response: {
      beforeUnwrap: (response) => response, // 原始 AxiosResponse
      afterSettled: (response) => response, // 解包后的 data / NormalizedError
    },
  },
});
```

主实例与刷新实例的固定执行顺序：

```text
静态 headers 作为实例 defaults 在拦截器前合并
主实例请求：logger → business.beforeAuth → api-key → jwt → business.afterAuth
主实例响应：business.beforeUnwrap → unwrap → jwt → error-normalizer → logger → business.afterSettled
刷新实例请求：logger → refreshInterceptors.request
刷新实例响应：refreshInterceptors.response.beforeUnwrap → unwrap → error-normalizer → logger → refreshInterceptors.response.afterSettled
```

- 刷新重放会再次经过业务拦截器：重放时 `config._retry === true`，非幂等副作用逻辑请据此跳过。
- `response.beforeUnwrap` 按 HTTP 尝试执行，会看到**将被刷新的那个 401** 与重放结果；`response.afterSettled` 只看到最终结果，且同一逻辑请求只回调一次（内层重放链结算后外层链跳过）；`logger` 请求日志按每次 HTTP 尝试输出、最终响应日志只输出一次。详见 [API.md](./docs/API.md) 与 [docs/client.md](./docs/client.md)。
- 自定义刷新实例的两种方式（`refreshInstance` / `refreshInterceptors`）、`beforeUnwrap` 与 `afterSettled` 看到同一对象的原因、日志字段与脱敏规则、装配期校验清单见 [docs/client.md](./docs/client.md)。

请求级开关（在 axios `config` 上传入）：

| 开关 | 作用 | 适用场景 |
| --- | --- | --- |
| `skipAuth` | 不注入 JWT，且失败不触发刷新 / 重放；不影响 API Key | 公开接口、登录、刷新令牌这类不带旧 token 的请求 |
| `skipRefresh` | 仍注入 JWT，但失败不触发刷新 / 重放 | 需要认证但失败不应改变会话的请求 |
| `skipApiKey` | 不注入 API Key | 面向第三方 / 公开端点的请求 |
| `skipUnwrap` | 跳过信封解包 | 响应里有 `code` 字段但不是信封 |
| `retryUnauthorized` | 允许该请求在 401 后重放，优先于实例级 `retryOnUnauthorized` | 显式可重放的非幂等写操作 |
| `allowCrossOriginAuth` | 该请求允许向跨域绝对 URL 注入认证头并允许其 401 刷新，优先于实例级，显式 `false` 可收紧 | 仅个别可信第三方接口需要带凭据 |

以上开关必须是严格 `boolean`；真值字符串（如 `"false"`）不会生效。

```ts
await http.get("/orders"); // 默认就带认证，无需额外参数
http.get("/public", { skipAuth: true }); // 不注入 JWT，也不触发刷新
http.get("/probe", { skipRefresh: true }); // 注入 JWT，但 401 不刷新
http.get("/third", { skipUnwrap: true }); // 响应里有 code 字段但不是信封
http.get("/machine", { skipApiKey: true }); // 不注入 API Key
```

#### 3.1.7 开发期警告与装配校验

非生产构建会在开发期提示配置缺陷（同文案只提示一次，不抛错、不改变注入行为）：

- JWT 启用（`jwt !== false`）时，`baseURL` 是绝对 / 协议相对地址却解析不出 origin，且未开启 `allowCrossOriginAuth`；
- `jwt: false` 且未传 `apiKey`（不会注入任何认证头）；
- 显式配置 `refreshLockName` 但 `storage: false`（跨 tab 锁不会生效）；
- 请求期跨域绝对 URL 未注入认证头、实例 `baseURL` 不是绝对地址且确有 accessToken（基准 origin 只能来自 `location`，典型是 SSR 或绝对 `baseURL` 缺失）。

合法但容易忽略的边界：`timeout: 0` / `refreshTimeoutMs: 0` / `maxAgeMs: 0` 均为合法值（分别表示不超时 / 关闭超时定时器 / 不校验写入时间）。其余非法配置在装配期抛带路径的 `TypeError`，完整清单见 [API.md](./docs/API.md) 与 [docs/client.md](./docs/client.md)。

### 3.2 Session 状态的恢复和管理

#### 3.2.1 状态模型

`TokenStatus` 五态（`session.getStatus()`；路由守卫用 `session.isAuthenticated()`，`valid` / `expiring` / `unknown` 返回 `true`）：

| 状态 | 一句话 | `isAuthenticated()` |
| --- | --- | --- |
| `anonymous` | 无任何 token | ❌ |
| `valid` | 有 accessToken 且未临近过期 | ✅ |
| `expiring` | 剩余时间 ≤ 阈值（默认 60s），仍视为已登录 | ✅ |
| `expired` | 有 accessToken 但已过期；或无 accessToken 但有 refreshToken | ❌ |
| `unknown` | 有 accessToken 但没有 `expiresAt`，交给 401 兜底 | ✅ |

refreshToken 自身状态 `getRefreshTokenStatus()` 返回 `missing` / `valid` / `expiring` / `expired` / `unknown`。时间单位约定：`expiresAt` / `expiresIn` / `refreshExpiresAt` / `refreshExpiresIn` 为**秒**，所有 `*Ms` 配置为**毫秒**。

#### 3.2.2 启动时恢复会话

> 本节示例**仅适用于 JWT 模式**：只有 JWT 才存在「已登录 / 未登录」的状态迁移。仅 API-KEY 项目的路由判断见 3.3.5 与本节末尾。

```ts
// src/main.ts
import { createApp } from "vue";
import App from "./App.vue";
import { router } from "./router";
import { session } from "./api/http";

async function bootstrap() {
  // 挂载与首次导航之前：水合持久化 + 静默刷新 + 安装跨 tab 同步
  // 返回 { status, tokenStatus, refresh, authenticated, error? }；
  // 内置存储下不会抛错；自定义 SessionStorage.subscribe 同步抛错会向上抛出，后续 restore 会重试订阅（见 API.md）
  const result = await session.restore();
  if (import.meta.env.DEV) {
    console.info("[auth] restore", result.status, result.refresh);
  }

  router.beforeEach((to) =>
    to.meta.public || session.isAuthenticated() ? true : { name: "login" },
  );

  createApp(App).use(router).mount("#app");
}

void bootstrap();
```

> 示例为了突出「先 `restore()` 再生效」把守卫写在 `bootstrap()` 内；实际项目请按 3.3.3 只在 `router/index.ts` 注册一次守卫，避免重复注册。

`restore()` 做的事：水合存储快照 → 安装跨 tab 订阅与过期调度 → 按状态静默刷新（`bootstrap`）→ 返回 `RestoreResult`：

| 字段 | 说明 |
| --- | --- |
| `status` | `"anonymous" \| "authenticated" \| "refreshed" \| "expired"`，只表示身份是否可用 |
| `tokenStatus` | 当前 `TokenStatus` |
| `refresh` | `"not-needed" \| "no-handler" \| "no-token" \| "succeeded" \| "failed"`，本次刷新尝试的结果 |
| `authenticated` | 等价于 `isAuthenticated()`，判断能否访问受保护页面应使用它 |
| `error?` | `refresh` 为 `failed` / `no-handler` / `no-token` 时的原始错误，已脱敏 |

> `restore()` 的 `status` 只表示身份，刷新结果看 `refresh`；JWT 模式下路由守卫用 `isAuthenticated()`（`valid` / `expiring` / `unknown` 都算已登录）。刷新失败但 token 仍可用时 `status` 是 `authenticated`、`refresh` 是 `failed`，不要用 `status === "expired"` 推断刷新失败。返回值细节见 [API.md](./docs/API.md) 与 [docs/session.md](./docs/session.md)。

`cookieMode`（`strategy: "omit"` 或显式 `cookieMode: true`）下本地无 token 时，`session.probe()`（等价于 `restore({ cookieProbe: true })`）会尝试一次刷新探测会话；普通 `restore()` 不会。

> **并发调用语义**：同一 `Session` 内重叠的 `restore()` / `probe()` 共享同一内部恢复事务，事务只结算一次，每个调用方返回字段一致但各自独立的 `RestoreResult` 对象。语义由意图集合而非到达顺序决定：事务中存在任意 `probe` 意图即按探测语义执行。`same` 与 `cookieMode` 共用同一规则，模式只决定匿名时能否实际探测（`same` 匿名均返回 `anonymous` 且不刷新；`cookieMode` 匿名包含探测意图时执行一次 `bootstrap` 刷新，同事务所有调用方返回一致结果）。事务结算后立即清除、不缓存结果；完整语义见 [docs/session.md](./docs/session.md) 与 [API.md](./docs/API.md)。

> **订阅时机**：`restore()` 期间触发的 `hydrate`、`bootstrap` 刷新及其 `invalid` / `refresh-failed` 事件只会派发给**已经注册**的监听器，之后订阅不会补发。因此 3.4.4 的「先 `restore()` 再 `installSessionEvents()`」拿不到启动阶段事件：首屏状态以 `RestoreResult`（`authenticated` / `refresh` / `error`）与 `getViewState()` 为准；确需在启动阶段处理某类事件时，请在 `restore()` **之前**注册不依赖路由 / 组件的模块级轻量订阅。

**仅 API-KEY 项目怎么写路由判断**：API Key 只代表客户端身份。在只用 `createHttp`、不手动调用 `session.login` / `setTokens`，且没有遗留持久化 token 快照（建议 `storage: false` 或独立 `storage.key`，见 3.1.4）的前提下，该模式没有 token 写入，`session.isAuthenticated()` 恒为 `false`；照抄上面的 JWT 写法会把所有受保护页面重定向到登录页。两种写法：

```ts
// 推荐：用业务自身的标志做守卫（Pinia store 里的登录态 / 后端下发的权限位）
import { router } from "./router";
import { useAuthStore } from "./stores/auth";

const auth = useAuthStore();
router.beforeEach((to) =>
  to.meta.public || auth.loggedIn ? true : { name: "login" },
);
```

```ts
// 备选：不做前置守卫，交给 401 兜底 —— 仅 API-KEY 下 401 不刷新、不重放
import { createHttp, type NormalizedError } from "@vueboot/http";
import { router } from "./router";

// 用拦截器插槽而不是 http.interceptors；afterSettled 拿到的已是归一化错误
createHttp({
  baseURL: "/api",
  jwt: false,
  apiKey: { getApiKey: () => import.meta.env.VITE_API_KEY },
  interceptors: {
    response: {
      afterSettled: {
        onRejected: (error) => {
          const { kind, status } = error as NormalizedError;
          if (kind === "http" && status === 401)
            router.replace({ name: "login" });
          return Promise.reject(error);
        },
      },
    },
  },
});
```

#### 3.2.3 自动刷新与请求重放

三种刷新原因：

- **`proactive`**：JWT 请求拦截器发现 accessToken 临近过期（`refreshBeforeExpirationMs`，默认 60s）且不在 `proactive` 冷却中，先刷新再发送；刷新失败时以当前会话状态为准（通常仍用旧 token；若期间已登出则不再注入），不影响本次请求。
- **`unauthorized`**：响应失败被 `refreshWhen` 判定为认证失效（默认 HTTP 401 或业务码 401，数字 / 字符串都算）。刷新成功且请求可重放时带新 token 重放一次。
- **`bootstrap`**：`restore()` / `probe()` 启动恢复时触发。

自定义「什么失败算认证失效」：

```ts
createHttp({
  refreshWhen: ({ status, code }) =>
    status === 401 || code === 10001 || code === "TOKEN_EXPIRED",
});
```

`AuthFailure` 的 `status` 只在 HTTP 错误时有值，`code` 只在业务失败（HTTP 2xx）时有值。网络错误、超时、取消不进入判定，断网不会误触发刷新；`refreshWhen` 抛错按 `false` 处理。

默认只重放幂等请求（`GET` / `HEAD` / `OPTIONS`），避免订单、支付类请求重复提交。确认接口幂等后再单独开启：

```ts
// 重复执行结果一致：token 过期时自动刷新并重放，用户无感
await http.put("/profile", data, { retryUnauthorized: true });

// 创建类接口需配合后端幂等键，重复提交不会产生重复数据
await http.post("/orders", data, {
  retryUnauthorized: true,
  headers: { "Idempotency-Key": idempotencyKey },
});
```

实例级 `retryOnUnauthorized: true` 会放开所有非幂等请求，风险更大；优先按请求开启。流式 body 与已 abort 的请求即使开启也不会重放。并发刷新共享 inflight（单飞），失败副作用只执行一次；详细重放守卫与幂等场景见 [docs/session.md](./docs/session.md) 与 [API.md](./docs/API.md)。

#### 3.2.4 刷新失败、冷却与 `recoverable`

刷新失败**不自动登出**，只派发 `invalid` / `refresh-failed`，是否跳转登录页由业务订阅事件决定。自 `0.7.0` 起 payload 带脱敏的 `error` 与 `recoverable`：

```ts
session.on("invalid", (payload) => {
  // recoverable=true：客户端主动刷新遇到 network / timeout / HTTP >= 500
  // 建议提示重试或保留登录态，不要直接踢回登录页
  if (payload.recoverable) {
    console.warn("会话刷新暂时失败，可重试", payload.error);
    return;
  }
  // 权威失效（unauthorized）或非瞬态错误：按业务策略软登出 / 跳转登录
  logout();
});
```

默认规则：`reasons` 含 `unauthorized` → `false`；`proactive` / `bootstrap` 的 network / timeout / HTTP >= 500 → `true`。需要把「401 后刷新超时」也视为可自愈时，传 `isRecoverableError(error, reasons)` 覆盖判定（抛错按 `false`）。

冷却：

| 失败原因 | 冷却 | 说明 |
| --- | --- | --- |
| `proactive` | `proactiveCooldownMs`，默认 3s | 不阻塞 401 刷新 |
| `unauthorized` | `refreshCooldownMs`，默认 10s | 只由 `unauthorized` 失败写入 |
| `bootstrap` | 无 | 失败不写入认证冷却，`isCoolingDown("bootstrap")` 恒为 `false` |

刷新成功、重新登录、跨 tab 同步到新 token 都会清空冷却。完整失败分级与全部事件语义见 [docs/events.md](./docs/events.md)。

#### 3.2.5 过期调度与事件

- accessToken 到达 `expiresAt` 时按精确调度派发一次 `expire`（同一 token 只派发一次），随后追加一次 `change` 并通知视图订阅者；
- 超过 `setTimeout` 上限（约 24.85 天）的到期时间会分段续排，不会提前派发；
- 刷新失败、过期、登出分别派发 `invalid` / `refresh-failed`、`expire`、`clear`；`refresh-failed` 不触发 `change`；
- 时间边界不新增事件类型，也不额外派发 `change`（详见 3.2.6）。

八个事件（`session.on(type, listener)` 返回取消函数）：

| 事件 | 一句话 |
| --- | --- |
| `hydrate` | 从持久化恢复成功 |
| `login` | 从无 token 到有（也含跨 tab 同步到新登录） |
| `refresh` | 已有 token 被替换（含跨 tab 同步） |
| `expire` | accessToken 到期，按 `expiresAt` 精确调度，只派发一次 |
| `invalid` | 会话被判定失效（如服务端 401 刷新失败）；payload 带 `error` 与 `recoverable`，可区分瞬态失败 |
| `clear` | 手动或外部登出 |
| `change` | 现有会话状态事件的总汇事件；时间边界本身不触发，accessToken 到点时仍由原有的 `expire` 事件照常追加一次 |
| `refresh-failed` | 任意刷新失败，payload 带 `error`、`recoverable` 与 `reason` |

完整语义与订阅清理示例见 [docs/events.md](./docs/events.md) 与 [API.md 的 Session 一节](./docs/API.md)。

#### 3.2.6 只读会话视图（0.9.0 起）

自 `0.9.0` 起，`session.getViewState()` 返回不含凭据的只读状态视图，`session.subscribeView(listener)` 在视图变化时推送最新视图。视图适合驱动界面登录态、路由状态与过期提示，不需要自己从 `session.on("change")` 手工镜像会话状态。

**最小化示例**（不依赖 Vue，任何 JavaScript 运行时都可以这样接入）：

```ts
import { createHttp } from "@vueboot/http";

const { session, dispose } = createHttp({
  baseURL: "/api",
  storage: false, // 最小示例；真实项目用 { key: "app.auth" }
});

// 1. 订阅前先取一次初始视图（subscribeView 注册时不会立即回调）
console.log(session.getViewState().tokenStatus); // "anonymous"

// 2. 订阅后续变化；回调收到的对象已浅冻结，不含 accessToken / refreshToken
const stop = session.subscribeView((view) => {
  console.log(view.tokenStatus, view.authenticated);
});

// 3. 任意会写入会话状态的操作都会触发通知
session.login({ accessToken: "token", expiresIn: 3_600 });
// => "valid true"

// 4. 不再需要时取消订阅并清理会话
stop();
dispose();
```

**最佳实践示例（Vue 3）**：推荐在应用根组件建立**唯一订阅**，通过 `provide` / `inject` 共享只读 ref；子组件只读不写，订阅随作用域销毁自动取消，避免每个组件各自 `subscribeView()`：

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
  // 先取初始值，再订阅后续变化
  const view = shallowRef<SessionView>(session.getViewState());
  const stop = session.subscribeView((next) => {
    view.value = next; // 通知对象已浅冻结，直接替换引用即可
  });
  onScopeDispose(stop);

  const publicView = readonly(view);
  provide(SESSION_VIEW_KEY, publicView);
  return publicView;
}

export function useSessionView(): Readonly<Ref<SessionView>> {
  const view = inject(SESSION_VIEW_KEY);
  if (!view) {
    throw new Error("请在根组件先调用 provideSessionView()");
  }
  return view;
}
```

```vue
<!-- src/App.vue -->
<script setup lang="ts">
import { provideSessionView } from "./composables/session-view";

provideSessionView();
</script>

<template>
  <RouterView />
</template>
```

```vue
<!-- src/components/AccountStatus.vue -->
<script setup lang="ts">
import { computed } from "vue";
import { useRouter } from "vue-router";
import { useSessionView } from "@/composables/session-view";

const router = useRouter();
const view = useSessionView();
const expiring = computed(
  () => view.value.authenticated && view.value.tokenStatus === "expiring",
);
const goLogin = () => router.push({ name: "login" });
</script>

<template>
  <p v-if="expiring">登录状态即将过期</p>
  <button v-if="!view.authenticated" @click="goLogin">登录</button>
</template>
```

```ts
// src/router/index.ts：导航时实时读取最新的会话状态
import { session } from "@/api/http";

router.beforeEach((to) => {
  if (to.meta.public) return true;
  return session.getViewState().authenticated ? true : { name: "login" };
});
```

最佳实践要点：

- **一个订阅源**：在根组件或模块级只订阅一次，再共享给组件；不要在渲染函数 / `computed` 中反复调用 `getViewState()`。
- **按字段分工**：`authenticated` 用于路由守卫和受保护入口；`tokenStatus` 用于区分 `valid` / `expiring` / `expired` 的界面提示；`refreshTokenStatus` 用于提醒刷新凭据即将失效；`sessionId` 变化可用于识别账号切换。
- **路由守卫实时读取**：守卫使用 `getViewState()` 或 `isAuthenticated()` 的当前值，不要依赖组件挂载时缓存的视图；两者语义一致。
- **回调保持轻量**：`subscribeView` 回调中只更新本地状态，不要把结果写回 `session` 或做重计算；需要编排业务副作用时放到 action / `watch` 中。
- **订阅与会话都要清理**：组件作用域销毁时 `stop()`；SSR、单测或应用销毁时调用 `createHttp` 返回的 `dispose()`。
- **失败事件仍看会话事件**：`invalid` / `refresh-failed` 不通知视图；需要处理刷新失败、登出跳转或错误分级时，同时订阅 `session.on()`。

契约与边界：

- **视图副本独立且不含 token，通知对象已浅冻结**：`getViewState()` 每次返回独立的普通对象，类型层字段为 `readonly`、运行时未冻结；通过类型断言改写它也不会影响 `session`。`subscribeView` 每次实际通知时生成运行时浅冻结的 `next`（字段均为原始值，不需要深冻结），全部订阅者共享同一个冻结对象，改写尝试在严格模式下抛 `TypeError`，不会影响其他订阅者或被去重缓存。Vue 只负责浅层替换 `view.value` 的引用，视图状态仍由 `session` 维护，不要在业务侧改写；字段、单位与完整订阅契约见 [API.md 的「只读会话视图」](./docs/API.md)。
- **订阅与清理**：`listener` 不是函数会抛 `TypeError`；返回的 `stop` 可提前调用，`dispose()` 也会清空视图订阅且不再通知；回调中新增的订阅者不参与本次通知，回调中同步写入会话状态时不会再把旧视图交给剩余订阅者。
- **时间边界不触发 `change`**：状态写入后按「具体事件 → `change` → 视图订阅」通知，`invalid` / `refresh-failed` 不通知视图。仅由时间推移跨过边界时（accessToken `expiring`、refreshToken `expiring` / `expired`）只通知 `subscribeView` 订阅者，不派发 `change`，也不新增事件类型；accessToken 实际到期仍保留原有的一次 `expire`（随后一次 `change`）并通知视图。`change` 仍只对应现有会话状态事件。详见 [API.md](./docs/API.md) 与 [docs/session.md](./docs/session.md)。

#### 3.2.7 跨 Tab 状态与刷新互斥

自 `0.7.0` 起，启用持久化时会用 Web Locks 做同源同存储的刷新互斥：一个 tab 刷新成功后，其他 tab 在锁内重读到更新的快照，直接采纳、不再发请求。锁名由 `storage.key` 派生（`vueboot:http:refresh:<key>`），`storage: false` 时默认关闭，可用 `refreshLockName` 覆盖或传 `false` 关闭。

限制：`navigator.locks` 只在安全上下文（https / localhost）可用；SSR、旧浏览器或不支持时自动回退为原来的「各 tab 各自刷新」，不会报错。

完整存储策略、跨 tab 合并规则、锁内采纳流程与排查表见 [docs/cross-tab.md](./docs/cross-tab.md)。

#### 3.2.8 生命周期与清理

- 应用卸载、SSR 请求结束或单元测试结束时调用 `createHttp` 返回的 `dispose()`；
- `dispose()` 是终态：注销拦截器、中止在途刷新、清理定时器与订阅，之后 `restore()` 只返回当前状态；
- 直接使用 `new Session(options)` 时调用 `session.dispose()`；
- 事件与视图订阅的取消函数应在组件 / 作用域销毁时调用。

### 3.3 用户登录、登出和路由守卫的适配建议

#### 3.3.1 登录请求与 token 适配

```ts
// src/api/auth.ts
import { http, session } from "./http";

export async function login(account: string, password: string) {
  // 登录请求不携带旧 token，也不应因失败触发刷新
  const { data } = await http.post(
    "/auth/login",
    { account, password },
    { skipAuth: true },
  );
  // 字段适配成标准 AuthTokens 后交给 session；accessToken 为空会抛错
  session.login({
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in,
  });
}
```

适配要点：

- 登录接口用 `skipAuth: true`，避免带旧 token 或失败时触发刷新；
- 把后端 snake_case / 自定义字段适配成 `AuthTokens`（`expiresAt` 与 `expiresIn` 单位都是秒，`expiresAt` 优先）；
- `session.login()` 会生成新的 `sessionId`、写入持久化、派发 `login` → `change` → 视图通知，并清空失败冷却；
- 若后端不轮换 refreshToken，刷新回调可只返回 `{ accessToken, expiresIn }`，旧 refreshToken 与过期时间会保留；若轮换了 refreshToken 却没给过期信息，旧过期时间会被清空（见 [docs/session.md](./docs/session.md)）。

#### 3.3.2 登出

```ts
export async function logout() {
  // 退出接口失败不阻塞本地清理
  await http.post("/auth/logout").catch(() => {});
  session.logout();
}
```

- 退出接口使用 `http` 即可；若后端不要求携带 token，也可传 `{ skipAuth: true }`；
- 本地清理必须执行：`session.logout()` 写 `null` 到存储、取消过期定时器并派发 `clear`，其他 tab 会收到 `clear`（`reason: "external-sync"`）；
- 登出一旦发生，在途刷新会被会话版本守卫丢弃，旧请求不会带着新会话被重放；刷新期间登出也不会拼出 `Bearer undefined`；
- 刷新失败不会自动登出；业务在 `invalid` 回调里按 `recoverable` 决定是否调用 `logout()`（见 3.2.4）。

#### 3.3.3 Vue Router 路由守卫

```ts
// src/router/index.ts
import { createRouter, createWebHistory } from "vue-router";
import { session } from "@/api/http";

const routes = [
  { path: "/", name: "home", component: () => import("@/views/Home.vue") },
  {
    path: "/login",
    name: "login",
    meta: { public: true },
    component: () => import("@/views/Login.vue"),
  },
  {
    path: "/orders",
    name: "orders",
    component: () => import("@/views/Orders.vue"),
  },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
});

router.beforeEach((to) => {
  // 公开页直接放行；已登录访问登录页回到首页
  if (to.meta.public) {
    return to.name === "login" && session.isAuthenticated()
      ? { name: "home" }
      : true;
  }
  // 受保护页：实时读取会话状态（valid / expiring / unknown 都算已登录）
  if (session.isAuthenticated()) return true;
  // 记录回跳地址，登录成功后返回
  return { name: "login", query: { redirect: to.fullPath } };
});
```

适配建议：

- 守卫必须在 `session.restore()` 之后生效（见 3.2.2），避免首屏恢复完成前误判未登录；
- 使用 `session.isAuthenticated()` 或 `session.getViewState().authenticated`，两者语义一致；
- 不要用 `session.getStatus() === "expired"` 推断登录失效，刷新失败与 token 不可用是两回事；
- 登录成功后读取 `route.query.redirect` 回跳，但仅允许站内路径（防开放重定向）；
- 仅 API-KEY 项目不要使用 `session.isAuthenticated()`，改用 3.3.5 的写法。

```ts
// src/views/Login.vue（script setup 片段）
import { useRoute, useRouter } from "vue-router";
import { login } from "@/api/auth";

const route = useRoute();
const router = useRouter();

/** 只接受站内路径：排除协议相对 // 与 /\ 变体，防开放重定向 */
function resolveRedirect(): string {
  const raw = route.query.redirect;
  const target = typeof raw === "string" ? raw : "/";
  return target.startsWith("/") &&
    !target.startsWith("//") &&
    !target.startsWith("/\\")
    ? target
    : "/";
}

async function onSubmit(account: string, password: string) {
  // 失败错误（NormalizedError）交由页面 catch / withErrorToast 提示
  await login(account, password);
  // 用 replace，避免用户点返回又回到登录页
  await router.replace(resolveRedirect());
}
```

**TypeScript 提示**：路由守卫里的 `to.meta.public` 依赖项目自行声明路由元信息，建议在 `src/router/index.ts` 或 `env.d.ts` 中扩展类型：

```ts
declare module "vue-router" {
  interface RouteMeta {
    public?: boolean;
  }
}
```

#### 3.3.4 登录失效与 401 兜底

推荐在应用初始化时注册一次事件订阅（模块级或根组件），统一处理会话失效：

```ts
// src/api/session-events.ts
import { session } from "./http";
import { useAuthStore } from "@/stores/auth";
import { router } from "@/router";

export function installSessionEvents() {
  const offInvalid = session.on("invalid", (payload) => {
    if (payload.recoverable) {
      // 瞬态失败：网络抖动 / 5xx / 超时，保留登录态，提示稍后重试
      useAuthStore().notifyRefreshRecoverable();
      return;
    }
    // 权威失效：清理本地用户信息并跳转登录页，携带回跳地址
    const auth = useAuthStore();
    auth.resetLocal();
    const current = router.currentRoute.value;
    if (current.name !== "login") {
      void router.replace({
        name: "login",
        query: { redirect: current.fullPath },
      });
    }
  });

  const offClear = session.on("clear", () => {
    // 外部 tab 登出或本地登出：同步清理用户镜像
    useAuthStore().resetLocal();
  });

  return () => {
    offInvalid();
    offClear();
  };
}
```

- 不要依赖 axios 原生 401 去做跳转：请求链在归一化之前已经完成刷新 / 重放判定，401 最终以 `NormalizedError`（`kind: "http", status: 401`）抛给业务；会话失效以 `invalid` 事件为准；
- 需要在单个请求处统一做全局提示时，使用 `interceptors.response.afterSettled.onRejected`，它拿到的已经是 `NormalizedError`；但不要在里面吞掉错误，应 `return Promise.reject(error)`；重放时同一最终结果只触发一次 `afterSettled`，可直接在这里提示，仍建议按请求维度去重（见 4 QA）；
- 避免重复跳转：跳转前判断当前路由已是登录页；
- 登录态以 `session` 为准，Pinia 只镜像用户信息与界面状态。

#### 3.3.5 仅 API-KEY 项目的路由判断

仅 API-KEY 且不手动 `session.login` / `setTokens` 时，`session` 保持 `anonymous`、不派发会话事件、401 不刷新不重放。推荐用业务自身的登录标志做守卫，或不做前置守卫由 401 兜底（示例见 3.2.2 末尾）。

### 3.4 推荐用户业务层项目落地方案

以下是一个 Vue 3 + Vue Router + Pinia 项目的推荐目录结构（可按项目规模删减）。完整可运行工程（路由守卫、Pinia 镜像会话、`invalid.recoverable` 分流与 `degraded` 登录态、跨 Tab 刷新单飞、日志与刷新回调）见 [Vant 移动端骨架](../../example/vueboot-vant-skeleton/README.md)。

#### 3.4.1 目录结构

```text
src/
├── api/
│   ├── http.ts               # createHttp 装配与导出（唯一客户端）
│   ├── auth.ts               # 登录 / 登出 / 用户信息接口
│   ├── session-events.ts     # 会话事件统一订阅
│   └── modules/
│       └── orders.ts         # 按业务域拆分的接口函数
├── composables/
│   └── session-view.ts       # provideSessionView / useSessionView
├── stores/
│   ├── auth.ts               # 镜像会话状态 + 用户 profile（不保存 token）
│   └── ui.ts                 # toast 等界面状态
├── router/
│   └── index.ts              # 路由与守卫
├── views/
└── main.ts                   # restore → 安装事件 → 挂载
```

#### 3.4.2 客户端与会话类型

```ts
// src/api/http.ts
import {
  createHttp,
  type AuthTokens,
  type NormalizedError,
} from "@vueboot/http";

export const client = createHttp({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? "/api",
  timeout: 15_000,
  storage: { key: "app.auth", strategy: "same" },
  refresh: async ({ http: refreshHttp, refreshToken, signal }) => {
    const { data } = await refreshHttp.post<{
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
    }>("/auth/refresh", { refresh_token: refreshToken }, { signal });
    const tokens: AuthTokens = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresIn: data.expires_in,
    };
    return tokens;
  },
  // 可选：统一日志（只记录方法、路径、耗时、状态与归一化文案）
  logger: import.meta.env.DEV
    ? {
        debug: (m, d) => console.debug(m, d),
        info: (m, d) => console.info(m, d),
        warn: (m, d) => console.warn(m, d),
        error: (m, d) => console.error(m, d),
      }
    : undefined,
});

export const { http, refreshHttp, session, dispose } = client;

/** 统一的请求错误处理辅助 */
export function isAuthExpired(error: unknown): boolean {
  return (
    isNormalizedError(error) && error.kind === "http" && error.status === 401
  );
}

/** 运行时校验 catch 到的值是否为 NormalizedError（catch 变量默认 unknown） */
export function isNormalizedError(error: unknown): error is NormalizedError {
  if (!error || typeof error !== "object") return false;
  const candidate = error as Partial<NormalizedError>;
  return (
    typeof candidate.kind === "string" &&
    typeof candidate.message === "string"
  );
}
```

`SessionView` 是 `getViewState()` / `subscribeView()` 的视图类型（在 3.4.3 的 Pinia Store 中导入使用）；`AuthTokens` 是刷新回调与 `session.login` 的入参类型；`NormalizedError` 是所有请求失败的统一形状。三者均从包入口按类型导入，不增加运行时体积。

按业务域拆分接口，保持薄封装、统一返回解包后的 `data`：

```ts
// src/api/modules/orders.ts
import { http } from "../http";

export interface Order {
  id: string;
  status: "pending" | "paid" | "canceled";
  amount: number;
}

export async function fetchOrders(
  page = 1,
  signal?: AbortSignal,
): Promise<Order[]> {
  const { data } = await http.get<Order[]>("/orders", {
    params: { page },
    signal,
  });
  return data;
}

export async function createOrder(payload: Omit<Order, "id">): Promise<Order> {
  const { data } = await http.post<Order>("/orders", payload, {
    retryUnauthorized: true, // 仅在配置了 Idempotency-Key 等幂等保障后开启
    headers: { "Idempotency-Key": crypto.randomUUID() },
  });
  return data;
}
```

#### 3.4.3 Pinia 镜像会话状态（不另存 token）

```ts
// src/stores/auth.ts
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import type { SessionView } from "@vueboot/http";
import { session } from "@/api/http";

export interface UserProfile {
  id: string;
  name: string;
  avatar?: string;
}

export const useAuthStore = defineStore("auth", () => {
  const view = ref<SessionView>(session.getViewState());
  const profile = ref<UserProfile | null>(null);
  const profileLoading = ref(false);
  /** 瞬态刷新失败提示（不踢下线） */
  const degraded = ref(false);

  let stop: (() => void) | undefined;

  function bindSession() {
    stop?.();
    view.value = session.getViewState();
    stop = session.subscribeView((next) => {
      view.value = next;
      if (next.authenticated && next.tokenStatus === "valid") {
        degraded.value = false;
      }
    });
  }

  function unbindSession() {
    stop?.();
    stop = undefined;
  }

  const authenticated = computed(() => view.value.authenticated);
  const expiring = computed(
    () => view.value.authenticated && view.value.tokenStatus === "expiring",
  );

  async function loadProfile() {
    if (!authenticated.value || profile.value) return;
    profileLoading.value = true;
    try {
      const { data } = await http.get<UserProfile>("/user/me");
      profile.value = data;
    } finally {
      profileLoading.value = false;
    }
  }

  function notifyRefreshRecoverable() {
    degraded.value = true;
  }

  function resetLocal() {
    profile.value = null;
    degraded.value = false;
  }

  return {
    view,
    profile,
    profileLoading,
    degraded,
    authenticated,
    expiring,
    bindSession,
    unbindSession,
    loadProfile,
    notifyRefreshRecoverable,
    resetLocal,
  };
});
```

- Store 只镜像 `SessionView` 与业务 `profile`，**不要**保存 accessToken / refreshToken；
- 需要 token 的底层场景（极少）直接调用 `session.getAccessToken()` / `getSnapshot()`；
- `bindSession()` 在应用启动时调用一次，`unbindSession()` 在应用卸载时调用。
- `sessionId` 变化代表切换了登录会话（含跨 tab 重新登录）：在 `subscribeView` 中比较 `next.sessionId`，变化时 `resetLocal()` 并重新 `loadProfile()`；机制与业务使用场景见 [docs/session.md](./docs/session.md#sessionid-与-version-工作机制)。

#### 3.4.4 启动入口与清理

```ts
// src/main.ts
import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import { router } from "./router";
import { dispose, session } from "./api/http";
import { installSessionEvents } from "./api/session-events";
import { useAuthStore } from "./stores/auth";

async function bootstrap() {
  const app = createApp(App);
  app.use(createPinia());
  app.use(router);

  // 1. 先恢复会话（水合 + 静默刷新 + 安装跨 tab 同步）
  // 注意：restore() 期间派发的事件早于下方订阅，不会补发；首屏状态以返回值与 getViewState() 为准
  await session.restore();

  // 2. 绑定 Pinia 镜像、事件订阅
  const auth = useAuthStore();
  auth.bindSession();
  const uninstallSessionEvents = installSessionEvents();

  // 3. 路由守卫在 router/index.ts 中实时读取 session
  app.mount("#app");

  // 4. 应用卸载时清理（HMR / 微前端 / 测试同样适用）
  const cleanup = () => {
    uninstallSessionEvents();
    auth.unbindSession();
    dispose();
  };
  if (import.meta.hot) {
    import.meta.hot.dispose(cleanup);
  }
}

void bootstrap();
```

普通 SPA 关闭页面时浏览器会回收资源，无需额外监听 `beforeunload` / `pagehide`；在 `app.unmount()`（微前端卸载、SSR 请求结束、单元测试）后手动调用 `cleanup` 即可，避免误销毁被 bfcache 缓存的页面。`dispose()` 是终态，微前端再次挂载时应重新执行 `createHttp` 创建新客户端。

根组件内调用 `provideSessionView()` 共享只读视图（见 3.2.6）。

#### 3.4.5 错误处理策略

建议按 `NormalizedError.kind` 做统一分流，而不是在每个页面重复写 `try/catch`：

| `kind` | 建议处理 |
| --- | --- |
| `canceled` | 静默忽略（组件卸载 / 路由切换主动取消） |
| `timeout` / `network` | 提示「网络异常，请稍后重试」，允许用户重试 |
| `http` | 按 `status` 细分：401 交给会话事件；403 无权限提示；404 资源不存在；5xx 服务异常 |
| `business` | 直接展示 `message`（后端业务文案）；可按 `code` 做特殊跳转 |
| `unknown` | 展示 `toErrorText(error)` 兜底文案，并上报日志（不要上报整个 error 对象） |

```ts
// src/utils/request.ts（可选：把「调用 + 文案 + 可选 toast」合一的业务辅助）
import { toErrorText } from "@vueboot/http";
import { isNormalizedError } from "@/api/http";
import { toast } from "@/stores/ui";

export async function withErrorToast<T>(
  run: () => Promise<T>,
  fallbackMessage?: string,
): Promise<T | undefined> {
  try {
    return await run();
  } catch (error) {
    // 主动取消（组件卸载 / 新请求顶替旧请求）静默忽略，不弹错误提示
    if (isNormalizedError(error) && error.kind === "canceled") return undefined;
    toast(fallbackMessage ?? toErrorText(error));
    return undefined;
  }
}
```

注意该辅助函数在「取消」与「失败」时都返回 `undefined`，调用方不要用返回值是否为 `undefined` 判断成功；需要区分时直接 `try/catch` 处理原错误。

不要在业务代码里把 `error.config` 或整个 `"NormalizedError"` 直接 JSON 序列化 / 上报——虽然常见字段已脱敏，`raw` 仍包含后端响应体。日志包侧已保证 `Authorization` 不出现在 `raw` 与日志中。

#### 3.4.6 文件上传、下载与二进制响应

```ts
// 上传：FormData 交给浏览器生成 boundary，不要手动设置 Content-Type
async function uploadFile(file: File, onProgress?: (percent: number) => void) {
  const form = new FormData();
  form.append("file", file);
  const { data } = await http.post<{ url: string }>("/files", form, {
    timeout: 0, // 大文件可能超过默认 15s；也可按请求放大超时
    onUploadProgress: (event) => {
      if (event.total && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    },
  });
  return data;
}

// 下载：responseType: "blob" 自动跳过解包，拿到原始 Blob
async function downloadFile(path: string, filename: string) {
  const { data } = await http.get<Blob>(path, { responseType: "blob" });
  const url = URL.createObjectURL(data);
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
  } finally {
    URL.revokeObjectURL(url); // 及时释放，避免内存泄漏
  }
}

const { data: buffer } = await http.get<ArrayBuffer>("/export", {
  responseType: "arraybuffer",
});
```

- `blob` / `arraybuffer` / `stream` 响应会自动跳过解包，按原始数据透出；二进制错误体（4xx / 5xx）会尝试解析其中的 JSON 文案，失败则回退状态码文案，因此下载失败同样会以 `NormalizedError` 拒绝（`kind: "http"`）；
- 上传文件时传 `signal` 可取消传输（见 3.4.7）；下载失败时 `data` 不是有效 `Blob`，`catch` 中直接按错误提示即可，不要继续创建 Object URL；
- 需要从响应头取文件名（`Content-Disposition`）时，直接使用 `const response = await http.get<Blob>(...)`，在 `response.headers` 中读取。

#### 3.4.7 取消请求、loading 与竞态处理

搜索联想、分页切换、路由跳转等场景下，旧请求可能晚于新请求返回并覆盖界面。业务层统一做法是：**新请求发出前 abort 旧请求 + 序号守卫丢弃过期响应**，loading 只在最后一次请求结束时关闭。

```ts
// src/composables/use-request.ts
import { onScopeDispose, ref, shallowRef } from "vue";
import { toErrorText } from "@vueboot/http";
import { isNormalizedError } from "@/api/http";

export function useRequest<T, Args extends unknown[]>(
  fetcher: (signal: AbortSignal, ...args: Args) => Promise<T>,
) {
  const data = shallowRef<T | null>(null);
  const loading = ref(false);
  const error = shallowRef<string | null>(null);

  let controller = new AbortController();
  let seq = 0;

  async function run(...args: Args): Promise<T | undefined> {
    const current = ++seq;
    controller.abort(); // 取消上一次未完成的请求
    controller = new AbortController();
    loading.value = true;
    error.value = null;
    try {
      const result = await fetcher(controller.signal, ...args);
      if (current !== seq) return undefined; // 过期响应直接丢弃
      data.value = result;
      return result;
    } catch (err) {
      if (current !== seq) return undefined;
      if (isNormalizedError(err) && err.kind === "canceled") return undefined;
      error.value = toErrorText(err);
      return undefined;
    } finally {
      if (current === seq) loading.value = false;
    }
  }

  onScopeDispose(() => controller.abort()); // 组件卸载时中止在途请求
  return { data, loading, error, run };
}
```

```ts
// 使用：接口函数接受可选 signal（见 3.4.2 的 fetchOrders）
const { data: orders, loading, error, run: loadOrders } = useRequest(
  (signal, page: number) => fetchOrders(page, signal),
);
```

要点：

- 取消后的错误被归一化为 `kind: "canceled"`，不要弹「请求失败」提示；
- `AbortController` 只取消客户端接收与连接，**服务端可能已经处理了写请求**；支付 / 下单类操作不要仅靠取消防重复提交，应配合禁用按钮与幂等键；
- 表单提交类请求可以用 `loading` 禁用提交按钮，避免重复点击；不要用 `setTimeout` 猜测请求是否完成；
- 取消请求同样受重放保护：已 abort 的请求不会在 401 刷新后被重放（见 3.2.3）。

#### 3.4.8 安全落地建议

**token 安全**：本包默认已经做了这些：

- 跨域绝对 URL 不注入 JWT / API Key，避免凭据被带到第三方域名；确需放行必须显式开启 `allowCrossOriginAuth`。认证判定以装配期固定的实例 `baseURL` 为基准，请求级 `baseURL` 覆盖为不同源或非字符串 URL 时同样不注入（自 `1.1.0`）。
- Node / SSR 跨源重定向默认剥离 `Authorization` / `Cookie` / API Key 头与 `options.headers` 静态头（自 `1.1.0`）；仍建议使用 axios `>= 1.18`，高风险场景可自行设置 `maxRedirects: 0`。
- 含 CR / LF 等控制字符的 token / tokenType / API Key 不会写入认证头（自 `1.1.0`）；日志会剥离 URL userinfo / query 并清洗控制字符。
- `strategy: "omit"` 可让 refreshToken 只存在于 httpOnly cookie，前端 JS 只持有 accessToken 快照。
- 错误脱敏：`error.config` 不可枚举，`raw` 丢弃请求配置，日志只记录路径、状态码等，不含 headers / token / query 值。
- 刷新单飞、会话代际守卫与登出竞态守卫，降低并发刷新、跨账号重放和 `Bearer undefined` 的风险。
- 默认只重放幂等请求，避免重复提交；持久化快照一律按不可信输入处理。

但客户端只能做到「不主动泄露」。token 一旦落入 XSS 或恶意脚本，前端存储与加密都可能被同源脚本读取。推荐业务层叠加以下方向：

1. **与后端 API 配合改用 httpOnly cookie**：把 refreshToken（必要时连同 accessToken）写入 `httpOnly` + `Secure` + `SameSite` cookie，前端改用 `strategy: "omit"` / `cookieMode`，从根源上避免 JS 直接接触长期凭据。
2. **一次性会话 TK**：在自定义请求头中为每次会话加入由 `Nonce + Timestamp` 组成的 TK，后端校验 nonce 未被消费且时间戳在有效窗口内，抵御请求重放。
3. **数据签名防篡改**：对请求体或关键字段附加 HMAC / 非对称签名（内容覆盖 nonce、timestamp 与请求摘要），后端先验签再处理；签名密钥不要硬编码在前端常量里。
4. **序列化接口结合浏览器指纹加密**：在请求序列化层用浏览器指纹派生密钥加密 payload，缓解 token 裸奔复用。

以上措施均由前端承载，客户端加密抵御不了能执行同源脚本的攻击者，如浏览器指纹不稳定且可伪造，只能增加攻击成本。这些手段只是纵深防御，最佳实践是前后端结合共同抵御攻击，后端加强会话校验，双 Token 签发，实现 JWT 监管措施，签发短时有效期 Token，提供撤销能力。

**安全实践**：行业最佳实践可归纳为：全站 HTTPS 并启用 HSTS；长期凭据只放 `httpOnly` + `Secure` + `SameSite` cookie，accessToken 短时效、优先只驻留内存；启用 CSP、定期审计依赖并杜绝未转义渲染；后端实现 refresh token 轮换、撤销列表与异常登录检测，按最小权限签发；token 不进入 URL、日志和错误上报。本包的 `strategy: "omit"`、跨域认证隔离、错误脱敏与日志限制应与上述措施配合，高风险接口再叠加一次性 nonce、时间戳与签名校验，形成纵深防御。

#### 3.4.9 边界提醒

- 只支持 Axios，请选择安全的 axios 版本（建议 `axios >= 1.18`，具备响应头清洗与 `sensitiveHeaders` 重定向加固）；不做 Fetch 抽象（`Session` 与传输无关，可自行另建适配）。
- 不在 `session` 里存业务用户信息（如 profile），那是 Pinia 的职责。
- 跨域绝对 URL 默认不注入 JWT / API Key，也不会因它的 401 触发刷新；确需携带时可开实例级 `allowCrossOriginAuth`，或只对单个请求传 `allowCrossOriginAuth: true`（请求级显式 `false` 可收紧实例级放行）。
- `strategy: "same"`（默认）会把 refreshToken 明文写进 localStorage；存在 XSS / 第三方脚本风险时改用 `strategy: "omit"` + httpOnly cookie。
- `cookieMode` 会自动开启 `withCredentials`，本包不做 CSRF 防护，`SameSite` / 双提交 token / `Origin` 校验由后端或网关约定。
- 仅 API-KEY 且未手动调用 `session.login` / `setTokens` 时，不要用 `session.isAuthenticated()` 做鉴权判断，也不要把 `session.on("invalid", ...)` 当作登录失效跳转的触发点——请求链路不会产生这两种状态。
- 空字符串 `accessToken` 视为缺失（`login` / `setTokens` 会抛错）；水合快照中的空字符串 token 视为缺失，不会生成 `Bearer `；写入时显式空字符串或非法 `refreshToken` 会移除旧的 refreshToken；刷新失败不自动登出。
- `options.headers` 是实例默认头，**不经过 origin 过滤**，会随跨域绝对 URL 发送；不要把长期凭据放在这里，需要按域控制请改用 `request.beforeAuth`。
- `instance` 未设置 `baseURL` 且 SSR 没有 `location` 时，绝对 URL 无法判定同源，按跨域处理（认证头静默不注入）；这类接入请显式设置 `baseURL`，或确认目标可信后开启 `allowCrossOriginAuth`。
- 错误脱敏说明：`NormalizedError.raw` 已脱敏（丢弃 `config` / `request`），保留 `raw.response.data` 供业务读取；`error.config` 本身不可枚举却仍可被代码访问，不要把整个 error 直接序列化或上报。
- 日志 `apiMsg` 自 `1.1.0` 起由库内清洗控制字符（换行 / 制表折叠为空格，其余 C0 字符移除），`apiPath` / `baseURL` 剥离 userinfo 并截掉 query / hash；文案过长时仍建议在日志侧截断。
- 会话事件 payload 的 `snapshot` / `previous` 含完整 token（`accessToken` / `refreshToken`），不要整体输出到日志、埋点或错误上报；只读界面请使用 `getViewState()` / `subscribeView()`。
- `instance` 与 `refreshInstance` 不能是同一实例；同一自定义实例也不要复用给多个 `createHttp`（自 `1.1.0` 起会给出开发期告警，但拦截器仍会重复挂载）。
- 冷启动匿名幂等请求在途时若用户登录 / 切号，旧匿名请求可能以新账号 token 重放（`1.x` 既有行为）；带副作用的“幂等”接口请传 `skipRefresh: true` 或避免匿名调用。
- 取消只保证客户端不再接收响应、旧响应不写回界面，不代表服务端撤销了已执行的请求；组件卸载后如需彻底避免竞态，仍要配合序号 / 路由切换守卫。
- 上传的 `FormData` 不要手动设置 `Content-Type`（浏览器需要自动生成 boundary）；默认 `timeout: 15_000` 可能截断大文件传输，按请求覆盖 `timeout`；下载创建的 Object URL 用完调用 `URL.revokeObjectURL`。
- 不要把 `createHttp` 的客户端做成模块级单例后跨 SSR 请求复用：每个 SSR 请求应独立创建客户端并在请求结束后 `dispose()`（浏览器端单例不受影响）。

## 4 QA 常见问题与解决方案

**传错类型会怎样？**

自 `0.5.0` 起，公开入口在装配期或调用期显式校验：配置字段类型不符抛带配置路径的 `TypeError`；`Session` 的 `null` options、非法 `restore` / `setTokens` / `updateTokens` 入参按默认值或明确 `TypeError` 处理；请求级开关只认严格 `boolean`。自 `0.6.1` 起，`headers` 的值必须是字符串、`storage.key` / `refreshKey` 必须非空、`storage.storage` 必须是 Web Storage 形状，`unwrap.isSuccess` / `fields` / `adapter` 在装配期校验；`Session.on` 的未知事件类型与 `updateTokens.tokenType` 非法抛 `TypeError`，负数 `expiresIn` / `refreshExpiresIn` 抛 `RangeError`。原本文档化的抛错（缺 `instance` / `baseURL`、token 缺失、刷新失败）不变。详见 [API.md](./docs/API.md)。

### Q：只读会话视图和 `session.on("change")` 怎么选？

- 界面登录态、路由守卫状态、过期提示：用 `getViewState()` + `subscribeView()`。视图不含 token，按 7 个字段去重，并且覆盖 accessToken `expiring`、refreshToken `expiring` / `expired` 等纯时间边界变化。
- 需要事件原因、脱敏错误、`recoverable` 分级、刷新失败分流或埋点：继续用 `session.on()`；它提供完整 `SessionEventPayload`。
- `invalid` 与 `refresh-failed` **不会通知视图**，处理这类失败必须订阅会话事件（或使用 `afterSettled` 拦截器）。
- 两者可以并存：视图用于展示，事件用于副作用编排；不要在视图回调里同步写会话，避免不必要的嵌套通知。

```ts
// 展示：订阅视图，只更新本地界面状态
const stopView = session.subscribeView((view) => {
  uiState.authenticated = view.authenticated;
  uiState.expiring = view.tokenStatus === "expiring";
});

// 副作用：订阅会话事件，按 recoverable 决定提示还是跳转登录
const offInvalid = session.on("invalid", (payload) => {
  if (payload.recoverable) toast("网络波动，请稍后重试");
  else router.replace({ name: "login" });
});

// 清理：组件卸载或应用销毁时取消
stopView();
offInvalid();
```

### Q：如何自定义请求 / 响应拦截器？

不要直接往 axios 实例上注册拦截器，改用 `interceptors` 插槽；每个插槽可传单个函数、函数数组或 `{ onFulfilled, onRejected }`（数组元素同理）：

```ts
createHttp({
  interceptors: {
    request: {
      beforeAuth: (config) => config, // 认证头写入前
      afterAuth: (config) => config, // 认证头写入后、发送前
    },
    response: {
      beforeUnwrap: (response) => response, // 原始 AxiosResponse
      afterSettled: (response) => response, // 解包后的 data / NormalizedError
    },
  },
});
```

- 执行顺序由插件按 axios 的 LIFO / FIFO 规则注册，完整链路见 [API.md 的拦截器一节](./docs/API.md) 与 [docs/client.md](./docs/client.md)，业务不需要关心注册方向。
- 刷新重放会再次经过业务拦截器：重放时 `config._retry === true`，非幂等副作用逻辑请据此跳过。
- `response.beforeUnwrap` 按 HTTP 尝试执行，会看到**将被刷新的那个 401** 与重放结果；`response.afterSettled` 只看到最终结果，且同一逻辑请求只回调一次（内层重放链结算后外层链跳过）；`logger` 请求日志按每次 HTTP 尝试输出、最终响应日志只输出一次。详见 [API.md](./docs/API.md) 与 [docs/client.md](./docs/client.md)。

### Q：为什么 `beforeUnwrap` 和 `afterSettled` 看到的 `response` 一样？

`unwrap` 是**原地改写同一个 `AxiosResponse`**：把 `response.data` 替换为信封的 `data`，并把 `{ code, message }` 写进不可枚举的 `response.envelope`。两个插槽拿到的是同一个对象引用，因此保留引用稍后再看、或 `console.log(response)` 后展开，看到的都是最终状态，会显得「解包前后一样」。

要在拦截器**执行时立即序列化或拷贝**，不能留对象引用：

```ts
interceptors: {
  response: {
    beforeUnwrap: (res) => {
      const snapshot = JSON.stringify(res.data); // 立即快照
      console.log("before:", snapshot);
      return res;
    },
    afterSettled: (res) => {
      console.log("after:", JSON.stringify(res.data), res.envelope);
      return res;
    },
  },
}
```

- 判据：`afterSettled` 里 `res.envelope !== undefined` 说明解包已发生；为 `undefined` 则说明响应没被识别成信封，需检查 `unwrap.fields` / `unwrap.adapter`。
- 需要解包前的 `code` / `message` 时读 `res.envelope`，不要拿 `res.data` 前后比较。
- 需要一份不受后续改写影响的原始信封时，自行 `structuredClone(res.data)`。

细节见 [docs/client.md](./docs/client.md) 与 [API.md 的 unwrap 规则与 `afterSettled` 各场景可读字段](./docs/API.md)。

### Q：刷新用的 HTTP 实例可以自定义吗？

可以，有两种方式：

1. `refreshInstance` 传入自己的 axios 实例——插件只往它上面追加解包 / 归一化 / 日志拦截器，不改它的 `defaults`；
2. `refreshInterceptors` 在内部创建的刷新实例上声明插槽：`request`、`response.beforeUnwrap`、`response.afterSettled`。

```ts
import axios from "axios";
createHttp({
  baseURL: "/api",
  refreshInstance: axios.create({ baseURL: "/auth", timeout: 10_000 }),
  refreshInterceptors: {
    request: (config) => {
      config.headers.set("X-Refresh-Trace", "1");
      return config;
    },
    response: { beforeUnwrap: (r) => r, afterSettled: (r) => r },
  },
});
```

- 刷新实例**不挂 JWT / API Key**，否则刷新请求返回 401 会再触发一次刷新，形成 401 递归。
- 刷新链上的插槽抛错会让本次刷新失败并进入冷却，只适合做加 header、埋点这类轻量处理。
- 不要在 `response.afterSettled.onRejected` 里吞掉错误或改写成成功响应：刷新结果会被当作 `AuthTokens` 解析，改写会污染会话。

### Q：如何自定义「什么失败算认证失效」？

用 `refreshWhen` 判定，默认规则是 HTTP `401` 或业务码 `401`：

```ts
createHttp({
  refreshWhen: ({ status, code }) =>
    status === 401 || code === 10001 || code === "TOKEN_EXPIRED",
});
```

`AuthFailure` 的 `status` 只在 HTTP 错误时有值，`code` 只在业务失败（HTTP 2xx）时有值。网络错误、超时、取消不进入判定，断网不会误触发刷新；`refreshWhen` 抛错按 `false` 处理。

### Q：为什么 POST 收到 401 不会自动重放？

自动重放默认只对幂等 method（`GET` / `HEAD` / `OPTIONS`）开启，避免订单、支付类请求重复提交。需要时在实例上开 `retryOnUnauthorized: true`，或对单个请求传 `retryUnauthorized: true`（推荐，风险面更小）。注意流式 body（`ReadableStream` / Node Stream）和已 `abort` 的请求即使开启也不会重放。典型场景与跨域认证的组合用法见 [API.md 的「业务场景：跨域认证与重放」](./docs/API.md)。

### Q：刷新失败会自动登出吗？

不会。刷新失败只派发 `invalid` / `refresh-failed`，是否跳转登录页由业务订阅事件决定。自 `0.7.0` 起，`invalid` 的 payload 带脱敏的 `error` 与 `recoverable`，可以区分「网络抖动」和「服务端权威失效」（示例见 3.2.4）。默认规则：`unauthorized` 失败为 `false`；`proactive` / `bootstrap` 的 network / timeout / HTTP >= 500 为 `true`。需要把「401 后刷新超时」也视为可自愈时，传 `isRecoverableError` 覆盖判定。

### Q：多个 Tab 同时过期会刷新几次？

自 `0.7.0` 起，启用持久化时会用 Web Locks 做同源同存储的刷新互斥：一个 tab 刷新成功后，其他 tab 在锁内重读到更新的快照，直接采纳、不再发请求。锁名由 `storage.key` 派生，`storage: false` 时默认关闭，可用 `refreshLockName` 覆盖或传 `false` 关闭。限制：`navigator.locks` 只在安全上下文（https / localhost）可用；SSR、旧浏览器或不支持时自动回退为原来的「各 tab 各自刷新」，不会报错。

### Q：跨域绝对 URL 为什么不带认证头？怎么放行？

绝对 URL 与 `baseURL` 不同源时，默认不注入 JWT / API Key，也不会因它的 401 触发刷新（防凭据泄露到第三方）。只对可信目标放行：

```ts
// 只放行这一次请求，实例其余跨域请求仍不带凭据
await http.get("https://files.example.com/api/list", {
  allowCrossOriginAuth: true,
});

// 实例级已放行时，也可以对个别请求收紧
await http.get("https://third-party.example.com/ping", {
  allowCrossOriginAuth: false,
});
```

放行后请求会真实携带 `Authorization` 或 `X-Api-Key`，目标域名必须可信；`options.headers` 中的静态头不受 origin 过滤。SSR 无 `location` 且 `instance` 无 `baseURL` 时无法判定 origin，绝对 URL 一律按跨域处理。更多场景见 [API.md 的「业务场景：跨域认证与重放」](./docs/API.md)。

### Q：`storage: false` 时跨 tab 同步和刷新锁还有吗？

没有。没有持久化适配器就没有跨 tab 共享状态：`storage` 事件不会触发同步，Web Locks 刷新锁默认关闭；显式传 `refreshLockName` 字符串也不会生效，开发环境会给出一条提示。

### Q：为什么路由守卫里 `isAuthenticated()` 一直是 `false`？

请检查是否使用了 `jwt: false`（仅 API-KEY 模式）且没有手动调用 `session.login` / `setTokens`。该模式下 `session` 保持 `anonymous`，应使用业务自身的登录标志做守卫（见 3.2.2 / 3.3.5）。JWT 模式下则确认 `restore()` 已在守卫生效前 `await` 完成，以及 storage 配置未被清空。

### Q：SSR / 单元测试需要注意什么？

- 在 `restore()` 完成后再挂载 / 首次导航；
- 请求结束、应用卸载或测试结束时调用 `dispose()`，避免定时器、存储订阅与刷新 inflight 残留；
- `store` 里保存的是镜像视图，跨请求不要共享模块级 `Session`（每个 SSR 请求应独立实例化客户端，或在请求结束后 `dispose()`）；
- `localStorage` / `window` 不可用时自动降级为不持久化；`navigator.locks` 不可用时自动跳过跨 tab 锁。

Vitest / 单元测试中建议直接用 `adapter` 模拟传输，并关闭真实超时定时器：

```ts
import { afterEach, expect, test } from "vitest";
import { createHttp } from "@vueboot/http";

const client = createHttp({
  baseURL: "/api",
  storage: false,
  refreshTimeoutMs: 0, // 避免刷新超时定时器残留
  adapter: async (config) => ({
    data: { code: 0, data: { id: "u1" }, message: "ok" },
    status: 200,
    statusText: "OK",
    headers: {},
    config,
  }),
});

afterEach(() => client.dispose());

test("解包后直接拿到 data", async () => {
  const { data } = await client.http.get("/user/me");
  expect(data).toEqual({ id: "u1" });
});
```

### Q：如何取消请求、避免搜索框 / 分页竞态？

接口函数接受 `signal`，用 `AbortController` 在组件卸载或发起新请求前 abort；配合请求序号丢弃过期响应，取消错误（`kind: "canceled"`）静默忽略即可。完整 composable 示例见 3.4.7。注意取消只影响客户端，服务端可能已处理写请求。

### Q：文件上传 / 下载怎么写？

上传用 `FormData` 且**不要**手动设置 `Content-Type`，大文件按请求覆盖 `timeout`；下载用 `responseType: "blob"`，二进制响应自动跳过解包，用完 `URL.revokeObjectURL`。完整示例与二进制错误体处理见 3.4.6。

### Q：为什么全局错误提示（toast）在 401 重放时弹了两次？

不会。重放时内层链完成后会登记最终结果，外层链跳过重复结算，`response.afterSettled` 对同一逻辑请求只触发一次；`logger` 的请求日志按每次 HTTP 尝试输出，最终响应日志只输出一次。若仍出现重复提示，请检查是否在多个插槽 / 封装层重复注册了提示逻辑（见 3.1.6 与「为什么 `beforeUnwrap` 和 `afterSettled` 看到的 `response` 一样？」）。

### Q：跨 tab 登录 / 切换账号后，Pinia 里的用户信息没有更新？

`session` 同步的只是 token 与会话视图，不包含业务 `profile`。其他 tab 登录 / 刷新会派发 `reason: "external-sync"` 的 `login` / `refresh`，登出会派发 `clear`；业务应在这些事件中清空并重新加载用户信息，或监听 `sessionId` 变化触发重载（见 3.4.3 与 [docs/cross-tab.md](./docs/cross-tab.md)）。

### Q：切换账号后，上一个账号发起的耗时操作结果返回了，怎么避免展示给新账号？

以 `sessionId` 作为当前用户身份的 key：耗时操作发起时捕获身份，结果落地前再次比对，变化就丢弃。

```ts
import { session } from "@/api/http";

const sessionIdAtStart = session.getSessionId();
const result = await exportReport(); // 导出、批量提交、长轮询等耗时操作

if (sessionIdAtStart !== session.getSessionId()) {
  return; // 身份已切换：丢弃结果，不写入 store / 界面，不弹 toast、不跳转
}
applyResult(result);
```

- 登录状态下发起的操作直接比较 `session.getSessionId()` 即可；若允许匿名发起，需用业务侧身份纪元覆盖「匿名 → 登录 → 登出」往返，见 [docs/session.md](./docs/session.md#sessionid-与-version-工作机制)。
- 取消请求（`cancelKey` / `AbortController`）只是优化，不能替代落地前的身份比对；WebSocket、定时器、本地解析等同样适用。
- 内置 JWT 插件已阻止旧请求被重放到新会话；`sessionId` 是客户端标识，不能作为服务端鉴权依据。完整机制与场景见 [docs/session.md](./docs/session.md#sessionid-与-version-工作机制)。

### Q：为什么启动时没有收到 `hydrate` / `login` / `invalid` 事件？

事件只派发给当时已注册的监听器，不会补发。`restore()` 期间的 `hydrate` 与 `bootstrap` 刷新事件若早于业务订阅，就不会被收到；首屏状态请读 `RestoreResult` 与 `getViewState()`，需要在启动阶段处理的事件请在 `restore()` 之前注册订阅（见 3.2.2 的订阅时机提醒）。

### Q：持久化的 token 可以加密吗？

可以，通过 `storage.serializer` 自定义同步加解密；但客户端加密只能提高攻击成本，无法抵御同源 XSS，长期凭据优先放 httpOnly cookie（`strategy: "omit"`），详见 [docs/cross-tab.md](./docs/cross-tab.md) 与 3.4.8 安全落地建议。

## 5 接口和 API 文档

- **接口参考**：[API.md](./docs/API.md) —— 完整选项表、函数签名、返回值、事件、执行顺序、错误形状、边界条件与版本标注。
- **设计说明**：[docs/design.md](./docs/design.md)、[自定义客户端](./docs/client.md)、[Session 管理](./docs/session.md)、[事件订阅](./docs/events.md)、[跨 Tab 状态管理](./docs/cross-tab.md)。
- **项目总览**：[VueBoot](../../README.md) —— 五个包的安装与设计原则。
- **完整示例**：[Vant 移动端骨架](../../example/vueboot-vant-skeleton/README.md)。

### 会话与事件速查

本节内容只适用于 JWT 模式；仅 API-KEY 且未手动调用 `session.login` / `setTokens` 时，`session` 保持 `anonymous`，下面的状态表与事件表都不适用（见 [API.md](./docs/API.md)）。

`TokenStatus` 五态（`session.getStatus()`；路由守卫用 `session.isAuthenticated()`，`valid` / `expiring` / `unknown` 返回 `true`）：

| 状态 | 一句话 |
| --- | --- |
| `anonymous` | 无任何 token |
| `valid` | 有 accessToken 且未临近过期 |
| `expiring` | 剩余时间 ≤ 阈值（默认 60s），仍视为已登录 |
| `expired` | 有 accessToken 但已过期；或无 accessToken 但有 refreshToken |
| `unknown` | 有 accessToken 但没有 `expiresAt`，交给 401 兜底 |

八个事件（`session.on(type, listener)` 返回取消函数）：

| 事件 | 一句话 |
| --- | --- |
| `hydrate` | 从持久化恢复成功 |
| `login` | 从无 token 到有 |
| `refresh` | 已有 token 被替换（含跨 tab 同步） |
| `expire` | accessToken 到期，按 `expiresAt` 精确调度，只派发一次 |
| `invalid` | 会话被判定失效（如服务端 401 刷新失败）；payload 带 `error` 与 `recoverable`，可区分瞬态失败 |
| `clear` | 手动或外部登出 |
| `change` | 现有会话状态事件的总汇事件；时间边界本身不触发，accessToken 到点时仍由原有的 `expire` 事件照常追加一次 |
| `refresh-failed` | 任意刷新失败，payload 带 `error`、`recoverable` 与 `reason` |

### 测试覆盖率

`pnpm test:coverage` 最近一次全量结果：

| 语句 | 分支 | 函数 | 行 |
| --- | --- | --- | --- |
| 98.71% | 95.31% | 98.91% | 99.64% |

在仓库根目录执行 `pnpm test:coverage` 可复现；低于 `vitest.config.ts` 的阈值时命令失败。