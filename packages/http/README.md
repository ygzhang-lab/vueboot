# @vueboot/http — 单入口 HTTP 客户端

> 基于 Axios 的状态化 HTTP 客户端，开箱即用。插件只负责**事件、会话状态、持久化与刷新编排**；
> 业务层负责**接口配置、刷新请求、token 字段适配**，其余装配全部由 `createHttp` 收口。

依赖：`axios` 1.x；本模块不依赖 Vue。导入：`import { createHttp } from "@vueboot/http"`。

---

## 特性

| 能力 | 说明 |
| --- | --- |
| 🎯 **单入口** | 以 `createHttp` 为唯一装配入口，一次产出 `http` / `refreshHttp` / `session` |
| 🔐 **JWT** | 请求注入、临近过期主动刷新、幂等重放、并发去重、会话代际守卫 |
| 🔑 **API Key** | 可选；自定义头（默认 `X-Api-Key`）或 Authorization |
| 💾 **持久化** | `same` / `omit`（httpOnly cookie）/ `separate` 三种策略，支持自定义序列化 |
| 🔄 **静默恢复** | `session.restore()` 完成水合、跨 tab 同步、过期调度与启动刷新 |
| 📡 **细粒度事件** | `hydrate` / `login` / `refresh` / `expire` / `invalid` / `clear` / `change` / `refresh-failed` |
| 🧩 **拦截器插槽** | 业务不直接操作 axios；插件按固定顺序注册业务前后置拦截器 |
| 📦 **响应解包** | `{ code, message, data }` 自动解包为业务数据 |
| 🧯 **错误归一化** | 网络 / 超时 / HTTP / 业务 / 取消统一为 `NormalizedError` |

---

## 快速开始

```ts
import { createHttp } from "@vueboot/http";

export const { http, refreshHttp, session } = createHttp({
  baseURL: "/api",
  timeout: 15_000,
  storage: { key: "app.auth", strategy: "same" },

  // 业务只提供「怎么刷新」，返回标准 AuthTokens（expiresAt / expiresIn 单位是秒）
  refresh: async ({ http, refreshToken, signal }) => {
    const { data } = await http.post(
      "/auth/refresh",
      refreshToken ? { refreshToken } : {},
      { signal, skipAuth: true },
    );
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      tokenType: data.token_type,
      expiresIn: data.expires_in,
      refreshExpiresIn: data.refresh_expires_in,
    };
  },
});
```

```ts
// 启动
await session.restore();

// 登录成功：业务完成字段适配后交标准信封
session.login(tokens);

// 登出：是否调用退出接口由业务决定
session.logout();
```

---

## Session

推荐通过 `createHttp` 产出的 `session` 使用会话能力。`Session` 类同样从包入口导出，可以 `new Session({ refresh, storage, refreshTimeoutMs, ... })` 单独实例化（例如只想要会话状态、不装配 axios，或用于测试），构造参数类型为 `SessionOptions`。

### 状态

| 状态 | 条件 | `isAuthenticated()` |
| --- | --- | --- |
| `anonymous` | 无任何 token | ❌ |
| `valid` | 有 accessToken，未到 `expiresAt` | ✅ |
| `expiring` | 剩余时间 ≤ 阈值（默认 60s） | ✅ |
| `expired` | 有 accessToken 但已过期 | ❌ |
| `unknown` | 有 accessToken 但无 `expiresAt` | ✅（交给 401 兜底） |

`expiresAt` / `expiresIn` 的单位是**秒**；`refreshBeforeExpirationMs` / `refreshTimeoutMs` 是**毫秒**。

### refreshToken 自身有效期

部分后端会给 refreshToken 单独设置有效期，可与 accessToken 不同：

```ts
session.login({
  accessToken: "a",
  refreshToken: "r",
  expiresIn: 7_200,          // accessToken 2 小时
  refreshExpiresIn: 2_592_000, // refreshToken 30 天
  // 或 refreshExpiresAt: 绝对秒级时间戳（优先级更高）
});
```

| 状态 | 条件 |
| --- | --- |
| `missing` | 本地没有 refreshToken（cookie 模式或未登录）；cookie 模式下若登录响应仍下发了 refreshToken，则按本地值计算 |
| `valid` | 有到期时间且未到 |
| `expiring` | 剩余时间 ≤ 阈值（默认 60s） |
| `expired` | 已到 `refreshExpiresAt` |
| `unknown` | 后端未下发 refreshToken 过期时间 |

**语义**

