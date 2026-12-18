# @vueboot/http — 会话化 HTTP 客户端

← [VueBoot](../../README.md) · [HTTP 接口参考（API）](./API.md)

**Tree-shaking**：支持（ESM only + `sideEffects: false`，模块求值无副作用，按名导入即可移除未使用的导出）。

基于 Axios 的状态化 HTTP 客户端，负责会话事件、状态、持久化与刷新管理；业务层只需负责接口配置、刷新请求与 token 字段适配。依赖 `axios` 1.x，不依赖 Vue。

HTTP 包支持 JWT / JWT + API-KEY / API-KEY 三种认证方式。

## 安装

```bash
pnpm add @vueboot/http axios
```

本包 ESM only，与其他 `@vueboot/*` 包互不依赖。

## 快速开始

按真实接入顺序走一遍：装配客户端 → 启动恢复会话 → 登录 → 发请求 → 登出。示例假设后端信封是 `{ code, message, data }`、token 字段是 snake_case；字段适配放业务侧。

### 1. 装配客户端

```ts
// src/api/http.ts
import { createHttp } from "@vueboot/http";

const client = createHttp({
  baseURL: "/api",
  timeout: 15_000,
  storage: { key: "app.auth", strategy: "same" }, // 默认：token 快照写入 localStorage；false = 纯内存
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
      expiresIn: data.expires_in,
    };
  },
});

export const { http, refreshHttp, session, dispose } = client;
```

- `http` 带认证：自动注入 `Authorization`，响应按信封解包为 `data`。
- `refreshHttp` 不带认证，适合刷新这类不应携带旧 token 的请求；登录等单次请求也可以用请求级 `skipAuth` 关闭注入（见第 3 步）。两个实例都已挂好解包与错误归一化。
- 未传 `instance` 时 `baseURL` 必填，否则装配直接抛错。`dispose()` 是终态清理，SSR / 单测里记得调用。

### 2. 启动时恢复会话

> 本节示例**仅适用于 JWT 模式**：只有 JWT 才存在「已登录 / 未登录」的状态迁移。仅 API-KEY 项目的路由判断见本节末尾。

```ts
// src/main.ts
import { createApp } from "vue";
import App from "./App.vue";
import { router } from "./router";
import { session } from "./api/http";

async function bootstrap() {
  // 挂载与首次导航之前：水合持久化 + 静默刷新 + 安装跨 tab 同步
  // 返回 { status, tokenStatus, refresh, authenticated, error? }，不会抛错
  await session.restore();

  router.beforeEach((to) =>
    to.meta.public || session.isAuthenticated() ? true : { name: "login" },
  );

  createApp(App).use(router).mount("#app");
}

bootstrap();
```

`restore()` 的 `status` 只表示身份，刷新结果看 `refresh`；JWT 模式下路由守卫用 `isAuthenticated()`（`valid` / `expiring` / `unknown` 都算已登录）。返回值细节见 [API.md](./API.md)。

**仅 API-KEY 项目怎么写路由判断**：API Key 只代表客户端身份。在只用 `createHttp`、不手动调用 `session.login` / `setTokens` 的前提下，该模式没有 token 写入，`session.isAuthenticated()` 恒为 `false`；照抄上面的 JWT 写法会把所有受保护页面重定向到登录页。两种写法：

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

### 3. 登录与登出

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

export async function logout() {
  // 退出接口失败不阻塞本地清理
  await http.post("/auth/logout").catch(() => {});
  session.logout();
}
```

### 4. 发请求与错误处理

```ts
import { toErrorText, type NormalizedError } from "@vueboot/http";
import { http } from "./api/http";

