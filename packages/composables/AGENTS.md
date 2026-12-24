# AGENTS.md — @vueboot/composables

`@vueboot/composables — Vue 3 主题 / 横竖屏 / User-Agent 与 HTTP 请求封装`。先读 [`README.md`](README.md)；本文件只列 agent 必须知道的内部契约、执行顺序、不变量与易错点，不复述用户教程。

## 文档地图

| 文档 | 面向 | 内容边界 |
| --- | --- | --- |
| `README.md` | 使用者 | 按 1 介绍 → 2 安装 → 3 使用（Vue 3 工作流程：3.1 入口插件 / 3.2 主题 / 3.3 方向视口 / 3.4 UA / 3.5 HTTP / 3.6 插件工具 / 3.7 窄入口 tree-shaking / 3.8 落地建议）→ 4 QA → 5 API 链接组织；保留入口速查、行为速查与覆盖率 |
| `docs/design.md` | 使用者 / 协作者 | 设计取舍、约束、依赖、适用于 / 不适用场景、职责边界 |
| `docs/environment.md` | 使用者 / 协作者 | 环境状态与主题：`useEnvironment` / `setupEnvironment` / `useColorMode`、方向判定、DOM 副作用、响应式更新时机、初始化失败回滚、SSR、HMR |
| `docs/user-agent.md` | 使用者 / 协作者 | UA 快照与刷新、UA-CH、平台 / 形态 / 系统版本、浏览器 / 内核 / App 容器、能力探查、版本工具、SSR 限制 |
| `docs/http.md` | 使用者 / 协作者 | `setupHttp`、`useHttp` 响应式句柄、`useHttpPromise`、配置兜底、句柄状态机、取消 / `cancelKey` / 作用域、`AbortController` 降级 |
| `docs/utilities.md` | 使用者 / 协作者 | `ComposablesPlugin`、`usePreferredDark`、`useEventListener` |
| `docs/API.md` | 使用者 | 完整入口清单、导出、签名、选项、执行顺序、入参兜底、错误形状、边界条件与版本标注 |
| `docs/CHANGELOG.md` | 使用者 / 协作者 | 版本变更记录与发布说明 |

包根目录只保留 `README.md` 与 `AGENTS.md` 两份文档，其余文档（含 `API.md`、`CHANGELOG.md` 与专题）统一放在 `docs/` 下，避免根目录膨胀。

- `docs/` 目录已加入 `package.json` 的 `files`，随 npm 产物发布；新增文档必须同步放入 `docs/`，不要再在包根新增 `API.md`。
- 公共 API / 选项 / 事件 / 错误形状变化 → 同步 `docs/API.md`，并按影响面更新 `README.md` 对应章节与 `docs/*.md`；
- 用户可见用法或示例变化 → 同步 `README.md`（必要时 `docs/*.md`）；
- 仅内部实现 / 不变量变化 → 只更新本文件；
- 版本变更记录维护在 `docs/CHANGELOG.md`。Changesets 发布 PR 可能在包根重新生成标准 `CHANGELOG.md`，发布前需将其合并回 `docs/CHANGELOG.md` 并保持仅 `docs/` 一份。
- 文档中提到的版本号必须与已发布状态一致：当前包版本为 `1.1.2`（随 `fixed` 组同步版本）；`1.1.1`、`1.1.0` 与 `1.0.0` 均已发布，不得把已发布版本标成未发布。`1.0.0` 为文档与测试整理、非破坏性入参兜底与异常安全加固，以及运行时错误 / 告警文案英文化，不改变公开 API 签名与默认行为；新增的非破坏性兜底在 `docs/API.md` 中统一标注为 `1.0.0`。
- README / docs / API 之间的链接统一指向 `docs/` 下位置（包根 `API.md` / `CHANGELOG.md` 已迁入 `docs/`）；`docs/*.md` 顶部回链 `../../../README.md` 与 `../README.md`，专题之间用 `./<name>.md`。

## 文件职责

- `useEnvironment.ts`：主题模式、暗色、横竖屏、视口尺寸；首次调用时创建 runtime 与初始化（懒初始化，见下文）。
- `orientation.ts`：纯函数方向判定（无 DOM、可单测），`resolveOrientation` 入口逐字段安全拷贝。
- `user-agent.ts`：纯函数 UA 解析、版本工具、能力探查（读 `navigator` / `window`，但可安全降级）。
- `useUserAgent.ts`：UA 单例、响应式门面、UA-CH 补写、pageshow / focus / visibilitychange 刷新。
- `environment.ts`：子路径转发入口（`useEnvironment` / `setupEnvironment` + `EnvironmentOptions` / `EnvironmentState` / `ThemeMode` 类型）。
- `use-user-agent.ts`：kebab-case 的 UA 响应式状态子路径转发入口（只有 `useUserAgent` 与 `UserAgentState`）；纯解析函数在 `user-agent.ts`，注意与本文件 `useUserAgent.ts` 区分。
- `useEventListener.ts`：静态 target 的事件监听；返回幂等 `stop()`，有 scope 时随 scope 自动摘除。
- `useMediaQuery.ts`：媒体查询（内部实现）；对外只导出 `usePreferredDark()`。
- `useColorMode.ts`：主题模式 ref、storage 持久化、`<html>` 的 `.light` / `.dark` 与跨标签页同步。
- `plugin.ts`：`ComposablesPlugin`（安装时 `setupEnvironment(options)`，把 `$env` 挂到全局属性）。
- `useHttp.ts`：HTTP 请求封装实现 —— 模块级默认 axios 实例（`setupHttp`）、响应式风格 `useHttp`（返回 `HttpRequestHandle`）、Promise 风格 `useHttpPromise`（`useSyncHttp` 为 `1.1.2` 起的 `@deprecated` 兼容别名，仅转发调用）；共享内部 `createRuntime` / `dispatch` 执行器。只做 `import type` 引 axios，运行时零依赖。
- `use-http.ts`：`use-http` 子路径转发入口（`setupHttp` / `useHttp` / `useHttpPromise` / `useSyncHttp` 与对应公共类型）；不在主入口 `index.ts` 导出。
- `index.ts`：导出两个 composable、`setupEnvironment`、三个内联工具（`useColorMode` / `usePreferredDark` / `useEventListener`）、`ComposablesPlugin`、UA 版本工具、`detectDeviceCapabilities` 与公共类型；`useMediaQuery` 不导出。`parseUserAgent` / `resolveOrientation` 等纯函数不在主入口桶导出，必须从 `@vueboot/composables/user-agent` / `@vueboot/composables/orientation` 子路径导入。