- 非 cookie 模式下 refreshToken 已过期时，`refresh()` 直接失败（不发起网络请求），按会话失效派发 `invalid`。
- 轮换 refreshToken 的响应若只给新 token、没给新过期时间，旧过期时间会被清空（避免沿用上一个 token 的时间）。
- 只续期 accessToken、不轮换 refreshToken 时，已有的 refresh 过期时间会保留。
- cookie 模式以浏览器 cookie 为准，插件不做本地过期拦截。

### 常用方法

| 方法 | 说明 |
| --- | --- |
| `restore()` | 水合 + 安装跨 tab / 过期调度 + 按状态静默刷新，返回 `RestoreResult` |
| `probe()` | cookie 模式按需探测；非 cookie 模式等价于 `restore()` |
| `login(tokens)` | 写入登录 token，派发 `login` |
| `logout()` | 本地清理，派发 `clear` |
| `refresh(reason?)` | 手动刷新（`proactive` / `unauthorized` / `bootstrap`） |
| `getStatus()` / `isAuthenticated()` / `getSnapshot()` / `getAccessToken()` | 读取 |
| `getSessionId()` | 当前登录会话标识（跨账号重放守卫使用） |
| `getRefreshTokenStatus()` / `isRefreshTokenExpired()` | refreshToken 自身状态 / 是否过期 |
| `updateTokens(partial)` | 调试 / 局部更新（要求已有 accessToken） |
| `on(type, listener)` | 订阅事件，返回取消函数 |
| `resetCooldown()` | 清除刷新失败冷却（调试 / 立即重试） |
| `dispose()` | 停止定时器、注销存储订阅与监听、中止在途刷新（测试 / 销毁，终态） |

### restore() 返回值

`RestoreResult` 把「身份是否可用」和「刷新是否成功」拆成两个维度：

| 字段 | 说明 |
| --- | --- |
| `status` | `anonymous`（无 token）/ `authenticated`（有可用 token，含刷新失败但仍可用）/ `refreshed`（刷新成功且可用）/ `expired`（有 token，但 accessToken 已不可用） |
| `tokenStatus` | 当前 token 状态：`anonymous` / `valid` / `expiring` / `expired` / `unknown` |
| `refresh` | `not-needed` / `no-handler` / `no-token` / `succeeded` / `failed` |
| `authenticated` | 等价于 `isAuthenticated()`，业务判断能否访问受保护页面应使用它 |
| `error` | `refresh` 为 `failed` / `no-handler` / `no-token` 时的原始错误 |

> 不要用 `status === "expired"` 推断“刷新失败”：刷新失败但 token 仍在有效期时，
> `status` 为 `authenticated`、`refresh` 为 `failed`，会话继续可用，等真正过期后由 401 兜底。

### 事件

| 事件 | 触发时机 |
| --- | --- |
| `hydrate` | 从持久化恢复成功 |
| `login` | 从无 token 到有 |
| `refresh` | 已有 token 被替换（含跨 tab 同步） |
| `expire` | accessToken 到期（按 `expiresAt` 精确调度，只派发一次） |
| `invalid` | 被显式标记失效：服务端 401 刷新失败，或 proactive / bootstrap 刷新失败且 accessToken 已不可用 |
| `clear` | 手动登出或外部登出 |
| `change` | 任意状态变更（总汇事件） |
| `refresh-failed` | 任意刷新失败，payload 带 `error` 与 `reason` |

---

## 刷新契约

业务通过 `refresh` 回调提供刷新实现，通过 `refreshWhen` 决定**什么失败算认证失效**：

```ts
interface AuthFailure {
  status?: number;                    // HTTP 状态码；业务码失败时为 undefined
  code?: number | string;             // 解包后的业务码；HTTP 错误时为 undefined
  message: string;
  data?: unknown;                     // 原始响应体 / 信封
  config: InternalAxiosRequestConfig;
}

refreshWhen?: (failure: AuthFailure) => boolean | Promise<boolean>;
```

默认规则：`status === 401 || String(code) === "401"`。自定义示例：

```ts
// 自定义业务码
refreshWhen: ({ status, code }) =>
  status === 401 || code === 10001 || code === "TOKEN_EXPIRED",

// 网关：HTTP 200 + 特定标记（信封装配器把该响应判为失败时）
refreshWhen: ({ status, data }) =>
  status === 401 || (data as { relogin?: boolean })?.relogin === true,
```

