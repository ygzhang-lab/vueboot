# @vueboot/composables — 主题 / 横竖屏 / User-Agent / HTTP 请求

← [VueBoot](../../README.md) · [Composables 接口参考（API）](./API.md)

**Tree-shaking**：支持（ESM only + `sideEffects: false`，模块求值无副作用，按名导入即可移除未使用的导出）。

把每个项目都要写一遍的环境判断收敛成两行调用：主题（`auto` / `light` / `dark`）、横竖屏、
视口尺寸、以及 UA 解析出的系统 / 浏览器 / App 容器。状态是模块级单例的只读响应式对象，
同时自动把结果同步到 `<html>` 上，CSS 可以直接用。

另提供 `@vueboot/composables/use-http` 子路径：对接任意 axios 实例的请求封装，可自由选择
响应式句柄（`useHttp`）或 Promise 风格（`useSyncHttp`），自动处理请求取消、竞态互斥与
loading / data / error 状态。

依赖：`vue` 3.5+；`use-http` 子路径另需 `axios` 1.7+（可选 peer 依赖，仅类型引用，运行时零依赖）。

| 入口                                  | 返回                             | 作用                                                   |
| ------------------------------------- | -------------------------------- | ------------------------------------------------------ |
| `useEnvironment()`                    | `EnvironmentState`               | 主题模式、横竖屏、视口宽高                             |
| `setupEnvironment(options)`           | `void`                           | 首次初始化前配置主题 key 与第三方亮 / 暗 class         |
| `useUserAgent()`                      | `UserAgentState`                 | 系统、设备形态、浏览器、内核、App 容器                 |
| `ComposablesPlugin`                   | —                                | `app.use()` 安装，提供 `$env` 与三个工具方法           |
| `useColorMode()`                      | `WritableComputedRef<ColorMode>` | 可写主题模式 ref（持久化 + 同步 `.light` / `.dark`）   |
| `usePreferredDark()`                  | `ComputedRef<boolean>`           | 系统是否偏好暗色                                       |
| `useEventListener()`                  | `() => void`                     | 可停止的事件监听，返回幂等 `stop()`                    |
| `@vueboot/composables/environment`    | `EnvironmentState`               | 窄入口：只含 `useEnvironment()` / `setupEnvironment()` |
| `@vueboot/composables/use-user-agent` | `UserAgentState`                 | 窄入口：只含 `useUserAgent()`                          |
| `@vueboot/composables/user-agent`     | —                                | 纯函数：`parseUserAgent` / 能力探查 / 版本工具         |
| `@vueboot/composables/orientation`    | —                                | 纯函数：`resolveOrientation`                           |
| `@vueboot/composables/use-http`       | `setupHttp` / `useHttp` / `useSyncHttp` | HTTP 请求封装（响应式句柄 / Promise 风格）        |

## 安装

```bash
pnpm add @vueboot/composables vue
# 使用 HTTP 子路径时再安装 axios（可选 peer 依赖）
pnpm add axios
```

## 按需引入与 tree-shaking

`0.4.0` 起主入口 `import` 时**不再产生任何副作用**：不解析 UA、不注册 `window` /
`matchMedia` 监听，打包器可以按导出摇树。这些初始化推迟到首次调用 `useEnvironment()` /
`setupEnvironment()` / `useUserAgent()` 时才开始。

需要显式窄入口时用子路径，语义与主入口完全一致（`environment` / `use-user-agent` 之外还有纯函数入口 `user-agent` / `orientation`）：

```ts
import { useEnvironment } from "@vueboot/composables/environment";
const env = useEnvironment();
```

```ts
import { useUserAgent } from "@vueboot/composables/use-user-agent";
const ua = useUserAgent();
```

HTTP 请求封装只从子路径导入（不进入主入口，未安装 axios 的项目不受影响）：

```ts
import { setupHttp, useHttp, useSyncHttp } from "@vueboot/composables/use-http";
```

纯函数（不依赖 Vue、可在服务端用）仍走 `@vueboot/composables/user-agent` 与
`@vueboot/composables/orientation`。