## 懒初始化（0.4.0）

`0.4.0` 起 `useEnvironment.ts` / `useUserAgent.ts` 的模块顶层不再调用 `ref` / `computed` / `effectScope` / 事件监听，全部初始化推迟到首次调用 `useEnvironment()` / `setupEnvironment()` / `useUserAgent()`。以下契约不可破坏：

- 三者都是「首次调用时创建并缓存」：`useEnvironment.ts` 是 `getRuntime()` / `createEnvironmentRuntime()`；`useUserAgent.ts` 是 `getSnapshot()` / `getState()` / `createUserAgentState()`。
- 监听必须注册在 **detached `effectScope(true)`** 内（`createEnvironmentRuntime()` 的 `mediaScope`、`getSnapshot()` 内的 scope）：否则 `useEventListener` 的 `onScopeDispose` 会把监听绑到首次调用方的组件 scope，组件卸载即摘监听，而 runtime / 快照单例仍被缓存，再也不会重建。
- runtime 只在工厂成功返回后赋值（`runtime ??= createEnvironmentRuntime()`）；初始化失败的回滚只清 `environmentScope` / `colorMode` / `isDark` / `state` / `stopEnvironmentWatch` / class 配置，**不**重置 runtime（监听跨初始化失败存活是既有语义）。
- HMR `hot.dispose` 也在首次创建时注册，覆盖 window 监听、定时器、rAF、`mediaScope`、环境 watch 与 `environmentScope`。
- 禁止在模块顶层调用 `ref` / `computed` / `shallowRef` / `reactive` / `readonly` / `effectScope` / `useEventListener`：一旦出现，打包器就无法证明模块无副作用，`package.json` 的 `sideEffects: false` 与产物行为不再一致。
- `canUseDOM` 仍在模块加载时确定，之后修改全局 `window` / `document` 不会改变 SSR 判定；`useEnvironment.ts` 的 `animationFrameSupported`（`window.requestAnimationFrame` 探测，带 `try/catch`，`1.0.0`）改为首次真正需要合帧时才读取并缓存（`supportsAnimationFrame()`），import 期不读取该属性。
- 模块加载期不读取任何浏览器属性（仅做 `typeof window` / `typeof document` 的 SSR 判定）；`useEnvironment` 的视口、方向、`visualViewport`、rAF 探测与监听全部推迟到首次调用或首次合帧。

## 响应式契约（不可破坏）

- 两个 composable 返回 **模块级单例** `readonly(reactive(...))`，多次调用 `===`。
- 属性访问时 ref / computed 已解包：写 `env.isPortrait` / `ua.isWeChat`，**不要** `.value`，**不要**解构（会丢响应性）。
- 监听必须传 getter：`watch(() => ua.isWeChat, cb)`；`watch(ua.isWeChat, cb)` 无效。
- 写入口只有 `env.setThemeMode(mode)` 与 `ua.refreshUserAgent()`；不要暴露可写 ref。
- 新增属性时直接加 `computed(() => snapshot.value.x)` 到 `reactive` 工厂里，不要把内部 ref / snapshot 暴露出去。

## 内联实现的不变量

`0.3.3` 起 `useEventListener` / `useMediaQuery`（含 `usePreferredDark`）/ `useColorMode` 是包内实现，不引入第三方运行时依赖。实现细节看各文件顶部注释，这里只列不能破坏的约定。

- `useEventListener` 只接受**静态 target**（不支持 ref / `toValue`）；注册前先判 `target` 与 `addEventListener`（属性读取 `try/catch`，非函数 / 抛错均 noop）；`stop` 必须幂等（标记后重复调用不再 `removeEventListener`）；`removeEventListener` 抛错忽略；只有 `getCurrentScope()` 为真才 `onScopeDispose(stop)`——不能裸调，无 scope 时 Vue 会告警；空 target / 不可注册 / 注册抛错统一返回 noop，从不抛错。
- `useMediaQuery`：无 `window` / `document` / `matchMedia` 缺失 / `matchMedia()` 调用抛错 / 非法 query 时恒 `false` 且不抛错；`window.matchMedia`、`mql.matches`、`mql.addEventListener`、`mql.addListener` 的属性读取统一走 `safeRead`（`try/catch`）按 `undefined` / `false` / 跳过分支降级，不再同步上抛（`1.0.0`）。老 Safari 只有 `addListener` 时同样用 `getCurrentScope()` 守卫注册与摘除，`addListener` 抛错保持初始值、`removeListener` 抛错忽略。`usePreferredDark()` 只是带上 `(prefers-color-scheme: dark)` 的包装，`useMediaQuery` 本身不导出。
- `useColorMode` 的装配顺序固定，不能调整：
  1. 同步读 storage（key 不存在时立即写回 `initialValue`，即 read-time writeDefaults）；
  2. `watch(store, write, { flush: "pre" })`；
  3. 注册跨标签页 `storage` 监听；
  4. `watch(state, apply, { flush: "post", immediate: true })`。
  第 1 步必须在函数返回前完成：`useEnvironment` 的初始化回滚依赖存储里已有那条默认值。