**不会进入判定**：网络错误、超时、取消、`skipAuth` / `skipRefresh` 请求、已重放一次的请求（`_retry`）。
只有「拿到了响应」（HTTP 错误）或「解包判定为业务失败」才会调用 `refreshWhen`，因此自定义判定不会因断网 / 超时误触发刷新。

刷新回调会拿到本次原因：

```ts
refresh: async ({ http, refreshToken, signal, reason }) => {
  // reason: 'bootstrap' | 'proactive' | 'unauthorized'
  ...
}
```

判定为 `true` 后：

1. 若已有刷新在途，合并（`inflight` 单飞）。
2. 刷新成功 → 写回 token、派发 `refresh`，**幂等请求**带新 token 重放（最多一次）。
3. 刷新失败 → **保留原始错误**交给业务；按规则派发 `invalid`，冷却期内不再重试。
4. 刷新请求走独立的 `refreshHttp` 实例，不会递归触发 401。

### 重放与幂等性

自动重放只对幂等 method（`GET` / `HEAD` / `OPTIONS`）开启：

- `POST` / `PUT` / `PATCH` / `DELETE` 默认**不自动重放**，避免订单、支付等请求重复提交：
  HTTP 401 会刷新 token 但返回原错误；默认规则命中的业务码 401（HTTP 200 + `code: 401`）
  不刷新也不重放（更可能是业务拒绝）。
  需要自动重放时在 `createHttp` 传 `retryOnUnauthorized: true`，或对单个请求传
  `retryUnauthorized: true`。
- 自定义 `refreshWhen` 明确判定业务码 401 时会刷新，但非幂等请求依旧不重放。
- body 是 `ReadableStream` / Node Readable、或请求已被 abort 时不会重放，直接返回原始错误。
- 刷新返回时会话 `sessionId` 变化（跨 tab 重新登录）则放弃重放，避免拿新账号的 token 执行旧请求；
  同一会话内的普通刷新（`sessionId` 不变）仍会重放。

**主动刷新不经过 `refreshWhen`**：临近 `expiresAt`（默认 60s）时由插件自行决定。

刷新结果未提供 `expiresAt` / `expiresIn`、且上一次的 `expiresAt` 仍在未来时，沿用旧值，
避免会话退化为 `unknown` 后不再主动刷新；旧值已经过去时保留 `unknown`，不会在刷新成功后
立即派发 `expire`。刷新回调应尽量返回 `expiresIn`。

### 冷却

- `proactive` 失败：3s 冷却，不影响 401 刷新。
- `unauthorized` / `bootstrap` 失败：10s 冷却；`bootstrap` 本身可绕过冷却重试。
- 并发刷新共享同一次请求；失败时按**所有参与原因**分别记录冷却，`refresh-failed` 的
  `reason` 会用 `+` 汇总（如 `proactive+unauthorized`）。
- 任意一次刷新成功、重新登录、跨 tab 同步到新 token 都会清空冷却。

---

## 拦截器插槽

业务不要在 axios 实例上直接注册拦截器，改为在初始化时声明：

```ts
createHttp({
  interceptors: {
    request: {
      beforeAuth: (config) => config,   // 认证头写入前
      afterAuth: (config) => config,    // 认证头写入后、发送前
    },
    response: {
      beforeUnwrap: (response) => response, // 原始 AxiosResponse
      afterSettled: (response) => response, // 解包后的 data / NormalizedError
    },
  },
});
```

**执行顺序**

```text
静态 headers 作为实例 defaults 在拦截器前合并
请求：logger → request.beforeAuth → api-key → jwt → request.afterAuth
响应：response.beforeUnwrap → unwrap → jwt → error-normalizer → logger → response.afterSettled
```

- 请求链 LIFO、响应链 FIFO 的注册顺序由插件计算，业务不需要关心。
- 刷新重放会再次经过业务拦截器；重放时 `config._retry === true`，非幂等逻辑应据此跳过。
- `response.beforeUnwrap` 会看到将被刷新的 401；`response.afterSettled` 只看到最终结果。
- 传入自定义 `instance` 时，实例上已有的拦截器不受插件控制，推荐传干净实例。

### 刷新实例插槽 `refreshInterceptors`

`interceptors` 只作用于 `http`（带认证的主实例）。刷新请求走独立的 `refreshHttp`，
它同样支持声明式插槽，只是**没有认证段**（不挂 JWT / API Key，避免 401 递归）：

