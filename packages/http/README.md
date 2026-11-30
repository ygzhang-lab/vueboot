# @vueboot/http — 会话化 HTTP 客户端

← [项目根 README](../../README.md) · [接口参考（API）](./API.md)

基于 Axios 的状态化 HTTP 客户端，负责事件、会话状态、持久化与刷新编排；业务只负责接口配置、刷新请求与 token 字段适配。依赖 `axios` 1.x，不依赖 Vue。

## 安装

```bash
pnpm add @vueboot/http axios
```

本包 ESM only，与其他 `@vueboot/*` 包互不依赖。

## 快速开始

```ts
import { createHttp } from "@vueboot/http";

export const { http, refreshHttp, session } = createHttp({
  baseURL: "/api",
  timeout: 15_000,
  storage: { key: "app.auth", strategy: "same" }, // false = 纯内存
  // 业务只提供「怎么刷新」，返回标准 AuthTokens（expiresAt / expiresIn 单位是秒）
  refresh: async ({ http, refreshToken, signal }) => {
    const { data } = await http.post("/auth/refresh", { refreshToken }, { signal, skipAuth: true });
    return { accessToken: data.access_token, refreshToken: data.refresh_token, expiresIn: data.expires_in };
  },
});
```

返回 `{ http, refreshHttp, session, dispose }`：`http` 带认证，`refreshHttp` 不带认证（供刷新回调使用）。

```ts
await session.restore(); // 启动：水合持久化 + 静默刷新 + 安装跨 tab 同步
session.login(tokens);   // 登录成功：业务做字段适配后交标准 AuthTokens
session.logout();        // 登出：是否调用退出接口由业务决定

// 普通请求：已自动注入 Authorization；响应按 { code, message, data } 解包
const { data } = await http.get<User>("/user/me");
```

## 常用任务

### 带认证的请求
```ts
await http.get("/orders"); // 默认就带认证，无需额外参数
createHttp({ baseURL: "/api", headers: { "X-Client": "web" } }); // 静态默认头
```

### 跳过认证或解包
```ts
http.get("/public", { skipAuth: true }); // 不注入 JWT，也不触发刷新
http.get("/probe", { skipRefresh: true }); // 注入 JWT，但 401 不刷新
http.get("/third", { skipUnwrap: true }); // 响应里有 code 字段但不是信封
http.get("/machine", { skipApiKey: true }); // 不注入 API Key
```

### token 存哪里
```ts
storage: { key: "app.auth", strategy: "same" } // 默认：access + refresh 同一 key
storage: { key: "app.auth", strategy: "omit" } // 只落 accessToken，refresh 走 httpOnly cookie
storage: { key: "app.auth", strategy: "separate" } // refresh 单独 key
storage: false // 纯内存，不持久化
```

### 文件下载与二进制响应
```ts
const { data } = await http.get<Blob>("/avatar", { responseType: "blob" });
const url = URL.createObjectURL(data);

const { data: buffer } = await http.get<ArrayBuffer>("/export", { responseType: "arraybuffer" });
```

`blob` / `arraybuffer` / `stream` 响应会自动跳过解包，按原始数据透出。

### 错误处理
```ts
import { toErrorText, type NormalizedError } from "@vueboot/http";

try {
  await http.get("/orders");
} catch (error) {
  const { kind, status, message } = error as NormalizedError;
  if (kind === "business") toast(message); // HTTP 2xx，业务码失败
  else if (kind === "http" && status === 404) toast("订单不存在");
  else toast(toErrorText(error)); // 兜底文案
}
```

`kind` 取值：`network` / `timeout` / `http` / `business` / `canceled` / `unknown`。

## FAQ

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

- 执行顺序由插件按 axios 的 LIFO / FIFO 规则注册，完整链路见 [API.md 的拦截器一节](./API.md)，业务不需要关心注册方向。
- 刷新重放会再次经过业务拦截器：重放时 `config._retry === true`，非幂等副作用逻辑请据此跳过。
- `response.beforeUnwrap` 会看到**将被刷新的那个 401**；`response.afterSettled` 只看到最终结果，一次请求最多一次成功或一次错误。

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
  refreshWhen: ({ status, code }) => status === 401 || code === 10001 || code === "TOKEN_EXPIRED",
});
```

`AuthFailure` 的 `status` 只在 HTTP 错误时有值，`code` 只在业务失败（HTTP 2xx）时有值。网络错误、超时、取消不进入判定，断网不会误触发刷新；`refreshWhen` 抛错按 `false` 处理。

### Q：为什么 POST 收到 401 不会自动重放？
自动重放默认只对幂等 method（`GET` / `HEAD` / `OPTIONS`）开启，避免订单、支付类请求重复提交。需要时在实例上开 `retryOnUnauthorized: true`，或对单个请求传 `retryUnauthorized: true`。

### Q：刷新失败会自动登出吗？
不会。刷新失败只派发 `invalid` / `refresh-failed`，是否跳转登录页由业务订阅事件决定；其中 `unauthorized` 被视为服务端权威失效。

## 会话与事件速查

`TokenStatus` 五态（`session.getStatus()`；路由守卫用 `session.isAuthenticated()`，`valid` / `expiring` / `unknown` 返回 `true`）：

| 状态 | 一句话 |
| --- | --- |
| `anonymous` | 无任何 token |
| `valid` | 有 accessToken 且未临近过期 |
| `expiring` | 剩余时间 ≤ 阈值（默认 60s），仍视为已登录 |
| `expired` | 有 accessToken 但已过期 |
| `unknown` | 有 accessToken 但没有 `expiresAt`，交给 401 兜底 |

八个事件（`session.on(type, listener)` 返回取消函数）：

| 事件 | 一句话 |
| --- | --- |
| `hydrate` | 从持久化恢复成功 |
| `login` | 从无 token 到有 |
| `refresh` | 已有 token 被替换（含跨 tab 同步） |
| `expire` | accessToken 到期，按 `expiresAt` 精确调度，只派发一次 |
| `invalid` | 会话被判定失效（如服务端 401 刷新失败） |
| `clear` | 手动或外部登出 |
| `change` | 任意状态变更的总汇事件 |
| `refresh-failed` | 任意刷新失败，payload 带 `error` 与 `reason` |

完整语义与 `restore()` 返回值见 [API.md 的 Session 一节](./API.md)。

## 边界与安全

- 只支持 Axios；不做 Fetch 抽象（`Session` 与传输无关，可自行另建适配）。
- 不在 `session` 里存业务用户信息（如 profile），那是 Pinia 的职责。
- 跨域绝对 URL 默认不注入 JWT / API Key，也不会因它的 401 触发刷新；确需携带时开 `allowCrossOriginAuth`。
- `strategy: "same"`（默认）会把 refreshToken 明文写进 localStorage；存在 XSS / 第三方脚本风险时改用 `strategy: "omit"` + httpOnly cookie。
- `cookieMode` 会自动开启 `withCredentials`，本包不做 CSRF 防护，`SameSite` / 双提交 token / `Origin` 校验由后端或网关约定。
- 空字符串 token 按「未提供」处理；刷新失败不自动登出。

## 延伸阅读

- [接口参考（API.md）](./API.md)：完整选项、Session 方法、刷新契约、拦截器顺序、错误形状。
- [项目根 README](../../README.md)：四个包的安装与设计原则。