- `document.querySelector("html")` 必须**裸调**，**不得**加 `try/catch`：受限 WebView 抛错时要同步上抛，`useEnvironment` 的初始化回滚与 `use-environment-init-storage-cleanup.test.ts` 依赖这条路径。只有随后的 storage 读写、合成 `StorageEvent`、禁过渡 `<style>` 注入与 `getComputedStyle` 用 `try/catch` 吞掉。
- 禁过渡的临时 `<style>` 必须 `try/finally` 摘除——`getComputedStyle` / `classList` 抛错时也不能残留，否则全站过渡被永久禁用；`createElement` / `head.appendChild` 抛错退化为带过渡切换，`head.removeChild` 抛错忽略。
- storage 里存原始字符串 `"auto"` / `"light"` / `"dark"`，不做 JSON 序列化。读取与 setter 都用 `isColorMode` 做三值校验：非法存量值回落 `initialValue` 且不改写，非法写入忽略；`initialValue` 本身非法时回落 `"auto"`。
- 选项读取：`options` 为 `null` / 非对象 / 数组 / revoked Proxy 按空配置；入口逐字段安全读取，单个字段 getter 抛错只丢弃该字段（`1.0.0`）；布尔选项只认严格 `boolean`；`storageKey` 非字符串 / 空串回落默认 key；`storage` 需为非数组对象且具备函数 `getItem` / `setItem` / `removeItem`（`Array.isArray` 必须在 `try` 内，`1.0.0`），否则按不可用处理（退化为纯内存）。
- 只维护 `<html>` 上的 `.light` / `.dark`，不写 `data-*`；`data-theme` / `data-orientation` 等属性是 `useEnvironment` 的职责。
- 跨标签页同步：`storageArea` 必须匹配；`event.key === null`（其他标签页 `clear()`）回到 `initialValue`，否则要求 `event.key === storageKey`；`newValue == null` 或非法值同样回到 `initialValue`；`newValue` 与当前值相同时直接跳过，避免本文件派发的合成事件回流成回写风暴。跨标签页同步用 `pendingExternalValue` 抑制一次回写：外部事件（含 `key === null`）只改内存，不回写 storage，否则会撤销其他标签页的 `clear()`；若外部事件后本地在回写前改成不同值，则照常回写最新值。
- 组件 `setup()` 内调用时用 `import.meta.env?.DEV` + 一次性标记 `warnedComponentScope` `console.warn`：只有 dev 构建告警，生产静默（禁止 `process`）；同一条文案同一模块只告警一次。组件卸载后实例失效是既有语义，不要试图修复成全局。
- 无 DOM（SSR / node）时：未传有效自定义 `storage` 时 `resolveStorage` 返回 `undefined`，退化为纯内存 ref；传了合法自定义 `storage` 时仍会读写它（自定义优先于 `canUseDOM` 检查）。无论是否有自定义后端，都不注册 `storage` 监听（`canUseDOM` 守卫）、`apply` 直接 return，不抛错。显式传 `storage: null` 因 `custom !== undefined` 走非法后端分支返回 `undefined`（纯内存），不会回退 `window.localStorage`。
- `useColorMode` 必须由 `useEnvironment` 在 detached `effectScope(true)` 内创建：回滚时 `effectScope.stop()` 才能摘掉 storage 监听；`emitAuto: true` 决定它读到的是 `"auto"` 而不是解析后的亮 / 暗。
- 无活跃 `effectScope` 时重复调用 `useColorMode()`（及 `usePreferredDark()` / `useMediaQuery()`）会累积监听 / watcher：dev 构建（`import.meta.env?.DEV === true`）下从第二次起各输出一次静态 `console.warn`（模块级计数 + 一次性标记，`1.1.0`）；不得改变返回值或自动清理语义。

## useHttp / useHttpPromise

- 模块级只保存 `setupHttp` 注入的默认实例（`defaultInstance`）；两种风格在每次调用时快照，之后 `setupHttp` 覆盖 / 清空不影响已创建实例。`setupHttp` 校验 12 个方法（含 `getUri` 与 `postForm` / `putForm` / `patchForm`），读取属性 `try/catch`；`Array.isArray` 必须在 `try` 内（revoked Proxy，`1.0.0`）；非法抛 `TypeError`，`null` 清空，重复调用覆盖。实例形状必须是普通对象**或可调用函数对象**（`axios.create()` 返回值是带方法的函数，拒绝 `typeof === "function"` 会让真实 axios 实例全部被拒）。
- `setupHttp` 在服务端环境（`typeof window === "undefined"`）注入非 `null` 实例时，dev 构建一次性 `console.warn` 提示 SSR 禁止共享请求级默认实例（模块级 `warnedServerSetupHttp`，`1.1.0`）；生产静默，不改变行为。文档明确默认实例是全局可变单例、SSR 必须用 `options.instance`。
- 选项 `options` 形状守卫：`null` / 非对象 / 数组 / revoked Proxy 按默认配置；逐字段安全读取 `instance` / `autoCancel` / `immediate`，单个 getter 抛错只丢弃该字段（`1.0.0`）。显式非法 `options.instance` 与无可用实例均抛 `TypeError`。
- 每次 `useHttp()` / `useHttpPromise()` 创建独立 runtime，只保留 `pendingCount`、`controllers`、`keyed` 与 `cancel` / `cancelAll`（以及快照的 `instance`）；两种风格共享 `dispatch` / 取消逻辑，不共享运行时状态。**没有实例级 `data` / `error` / `clearError`**：响应式请求数据、响应、错误与取消状态只由各自的 `HttpRequestHandle` 承担，Promise 风格只通过返回的 Promise 交付结果；实例级响应式状态只有 `loading`（由 `pendingCount` 派生）与 `pendingCount`。
- 请求执行不变量（`dispatch`）：
  - 配置先 `parseConfig` 浅拷贝并剥离 `cancelKey` / `immediate` / `initialData` / `signal`（`signal` 统一在 dispatch 注入 / 合并），拷贝使用 `Object.create(null)` 避免自有 `__proto__` 键改原型；单个字段 getter 抛错只丢弃该字段，对象本身不可遍历 / 数组 / 函数 / revoked Proxy 时按空配置；不修改调用方对象；`cancelKey` 仅非空字符串、`immediate` 仅严格 boolean 才生效；每次 `execute` 重新浅拷贝，避免串用 signal；
  - 每个请求（含响应式每次 `execute()`）创建独立 `AbortController`；用户 `config.signal` 用 `linkUserSignal` 合并，settle 时 `cleanupSignal()` 解绑监听；非 AbortSignal 形状忽略；
  - `AbortController` 不存在、构造抛错或返回形状非法（缺 `abort` / `signal` 非对象）时降级：不注入内部 signal（有合法用户 signal 则原样透传），`cancel` / `cancelAll` 为空操作；`abort(reason)` 抛错时回退为无参 `abort()`，仍失败则吞掉；
  - `pendingCount` 在调用实例方法前同步 `+1`，settle（成功 / 失败 / 同步抛错 / 取消）在 `finalize` 里 `-1` 且只减一次；实例方法同步抛错或实例缺方法转为 `Promise.reject`；
  - `cancelKey` 映射作用域为单个 runtime；同 key 新请求先 `abort` 旧请求；`finalize` 只在 `keyed.get(key) === 自己的 controller` 时删除，防止旧请求误删新请求登记；
  - 运行时 `cancel(cancelKey)` 仅非空字符串，命中后立即从 `keyed` / `controllers` 删除并 abort（之后 `cancelAll` 不会再次 abort 该 controller）；`cancelAll(reason)` 快照全部 controller、清空两个集合后逐个 abort；两者都在请求 settle 时扣减 `pendingCount`；
  - 取消判定走结构化 `isCanceledError`（`code === "ERR_CANCELED"` / `__CANCEL__ === true` / `name === "CanceledError"`），不引入 axios 运行时 import；取消不写 `error`，不清空已有 `error`，但正常扣减计数；
  - `dispatch` 只维护计数、controller 登记与清理，并通过 `onStart` / `onFulfill` / `onReject` 通知句柄，不向 runtime 写入响应数据或错误状态；并发请求的结果互不覆盖。