try {
  // 已注入 Authorization；这里拿到的直接是解包后的 data
  const { data } = await http.get<User>("/user/me");
  currentUser.value = data;
} catch (error) {
  const { kind, status, message } = error as NormalizedError;
  if (kind === "business")
    toast(message); // HTTP 2xx，业务码失败
  else if (kind === "http" && status === 404) toast("用户不存在");
  else toast(toErrorText(error)); // 兜底文案
}
```

示例中 `User`、`toast`、`currentUser` 是业务侧实现，`kind` / `status` / `message` 来自 `NormalizedError`。

`kind` 取值：`network` / `timeout` / `http` / `business` / `canceled` / `unknown`。请求级开关（`skipAuth` / `skipRefresh` / `skipApiKey` / `skipUnwrap` / `retryUnauthorized` / `allowCrossOriginAuth`）见下方「常用任务」。

完整可运行工程（路由守卫、Pinia 镜像会话、`invalid.recoverable` 分流与 `degraded` 登录态、
跨 Tab 刷新单飞、日志与刷新回调）见 [Vant 移动端骨架](../../example/vueboot-vant-skeleton/README.md)。

## 认证方式

由两个开关决定：`jwt`（默认开启）与 `apiKey`（默认不启用）。三种组合注入的头与刷新行为不同：

| 组合           | 装配方式                                   | 注入的头                                      | 401 刷新 / 重放      |
| -------------- | ------------------------------------------ | --------------------------------------------- | -------------------- |
| 仅 JWT（默认） | 不传 `apiKey`                              | `Authorization: Bearer <accessToken>`         | 有（需传 `refresh`） |
| JWT + API-KEY  | 传 `apiKey`，`transport` 只能用 `"header"` | 两个头同时注入                                | 有（同上）           |
| 仅 API-KEY     | `jwt: false` + `apiKey`                    | `X-Api-Key: <key>`，或 `Authorization: <key>` | 无                   |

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
- 写了 `jwt: false` 却忘了传 `apiKey` 时不会注入任何认证头，开发环境会打一条 `[@vueboot/http]` 警告提示。

### 仅 API-KEY 时没有会话状态

API Key 是**客户端身份**，不是用户会话，所以不存在「已登录 / 未登录」的状态迁移。

- `createHttp` 返回的 `session` 仍是完整实例。只要不手动调用 `session.login` / `setTokens`，它就保持 `anonymous`：`isAuthenticated()` 为 `false`、`getSessionId()` 为 `undefined`，8 个会话事件不会由请求链路派发，因此**不能**用作路由守卫或登录失效跳转的依据。
- 没有 token 写入时，`localStorage` 里不会出现主 key（默认 `app.auth`）；写盘只发生在 `setTokens` / `clear`。若业务在 API-KEY 模式下仍手动调用这两个方法，会话状态会正常变化。
- `getStatus()` / `isAuthenticated()` 的完整五态与各方法的确切取值见 [API.md 的「仅 API-KEY 时的会话状态」](./API.md)。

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

### 访问需要认证的跨域接口

绝对 URL 与 `baseURL` 不同源时，默认不注入 JWT / API Key，也不会因 401 触发刷新。只对可信目标放行：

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

放行后请求会真实携带 `Authorization` 或 `X-Api-Key`，目标域名必须可信；更多场景见 [API.md 的「业务场景：跨域认证与重放」](./API.md)。

### 让非幂等请求在 401 后重放

默认只重放 `GET` / `HEAD` / `OPTIONS`，避免订单、支付类请求重复提交。确认接口幂等后再单独开启：

```ts
// 重复执行结果一致：token 过期时自动刷新并重放，用户无感
await http.put("/profile", data, { retryUnauthorized: true });