## 快速开始

```ts
import { useEnvironment, useUserAgent } from "@vueboot/composables";

const env = useEnvironment();
const ua = useUserAgent();

env.isDark; // boolean，跟随系统 + 用户选择后的结果
env.isPortrait; // boolean，竖屏
env.setThemeMode("dark"); // 写主题：唯一写入口

ua.isWeChat; // boolean，是否微信内置浏览器
ua.osName; // "Android" | "iOS" | "iPadOS" | ... | null
await ua.refreshUserAgent(); // 主动重新解析（例如切换了桌面/移动模式之后）
```

> 属性已经是解包后的值：模板和脚本里都写 `env.isPortrait` / `ua.isWeChat`，**不要**再写
> `.value`。CSS 侧可以直接用 `html[data-theme="dark"]`、`html[data-orientation="portrait"]`
> 或 `.light` / `.dark` class。

## HTTP 请求（useHttp / useSyncHttp）

先在应用入口注入你的 axios 实例（可以是 `@vueboot/http` 的 `createHttp()` 返回的 `http`）：

```ts
import { setupHttp } from "@vueboot/composables/use-http";
import { http } from "@/http";

setupHttp(http);
```

每次使用时可自由选择风格。二者共用 `setupHttp` 注入的默认 axios 实例与同一套请求执行 /
取消逻辑，但每次调用 `useHttp()` / `useSyncHttp()` 都会创建独立 runtime：

```ts
import { useHttp, useSyncHttp } from "@vueboot/composables/use-http";

// Promise 风格：方法与 axios 签名一致
const { get, post } = useSyncHttp();
const res = await get<User[]>("/users");

// 响应式风格：返回响应式句柄，模板直接写 handle.loading / handle.data
const reactiveHttp = useHttp();
const detail = reactiveHttp.get<User>("/user/1");
// detail.status / detail.loading / detail.data / detail.response / detail.error / detail.canceled
```

```vue
<script setup lang="ts">
import { useHttp } from "@vueboot/composables/use-http";

const { get } = useHttp();
const detail = get<User>("/user/1");
</script>

<template>
  <div v-if="detail.loading">加载中…</div>
  <div v-else-if="detail.error">加载失败</div>
  <div v-else-if="detail.canceled">已取消</div>
  <div v-else>{{ detail.data?.name }}</div>
</template>
```

- **自动取消**：组件 / 作用域卸载时自动取消在途请求；`useHttp({ autoCancel: false })` 可关闭。
- **手动取消**：单请求传 `config.signal`（或响应式句柄 `handle.cancel()`），
  按 `cancelKey` 用 `cancel("key")`，全部用 `cancelAll()`。
- **竞态控制**：传 `cancelKey`，在同一次 `useHttp()` / `useSyncHttp()` 返回的 runtime 内，
  同 key 的新请求会自动取消旧请求；不同次调用创建的 runtime 之间、不同 axios 实例之间
  互不影响。
- **延迟 / 手动执行**：`useHttp({ immediate: false })` 或单次
  `get(url, { immediate: false })` 返回 idle 句柄，调用 `handle.execute()` 发起或再次请求。
- **多实例项目**：`useHttp({ instance: otherAxios })` / `useSyncHttp({ instance: otherAxios })`
  单次覆盖默认实例。
- **配置可省略**：所有请求方法的 `config` 都可以省略、传 `undefined` 或 `null`，运行时都按
  空配置处理；其他非法值（如非对象、数组）在运行时也按空配置处理。

`cancelKey` 只在同一个 runtime 内互斥，`cancel("key")` 也只作用于所属 runtime 的登记：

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

> `useHttp()` 返回的实例与请求句柄都是 `shallowReadonly(reactive(...))`：属性自动解包，
> 模板和脚本都写 `detail.loading`，**不要**写 `.value`，**不要解构状态字段**；`watch` 传
> getter：`watch(() => detail.loading, cb)`。方法可以安全解构：`const { get, post } = useHttp()`。
> 句柄的 `data` / `error` / `response` / `canceled` / `status` 只属于该次请求；实例上只有
> `loading`、`pendingCount` 与取消方法。