- scope 自动取消：仅 `autoCancel` 严格为 `true`（默认）且有活跃 `getCurrentScope()` 时注册 `onScopeDispose(cancelAll)`；无 scope 不注册、不告警。
- 返回对象是 `shallowReadonly(reactive(...))`（不是深 `readonly`）：保证 Promise / response / data 不被深度代理，同时顶层只读、属性自动解包。模板与脚本不要解构状态字段，`watch` 传 getter；方法可安全解构（闭包不依赖 `this`）。实例级状态字段只有 `loading` / `pendingCount`（不要解构）；请求结果读句柄的 `data` / `error` / `response` / `canceled` / `status`，同样不要解构状态字段。
- 响应式句柄 `createHandle` 是响应式数据与错误状态的权威来源（`data` / `error` / `response` / `canceled` / `status` / `promise` 状态机）：
  - `immediate` 优先级 `config.immediate` > `options.immediate` > `true`；`immediate: false` 返回 `idle` 句柄（不创建 controller、不占 `pendingCount`、`promise = null`）；
  - 每次 `execute()` 递增 `attempt` token，在途时先取消句柄自己的上一 controller；旧请求后续 settle 因 token 不匹配不得覆盖新请求的句柄状态；`finalize` 仍正常扣减 runtime 计数并清理 controller；
  - `onFulfill` / `onReject` 更新句柄；取消时 `status = "canceled"`、`canceled = true`、`error` 保持 `null`；成功 / 重试开始清 `error` 与 `canceled`，`data` / `response` 保留旧值直到成功替换；非取消失败写 `error`，不清空已有 `data` / `response`；成功时 `data = response.data`、`error = null`、`canceled = false`，`readResponseData` 吞掉 data getter 抛错（句柄 `data` 为 `undefined`）；多个句柄并发时状态互不影响；
  - `handle.cancel(reason?)` 只在 `status === "pending"` 且存在 `activeController` 时 abort，不改状态；状态在请求以取消错误 settle 后写入；
  - `handle.promise` 保留底层 Promise 引用（不代理），内部挂空 `catch` 防止仅消费模板状态时触发 unhandledrejection；`await handle.promise` / `execute()` 仍能收到原始 rejection。
- `useHttpPromise` 不提供 `immediate`（选项类型 `Omit<UseHttpOptions, "immediate">`），调用即返回 axios Promise；`getUri` 用 `Reflect.apply` 保留 `this` 绑定，不纳入计数与取消。
- 命名契约（`1.1.2`）：规范实现是 `useHttpPromise` 与类型 `UseHttpPromise` / `UseHttpPromiseOptions`；旧名 `useSyncHttp`、`UseSyncHttp`、`UseSyncHttpOptions` 必须保留为 `@deprecated` 兼容别名（函数别名转发 `useHttpPromise`，类型别名指向新类型），在 `2.0.0` 前不得删除或改变行为；不要新增 `useSyncHttp` 的独立实现。运行时 SSR 告警文案使用 `useHttpPromise`。
- 入参兜底矩阵：`options` 的 `null` / 非对象 / 数组 / 抛错 Proxy / revoked Proxy / 单字段 getter 抛错；显式非法 `instance` 与无可用实例均抛 `TypeError`；`config` 的 `undefined` / `null` / 非对象 / 数组 / 函数 / 抛错 getter / revoked Proxy 按空配置处理，非法字段逐项丢弃；`cancelKey` 仅非空字符串；`immediate` / `autoCancel` 仅严格 boolean；用户 signal 形状校验（读取异常按未提供）。
- 公共类型契约：`useHttp` / `useHttpPromise` 的 `options` 可省略且可 `null`；`request` 的 config 可省略且可 `null`（公共接口 `request(config?: ... | null)`）；其余 URL / data 类请求方法的 config 均可省略且可 `null`（`get` / `delete` / `head` / `options` / `post` / `put` / `patch` / `postForm` / `putForm` / `patchForm` 的 `config?: ... | null`）。`useHttpPromise` 使用 `UseHttpRequestConfig`；`useHttp` 使用在 `UseHttpRequestConfig` 上增加 `immediate` / `initialData` 的 `UseHttpReactiveConfig`。签名不得要求调用方用 `as never` 等断言绕过 `null` / 省略调用；运行时 `parseConfig` 仍对上述非法输入兜底。
- axios 仅作为**可选 peer 依赖**（`peerDependenciesMeta.axios.optional`）且只 `import type`；构建产物 `dist/use-http.js` 不得出现 axios 运行时 import。`use-http` 子路径必须在 `tsup.config.ts` entry 与 `package.json` `exports`（`types` / `import` / `default`）同时登记。

## useEnvironment