// 创建类接口需配合后端幂等键，重复提交不会产生重复数据
await http.post("/orders", data, {
  retryUnauthorized: true,
  headers: { "Idempotency-Key": idempotencyKey },
});
```

实例级 `retryOnUnauthorized: true` 会放开所有非幂等请求，风险更大；优先按请求开启。跨域 `POST` 若要同时放行认证与重放，两个开关都要传。

### token 存哪里

```ts
storage: { key: "app.auth", strategy: "same" } // 默认：accessToken 和 refreshToken 一起存在主 key 的同一个快照里
storage: { key: "app.auth", strategy: "omit" } // 只把 accessToken 写入快照，refreshToken 交给 httpOnly cookie
storage: { key: "app.auth", strategy: "separate" } // refreshToken 单独存到 `${key}.rt`
storage: false // 纯内存，不持久化
```

### token 安全

本包默认已经做了这些：

- 跨域绝对 URL 不注入 JWT / API Key，避免凭据被带到第三方域名；确需放行必须显式开启 `allowCrossOriginAuth`。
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

### 文件下载与二进制响应

```ts
const { data } = await http.get<Blob>("/avatar", { responseType: "blob" });
const url = URL.createObjectURL(data);

const { data: buffer } = await http.get<ArrayBuffer>("/export", {
  responseType: "arraybuffer",
});
```

`blob` / `arraybuffer` / `stream` 响应会自动跳过解包，按原始数据透出。

### 错误处理

```ts
import { toErrorText, type NormalizedError } from "@vueboot/http";

try {
  await http.get("/orders");
} catch (error) {
  const { kind, status, message } = error as NormalizedError;
  if (kind === "business")
    toast(message); // HTTP 2xx，业务码失败
  else if (kind === "http" && status === 404) toast("订单不存在");
  else toast(toErrorText(error)); // 兜底文案
}
```

`kind` 取值：`network` / `timeout` / `http` / `business` / `canceled` / `unknown`。

### 只读会话视图（0.9.0 起）

自 `0.9.0` 起（未发布），`session.getViewState()` 返回不含凭据的只读状态视图，`session.subscribeView(listener)` 在视图变化时推送最新视图。视图适合驱动界面登录态、路由状态与过期提示，不需要自己从 `session.on("change")` 手工镜像会话状态。

#### 最小化示例

不依赖 Vue，任何 JavaScript 运行时都可以这样接入：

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

#### 最佳实践示例（Vue 3）

推荐在应用根组件建立**唯一订阅**，通过 `provide` / `inject` 共享只读 ref；子组件只读不写，订阅随作用域销毁自动取消，避免每个组件各自 `subscribeView()`：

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

- **视图副本独立且不含 token，通知对象已浅冻结**：`getViewState()` 每次返回独立的普通对象，类型层字段为 `readonly`、运行时未冻结；通过类型断言改写它也不会影响 `session`。`subscribeView` 每次实际通知时生成运行时浅冻结的 `next`（字段均为原始值，不需要深冻结），全部订阅者共享同一个冻结对象，改写尝试在严格模式下抛 `TypeError`，不会影响其他订阅者或被去重缓存。Vue 只负责浅层替换 `view.value` 的引用，视图状态仍由 `session` 维护，不要在业务侧改写；字段、单位与完整订阅契约见 [API.md 的「只读会话视图」](./API.md)。
- **订阅与清理**：`listener` 不是函数会抛 `TypeError`；返回的 `stop` 可提前调用，`dispose()` 也会清空视图订阅且不再通知；回调中新增的订阅者不参与本次通知，回调中同步写入会话状态时不会再把旧视图交给剩余订阅者。
- **时间边界不触发 `change`**：状态写入后按「具体事件 → `change` → 视图订阅」通知，`invalid` / `refresh-failed` 不通知视图。仅由时间推移跨过边界时（accessToken `expiring`、refreshToken `expiring` / `expired`）只通知 `subscribeView` 订阅者，不派发 `change`，也不新增事件类型；accessToken 实际到期仍保留原有的一次 `expire`（随后一次 `change`）并通知视图。`change` 仍只对应现有会话状态事件。详见 [API.md](./API.md)。

## FAQ

**传错类型会怎样？**
自 `0.5.0` 起，公开入口在装配期或调用期显式校验：配置字段类型不符抛带配置路径的 `TypeError`；`Session` 的 `null` options、非法 `restore` / `setTokens` / `updateTokens` 入参按默认值或明确 `TypeError` 处理；请求级开关只认严格 `boolean`。自 `0.6.1` 起，`headers` 的值必须是字符串、`storage.key` / `refreshKey` 必须非空、`storage.storage` 必须是 Web Storage 形状，`unwrap.isSuccess` / `fields` / `adapter` 在装配期校验；`Session.on` 的未知事件类型与 `updateTokens.tokenType` 非法抛 `TypeError`，负数 `expiresIn` / `refreshExpiresIn` 抛 `RangeError`。原本文档化的抛错（缺 `instance` / `baseURL`、token 缺失、刷新失败）不变。详见 [API.md](./API.md)。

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

- 执行顺序由插件按 axios 的 LIFO / FIFO 规则注册，完整链路见 [API.md 的拦截器一节](./API.md)，业务不需要关心注册方向。
- 刷新重放会再次经过业务拦截器：重放时 `config._retry === true`，非幂等副作用逻辑请据此跳过。
- `response.beforeUnwrap` 会看到**将被刷新的那个 401**；`response.afterSettled` 只看到最终结果，一次请求最多一次成功或一次错误。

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
},
```