## 作为插件安装

需要全局 `$env` 时用插件安装，options 与 `setupEnvironment()` 相同：

```ts
import { createApp } from "vue";
import { ComposablesPlugin } from "@vueboot/composables";

// App 为你的根组件
const app = createApp(App);
app.use(ComposablesPlugin, {
  storageKey: "my-app-color-mode",
  lightClass: "van-theme-light",
  darkClass: "van-theme-dark",
});
app.mount("#app");
```

安装后组件里可直接用 `$env`（等价于 `useEnvironment()`），插件对象上也带
`useColorMode` / `usePreferredDark` / `useEventListener`：

```vue
<script lang="ts">
import { defineComponent } from "vue";

export default defineComponent({
  mounted() {
    console.log(this.$env.isDark, this.$env.colorMode);
  },
});
</script>

<template>
  <p>{{ $env.isPortrait }}</p>
</template>
```

**options 只能在 `app.use()` 时给**：插件安装即初始化，之后调用 `setupEnvironment()` 不会
生效；**dev 构建**下会告警提示，生产构建静默（原因见 FAQ b）。

## 使用约定

- **模块级单例，不要解构**：多次 `useEnvironment()` / `useUserAgent()` 返回同一个对象，
  解构（`const { isPortrait } = env`）会丢掉响应性。
- **`watch` 必须传 getter**：`watch(() => ua.isWeChat, cb)`；直接传 `ua.isWeChat` 不会触发。
- **只读 + 单一写入口**：`useEnvironment()` / `useUserAgent()` 返回的是只读状态，主题通过
  `env.setThemeMode()` 修改、UA 通过 `ua.refreshUserAgent()` 重新解析；需要可写的主题 ref
  时用 `useColorMode()`。其余属性都由库维护。
- **环境变化自动同步**：视口缩放、软键盘弹出、横竖屏切换、系统亮暗切换、其他标签页修改主题
  都会自动更新状态，无需手动刷新；UA 只在 `pageshow` 与手动 `refreshUserAgent()` 时重算
  （见 FAQ h）。
- **SSR / Node 只用纯函数**：服务端渲染时状态降级为 0 / false / 竖屏；需要按请求判断时用
  子路径的 `parseUserAgent` / `resolveOrientation`（见 FAQ d）。
- **`useColorMode` 请在模块 / 应用级作用域创建**：在组件 `setup()` 里创建时，组件卸载后
  持久化与 `<html>` 同步都会停止（dev 构建会 `console.warn` 提示一次）。

## FAQ

**传 `null` 或错误类型会抛错吗？**
自 `0.5.0` 起，`parseUserAgent`、`resolveOrientation`、`useColorMode` 等公开入口会兜底：`null` 按空对象 / 空快照处理，非有限尺寸视为不可用，`setThemeMode` 的非法值被忽略并保持当前主题。自 `0.6.1` 起，这些入口的类型签名与运行时一致（可直接传 `null` / 省略尺寸）；`useEventListener` 对非法 event / listener 返回 noop；`detectTouchSupport` 不再把字符串 `maxTouchPoints` 当成有触屏；`ComposablesPlugin` 对非法 app 跳过安装。

**a) 如何自定义主题持久化 key 和 Vant 等框架的亮 / 暗 class？**

用 `setupEnvironment()`，并且**必须在首次 `useEnvironment()` 之前**调用（通常放在应用入口、
`app.mount()` 之前）：

```ts
import { setupEnvironment, useEnvironment } from "@vueboot/composables";

setupEnvironment({
  storageKey: "my-app-color-mode", // 默认 "vueboot-color-mode"
  lightClass: "van-theme-light", // 默认不写任何第三方 class
  darkClass: "van-theme-dark", // Vant 4 用户按需开启
});

app.mount("#app");
```

默认只维护 `.light` / `.dark` 两个 class；需要兼容旧版本时传
`storageKey: "h5.color-mode"` 可保留用户已保存的主题。