- `canUseDOM` 在模块加载时确定；node / SSR 下所有值退化为 0 / false / 竖屏，不注册监听。
- `readViewportSize` 只在 `innerWidth` / `documentElement.clientWidth` 之间回退，最后返回 0；读取数值经 `readViewportNumber` 归一（抛错 / 非有限数 / 非正数 / 非数字按 0 并继续回退），`documentElement` 读取抛错按 null；`readScreenOrientation` 对 `angle` 非有限数按 0（`1.0.0`）。不要把 `screen.width/height` 当视口。0 是合法状态，方向由 `resolveOrientation` 回退 orientation API。
- `useEnvironment()` 或 `setupEnvironment()` 首次调用时懒创建 `useColorMode` 与 watcher（`initialized` 防重复）。两者都必须放在 detached `effectScope(true)` 里：直接创建会绑定到首次调用方的组件 scope，卸载后 watcher 被销毁而 `initialized` 阻止重建，DOM 永久冻结。
- 初始化在 `try/catch` 里进行（覆盖 `environmentScope.run`）：失败时停止并清空 detached scope、`colorMode` / `isDark` / `state` / `stopEnvironmentWatch` 与 class 配置，且**不置位** `initialized`，然后原样 rethrow。受限 WebView（`querySelector` 抛错）等场景下第二次调用必须能重试成功，不要回滚成通用错误、也不要吞掉原始异常。runtime 跨失败保留，不重置。
- 初始化前先用 `readStoredRawValue` 快照 storageKey 的原值，失败回滚时仅当「快照为 null（初始化前不存在）且当前值仍等于本次写入的默认值 `"auto"`」才 `removeItem`（`1.1.0` 加固，避免误删其他标签页回滚窗口内写入的值）；快照为已存在或读不到（Safari 隐私模式 / SSR）时一律不删。残留来源是 `useColorMode` 的 read-time writeDefaults 在读取阶段写回 `initialValue`。所有 `localStorage` 访问必须 `canUseDOM` + `try/catch`。
- 首次初始化会先调用一次 `refreshViewport()`：runtime 创建时读到的视口可能已过期（预渲染、隐藏容器、首帧 0），不补读会让 `width` / `height` 停在旧值直到下一次 resize。
- 配置（`storageKey` / `lightClass` / `darkClass`）只在首次初始化时读取，之后固定；不要把这些状态挪回模块顶层，否则会锁定默认值，`setupEnvironment()` 再也传不进来。选项形状守卫与逐字段读取约定见上文，`Array.isArray` 在 `try` 内。
- `setupEnvironment()` 在初始化之后调用且传了 truthy `options` 时不会生效：仅在 `import.meta.env?.DEV === true` 下 `console.warn`（不引入 `process` / Node 内置模块），`null` / `undefined` / `""` / `0` / `false` 不告警；已生效的配置保持不变。
- DOM 副作用写在 `<html>`：`data-theme`、`data-orientation`、`data-orientation-source`、`style.color-scheme`。默认**不写**第三方 UI 的亮色 / 暗色 class，只由 `useColorMode` 维护 `.light` / `.dark`；Vant 4 等通过 `lightClass` / `darkClass` 显式开启。两个 class 名不应相同；相同时只切换 dark 配置的 class。
- `lightClass` / `darkClass` 只接受**单个 class 名**：不带前导 `.`，不含空格、逗号、制表符、换行等字符。合法字符串原样传给 `classList.toggle()`，不做拆分 / 裁剪；带空白时 `classList.toggle()` 会抛 `InvalidCharacterError`，自 `1.1.0` 起被 `applyEnvironment` 捕获降级跳过并 dev 告警（不再中断 watcher / 初始化），同时初始化配置阶段含空白也会 dev 告警；带 `.` 或逗号会成为类名本身。不要“顺手”加合法性处理（如自动 trim 或拆分），那会改变既有语义；需要校验时只加文档或 dev 告警。例外：非字符串 / 空字符串值在 `0.6.1` 起被忽略（视为未配置）。
- 主题来源是 `useColorMode`（默认 storage key `vueboot-color-mode`，默认 `auto`）。它自动维护 `<html>` 上的 `.light` / `.dark` class；项目样式依赖这两个 class，不要为了“减少副作用”改成别的选择器（本包不实现 `selector`）。旧版本 key 为 `h5.color-mode`，升级时可由使用方显式传回。
- 方向优先级：viewport 可用时以其为准；与 `screen.orientation` 一致标 `screen`，与 `window.orientation` 一致标 `window.orientation`，都冲突标 `viewport`；viewport 不可用才回退 orientation API，最后兜底 `portrait` 并标 `fallback`（表示猜测，不要当成真实读数）。不要简化成“优先 screen API”，iOS / 微信 WebView 的 `screen.orientation` 可能长期停在错误值。
- 监听：`resize` / `orientationchange` / `pageshow` / `visualViewport.resize`；`resize` 与 `visualViewport.resize` 用 rAF 合帧（每帧最多读一次布局），`orientationchange` / `pageshow` 才使用 120ms 延迟补读。`window.requestAnimationFrame` 读取抛错时按不支持 rAF 降级 `setTimeout(…, 16)`（首次合帧时探测一次并缓存为 `animationFrameSupported`，`1.0.0`）；`window.visualViewport` 读取抛错按不存在处理（首次创建 runtime 时守卫，`1.0.0`）。
- `applyEnvironment` 读取 `document.documentElement` 抛错时跳过属性写入（不中断初始化，`1.0.0`）；自 `1.1.0` 起 `dataset.*` / `style.colorScheme` / `classList.toggle` 每项写入独立 `try/catch`，任一项失败只跳过该项，不中断初始化或 watcher；`classList.toggle` 失败（含 `lightClass` / `darkClass` 含空白）dev 输出一次告警；含空白的 class 配置在初始化时 dev 告警但原样透传（不 trim / 不拆分）。`useColorMode` 的 `querySelector` 与 `.light` / `.dark` `classList` 抛错仍按既有契约上抛用于回滚。
- `requestViewportFrame` / `cancelViewportFrame` 调用 rAF 抛错时降级为 `setTimeout` / `clearTimeout` 并把 `animationFrameSupported` 置 `false`（`1.1.0`）；回退定时器回调时间戳使用 `Date.now()`（不依赖 `performance`）。HMR `hot.dispose` 各清理步骤分别 `try/catch`，前一步失败不得跳过后续清理（`1.1.0`）。
- HMR：`hot.dispose` 必须移除监听、清理定时器与 rAF、停止环境 watcher 和 detached scope。模块级 `preferredDark` 由 `mediaScope`（detached `effectScope`）持有，`hot.dispose` 必须 `mediaScope.stop()`，否则 HMR 每次重挂一个 `matchMedia` 监听。
- 单例是进程级共享；SSR 需要请求级主题时不要依赖本模块。