```ts
createHttp({
  refreshInterceptors: {
    request: (config) => {
      config.headers.set("X-Refresh-Trace", "1"); // 只在刷新请求上生效
      return config;
    },
    response: {
      beforeUnwrap: (response) => response, // 原始 AxiosResponse
      afterSettled: (response) => response, // 解包后的数据 / NormalizedError
    },
  },
});
```

**执行顺序**

```text
请求：logger → refreshInterceptors.request
响应：refreshInterceptors.response.beforeUnwrap → unwrap → error-normalizer → logger → refreshInterceptors.response.afterSettled
```

- 插槽同时作用于刷新回调与业务直接用 `refreshHttp` 发出的请求；`dispose()` 会一并注销。
- **不要在 `afterSettled.onRejected` 里吞掉错误或改写成成功响应**：刷新结果会被当作
  `AuthTokens` 解析，改写会污染会话。
- 刷新链上的插槽抛错会让本次刷新失败并进入冷却，只适合做加 header、埋点这类轻量处理。

---

## 存储

| 策略 | 说明 |
| --- | --- |
| `same`（默认） | accessToken + refreshToken 同 key |
| `omit` | 不落盘 refreshToken，走 httpOnly cookie；自动开启 `withCredentials`，匿名时 `probe()` 会尝试刷新 |
| `separate` | refreshToken 单独 key，主 key 失效时仍可用遗留 refreshToken 恢复 |

```ts
createHttp({
  storage: {
    key: "app.auth",       // 默认
    strategy: "same",
    maxAgeMs: 30 * 24 * 3600 * 1000, // 默认 30 天；0 不校验
    serializer: { /* 可加密，必须同步 */ },
  },
});
```

- `storage: false` 表示纯内存，不持久化。
- 无 `localStorage`（SSR / 隐私模式）时自动降级为不持久化。
- 写入带 `_savedAt`；缺少该字段、超过 `maxAgeMs`，或时间比当前晚超过 60s（时钟篡改）
  的数据按无效处理（`maxAgeMs: 0` 表示完全不校验）。
- **持久化快照必须当作不可信输入**：同源脚本可以改写 `localStorage`，请按
  `strategy: "omit"` + httpOnly cookie 的方案评估安全边界（见下方「安全边界」）。
- 多 tab 通过 `storage` 事件同步，版本号守卫防止旧状态回退；只同步适配器绑定的存储区域
  （`localStorage` / `sessionStorage` 同名 key 不会互相触发）。
- 自定义 `serializer` 导出 `jsonTokenSerializer` 可复用默认 JSON 编解码。

---

## 响应与错误

默认按 `{ code, message, data }` 解包，兼容 `CODE` / `msg` / `MSG` / `DATA`。
业务码只接受数字或字符串，默认 `0` / `200`（含字符串形式）为成功。
无可用业务码的响应（文件流、第三方接口）原样透出。

```ts
createHttp({
  unwrap: {
    fields: { code: ["code", "CODE"], message: ["message", "msg"], data: "data" },
    // 或 adapter: (body) => envelope | null
  },
});
```

`NormalizedError`：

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

| `kind` | 触发条件 |
| --- | --- |
| `business` | HTTP 2xx 但业务码失败 |
| `canceled` | `AbortSignal` 取消 |
| `timeout` | axios 超时 |
| `network` | 无响应（断网 / DNS / CORS） |
| `http` | 收到非 2xx 响应 |
| `unknown` | 非 axios 错误或拦截器内部错误 |

### afterSettled 能拿到什么

| 场景 | 可读字段 |
| --- | --- |
| 成功 | `response.data` 是解包后的业务数据；原始信封保存在不可枚举的 `response.envelope = { code, message }` |
| 业务失败（HTTP 2xx + code 非成功） | `NormalizedError.kind = "business"`、`code`、`message`、`raw`（原始信封） |
| HTTP 失败 | `NormalizedError.kind = "http"`、`status`、`message`（二进制错误体会先尝试解析 JSON）；`code` 通常为 `undefined`，原始响应体在 `raw.response.data` |
| 二进制 / 流响应 | `response.data` 为原始 Blob / ArrayBuffer；没有 `envelope` |
| 请求被跳过解包 | `skipUnwrap` / adapter 返回 null 时，`response.data` 为原始响应体 |

```ts
interceptors: {
  response: {
    afterSettled: {
      onFulfilled: (response) => {
        console.info(response.envelope?.code, response.envelope?.message);
        return response;
      },
      onRejected: (error) => {
        const normalized = error as NormalizedError;
        console.warn(normalized.code, normalized.message);
        return Promise.reject(error);
      },
    },
  },
}
```

