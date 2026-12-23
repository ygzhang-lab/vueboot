# @vueboot/composables HTTP 请求专题（useHttp / useHttpPromise）

← [VueBoot](../../../README.md) · [@vueboot/composables 使用指南（README）](../README.md) · [接口参考（API）](./API.md)

本专题说明 `@vueboot/composables/use-http` 子路径的装配方式、响应式句柄、Promise 风格、取消与 `cancelKey` 互斥、配置兜底与边界。完整签名与错误契约见 [API](./API.md#setuphttp--usehttp--usehttppromise)。

> **命名变更（`1.1.2`）**：Promise 风格入口自 `1.1.2` 起更名为 `useHttpPromise`。原名 `useSyncHttp` 是依据 async/await 同步等等请求场景进行命名，容易被误解为同步（阻塞式）函数入口，该入口实际返回 Promise、是异步调用风格；`useHttpPromise` 与响应式风格的 `useHttp` 形成「响应式句柄 vs Promise 异步调用」的清晰对照。为遵守 `1.x` 不删除 / 不改名公共导出的约定，旧名 `useSyncHttp` 及类型 `UseSyncHttp` / `UseSyncHttpOptions` 保留为 `@deprecated` 兼容别名，行为完全一致，计划在 `2.0.0` 移除。本专题后续统一使用 `useHttpPromise`。

## 1 工作流程

```text
安装 axios 实例并 setupHttp(http)（可以是 @vueboot/http 的 createHttp().http）
  → 组件 / 模块内 useHttp() 或 useHttpPromise()（每次创建独立 runtime）
  → 发起请求：useHttp 返回响应式 HttpRequestHandle；useHttpPromise 返回 Promise
  → 取消 / cancelKey 互斥 / 作用域自动取消 / execute() 重试
```

```ts
// main.ts
import { setupHttp } from "@vueboot/composables/use-http";
import { http } from "@/http";

setupHttp(http);
```

- `@vueboot/composables/use-http` 是独立子路径，不从主入口导出；未安装 axios 的项目主入口不受影响。
- `axios` 是可选 peer 依赖，本包只做 `import type` 引用，构建产物不含 axios 运行时 import；实际请求委派给 `setupHttp` 注入或 `options.instance` 传入的实例。
- `setupHttp` 装配校验要求实例具备 12 个方法：`request` / `get` / `delete` / `head` / `options` / `post` / `put` / `patch` / `postForm` / `putForm` / `patchForm` / `getUri`；实例可以是普通对象，也可以是带方法的可调用函数对象（`axios.create()` 的返回值）。
- `setupHttp(null)` 清空默认实例；重复调用 `setupHttp` 覆盖，后者生效；非法入参（含 `undefined`、数组、缺少方法、revoked Proxy / 抛错 getter）同步抛 `TypeError`，不污染原默认实例。
- 默认实例在每次 `useHttp()` / `useHttpPromise()` 调用时**快照**；之后 `setupHttp` 变化不影响已创建实例。多实例项目可用 `useHttp({ instance: otherAxios })` / `useHttpPromise({ instance: otherAxios })` 单次覆盖。
- **默认实例是全局可变单例（`1.1.0` 警示）**：`setupHttp` 可被同源任意脚本调用替换，之后新建且未显式传 `instance` 的 `useHttp()` / `useHttpPromise()` 运行时会快照被替换的实例并可能被截获 URL / headers / data；应用入口在可信阶段设置默认实例，避免被中间库改写。已创建的 runtime 持有旧快照，不受后续 `setupHttp` 覆盖 / 清空影响。
- `options.instance` 非 `undefined` / `null` 时必须合法，否则同步抛 `TypeError`（即使已有默认实例也不静默回退）；未传且没有默认实例时同样抛 `TypeError`。
- `options` 形状兜底（`1.0.0` 加固）：`null` / 非对象 / 数组 / revoked Proxy 按默认配置；单个字段 getter 抛错只丢弃该字段；`autoCancel` / `immediate` 只认严格 boolean，其余回退默认 `true`。

## 2 两种风格怎么选

| 维度 | `useHttp`（响应式风格） | `useHttpPromise`（Promise 风格） |
| --- | --- | --- |
| 返回值 | `HttpRequestHandle<T>`（响应式句柄） | `Promise<R>`（默认 `AxiosResponse<T>`） |
| 适用场景 | 模板直接展示 loading / data / error / canceled，手动 `execute()` 重试或延迟请求 | 命令式 `await`、链式处理响应、封装业务 API 函数 |
| 是否提供 `getUri` | 否（11 个请求方法） | 是（同步透传，`this` 指向实例，不计数、不参与取消） |
| `immediate` 选项 | 支持（`options.immediate` 与单次 `config.immediate`） | 不支持（`UseHttpPromiseOptions` 不含该字段，传入也被忽略） |
| `initialData` 选项 | 支持（单次 `config.initialData`） | 作为自定义字段被剥离 |
| 实例级状态 | `loading` / `pendingCount` / `cancel` / `cancelAll` | 同左 |
| 结果与错误 | 各自句柄的 `data` / `response` / `error` / `canceled` / `status` | 只在 Promise 上 |

两者共用 `setupHttp` 注入的默认实例与同一套请求执行 / 取消逻辑，但**每次调用都创建独立 runtime**（各自的 `pendingCount`、`loading`、`cancelKey` 映射与在途 controller 集合），互不串扰；可以在同一项目甚至同一组件中混用。

两者返回对象都是 `shallowReadonly(reactive(...))`：

- 方法可安全解构：`const { get, post, cancelAll } = useHttp()`；闭包不依赖 `this`。
- 状态字段自动解包且只读：写 `http.loading` / `handle.data`，**不要 `.value`、不要解构状态字段**；`watch` 传 getter：`watch(() => handle.loading, cb)`。
- 实例级**只有** `loading` / `pendingCount` 与 `cancel(cancelKey)` / `cancelAll(reason?)`；没有实例级 `data` / `error` / `clearError`。并发请求结果互不覆盖。

## 3 响应式风格实践

```vue
<script setup lang="ts">
import { useHttp } from "@vueboot/composables/use-http";

interface User {
  id: number;
  name: string;
}

const { get, cancelAll } = useHttp();
const detail = get<User>("/user/1");
</script>

<template>
  <div v-if="detail.loading">加载中…</div>
  <div v-else-if="detail.error">加载失败</div>
  <div v-else-if="detail.canceled">已取消</div>
  <div v-else>{{ detail.data?.name }}</div>
  <button @click="detail.execute()">重新加载</button>
  <button @click="detail.cancel()">取消本次请求</button>
  <button @click="cancelAll()">取消全部请求</button>
</template>
```

- 请求方法：`request` / `get` / `delete` / `head` / `options` / `post` / `put` / `patch` / `postForm` / `putForm` / `patchForm`。
- 所有请求方法的 `config` 均可省略、传 `undefined` 或 `null`，运行时按空配置处理；`post(url)` 省略 `data` 时仍以 `undefined` 占位并转发配置对象。
- `initialData`：请求成功前句柄 `data` 的初始值（默认 `undefined`），任意值原样保留（含 `null` / `0` / `false` / `""`）；失败后保留，成功后才替换为 `response.data`。
- `immediate` 优先级：`config.immediate` > `options.immediate` > `true`。`immediate: false` 时调用方法返回 `idle` 句柄：不发请求、不创建 controller、不占 `pendingCount`、`promise` 为 `null`。
- `handle.execute()`：发起或再次发起同一请求（同一 method / url / data / 已解析配置），返回新的 Promise 并更新 `handle.promise`；若当前在途且存在内部 controller，先取消旧请求。再次 `execute()` 开始时清 `error` 与 `canceled`，`data` / `response` 保留旧值直到成功替换。
- 竞态保护：每次 `execute()` 递增内部 attempt token，只有最新一次尝试能更新句柄状态；旧请求后续成功 / 失败 / 取消都不覆盖新状态，但仍正常扣减实例 `pendingCount`。
- `handle.cancel(reason?)`：仅取消本次句柄当前在途请求；幂等；未在途 / `idle` / 已结束无操作；`reason` 透传给内部 `AbortController.abort`。取消不会立刻把状态改成 `canceled`，要等请求以取消错误 settle 后句柄才进入 `canceled`（若请求忽略 abort，句柄保持 `pending` 直到 settle）。
- `handle.promise` 保留底层 Promise 引用（不经过响应式包装），内部挂了一个空 `catch`：仅消费模板状态、不 `await` 时不会触发 `unhandledrejection`；`await handle.promise` / `execute()` 仍能收到原始 rejection。

## 4 Promise 风格实践

```ts
import { useHttpPromise } from "@vueboot/composables/use-http";

const { get, post, cancelAll } = useHttpPromise();

interface User {
  id: number;
  name: string;
}

const list = await get<User[]>("/users");
const created = await post<User>("/users", { name: "Ada" });
```

- 方法与 `AxiosInstance` 对应方法同名、参数顺序一致；`config` 额外接受 `null`；返回由泛型 `R` 决定的 Promise，默认 `R = AxiosResponse<T>`。
- `getUri` 用 `Reflect.apply` 保留实例 `this` 绑定，同步返回结果，不纳入 `pendingCount` 与取消。
- 返回的 Promise 保留 axios 的 resolve 值 / reject 原因，不包装或改写 `AxiosResponse` / `AxiosError` / 取消错误；调用方需自行 `catch` / `try...catch`。
- **错误对象可能携带敏感配置（`1.1.0` 警示）**：axios 的 `AxiosError` 通常带有 `config`（其中 `headers` 可能含 `Authorization` / `Cookie`）、`request` 与 `response`；`handle.error`、rejection 与 `toJSON()` 均可能把凭据带进日志或监控上报。上报 / 序列化前请剥离 `config` / `headers` / `request` / `response`，或只挑白名单字段。
- 请求方法同步抛错（或装配后请求方法被删除 / 不可调用）转为 rejected Promise，不向调用方同步抛出；`getUri` 为同步透传，方法不可用 / 抛错时会同步抛出。

## 5 请求配置与入参兜底

`UseHttpRequestConfig<D> = AxiosRequestConfig<D> & { cancelKey?: string }`；响应式风格额外支持 `immediate` 与 `initialData`。

- **自定义字段剥离**：`cancelKey` / `immediate` / `initialData` / `signal` 在转发 axios 前剥离；`signal` 统一由内部注入 / 合并。不修改调用方配置对象。
- **每次请求浅拷贝**：`dispatch` 每次执行（含每次 `execute()`）用 `{ ...parsed.config }` 复制配置并注入 signal，多次 `execute()` / 同一配置对象多次请求不会串用 signal。
- **配置读取容错**：`config` 为 `undefined` / `null` / 非对象 / 数组 / 不可遍历 Proxy / revoked Proxy / 函数时按空配置处理；可遍历对象用 `Object.keys` 只复制自有可枚举字符串键，单个字段 getter 抛错只丢弃该字段；`cancelKey` / `immediate` / `initialData` / `signal` 用安全读取，getter 抛错按未提供处理。
- **`cancelKey`**：仅非空字符串生效（空白字符串 `" "` 也算有效 key）；非字符串 / 空串 / Symbol 被忽略；仅在同一次 `useHttp` / `useHttpPromise` 运行时内互斥，不跨运行时、不跨实例。
- **`immediate` / `initialData`**：`immediate` 只认严格 boolean，非法值按未设置处理；`useHttpPromise` 同样剥离这两个字段但忽略其语义。
- **`signal`**：用户 `config.signal` 需为对象且具备函数类型的 `addEventListener` 与 `removeEventListener`；形状不符 / 读取抛错按未提供处理。内部 controller 通过 `linkUserSignal` 与用户 signal 合并：
  - 使用前读取 `userSignal.aborted`：为 `true` 时立即取消内部 controller 并透传 `reason`（`reason` getter 抛错按无 reason 取消）；`aborted` getter 抛错时该 signal 按未提供处理（不链接、不监听，仍注入内部 signal）；
  - 未取消时监听 `abort` 事件并透传 `reason`；请求 settle 后 `removeEventListener` 解绑；
  - `addEventListener` / `removeEventListener` 抛错不阻断请求。
- **原型安全**：配置拷贝使用无原型对象 `Object.create(null)` 遍历写入，再展开为转发配置；配置自带 `"__proto__"` 键会作为自有属性复制，不污染 `Object.prototype`；原型链上的属性不会被复制。
- **`response.data`**：响应非对象或读取 `data` getter 抛错时，句柄 `data` 为 `undefined`，Promise 仍原样完成。

## 6 句柄状态机

| 事件 | `status` | `loading` | `data` | `response` | `error` | `canceled` | `promise` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `immediate: false` 创建 | `idle` | false | `initialData` / undefined | null | null | false | null |
| `immediate: true` 创建 | `pending` | true | `initialData` / undefined | null | null | false | 当前 Promise |
| `execute()` 开始 | `pending` | true | 保留旧值 | 保留旧值 | null | false | 新 Promise |
| 成功 | `success` | false | `response.data`（读取失败为 undefined） | 当前响应 | null | false | 当前 Promise |
| 非取消失败 | `error` | false | 保留旧值 | 保留旧值 | 拒绝原因 `err` | false | 当前 Promise |
| 取消 | `canceled` | false | 保留旧值 | 保留旧值 | 保持 `null`（取消不写 error） | true | 当前 Promise |

- 句柄是 `shallowReadonly(reactive(...))`（不是深 `readonly`），Promise / response / data 不被深度代理；顶层只读、属性自动解包。
- `status = "canceled"` 的判定基于结构化取消错误：`code === "ERR_CANCELED"`、`__CANCEL__ === true` 或 `name === "CanceledError"`（属性读取 `try/catch`，不引入 axios 运行时依赖）。
- 旧尝试被同句柄再次 `execute()` 取消时，新尝试继续拥有句柄，`canceled` 由新尝试自己的结果决定。

## 7 取消、cancelKey 与作用域

取消来源：用户 `config.signal`、句柄 `cancel()`、实例 `cancelAll()`、实例 `cancel(cancelKey)`、同 `cancelKey` 新请求、同句柄再次 `execute()`、作用域销毁（`autoCancel: true` 且存在活跃 scope）。

```ts
import { useHttp } from "@vueboot/composables/use-http";

const searchHttp = useHttp();
const first = searchHttp.get("/search?q=a", { cancelKey: "search" });
const second = searchHttp.get("/search?q=ab", { cancelKey: "search" });
// 同一个 runtime：second 发起时自动取消 first

const otherHttp = useHttp();
const third = otherHttp.get("/search?q=abc", { cancelKey: "search" });
// otherHttp 是另一次 useHttp() 创建的 runtime，不会取消 second
```

- **每个请求独立 controller**：Promise 风格、响应式句柄及每次 `execute()` 各自尝试创建独立 `AbortController`。
- **`cancelKey` 映射**：本次 runtime 内 `Map<key, controller>`；同 key 新请求先 abort 旧请求再登记自己；`finalize` 只在映射仍指向自己的 controller 时删除，避免旧请求误删新请求登记。
- **实例 `cancel(cancelKey)`**：只接受非空字符串；不存在 / 无效 key 无操作；命中后立即从 `keyed` 与 `controllers` 删除并 abort（之后 `cancelAll` 不会再次 abort 该 controller）；`pendingCount` 在该请求 settle 时扣减。
- **实例 `cancelAll(reason?)`**：清空并 abort 当前全部在途 controller；幂等；`reason` 透传 `abort(reason)`。`controllers.clear()` / `keyed.clear()` 立即生效。
- **作用域自动取消**：仅 `autoCancel` 严格为 `true`（默认）且 `getCurrentScope()` 为真时注册 `onScopeDispose(cancelAll)`；无 scope 不注册、不告警。`autoCancel: false` 时 scope 停止不取消在途请求。
- **取消不写 `error`**：取消请求的 Promise 以取消错误 reject，句柄 `status = "canceled"` / `canceled = true` / `error = null`，`pendingCount` 正常回减；`useHttpPromise` 只返回 rejected Promise。
- **取消不依赖 axios 运行时**：通过错误对象形状判断，任意对象命中 `ERR_CANCELED` / `__CANCEL__` / `CanceledError` 即视为取消；`isCanceledError` 读取属性抛错时按非取消处理。
- **误判后果（`1.1.0` 边界说明）**：若业务拦截器 / 自定义 adapter / mock 抛出的错误恰好带 `code: "ERR_CANCELED"`、`__CANCEL__: true` 或 `name: "CanceledError"`，句柄会进入 `canceled` 且 `error` 保持 `null`，真实失败原因不会写入句柄；但 `await handle.promise` / `useHttpPromise` 仍以原始错误 reject。不要给普通业务错误复用这些字段。
- **安全 abort**：`controller.abort(reason)` 抛错时回退为无参 `abort()`，仍失败则忽略，不向调用方抛出。
- **`AbortController` 降级**：
  - 不存在、构造抛错、或返回对象缺少函数 `abort` / `signal` 非对象时，本次请求不创建内部 controller；
  - 不注入内部 signal；若传了合法用户 signal 则原样透传给 axios；
  - `pendingCount` / `loading`、句柄状态与用户 signal 取消不受影响（合法用户 signal 原样透传，仍由 axios 处理）；实例 `cancel` / `cancelAll`、句柄 `cancel()`、同 `cancelKey` 替换取消均为空操作（同 key 请求不互斥）。

## 8 错误契约汇总

| 场景 | 结果 |
| --- | --- |
| `setupHttp` 非法实例（`undefined`、非对象、数组、缺少方法、revoked Proxy / 抛错 getter） | 同步抛 `TypeError`，默认实例保持不变 |
| `useHttp` / `useHttpPromise` 显式 `options.instance` 非法（非 `null` / `undefined` 且不是合法实例） | 同步抛 `TypeError` |
| `useHttp` / `useHttpPromise` 无可用实例（未传合法 `instance` 且默认实例为空） | 同步抛 `TypeError` |
| `options` 省略 / `null` / 非对象 / 数组 / revoked Proxy / 读取抛错 | 按默认配置处理，不因 `options` 本身抛错；仍受「无可用实例」约束 |
| `options.autoCancel` / `useHttp` 的 `options.immediate` 非法 | 仅严格 boolean 生效，其余回退默认 `true`，不抛错 |
| 请求 `config` 省略 / `undefined` / `null` / 非对象 / 数组 / 不可遍历 / revoked Proxy | 按空配置处理，不抛错 |
| 请求 `config` 单个字段 getter 抛错 | 只丢弃该字段，其余字段继续保留，不抛错 |
| `cancelKey` 非字符串或空串 / `immediate` 非严格 boolean / `signal` 形状不符或读取抛错 | 按未提供处理；`cancelKey` / `immediate` / `initialData` / `signal` 均不转发给 axios |
| `initialData` 任意值 | 原样作为句柄初始 `data`（含 `null` / `0` / `false` / `""`）；getter 抛错按 `undefined` |
| 请求本身失败（非取消） | Promise 以 axios 错误 reject，不吞错；`pendingCount` 回减，`useHttp` 当前尝试句柄 `status = "error"` / `error = err` / `canceled = false` |
| 请求被取消 | Promise 以取消错误 reject；`pendingCount` 回减，`useHttp` 当前尝试句柄 `status = "canceled"` / `canceled = true` / `error = null` |
| 实例方法同步抛错 / 缺少方法 | 转为 rejected Promise，不向调用方同步抛出；`pendingCount` 回减，`useHttp` 当前尝试句柄转入 `error` 并记录该错误 |

## 9 SSR 与边界

- 不访问 `window` / `document`，Node / SSR 可直接使用；仅依赖全局 `AbortController`（缺失时按第 7 节降级）。
- 无活跃 scope 时正常工作，仅不自动取消；模块级默认实例在同一进程内共享，不是每请求隔离；每次 `useHttp()` / `useHttpPromise()` 仍各自创建独立运行时。
- **SSR 必须使用 `options.instance`（`1.1.0` 加固）**：SSR / 多请求同进程场景禁止用 `setupHttp(perRequestInstance)` 注入请求级实例（并发请求会互相覆盖，导致认证 / 租户上下文串号）；请在每请求内调用 `useHttp({ instance })` / `useHttpPromise({ instance })`。服务端（无 `window`）调用非 `null` 的 `setupHttp` 时，dev 构建会 `console.warn` 一次性提示（生产静默，不改变行为）。
- `useHttp()` 的响应数据、响应与错误只保存在各自的请求句柄中，不写入运行时；同一运行时内并发请求各自从自己的句柄读取结果与错误。
- 响应式句柄内部对 `promise` 挂了空 `catch` 避免 unhandledrejection；调用方显式 `await handle.promise` / `execute()` 仍收到原始 rejection。
- `useHttpPromise` 返回的 Promise 不吞错，调用方需自行 `catch` / `try...catch`。
- 本包不做认证头注入、JWT 刷新、响应信封解包、错误归一化与日志；这些能力属于 `@vueboot/http` 或应用层。

## 10 落地推荐与边界提醒

- 模板展示状态用 `useHttp`；命令式 `await` 用 `useHttpPromise`。
- 不要把 `useHttp()` 放在每次渲染 / 每次事件里重复创建，否则 runtime 与 `pendingCount` 无法跨调用共享；需要共享取消与计数时复用同一个实例。
- 列表搜索等竞态场景用 `cancelKey`，并保持在同一 runtime 内；跨 runtime 的 `cancelKey` 不互斥。
- 组件内发起响应式请求时利用默认的 `autoCancel: true`；若请求需要跨组件卸载继续完成，显式 `useHttp({ autoCancel: false })`。
- 处理 `useHttpPromise` / `execute()` 返回的 Promise rejection（取消错误也要处理），否则未处理 rejection 可能冒泡到全局。
- 不要解构句柄或实例的状态字段；`watch` 传 getter；方法可以解构。
- 自定义字段（`cancelKey` / `immediate` / `initialData`）不会转发给 axios；其余 axios 配置保持原样透传，不修改调用方对象。