## useUserAgent

- 首次调用 `useUserAgent()` 时解析一次 UA；`pageshow`（BFCache / 返回）时无条件重新解析。
- 自 `1.1.2` 起额外监听 `window` 的 `focus` 与 `document` 的 `visibilitychange`（仅 `visibilityState === "visible"`）：先读 `navigator.userAgent` 与快照的 `rawUserAgent` 比较，不同才调用 `refreshUserAgent()`，未变化直接返回，避免无谓替换 `shallowRef` 触发整棵响应式依赖。二者注册在同一 detached `effectScope`，`hot.dispose` 必须覆盖全部监听；`visibilityState` / `navigator.userAgent` 读取抛错按不可见 / 空 UA 安全跳过。仍不比较能力探查字段（`hasWeixinBridge` / `screenShortSide` / `maxTouchPoints`），UA 字符串不变时不会因它们变化而刷新。
- 形态判定：`isMobile` / `isTablet` / `isDesktop` 互斥；平台无法识别时通常三者全为 false，但 `isMobile` 的 `/Windows Phone|IEMobile/i` 与 `isTablet` 的 `/Tablet/i` 标记判断不依赖 `osName`，裁剪 UA 仅含这些标记时可能 `osName = null` 且对应布尔为 true（当前边界）。新增平台时保持“未知不臆测”，不要用 `!isMobile && !isTablet` 直接推导桌面。
- `readUserAgentSnapshot()` 要求 `navigator`、`window`、`document` 同时存在才按“真浏览器”读取（缺任一即返回空快照）。Node 21+ / Deno / Bun 自带 `navigator`，只判断 `typeof navigator` 会把 `Node.js/22` 当成桌面浏览器；SSR 下必须返回空快照。服务端按请求 UA 判断时用纯函数 `parseUserAgent({ userAgent })`，不要依赖模块级快照。
- UA 为空时不要直接返回纯 EMPTY 快照：`isTouch`（以及能力探查里的 `hasWeixinBridge`）不依赖 UA，必须保留；平台 / 形态 / 浏览器仍保持 unknown，不能臆测。自 `1.1.2` 起 `isWeChat` 只认 UA 的 `MicroMessenger`，空 UA 与 `hasWeixinBridge === true` 都不再置 `true`。
- 微信桥接异步复核（`1.1.2`）只在 `useUserAgent.ts` 层：`parseUserAgent` 保持纯同步且忽略 `hasWeixinBridge` 对 `isWeChat` 的影响。规则：UA 不含 `MicroMessenger` 直接 `false` 且不注册监听 / 不建定时器；含则先 `true`，`hasWeixinBridgeNow()`（与 `user-agent.ts` 同口径：`"WeixinJSBridge" in window || "__wxjs_environment" in window`）为真直接保持 `true`；否则监听 `document` 的 `WeixinJSBridgeReady` 并设 3 秒 `setTimeout`，事件先到保持 `true`，超时仅在当前快照 `rawUserAgent` 仍等于本次 `current.rawUserAgent`（允许 UA-CH 已合并补写过 `osVersion`）时合并写入 `isWeChat: false`；`applyOsVersionHints` 同样按原始 UA 是否变化判断是否丢弃，并基于最新快照合并写入 `osVersion`，两个异步补写互不覆盖。`refreshUserAgent()` 不等待这 3 秒（返回的 Promise 仍只等 UA-CH）；每次刷新先取消上一次复核（清定时器 + 摘监听），HMR `hot.dispose` 也取消。监听手动注册而不是 `useEventListener`，避免调用方在组件 scope 内 `refreshUserAgent()` 时被绑定到组件卸载。`focus` / `visibilitychange` 的 `refreshUserAgentIfChanged()` 在 UA 未变但快照 `isWeChat === false`、UA 仍含 `MicroMessenger` 且桥接已就绪时重新复核。
- `readAndroidVersionFromClientHints()` 必须吞掉所有异常并返回 `null`；它会异步补写被 Chromium 冻结的 Android 版本，只在快照未被新刷新替换时写入。
- `refreshUserAgent()` 同步替换快照后返回 UA-CH 补写 Promise；调用方可以 await，但首屏不依赖。
- 解析规则细节（品牌 / 内核 / App 容器）分散在 `user-agent.ts` 的规则常量与 `parseUserAgent` 分段注释中，改动前先通读；`isChrome` / `isEdge` 是品牌布尔，内核看 `isWebKit` / `isBlink` / `isGecko` / `isChromium`。
- 纯函数 `parseUserAgent` / `resolveOrientation` / `compareVersion` 不依赖 Vue，SSR 或 node 场景优先使用它们。
- **入参兜底**：`parseUserAgent` / `resolveOrientation` / `compareVersion` / `useColorMode` 等公开入口必须容忍 `null` / 非对象 / 错误类型：纯函数按空快照或 fallback 处理，非有限尺寸视为不可用，非法主题值忽略。不得因未校验而抛原生 `TypeError`；`lightClass` / `darkClass` 的「原样传给 `classList.toggle`」契约除外。
  - 类型签名必须与运行时兜底一致：`parseUserAgent(input?)`、`resolveOrientation(input?: Partial<OrientationInput> | null)`、`useColorMode(options?: ... | null)`、`setupEnvironment(options?: ... | null)`。
  - `detectTouchSupport` 与 `detectDeviceCapabilities` 必须共用 `toFiniteNumber` 归一化 `maxTouchPoints`；`"5"` 不能再被隐式转换成有触屏。
  - `readUserAgentSnapshot` 读取 `navigator.userAgent` 必须 `try/catch`：getter 抛错 / 非字符串按空 UA 处理，能力探查结果保留。
  - `useEventListener` 对非空字符串 event + 函数 listener 之外的入参返回 noop，不抛错。
  - `useColorMode` 的 `storageKey` 非字符串 / 空串回落默认 key；自定义 `storage` 不是 Web Storage 形状时按不可用处理；布尔选项只认严格 `boolean`，其余值回退默认。
  - `parseUserAgent` / `resolveOrientation` / `useColorMode` / `setupEnvironment` 在入口逐字段拷贝白名单字段（`1.0.0`）：单个字段 getter 抛错只丢弃该字段，其余字段继续参与判定；数组冒充对象（含带自有属性的数组）与 revoked Proxy 输入按空快照 / 全部读数不可用处理；后续不再读取原输入对象的其它字段（嵌套 `clientHints` 在解析时按其自身字段读取，自定义 `storage` 按设计后续使用）；形状守卫中的 `Array.isArray` 必须放在 `try` 内以防 revoked Proxy。
  - `ComposablesPlugin.install` 对非法 app 跳过安装（dev 告警），对非对象 / 数组 / revoked Proxy options 按缺省处理；只读取一次 `app.config.globalProperties` 并写入 `$env`（`1.0.0`）。