---

## 非 JSON 响应（图片 / 视频 / 文件流）

`unwrap` 会自动跳过以下响应，按原始数据透出：

- `responseType` 为 `blob` / `arraybuffer` / `stream`
- 响应体本身是 `Blob` / `ArrayBuffer` / TypedArray / `ReadableStream`
- `config.skipUnwrap === true`

```ts
// 图片 / 下载文件
const { data } = await http.get<Blob>("/avatar", { responseType: "blob" });
const url = URL.createObjectURL(data);

// 二进制解析
const { data: buffer } = await http.get<ArrayBuffer>("/export", {
  responseType: "arraybuffer",
});

// 第三方接口 / 特殊协议，响应里恰好有 code 字段但不是信封
const { data: raw } = await http.get("/third-party", { skipUnwrap: true });
```

错误响应体是二进制时（`responseType: "blob"` 的 4xx / 5xx），错误归一化会异步尝试解析其中的 JSON 信封：

- 能解析出 `message` / `msg` → `NormalizedError.message` 使用后端文案；
- 图片等非文本 Blob 不会被当成文案，回退为「请求失败（status）」。

浏览器端视频播放建议直接用 `<video :src>` / HLS 播放器，不要经过 axios；
`responseType: "stream"` 只适用于 Node 等服务端环境。

## API 参考

### `createHttp(options)`

| 选项 | 说明 |
| --- | --- |
| `baseURL` | 未传 `instance` 时必填 |
| `timeout` | 默认 15s |
| `headers` | 静态默认头（写入实例 defaults）；请求级同名头优先，认证头仍会覆盖同名项 |
| `withCredentials` | 默认由 `cookieMode` 推导 |
| `cookieMode` | refreshToken 只走 httpOnly cookie；默认由 `strategy: "omit"` 推导，也可在不落盘时单独开启 |
| `instance` | 自定义主实例；插件只追加拦截器。`baseURL` / `timeout` / `withCredentials` 不会覆盖该实例的 `defaults`，由实例自身决定（显式传入 `adapter` 会写入 `instance.defaults.adapter`，显式传入 `headers` 会合并进 `instance.defaults.headers.common`；同一实例不要共享给 headers 不同的多个客户端） |
| `refreshInstance` | 自定义刷新实例；插件只追加解包 / 归一化 / 日志 |
| `adapter` | 同时挂到主实例与内部创建的刷新实例；传入 `instance` 时写入 `instance.defaults.adapter`（测试 / 特殊传输） |
| `allowCrossOriginAuth` | 允许向与 `baseURL` 不同源的绝对 URL 注入 JWT / API Key，默认 `false` |
| `retryOnUnauthorized` | 允许非幂等请求在 401 后自动重放，默认 `false` |
| `storage` | `false` 或存储配置 |
| `jwt` | `false` 关闭 JWT 注入 |
| `refresh` | 刷新回调，`({ http, refreshToken, signal, reason }) => Promise<AuthTokens>` |
| `refreshWhen` | 被动刷新判定 |
| `refreshBeforeExpirationMs` | 主动刷新阈值，默认 60s |
| `refreshTimeoutMs` | 刷新超时，默认 10s |
| `refreshCooldownMs` | unauthorized / bootstrap 失败冷却，默认 10s |
| `proactiveCooldownMs` | proactive 失败冷却，默认 3s |
| `apiKey` | `{ getApiKey, transport, headerName, authorizationScheme }`；`getApiKey` 抛错时请求以 `kind: "unknown"` 失败 |
| `unwrap` | 信封字段 / 函数适配 |
| `logger` | `HttpLogger`，刷新实例自动派生 `child("refresh")`；日志实现抛错会被隔离，不影响请求 |
| `interceptors` | 业务拦截器插槽，作用于 `http` 主实例 |
| `refreshInterceptors` | 业务拦截器插槽，作用于 `refreshHttp` 刷新实例；只有 `request` / `response.beforeUnwrap` / `response.afterSettled`，不提供认证段插槽 |

返回值：

```ts
{
  http: AxiosInstance;        // 带认证
  refreshHttp: AxiosInstance; // 无认证，供刷新回调使用
  session: Session;
  dispose(): void;
}
```

`apiKey.transport = "authorization"` 与 JWT 同时启用会直接抛错。

### 包入口导出

值导出只有四个：

