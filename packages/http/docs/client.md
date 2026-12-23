# 自定义 HTTP 客户端

← [VueBoot](../../../README.md) · [HTTP 使用指南（README）](../README.md) · [接口参考（API）](./API.md)

本文展开 `createHttp(options)` 的关键配置与定制方式：认证组合、刷新实例、自定义实例、响应信封（unwrap）、错误归一化、日志与拦截器插槽。完整选项表与类型签名见 [API.md](./API.md)。

## 一次装配做了什么

`createHttp(options)` 内部完成：

1. 校验并浅拷贝配置（非法类型在装配期抛带路径的 `TypeError`）；
2. 创建存储适配器（`storage: false` 时跳过）；
3. 创建刷新实例 `refreshHttp`：不挂认证插件，只挂 `unwrap` / `error-normalizer` / `logger` 与 `refreshInterceptors` 插槽；
4. 创建会话核心 `Session`；
5. 创建主实例 `http`，按固定顺序注册 `logger` / `api-key` / `jwt` / `unwrap` / `error-normalizer` 与业务插槽；
6. 返回 `{ http, refreshHttp, session, dispose }`。

### 执行顺序

```text
静态 headers 作为实例 defaults 在拦截器前合并

主实例请求：
  logger → business.beforeAuth → api-key → jwt → business.afterAuth

主实例响应：
  business.beforeUnwrap → unwrap → jwt → error-normalizer → logger → business.afterSettled

刷新实例请求：
  logger → refreshInterceptors.request

刷新实例响应：
  refreshInterceptors.response.beforeUnwrap → unwrap → error-normalizer → logger → refreshInterceptors.response.afterSettled
```

- axios 请求拦截器是 LIFO、响应拦截器是 FIFO；插件已按执行顺序倒序/正序注册，业务不需要关心方向。
- `unwrap` 必须早于 `error-normalizer`，业务错误才能得到 `kind: "business"`；`jwt` 响应段在 `unwrap` 之后，才能同时识别 HTTP 401 与业务码 401。
- `error-normalizer` 早于 `logger`，日志失败分支拿到的是 `NormalizedError`。
- 刷新实例**不能**挂认证插件，否则刷新请求返回 401 会再次触发刷新，形成 401 递归。

## 认证组合

由 `jwt`（默认开启）与 `apiKey`（默认不启用）两个开关决定：

| 组合 | 装配方式 | 注入的头 | 401 刷新 / 重放 |
| --- | --- | --- | --- |
| 仅 JWT（默认） | 不传 `apiKey` | `Authorization: Bearer <accessToken>` | 有（需传 `refresh`） |
| JWT + API-KEY | 传 `apiKey`，`transport` 只能用 `"header"` | 两个头同时注入 | 有（同上） |
| 仅 API-KEY | `jwt: false` + `apiKey` | `X-Api-Key: <key>`，或 `Authorization: <key>` | 无 |