## 测试

- node 环境无 DOM；`user-agent.test.ts` / `user-agent-real-uas.test.ts` 覆盖纯解析，`orientation.test.ts` 覆盖方向判定边界。
- `use-user-agent.test.ts` stub `navigator` 后必须：
  1. `await ua.refreshUserAgent()`；
  2. `finally` 里 `vi.unstubAllGlobals()` 并再次 `await ua.refreshUserAgent()`。
- `use-environment.test.ts` 会修改主题模式，结束前恢复 `auto`，避免污染后续用例。
- 需要 DOM 副作用时用 `__tests__/dom-stub.ts`：先 `createDomStub()` 再动态 `import("../useEnvironment")`，因为 `canUseDOM` 仍在模块加载时确定（首次调用才注册监听）。`use-environment-dom.test.ts` 覆盖组件 scope 卸载、resize 合帧与 orientationchange 补读。
- `use-environment-updates.test.ts` 覆盖 README / API「响应式与更新时机」的契约：`resize`（含尺寸未变时仍重写 `<html>`）、`orientationchange`、`pageshow`、系统亮暗切换与跨标签页 `storage` 都会自动更新状态。新增触发源时同步补用例与文档表格。
- 内联实现与插件用例文件：`use-event-listener` / `use-preferred-dark` / `use-color-mode` / `use-color-mode-ssr` / `use-color-mode-component-warning` / `composables-plugin`。每个实例用 `effectScope()` 包裹并 `stop()`，文件末尾 `dom.restore()`；模块级单例（environment / UA / `preferredDark`）应在 `afterAll` 尽量还原（主题设回 `auto`、UA 刷新为空快照），但模块内部没有 reset 入口，`initialized` 与 runtime 无法重置；因此 `--no-isolate` 不是受支持的验收模式，CI 使用默认逐文件隔离。
- `use-color-mode.test.ts` 覆盖 clear 不回写、非法存量值、setter 非法值、`getComputedStyle` 抛错后 head 无残留、自定义 storage 后端、`disableTransition: false`、storage 访问抛错与 `querySelector` 返回 null / 缺 classList 的降级、appendChild / removeChild / StorageEvent 抛错、`listenToStorageChanges` 非严格 boolean、空 / 非字符串 storageKey、pendingExternalValue 本地改写分支；`use-color-mode-component-warning.test.ts` 用自定义渲染器验证组件内 dev 只告警一次与生产构建静默。
- `use-environment-edge.test.ts`（新增）覆盖 options 数组 / 原始值 / revoked Proxy / 单字段 getter、空 key / 非字符串 class、lightClass 与 darkClass 相同、初始化后传 null 不告警 / 生产静默、视口回退 `clientWidth`、innerWidth 抛错 / 非有限数 / 负数、`documentElement` / `visualViewport` / `requestAnimationFrame` 读取抛错、`window.matchMedia` 属性读取抛错时初始化成功、screen.orientation 字段类型与 angle 非有限数、window.orientation 非数字。
- `use-media-query-fallback.test.ts` 覆盖 `matchMedia` 抛错、`window.matchMedia` 属性读取抛错、`mql.matches` / `addEventListener` / `addListener` 属性读取抛错降级、旧 `addListener` 分支、无 scope 注册与 `addListener` 抛错；`use-environment-degraded.test.ts` 覆盖 storage / `window.orientation` 读取失败、`visualViewport.resize` 与同帧 resize 合并。
- `use-user-agent-bootstrap.test.ts` 在真实 window 下首次解析快照、UA-CH 异步补写与 `pageshow` 刷新；`use-user-agent-auto-refresh.test.ts`（`1.1.2`）覆盖 `focus` / `visibilitychange` 按原始 UA 变化按需刷新、未变化不触发响应式更新、`hidden` 不刷新、`visibilityState` / `navigator.userAgent` 抛错安全跳过；`use-user-agent-wechat-bridge.test.ts`（`1.1.2`）用假定时器覆盖 `isWeChat` 3 秒超时置 `false`、UA 不含关键字符串直接 `false`、已有 `WeixinJSBridge` / `__wxjs_environment` 不建定时器、`WeixinJSBridgeReady` 抢先到达、新刷新取消旧探测、超时后 `focus` 重新复核、Android 微信 UA-CH 与桥接超时双向合并不互相覆盖；`use-user-agent-hints.test.ts`（新增）覆盖非 Android 不请求 UA-CH、`refreshUserAgent()` 等待补写、拿不到版本保留冻结值、等待期间快照被替换时丢弃旧补写；`user-agent-touch.test.ts` 覆盖触屏能力回退、UA-CH 平台判定与失败。`use-user-agent.test.ts` 的真实 UA 用例同时断言各平台 / 品牌 / 内核属性。
- `dom-stub.ts` 能力：`prefersDark`（切换系统暗色）、`fireMediaQuery()`、`fire(type, event)`（派发任意 window 事件）、`fireDocument(type, event)`（派发 document 事件，如 `WeixinJSBridgeReady` / `visibilitychange`）、`createdStyles` / `headChildren`（断言切换主题时临时 `<style>` 的注入与清理）。
- 新增方向 / UA 场景优先补纯函数用例，不要在 composable 测试里重复造场景。
- `input-validation.test.ts` 覆盖 `parseUserAgent` / `resolveOrientation` / `useColorMode` / `setThemeMode` / `detectTouchSupport` / `detectDeviceCapabilities` / `readUserAgentSnapshot` / `readAndroidVersionFromClientHints` / `useEventListener` 的 `null` / 错误类型 / 非有限数 / getter 抛错 / navigator 缺失 / 数组冒充对象 / revoked Proxy 输入兜底；模块级单例需在 `finally` 还原。
- HTTP 测试：三个 HTTP 测试文件不包含实例级 `data` / `error` / `clearError` 断言，改为验证句柄的权威状态、实例只维护 `pendingCount` / `loading`。
  - `use-http.test.ts`：`setupHttp` 校验 / 覆盖 / 清空与调用时快照、选项兜底（含 revoked Proxy）、Promise 风格转发与取消、`cancelKey` 同 key 互斥与不同 runtime 隔离、作用域自动取消、`AbortController` 降级与取消错误形状；并发只断言实例计数，结果由各自 Promise 交付；响应的 data getter 抛错 / 非对象响应时 Promise 原样完成；方法可解构、状态属性为只读解包值；`useHttp` / `useHttpPromise` 返回对象均不含实例级 `data` / `error` / `clearError`。
  - `use-http-reactive.test.ts`：响应式句柄状态迁移、`immediate` / `initialData` / `execute()` 返回并更新 `promise` / 重试清 `error` 与 `canceled` 并保留旧 `data` / `response`；`execute()` 竞态与旧请求隔离；句柄 `cancel()` 幂等、`cancelKey`、scope 自动取消与用户 signal；`AbortController` 降级；配置剥离与 `null` / 数组 / 抛错 Proxy 读取失败兜底；实例同步抛错 / 缺方法进入句柄 `error`，data getter 抛错时句柄 `data` 为 `undefined`；取消错误的不同形状均标记 `canceled` 且不写 `error`，字符串 / 抛错 Proxy 等非取消错误写入句柄 `error`；同实例并发句柄互相独立；不同 `useHttp` runtime 的 `cancelKey`、计数与句柄状态互相隔离。
  - `use-http-boundary.test.ts`：边界数据 `response.data` / `initialData` 的 `null` / `0` / `false` / `""` / 嵌套对象，同步返回值、非对象响应、非对象 rejection；字段级抛错 getter、自有 `__proto__` 键与原型隔离、`cancelKey` 非字符串 / 空串 / symbol 被忽略且空白字符串作为 key 生效、options 无原型对象 / 抛错 getter / 单字段 getter / revoked Proxy、非实例对象、`setupHttp(null)` 后旧实例快照；`post(url)` 省略 data 的占位；`request()` / `request(undefined)` / `request(null)` 与两种风格所有请求方法 `config = null` 的真实类型直接调用（共 26 次转发）；config 函数 / revoked Proxy、响应式配置 `immediate` / `initialData` getter 抛错、signal 形状 getter 抛错；用户 signal 的抛错 getter / 同步 abort / `reason` 透传、`AbortController` 非法形状与 abort 回退（含 reason 与无参 abort 都抛错）、不可用时 cancelKey 不互斥；cancelKey 与 `execute` 竞态、旧请求晚 settle / 忽略 abort 后成功不覆盖新句柄、内部 catch 抑制 unhandledRejection。
  - `http-test-helpers.ts` 是假 axios 实例 / 可控请求 / 假 signal 辅助；假 AbortSignal 必须带 `addEventListener` / `removeEventListener`（辅助函数不再吞注册异常）。模块级默认实例需在 `beforeEach` / `afterEach` 调用 `setupHttp(null)` 还原；`vi.stubGlobal("AbortController", ...)` 需在 `finally` 里 `vi.unstubAllGlobals()`。