| 导出 | 说明 |
| --- | --- |
| `createHttp` | 唯一装配入口，返回 `{ http, refreshHttp, session, dispose }` |
| `Session` | 会话类（值导出）。`createHttp` 产出的 `session` 与 `new Session(options)` 是同一个类，可脱离 axios 单独实例化 |
| `toErrorText` | 把任意错误归一化为可展示文案 |
| `jsonTokenSerializer` | 默认 token 序列化器 |

类型导出包含 `CreateHttpOptions`、`SessionOptions`、`SessionRefresh`、`SessionStorage`、`AuthTokens`、`NormalizedError`、`HttpLogger` 等；`SessionOptions.refresh` 的类型即 `SessionRefresh`。`createSessionStorage`、各 plugin 工厂函数、`resetDevWarnings` 属内部实现，不从入口导出。

---

## 边界

- 仅 Axios；不做 Fetch 抽象（`Session` 与传输无关，可另建 fetch 适配）。
- 空字符串 token（`accessToken` / `refreshToken` / `tokenType`）按「未提供」处理，不会生成 `Authorization: "Bearer "`。
- 快照 `version` 取 `max(上一版本 + 1, Date.now())`，跨 tab 冲突检测依赖各端系统时间大致同步；回拨时钟极端情况下旧快照可能被忽略（不会覆盖新会话）。
- 不自动登出：刷新失败只派发 `invalid`，是否跳转由业务订阅决定。
- 不在 `session` 中存业务用户信息（如 profile），那是 Pinia 的职责。
- 业务 token 字段适配放在使用方（DTO mapper / token adapter），本包只认 `AuthTokens`。

## 请求级开关

```ts
http.get("/public", { skipAuth: true });     // 不注入 JWT，也不触发刷新
http.get("/probe", { skipRefresh: true });   // 注入 JWT，但 401 不刷新
http.get("/machine", { skipApiKey: true });  // 不注入 API Key
http.get("/third-party", { skipUnwrap: true }); // 响应里有 code 字段但不是信封
http.post("/orders", data, { retryUnauthorized: true }); // 显式允许非幂等重放
```

`skipRefresh` 用于「需要认证但失败不应改变会话」的请求（探活、预检、单次校验）；
`skipUnwrap` 用于第三方接口或文件流，避免被 `{ code }` 误判为业务信封。

## 安全边界

- **跨域绝对 URL**：`http.get("https://other.example.com/x")` 会绕过 `baseURL`，默认**不注入**
  JWT / API Key，也不会因它的 401 触发刷新。确需携带认证时传 `allowCrossOriginAuth: true`
  （请先确认目标可信）。
- **无法判定 origin**：`instance` 未设置 `baseURL` 且 SSR 没有 `location` 时，绝对 URL 无法
  判定同源，会按跨域处理（认证头静默不注入）。这类接入请显式设置 `baseURL`，或确认目标可信后
  开启 `allowCrossOriginAuth`。
- **开发期警告**：两处触发条件不同——装配期只提示「`baseURL` 本身是绝对 / 协议相对地址
  （如 `//api.example.com`）却解析不出 origin」，属配置缺陷；相对 `baseURL`（如 `/api`）在
  node / SSR / 测试环境没有 `location` 是正常配置，**不再提示**。请求期在跨域绝对 URL 且确有
  accessToken 时提示「未注入认证头」。两处都在非生产构建输出一次（同文案去重，生产构建不输出），
  不改变认证头注入行为。
- **静态 headers 不经过 origin 过滤**：`options.headers` 是实例默认头，会随包括跨域绝对 URL
  在内的所有请求发送。不要把长期凭据放在这里；需要按域控制请改用 `request.beforeAuth`。
- **持久化**：`strategy: "same"`（默认）会把 refreshToken 明文写入 `localStorage`，
  有效期 30 天。部署环境存在 XSS / 第三方脚本时，优先使用 `strategy: "omit"` + httpOnly cookie。
- **CSRF**：`cookieMode` 会自动开启 `withCredentials`，本包不做 CSRF 防护；使用 cookie 方案时
  需由后端/网关约定 `SameSite`、双提交 token 或 `Origin` 校验。
- **错误对象**：`NormalizedError.raw` 已脱敏（丢弃 `config` / `request`），保留
  `raw.response.data` 供业务读取；`config` 本身不可枚举但代码仍可访问。
- **日志**：只记录 method、去掉 query 的 path、耗时与参数键名；`apiMsg` 来自后端文案，
  记录前请按日志系统要求截断 / 转义换行。