```ts
// 1. 仅 JWT（默认）
export const { http } = createHttp({ baseURL: "/api", refresh });

// 2. JWT + API-KEY：网关要 key、业务接口要 JWT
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

// 3'. 仅 API-KEY 且服务端要求放在 Authorization 头（只有 jwt: false 时允许）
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

要点：

- `apiKey.transport: "authorization"` 与 JWT 同时启用会在装配期抛错——两个插件都写 `Authorization`。
- `getApiKey()` 每次请求时读取，支持异步；返回空值 / 非字符串时不注入；抛错时请求以 `kind: "unknown"` 失败。
- `skipAuth` 只关闭 JWT，**不影响 API Key**；跳过 API Key 用 `skipApiKey`。
- `jwt: false` 且未传 `apiKey` 时不会注入任何认证头，开发环境会输出一条 `[@vueboot/http]` 警告（生产构建不输出、同文案只提示一次）。
- 跨域绝对 URL 默认不注入任何认证头；确需携带时开实例级 `allowCrossOriginAuth`，或给单个请求传 `allowCrossOriginAuth: true`（请求级优先，显式 `false` 可收紧实例级放行）。

### 仅 API-KEY 时没有会话状态

API Key 是**客户端身份**，不是用户会话，所以不存在「已登录 / 未登录」的状态迁移：

- `createHttp` 返回的 `session` 仍是完整实例；只要不手动调用 `session.login` / `setTokens`，且本地没有遗留的持久化 token 快照（`restore()` 仍会正常水合 `storage`，同源旧数据或跨 tab 写入会让 `session` 水合出非空快照、`isAuthenticated()` 可能不再为 `false`；但 `jwt: false` 未挂载 JWT 插件，`http` 的认证头仍只有 API Key），它保持 `anonymous`：`isAuthenticated()` 为 `false`、`getSessionId()` 为 `undefined`，8 个会话事件不会由请求链路派发，不能用作路由守卫或登录失效跳转依据。仅 API-KEY 项目建议 `storage: false` 或使用独立 `storage.key`。
- 没有 token 写入时 `localStorage` 不会出现主 key；写盘只发生在 `setTokens` / `clear`。
- 401 不刷新、不重放，直接作为 `kind: "http"` 抛给业务。

## 刷新回调与刷新实例

### 刷新回调契约

```ts
refresh: async ({ http, refreshToken, signal, reason }) => {
  // http 就是 refreshHttp（无认证实例）
  // reason: "bootstrap" | "proactive" | "unauthorized"
  // cookieMode 下 refreshToken 为 undefined
  const { data } = await http.post(
    "/auth/refresh",
    { refresh_token: refreshToken },
    { signal },
  );
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in, // 秒
  };
};
```

- `AuthTokens` 的 `expiresIn` / `expiresAt`、`refreshExpiresIn` / `refreshExpiresAt` 单位是**秒**；`expiresAt` 优先于 `expiresIn`。
- 不传 `refresh` 时不注册刷新能力，响应段也不会注册 JWT 刷新拦截器。
- 刷新回调抛出的错误会保留给业务（重放失败时返回原始 401 错误），并派发 `invalid` / `refresh-failed`。

### 自定义刷新实例

两种方式二选一或组合：

1. `refreshInstance` 传入自己的 axios 实例：插件只往它上面追加解包 / 归一化 / 日志与 `refreshInterceptors` 插槽，并补齐跨源重定向防护（`1.1.0` 起，仅当 `defaults.sensitiveHeaders` / `defaults.beforeRedirect` 未显式配置时设置），其余 `defaults` 不改；
2. `refreshInterceptors` 在内部创建的刷新实例上声明插槽：`request`、`response.beforeUnwrap`、`response.afterSettled`（没有认证段插槽）。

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
    response: {
      beforeUnwrap: (res) => res,
      afterSettled: (res) => res,
    },
  },
});
```

注意：

- 刷新链插槽抛错会让本次刷新失败并进入冷却，只适合加 header、埋点这类轻量处理；
- **不要**在 `refreshInterceptors.response.afterSettled.onRejected` 里吞掉错误或改写成成功响应：刷新结果会被当作 `AuthTokens` 解析，改写会污染会话；
- 刷新实例不挂 JWT / API Key，避免 401 递归。
- `refreshInstance` 不得与 `instance` 为同一实例：同时传入时自 `1.1.0` 起开发期告警（`1.x` 不抛错），实际后果是刷新链与主链拦截器叠加、401 自动刷新失效、手动刷新请求携带主实例认证头，且日志 / 插槽重复执行。请为刷新回调单独创建无认证的 axios 实例。

## 自定义主实例与默认配置

- 传入 `instance` 时插件只追加拦截器，不覆盖它的 `defaults`（例外：显式传 `adapter` 会写入 `instance.defaults.adapter`，显式传 `headers` 会安全合并进 `defaults.headers.common`；跨源重定向防护会在 `sensitiveHeaders` / `beforeRedirect` 未配置时补齐）。
- 同一自定义实例被多个 `createHttp` 复用时会再次挂载拦截器，自 `1.1.0` 起开发期告警；每个客户端请使用独立实例。
- `1.1.0` 起，`options.headers` 中非法 HTTP 头名或含控制字符的值、`apiKey.headerName` 非法头名或 `authorizationScheme` 含控制字符只做开发期告警（`1.x` 不收紧已接受入参）；实际注入时非法头名 / 控制字符会被跳过，避免畸形头或被旧版 axios 透传造成 CRLF 注入。
- 未传 `instance` 时 `baseURL` 必填，否则装配抛错；`timeout` 默认 `15_000`。
- 同一实例不要共享给 `headers` 不同的多个客户端，否则静态头会互相覆盖。
- 自定义实例上已有拦截器不受插件控制，执行时机可能先于 / 晚于插件链，推荐传干净实例。

```ts
const instance = axios.create({ baseURL: "/api", timeout: 10_000 });

const client = createHttp({
  instance,
  headers: { "X-Client": "web" },
  storage: { key: "app.auth", strategy: "same" },
  refresh,
});
```