`lightClass` / `darkClass` **只接受单个 class 名**：不要带前导 `.`，不要包含空格、逗号、
制表符等字符。正确写法是 `"van-theme-dark"`，不是 `".van-theme-dark"`，也不是
`"van-theme-dark other-class"`——本包不会拆分或修正这些值。

**b) 为什么初始化之后再调用 `setupEnvironment()` 不生效？**

`storageKey` / `lightClass` / `darkClass` 在首次初始化时读取一次，之后固定——这样配置不会
中途变化，也不会在初始化之后被悄悄覆盖。初始化之后调用带 options 的
`setupEnvironment()` 会被忽略，dev 构建下会 `console.warn` 提示（生产构建静默、不抛错）。

**c) 为什么 `watch` 不触发 / 为什么不能解构？**

两者是同一个原因：状态对象是 `readonly(reactive(...))`，属性访问即求值。解构会把值复制成
普通布尔，`watch` 直接传值则拿到的是一次性快照。正确写法：
`watch(() => ua.isWeChat, cb)`。

**d) 服务端怎么做 UA / 方向判断？**

用不依赖 Vue 与 DOM 的纯函数子路径，显式把请求信息传进去：

```ts
import { parseUserAgent } from "@vueboot/composables/user-agent";

const rawHeader = req.headers["user-agent"];
const ua = parseUserAgent({
  userAgent: Array.isArray(rawHeader) ? rawHeader[0] ?? "" : rawHeader ?? "",
});
```

方向判断同理：`import { resolveOrientation } from "@vueboot/composables/orientation"`，
传入 `screenType` / `window.orientation` / 视口宽高即可。注意首屏不要用 `isMobile` 决定
渲染分支，否则会出现 hydration 不一致。

**e) 为什么 `width` / `height` 会是 `0`？**

视口尺寸只从 `window.innerWidth` / `documentElement.clientWidth` 读取，读不到时保持 `0`
（预渲染、隐藏容器、`display: none`、SSR），不会用 `screen` 的物理尺寸代替——两者语义
不同，混用会把方向判错。`0` 是合法状态，此时方向会退回到 orientation API 判断。

**f) 为什么 `osVersion` 会是 `"10"` 或 `"18.6"`，为什么 `deviceBrand` 可能是 `null`？**

UA 里的版本号会被浏览器冻结，读到的不一定是真实版本：Android 在 Chromium 110 起把系统版本
固定成 `10`（真实版本靠 UA-CH 异步补写）；iOS 26+ 把系统版本冻结在 18.6，此时取 Safari 的
`Version/`；Windows 只有 NT 版本，Windows 10 / 11 都是 `"10.0"`。`deviceBrand` 是先匹配
品牌名、再用常见厂商型号前缀尽力推断出来的，Android UA 多数只报型号，识别不出就是 `null`
——把它当「可有可无的展示信息」，不要用于功能分支。完整规则与限制见 [API.md](./API.md)。

**g) 为什么把 `@vueuse/core` 的三个函数内联进来？**

本包原先只用到三个 VueUse 函数：`useEventListener`、`usePreferredDark`、`useColorMode`，
`0.3.3` 起改为包内实现并作为公共导出。等价范围包括跨标签页 storage 同步、切换主题时禁用
过渡、读取阶段写回默认值（read-time writeDefaults），持久化格式与 `.light` / `.dark` 行为
不变；未实现的 VueUse 选项列在 [API.md](./API.md) 的差异清单里。

**h) 状态会自动更新吗？哪些变化会触发更新？**

会。`useEnvironment()` 的状态由包内部监听驱动，不需要手动刷新：

| 客户端变化                              | 自动更新的状态                                      |
| --------------------------------------- | --------------------------------------------------- |
| 窗口缩放、软键盘弹出（`visualViewport`） | `width` / `height`                                  |
| 横竖屏切换                              | `isPortrait` / `resolvedOrientation` 等方向字段     |
| 系统亮 / 暗模式切换                     | `isDark` / `colorTheme`（`colorMode` 为 `auto` 时） |
| 其他标签页修改主题                      | `colorMode` / `isDark` 等                           |
| 浏览器前进 / 返回（BFCache）            | 重读视口、方向，并重新解析 UA                       |