- 判据：`afterSettled` 里 `res.envelope !== undefined` 说明解包已发生；为 `undefined` 则说明响应没被识别成信封，需检查 `unwrap.fields` / `unwrap.adapter`。
- 需要解包前的 `code` / `message` 时读 `res.envelope`，不要拿 `res.data` 前后比较。
- 需要一份不受后续改写影响的原始信封时，自行 `structuredClone(res.data)`。

细节见 [API.md 的 unwrap 规则与 `afterSettled` 各场景可读字段](./API.md)。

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

自动重放默认只对幂等 method（`GET` / `HEAD` / `OPTIONS`）开启，避免订单、支付类请求重复提交。需要时在实例上开 `retryOnUnauthorized: true`，或对单个请求传 `retryUnauthorized: true`（推荐，风险面更小）。注意流式 body（`ReadableStream` / Node Stream）和已 `abort` 的请求即使开启也不会重放。典型场景与跨域认证的组合用法见 [API.md 的「业务场景：跨域认证与重放」](./API.md)。

### Q：刷新失败会自动登出吗？

不会。刷新失败只派发 `invalid` / `refresh-failed`，是否跳转登录页由业务订阅事件决定。

自 `0.7.0` 起，`invalid` 的 payload 带脱敏的 `error` 与 `recoverable`，可以区分「网络抖动」和「服务端权威失效」：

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

默认规则：`unauthorized` 失败为 `false`；`proactive` / `bootstrap` 的 network / timeout / HTTP >= 500 为 `true`。需要把「401 后刷新超时」也视为可自愈时，传 `isRecoverableError` 覆盖判定。

### Q：多个 Tab 同时过期会刷新几次？

自 `0.7.0` 起，启用持久化时会用 Web Locks 做同源同存储的刷新互斥：一个 tab 刷新成功后，
其他 tab 在锁内重读到更新的快照，直接采纳、不再发请求。锁名由 `storage.key` 派生，
`storage: false` 时默认关闭，可用 `refreshLockName` 覆盖或传 `false` 关闭。

限制：`navigator.locks` 只在安全上下文（https / localhost）可用；SSR、旧浏览器或不支持时
自动回退为原来的「各 tab 各自刷新」，不会报错。

## 会话与事件速查

本节内容只适用于 JWT 模式；仅 API-KEY 且未手动调用 `session.login` / `setTokens` 时，`session` 保持 `anonymous`，下面的状态表与事件表都不适用（见 [API.md](./API.md)）。

`TokenStatus` 五态（`session.getStatus()`；路由守卫用 `session.isAuthenticated()`，`valid` / `expiring` / `unknown` 返回 `true`）：