静态 `headers` 是实例默认头，会随包括跨域绝对 URL 在内的所有请求发送，**不经过 origin 过滤**；长期凭据不要放这里。请求级同名头优先，认证头仍由 jwt 插件覆盖同名项。自 `1.1.0` 起，Node / SSR 跨源重定向会剥离 `Authorization` / `Cookie` / API Key 头与 `options.headers` 中配置的静态头。

认证头的 origin 判定以装配期固定的实例 `baseURL` 为基准，**请求级 `config.baseURL` 覆盖为不同源时不会注入认证头**（`1.1.0`）；非字符串 `url` 同样按跨域处理。确需跨域携带认证时使用 `allowCrossOriginAuth`。

## 业务拦截器插槽

不要直接往 axios 实例上注册拦截器，改用 `interceptors` 插槽（作用于主实例）与 `refreshInterceptors`（作用于刷新实例）。每个插槽支持三种写法：函数、函数数组、`{ onFulfilled, onRejected }` 对象（数组元素也可以是对象）。

```ts
createHttp({
  interceptors: {
    request: {
      beforeAuth: (config) => config, // 认证头写入前，适合按域改写 header
      afterAuth: (config) => config, // 认证头写入后、发送前；重放时 config._retry === true
    },
    response: {
      beforeUnwrap: (res) => res, // 原始 AxiosResponse，早于解包；能看到将被刷新的 401
      afterSettled: (res) => res, // 最终结果：解包后的 response 或 NormalizedError
    },
  },
});
```

| 插槽 | 看到什么 |
| --- | --- |
| `request.beforeAuth` | 尚未写入认证头的 config；适合按域改写 header |
| `request.afterAuth` | 已写入认证头的 config；重放时 `config._retry === true` |
| `response.beforeUnwrap` | 原始 `AxiosResponse`，在刷新判定之前，因此能看到那个将被刷新的 401（或其业务错误） |
| `response.afterSettled` | 最终结果：解包后的 `response` 或 `NormalizedError`；重放时同一逻辑请求只回调一次（内层重放链结算后外层链跳过） |

行为细节：

- 刷新成功后的重放会**再走一遍**完整请求链与响应链：`beforeAuth` / `afterAuth` 会被再次调用，`config._retry === true`，非幂等副作用逻辑请据此跳过。
- **重放时响应插槽的实际调用次数**：`beforeUnwrap` 按 HTTP 尝试次数各调用一次（先看到将被刷新的 401，再看到重放结果）；`afterSettled` 对最终结果只调用**一次**（重放内层链先完成结算，外层链跳过；失败时 `onRejected` 也只收到一次 `NormalizedError`）；`logger` 的请求日志按每次 HTTP 尝试输出（原始请求 + 重放请求），最终响应日志只输出一次。在 `afterSettled` 中做埋点、提示或状态修改无需再为 `afterSettled` 去重；注意 `logger` 请求日志仍会出现两条，需要按请求 ID 关联分析时请保留 `config` 上下文。
- 主实例请求插槽抛错 → 该请求失败，经错误归一化后以 `NormalizedError`（通常 `kind: "unknown"`）拒绝。
- 重放时不再预写 `Authorization`：由 jwt 请求段在真正发送前按当前会话注入；若重放期间已登出，会移除上一次尝试残留的 `Authorization`（`1.1.0` 加固）。
- 拦截器插槽中的非法条目（非函数 / 非 `{ onFulfilled, onRejected }` 对象）在装配期以带路径的 `TypeError` 拒绝。

### `beforeUnwrap` 与 `afterSettled` 为什么看起来一样？

`unwrap` 是**原地改写同一个 `AxiosResponse`**：把 `response.data` 替换为信封的 `data`，并把 `{ code, message }` 写进不可枚举的 `response.envelope`。两个插槽拿到的是同一个对象引用，因此保留引用稍后再看、或 `console.log(response)` 后展开，看到的都是最终状态。

要在拦截器**执行时立即序列化或拷贝**：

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

- 判据：`afterSettled` 里 `res.envelope !== undefined` 说明解包已发生；为 `undefined` 则响应未被识别成信封；
- 需要一份不受后续改写影响的原始信封时，自行 `structuredClone(res.data)`。

## 响应信封（unwrap）

默认信封 `{ code, message, data }`：