**UA 状态不做持续观测**：页面存活期内 UA 基本不变，只在 `pageshow` 与
`refreshUserAgent()` 时重新解析。切换桌面 / 移动模式后，或首屏读数不可信时，请主动调用
`await ua.refreshUserAgent()`。

监听在首次初始化时注册，不会因为调用方组件卸载而停止。完整的触发源与更新方式见
[API.md 的「响应式与更新时机」](./API.md#响应式与更新时机)。

**i) `useHttp` 和 `useSyncHttp` 怎么选？**

- 模板里要直接展示请求状态（句柄的 `loading` / `data` / `error` / `canceled` / `status`）、
  需要手动刷新（`execute()`）或延迟请求，选响应式风格 `useHttp`：每次请求返回独立的
  `HttpRequestHandle`，响应式数据与错误由句柄承担；实例上只提供 `loading` / `pendingCount`
  与 `cancel` / `cancelAll`，请求结果与错误一律读句柄。
- 命令式调用、直接 `await` 或链式处理响应，选 `useSyncHttp`：调用即返回 Promise / axios
  响应，不提供响应式句柄。
- 两者可以在同一项目甚至同一组件里混用。每次调用 `useHttp()` / `useSyncHttp()` 都会创建
  独立 runtime，`loading` / `pendingCount` 与 `cancelKey` 作用域互不共享。

**j) 如何取消单个请求或全部请求？**

```ts
const { get, cancel, cancelAll } = useHttp();

// 单个请求：原生 AbortController
const controller = new AbortController();
get("/users", { signal: controller.signal });
controller.abort();

// 单个响应式句柄
const detail = get("/user/1");
detail.cancel();

// 按 cancelKey 取消
get("/search?q=a", { cancelKey: "search" });
cancel("search");

// 全部取消
cancelAll();
```

取消产生的错误是 axios `CanceledError`（`code: "ERR_CANCELED"`），不会写入句柄的 `error`；
调用方仍需处理返回的 Promise 的 rejection，句柄的 `canceled` 会变为 `true`。

**k) 怎么延迟发送请求或手动刷新？**

```ts
const http = useHttp({ immediate: false });
const req = http.get("/list", { initialData: [] }); // 此时 status=idle，不发请求
await req.execute(); // 点击按钮 / 条件满足时发起
await req.execute(); // 再次调用会先取消当前在途请求，再重新发起
```

`immediate` 也可以只对某一次请求覆盖：`http.get("/list", { immediate: false })`。
请求期间句柄的 `data` 保留旧值，成功后才替换；失败时句柄的 `error` 写入错误，重试开始时
会清空该句柄的 `error`。错误只记录在对应句柄上，实例不保存请求结果。

**l) 实例级 loading / pendingCount 和取消怎么用？**

```ts
const http = useHttp();

http.get("/users", { cancelKey: "users" });
console.log(http.loading, http.pendingCount); // true, 1（请求在途时）
http.cancel("users"); // 按 cancelKey 取消，仅作用于这次 useHttp() 创建的 runtime
```

`loading` / `pendingCount` 是只读自动解包属性：`loading` 在任意并发请求在途时为 `true`，
全部 settle 后为 `false`；`pendingCount` 是当前在途请求数。实例级只有这两个状态和
`cancel(cancelKey)` / `cancelAll(reason)`；响应式数据与错误请直接读对应请求句柄的
`handle.data` / `handle.error`。

## 测试覆盖率

`pnpm test:coverage` 最近一次全量结果：

| 语句 | 分支 | 函数 | 行 |
| --- | --- | --- | --- |
| 97.63% | 94.87% | 99.01% | 98.71% |

在仓库根目录执行 `pnpm test:coverage` 可复现；低于 `vitest.config.ts` 的阈值时命令失败。

## 延伸阅读

- [Composables 接口参考（API）](./API.md)：完整字段表、DOM 副作用与时序、UA 解析规则、版本工具语义。
- [VueBoot](../../README.md)：五个包的定位、安装与设计原则。