| 状态        | 一句话                                           |
| ----------- | ------------------------------------------------ |
| `anonymous` | 无任何 token                                     |
| `valid`     | 有 accessToken 且未临近过期                      |
| `expiring`  | 剩余时间 ≤ 阈值（默认 60s），仍视为已登录        |
| `expired`   | 有 accessToken 但已过期                          |
| `unknown`   | 有 accessToken 但没有 `expiresAt`，交给 401 兜底 |

八个事件（`session.on(type, listener)` 返回取消函数）：

| 事件             | 一句话                                                |
| ---------------- | ----------------------------------------------------- |
| `hydrate`        | 从持久化恢复成功                                      |
| `login`          | 从无 token 到有                                       |
| `refresh`        | 已有 token 被替换（含跨 tab 同步）                    |
| `expire`         | accessToken 到期，按 `expiresAt` 精确调度，只派发一次 |
| `invalid`        | 会话被判定失效（如服务端 401 刷新失败）；payload 带 `error` 与 `recoverable`，可区分瞬态失败 |
| `clear`          | 手动或外部登出                                        |
| `change`         | 现有会话状态事件的总汇事件；时间边界本身不触发，accessToken 到点时仍由原有的 `expire` 事件照常追加一次 |
| `refresh-failed` | 任意刷新失败，payload 带 `error`、`recoverable` 与 `reason` |

完整语义与 `restore()` 返回值见 [API.md 的 Session 一节](./API.md)。

## 边界与安全

- 只支持 Axios，请选择安全的 axios 版本；不做 Fetch 抽象（`Session` 与传输无关，可自行另建适配）。
- 不在 `session` 里存业务用户信息（如 profile），那是 Pinia 的职责。
- 跨域绝对 URL 默认不注入 JWT / API Key，也不会因它的 401 触发刷新；确需携带时可开实例级 `allowCrossOriginAuth`，或只对单个请求传 `allowCrossOriginAuth: true`（请求级显式 `false` 可收紧实例级放行）。
- `strategy: "same"`（默认）会把 refreshToken 明文写进 localStorage；存在 XSS / 第三方脚本风险时改用 `strategy: "omit"` + httpOnly cookie。
- `cookieMode` 会自动开启 `withCredentials`，本包不做 CSRF 防护，`SameSite` / 双提交 token / `Origin` 校验由后端或网关约定。
- 仅 API-KEY 且未手动调用 `session.login` / `setTokens` 时，不要用 `session.isAuthenticated()` 做鉴权判断，也不要把 `session.on("invalid", ...)` 当作登录失效跳转的触发点——请求链路不会产生这两种状态。
- 空字符串 token 按「未提供」处理；刷新失败不自动登出。

## 安全实践

行业最佳实践可归纳为：全站 HTTPS 并启用 HSTS；长期凭据只放 `httpOnly` + `Secure` + `SameSite` cookie，accessToken 短时效、优先只驻留内存；启用 CSP、定期审计依赖并杜绝未转义渲染；后端实现 refresh token 轮换、撤销列表与异常登录检测，按最小权限签发；token 不进入 URL、日志和错误上报。本包的 `strategy: "omit"`、跨域认证隔离、错误脱敏与日志限制应与上述措施配合，高风险接口再叠加一次性 nonce、时间戳与签名校验，形成纵深防御。

## 测试覆盖率

`pnpm test:coverage` 最近一次全量结果：

| 语句 | 分支 | 函数 | 行 |
| --- | --- | --- | --- |
| 95.77% | 92.57% | 98.94% | 97.02% |

在仓库根目录执行 `pnpm test:coverage` 可复现；低于 `vitest.config.ts` 的阈值时命令失败。

## 延伸阅读

- [HTTP 包接口参考（API.md）](./API.md)：完整选项、Session 方法、刷新契约、拦截器顺序、错误形状。
- [VueBoot](../../README.md)：五个包的安装与设计原则。