| 项 | 规则 |
| --- | --- |
| 候选字段 | `code`：`code` / `CODE`；`message`：`message` / `msg` / `MSG`；`data`：`data` / `DATA`。按顺序取第一个存在且非 `undefined` 的键；`code` / `message` 的 `null` 继续尝试下一个候选，`data` 的 `null` 是合法业务值 |
| 成功码 | 默认 `0` / `"0"` / `200` / `"200"`；可用 `isSuccess(code)` 覆盖 |
| 无业务码 | 解码不出数字 / 字符串 `code`（流、第三方接口、纯文本）时原样透出 `response.data` |
| 成功 | `response.data` 替换为信封的 `data`；原始 `{ code, message }` 保存在不可枚举的 `response.envelope` |
| 业务失败 | 抛出带 `__business__` / `code` / `raw` / 非枚举 `config` 的 `Error`，交给 JWT 响应段判定，最终归一化为 `kind: "business"` |

不参与解包的响应：`responseType` 为 `blob` / `arraybuffer` / `stream`；响应体本身是 `Blob` / `ArrayBuffer` / TypedArray / `ReadableStream`；`config.skipUnwrap === true`；同一响应对象因重放再次经过拦截器时只会解包一次。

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

- `adapter` 返回对象的 `code` 必须是数字或字符串，否则抛错（归一化为 `kind: "unknown"`）。
- `unwrap` 配置在装配期校验：`isSuccess` / `adapter` 必须是函数；`fields` 必须是普通对象；`fields.code` / `fields.message` / `fields.data` 必须是字符串或字符串数组；非法配置直接抛带路径的 `TypeError`。

### `afterSettled` 各场景可读字段

| 场景 | 可读字段 |
| --- | --- |
| 成功 | `response.data` 是解包后的业务数据；原始信封在不可枚举的 `response.envelope = { code, message }` |
| 业务失败（HTTP 2xx + code 非成功） | `NormalizedError.kind = "business"`、`code`、`message`、`raw`（原始信封） |
| HTTP 失败 | `kind = "http"`、`status`、`message`；`code` 通常为 `undefined`，原始响应体在 `raw.response.data` |
| 二进制 / 流响应 | `response.data` 为原始 `Blob` / `ArrayBuffer`；没有 `envelope` |
| 请求被跳过解包 | `skipUnwrap` 或 `adapter` 返回 `null` 时，`response.data` 是原始响应体 |

## 错误归一化

所有失败统一为 `NormalizedError`：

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
| `canceled` | `AbortSignal` 取消（axios `ERR_CANCELED`） |
| `timeout` | axios 超时（`ECONNABORTED` / `ETIMEDOUT` / 消息含 `timeout`） |
| `network` | 没有响应（断网 / DNS / CORS） |
| `http` | 收到非 2xx 响应 |
| `business` | HTTP 2xx 但业务码失败（由 `unwrap` 抛出的 `__business__` 错误） |
| `unknown` | 非 axios 错误，或拦截器 / 插槽内部错误 |

- `raw` 是脱敏副本：axios 错误只保留 `isAxiosError` / `name` / `message` / `code` / `status` / `response.{ status, statusText, data }`，不会带出 `config.headers` 里的 Authorization；`raw.response.data` 保留供业务读取。
- 归一化是幂等的，重放产生的新请求再次经过也不会重复包装。
- 属性读取抛错的 Proxy / 抛错 getter 错误按 `kind: "unknown"` 兜底，不会让原始异常穿透归一化通道。
- 二进制错误体（`Blob` / `ArrayBuffer` / TypedArray）会尝试解析 JSON 文案：`Blob` 只在 type 为空、含 `json` 或以 `text/` 开头时按文本处理；解析失败回退 `Request failed (status)`。
- `toErrorText(error)` 把 `NormalizedError` / `Error` 归一化为可展示文案，兜底 `"Request failed, please try again later"`。

```ts
import { toErrorText, type NormalizedError } from "@vueboot/http";

try {
  await http.get("/orders");
} catch (error) {
  const { kind, status, message } = error as NormalizedError;
  if (kind === "business") toast(message);
  else if (kind === "http" && status === 404) toast("订单不存在");
  else toast(toErrorText(error));
}
```

`catch` 变量类型是 `unknown`，业务侧建议写类型守卫（例如 `isNormalizedError`，实现见 [README 3.1.5](../README.md)）后按 `kind` 分流，而不是每处强转。

### 取消请求

请求级 `signal` 直接透传给 axios；被 `AbortController` 取消的请求以 `NormalizedError`（`kind: "canceled"`，`message: "Request canceled"`）拒绝，不会触发刷新 / 重放：