- 测试规范：`describe` / `it` 使用简体中文描述行为与边界；禁止空 `catch` / 忽略 `.catch` / `try/catch` 吞测试异常（`try/finally` 仅用于还原 stub / defineProperty / scope）；期望拒绝用 `await expect(promise).rejects...`；模块级单例在 `finally` / `afterAll` 尽量还原。
- 当前 36 个测试文件共 467 条用例，`packages/composables/src` 覆盖率：语句 97.35% / 分支 96.97% / 函数 98.73% / 行 98.29%（`pnpm test:coverage` 全量输出为准）。剩余未覆盖点为 `useEnvironment.ts` / `useUserAgent.ts` 的 HMR `hot.dispose` 回调（无法在无 Vite HMR 的测试环境稳定触发）、`user-agent.ts` 私有 `readMajorVersion` 在公共路径已被类型检查拦截的非字符串分支（不可达防御分支）、`1.1.0` 新增的 `applyEnvironment` 个别降级告警分支，以及 `useUserAgent.ts` 中 `typeof document !== "undefined"` / `typeof navigator === "undefined"` / `hasWeixinBridgeNow` 内 `typeof window === "undefined"` 的 SSR 防御分支。

```bash
pnpm --filter @vueboot/composables typecheck
pnpm exec vitest run packages/composables
pnpm test:coverage
```

## 改动检查清单

1. 是否新增了可写状态或返回了内部 ref，破坏 readonly 契约？
2. 是否在模块顶层直接访问 DOM 而没有 `canUseDOM` / `typeof` 保护？
3. HMR 清理是否覆盖新增的监听、定时器、watcher？
4. UA 解析规则变化是否补了真实 UA 语料测试？
5. 测试是否恢复了 stub 与单例状态？
6. 源码与 `dist` 中是否都没有 `@vueuse` 引用？
7. 新增 / 调整子路径入口时，是否同时登记了 `tsup` entry、`package.json` 的 `exports`（`types` + `import` + `default`）与 `docs/API.md` 入口表？
8. 是否在模块顶层调用了 `ref` / `computed` / `effectScope` / `useEventListener`？改完要确认 `dist/*.js` 顶层只有 import/export、常量与函数声明。
9. 是否把 `API.md` / 专题内容复制回 `AGENTS.md` 或根 README？文档链接是否指向 `docs/`，有无旧路径（包根 `API.md` / `CHANGELOG.md`）残留？
10. 新增公共入参是否覆盖 `null` / 数组 / 单字段 getter / Proxy / revoked Proxy / 抛错 getter 兜底并补测试？
11. 是否把 `package.json` 的 `files` 保持为 `docs`（含 `API.md` / `CHANGELOG.md` / 专题）而非包根 `API.md`？
12. 是否在 `docs/API.md` 为本次新增 / 变更行为标注版本（`1.0.0` 统一写 `1.0.0`）？