```ts
let controller: AbortController | undefined;

async function search(q: string) {
  controller?.abort(); // 发起新搜索前取消旧请求
  controller = new AbortController();
  try {
    const { data } = await http.get("/search", {
      params: { q },
      signal: controller.signal,
    });
    return data;
  } catch (error) {
    if (error && (error as NormalizedError).kind === "canceled") return;
    toast(toErrorText(error));
  }
}

// 组件卸载时：controller?.abort()
```

配合请求序号丢弃过期响应、loading 管理的完整写法见 [README 3.4.7](../README.md)。取消只保证客户端不再接收响应，服务端可能已经处理了写请求，不能代替幂等键或防重复提交。

### 全局错误提示放在哪里？

可以用 `interceptors.response.afterSettled.onRejected` 统一处理 `NormalizedError`，但**必须 `return Promise.reject(error)`**，不能吞掉错误或改写成成功响应。重放时同一最终结果只会触发一次 `afterSettled`，可以直接在这里做统一提示，但仍建议按请求维度去重以避免业务侧并发重复提示。

## 请求日志

传入 `logger` 后注册请求日志；刷新实例会自动通过 `logger.child("refresh")` 派生作用域（未实现 `child` 时复用同一 logger）。

日志只记录：

- `apiMethod`、去掉 query / hash 的 `apiPath`、`baseURL`；
- `durationMs`、参数**键名** `paramKeys`、状态码 `apiStatus`、业务码 `apiCode`（数字或字符串都归一化为数字，非数字记为 `null`）、文案 `apiMsg`、`kind`、`skipAuth`、`timeout`、`hasData`。

**禁止记录**请求体、query 值、headers、`Authorization`。业务注入的 logger 抛错会被隔离，不会中断请求链路；取消（`canceled`）走 `debug`，其余失败走 `warn`。

```ts
import type { HttpLogger } from "@vueboot/http";

const logger: HttpLogger = {
  debug: (msg, data) => console.debug(msg, data),
  info: (msg, data) => console.info(msg, data),
  warn: (msg, data) => console.warn(msg, data),
  error: (msg, data) => console.error(msg, data),
  child: (scope) => ({
    debug: (msg, data) => console.debug(`[${scope}] ${msg}`, data),
    info: (msg, data) => console.info(`[${scope}] ${msg}`, data),
    warn: (msg, data) => console.warn(`[${scope}] ${msg}`, data),
    error: (msg, data) => console.error(`[${scope}] ${msg}`, data),
  }),
};

const { http } = createHttp({ baseURL: "/api", logger });
```

## 开发期警告

非生产构建（`NODE_ENV` 不区分大小写为 `production` / `prod` 之外）输出一次，同文案去重，不改变注入行为、不抛错：

1. 装配期（JWT 启用时）：`baseURL` 是绝对 / 协议相对地址却解析不出 origin，且未开启 `allowCrossOriginAuth`；
2. 装配期：`jwt: false` 且未传 `apiKey`（不会注入任何认证头）；
3. 装配期：显式配置了 `refreshLockName` 但 `storage: false`（跨 tab 刷新锁不会生效）；
4. 请求期：跨域绝对 URL 未注入认证头，且 `baseURL` 不是绝对地址、确有 accessToken。

相对 `baseURL`（如 `/api`）在无 `location` 环境（SSR / 单测）属于正常配置，装配期不会告警。

## 装配期校验速览

非法配置在装配期直接抛出带配置路径的 `TypeError`（未提供 `instance` 且缺少 `baseURL`、认证组合冲突抛 `Error`）：

- `options` 非对象 / 属性读取抛错；
- `baseURL` 非字符串；`timeout` 与各毫秒配置非有限非负数（`0` 合法）；布尔开关非 `boolean`；
- `headers` 非普通对象、名称为空、值非字符串、读取抛错；
- `instance` / `refreshInstance` 非 axios 实例形状；`adapter` / `refresh` / `refreshWhen` / `isRecoverableError` 非函数；
- `refreshLockName` 不是非空字符串且不是 `false`；
- `apiKey` / `logger` / `storage` 形状非法；`storage.key` / `refreshKey` 为空或非字符串，`storage.storage` 不实现 `getItem` / `setItem` / `removeItem`，`serializer` 缺方法；
- `unwrap` 及字段 / 回调类型非法；拦截器插槽条目非法；`storage.maxAgeMs` / `strategy` 取值非法。

## 相关文档

- [接口参考（API）](./API.md)：所有选项、类型、默认值与版本标注；
- [会话管理](./session.md)：`Session` 状态机与刷新编排；
- [事件订阅管理](./events.md)：会话事件与 `recoverable`；
- [跨 Tab 状态管理](./cross-tab.md)：存储与 Web Locks 刷新互斥。