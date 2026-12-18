# AGENTS.md — @vueboot/composables

主题 / 方向 / User-Agent 运行时状态。先读 [`README.md`](README.md)；本文件列响应式与副作用契约。

## 文件职责

- `useEnvironment.ts`：主题模式、暗色、横竖屏、视口尺寸；首次调用时安装 DOM 监听（懒初始化，见下文）。
- `orientation.ts`：纯函数方向判定（无 DOM、可单测）。
- `user-agent.ts`：纯函数 UA 解析、版本工具、能力探查（读 `navigator` / `window`，但可安全降级）。
- `useUserAgent.ts`：UA 单例、响应式门面、UA-CH 补写、pageshow 刷新。
- `environment.ts`：子路径转发入口（`useEnvironment` / `setupEnvironment` + `EnvironmentOptions` /
  `EnvironmentState` / `ThemeMode` 三个类型）。
- `use-user-agent.ts`：kebab-case 的 UA 响应式状态子路径转发入口（只有 `useUserAgent` 与
  `UserAgentState`）；纯解析函数在 `user-agent.ts`，注意与本文件 `useUserAgent.ts` 区分。
- `useEventListener.ts`：静态 target 的事件监听；返回幂等 `stop()`，有 scope 时随 scope 自动摘除。
- `useMediaQuery.ts`：媒体查询（内部实现）；对外只导出 `usePreferredDark()`。
- `useColorMode.ts`：主题模式 ref、storage 持久化、`<html>` 的 `.light` / `.dark` 与跨标签页同步。
- `plugin.ts`：`ComposablesPlugin`（安装时 `setupEnvironment(options)`，把 `$env` 挂到全局属性）。
- `useHttp.ts`：HTTP 请求封装实现 —— 模块级默认 axios 实例（`setupHttp`）、响应式风格
  `useHttp`（返回 `HttpRequestHandle`）、Promise 风格 `useSyncHttp`；共享内部
  `createRuntime` / `dispatch` 执行器。只做 `import type` 引 axios，运行时零依赖。
- `use-http.ts`：`use-http` 子路径转发入口（`setupHttp` / `useHttp` / `useSyncHttp` 与
  对应公共类型）；不在主入口 `index.ts` 导出。
- `index.ts`：导出两个 composable、`setupEnvironment`、三个内联工具
  （`useColorMode` / `usePreferredDark` / `useEventListener`）、`ComposablesPlugin`、
  UA 版本工具与公共类型；`useMediaQuery` 不导出。`parseUserAgent` /
  `resolveOrientation` 等纯函数不在主入口桶导出，必须从
  `@vueboot/composables/user-agent` / `@vueboot/composables/orientation` 子路径导入。

## 懒初始化（0.4.0）

`0.4.0` 起 `useEnvironment.ts` / `useUserAgent.ts` 的模块顶层不再调用 `ref` / `computed` /
`effectScope` / 事件监听，全部初始化推迟到首次调用 `useEnvironment()` / `setupEnvironment()` /
`useUserAgent()`。以下契约不可破坏：

- 三者都是「首次调用时创建并缓存」：`useEnvironment.ts` 是 `getRuntime()` /
  `createEnvironmentRuntime()`；`useUserAgent.ts` 是 `getSnapshot()` / `getState()` /
  `createUserAgentState()`。
- 监听必须注册在 **detached `effectScope(true)`** 内（`createEnvironmentRuntime()` 的
  `mediaScope`、`getSnapshot()` 内的 scope）：否则 `useEventListener` 的 `onScopeDispose`
  会把监听绑到首次调用方的组件 scope，组件卸载即摘监听，而 runtime / 快照单例仍被缓存，
  再也不会重建。
- runtime 只在工厂成功返回后赋值（`runtime ??= createEnvironmentRuntime()`）；初始化失败的
  回滚只清 `environmentScope` / `colorMode` / `isDark` / `state` / `stopEnvironmentWatch` /
  class 配置，**不**停 runtime——监听跨初始化失败存活是既有语义。
- HMR `hot.dispose` 也在首次创建时注册，覆盖 window 监听、定时器、rAF、`mediaScope`、
  环境 watch 与 `environmentScope`。
- 禁止在模块顶层调用 `ref` / `computed` / `shallowRef` / `reactive` / `readonly` /
  `effectScope` / `useEventListener`：一旦出现，打包器就无法证明模块无副作用，
  `package.json` 的 `sideEffects: false` 与产物行为不再一致。

## 响应式契约（不可破坏）

- 两个 composable 返回 **模块级单例** `readonly(reactive(...))`，多次调用 `===`。
- 属性访问时 ref / computed 已解包：写 `env.isPortrait` / `ua.isWeChat`，
  **不要** `.value`，**不要**解构（会丢响应性）。
- 监听必须传 getter：`watch(() => ua.isWeChat, cb)`；`watch(ua.isWeChat, cb)` 无效。
- 写入口只有 `env.setThemeMode(mode)` 与 `ua.refreshUserAgent()`；不要暴露可写 ref。
- 新增属性时直接加 `computed(() => snapshot.value.x)` 到 `reactive` 工厂里，
  不要把内部 ref / snapshot 暴露出去。

## 内联实现的不变量

`0.3.3` 起 `useEventListener` / `useMediaQuery`（含 `usePreferredDark`）/ `useColorMode`
是包内实现，不引入第三方运行时依赖。实现细节看各文件顶部注释，这里只列不能破坏的约定。

- `useEventListener` 只接受**静态 target**（不支持 ref / `toValue`）；注册前先判 `target`
  与 `addEventListener`；`stop` 必须幂等（标记后重复调用不再 `removeEventListener`）；
  只有 `getCurrentScope()` 为真才 `onScopeDispose(stop)`——不能裸调，无 scope 时 Vue 会告警；
  空 target / 不可注册 / 注册抛错统一返回 noop，从不抛错。
- `useMediaQuery`：无 `window` / `matchMedia` / 非法 query 时恒 `false` 且不抛错；老 Safari
  只有 `addListener` 时同样用 `getCurrentScope()` 守卫注册与摘除。`usePreferredDark()` 只是
  带上 `(prefers-color-scheme: dark)` 的包装，`useMediaQuery` 本身不导出。
- `useColorMode` 的装配顺序固定，不能调整：
  1. 同步读 storage（key 不存在时立即写回 `initialValue`，即 read-time writeDefaults）；
  2. `watch(store, write, { flush: "pre" })`；
  3. 注册跨标签页 `storage` 监听；
  4. `watch(state, apply, { flush: "post", immediate: true })`。
  第 1 步必须在函数返回前完成：`useEnvironment` 的初始化回滚依赖存储里已有那条默认值。
- `document.querySelector("html")` 必须**裸调**，**不得**加 `try/catch`：受限 WebView 抛错时
  要同步上抛，`useEnvironment` 的初始化回滚与 `use-environment-init-storage-cleanup.test.ts`
  依赖这条路径。只有随后的 storage 读写、合成 `StorageEvent`、禁过渡 `<style>` 注入与
  `getComputedStyle` 用 `try/catch` 吞掉。
- 禁过渡的临时 `<style>` 必须 `try/finally` 摘除——`getComputedStyle` 抛错时也不能残留，
  否则全站过渡被永久禁用。
- storage 里存原始字符串 `"auto"` / `"light"` / `"dark"`，不做 JSON 序列化。读取与 setter
  都用 `isColorMode` 做三值校验：非法存量值回落 `initialValue` 且不改写，非法写入忽略；
  `initialValue` 本身非法时回落 `"auto"`。
- 只维护 `<html>` 上的 `.light` / `.dark`，不写 `data-*`；`data-theme` / `data-orientation`
  等属性是 `useEnvironment` 的职责。
- 跨标签页同步：`storageArea` 与 `storageKey` 必须同时匹配；`event.key === null`
  （其他标签页 `clear()`）回到 `initialValue`；`newValue` 与当前值相同时直接跳过，
  避免本文件派发的合成事件回流成回写风暴。跨标签页同步用 `pendingExternalValue` 抑制一次
  回写：外部事件（含 `key === null`）只改内存，不回写 storage，否则会撤销其他标签页的
  `clear()`。
- 组件 `setup()` 内调用时用 `import.meta.env?.DEV` + 一次性标记 `console.warn`：只有
  dev 构建告警，生产静默（禁止 `process`）；组件卸载后实例失效是既有语义，不要试图修复成全局。
- 无 DOM（SSR / node）时整条链路退化为纯内存 ref：`resolveStorage` 返回 `undefined`，
  不注册监听，`apply` 直接 return，不抛错。
- `useColorMode` 必须由 `useEnvironment` 在 detached `effectScope(true)` 内创建：回滚时
  `effectScope.stop()` 才能摘掉 storage 监听；`emitAuto: true` 决定它读到的是 `"auto"`
  而不是解析后的亮 / 暗。

## useHttp / useSyncHttp

- 模块级只保存 `setupHttp` 注入的默认实例（`defaultInstance`）；两种风格在每次调用时快照，
  之后 `setupHttp` 覆盖 / 清空不影响已创建实例。`setupHttp` 校验 12 个方法
  （含 `getUri` 与 `postForm` / `putForm` / `patchForm`），读取属性 `try/catch`；非法抛
  `TypeError`，`null` 清空，重复调用覆盖。实例形状必须是普通对象**或可调用函数对象**
  （`axios.create()` 返回值是带方法的函数，拒绝 `typeof === "function"` 会让真实 axios 实例
  全部被拒）。
- 每次 `useHttp()` / `useSyncHttp()` 创建独立 runtime，只保留 `pendingCount`、`controllers`、
  `keyed` 与 `cancel` / `cancelAll`（以及快照的 `instance`）；两种风格共享 `dispatch` /
  取消逻辑，不共享运行时状态。**没有实例级 `data` / `error` / `clearError`**：响应式请求数据、
  响应、错误与取消状态只由各自的 `HttpRequestHandle` 承担，Promise 风格只通过返回的 Promise
  交付结果；实例级响应式状态只有 `loading`（由 `pendingCount` 派生）与 `pendingCount`。
- 请求执行不变量（`dispatch`）：
  - 配置先 `parseConfig` 浅拷贝并剥离 `cancelKey` / `immediate` / `initialData` / `signal`
    （`signal` 统一在 dispatch 注入/合并），拷贝使用 `Object.create(null)` 避免自有 `__proto__`
    键改原型；单个字段 getter 抛错只丢弃该字段，对象本身不可遍历时按空配置；不修改调用方
    对象；`undefined` / `null` / 非对象 / 数组按空配置处理；`cancelKey` 仅非空字符串、
    `immediate` 仅严格 boolean 才生效；每次 `execute` 重新浅拷贝，避免串用 signal；
  - 每个请求（含响应式每次 `execute()`）创建独立 `AbortController`；用户 `config.signal`
    用 `linkUserSignal` 合并，settle 时 `cleanupSignal()` 解绑监听；非 AbortSignal 形状忽略；
  - `AbortController` 不存在、构造抛错或返回形状非法（缺 `abort` / `signal`）时降级：不注入
    内部 signal（有合法用户 signal 则原样透传），`cancel` / `cancelAll` 为空操作；`abort(reason)`
    抛错时回退为无参 `abort()`，仍失败则吞掉；
  - `pendingCount` 在调用实例方法前同步 `+1`，settle（成功 / 失败 / 同步抛错 / 取消）在
    `finalize` 里 `-1` 且只减一次；实例方法同步抛错或实例缺方法转为 `Promise.reject`；
  - `cancelKey` 映射作用域为单个 runtime；同 key 新请求先 `abort` 旧请求；`finalize` 只在
    `keyed.get(key) === 自己的 controller` 时删除，防止旧请求误删新请求登记；
  - 取消判定走结构化 `isCanceledError`（`code === "ERR_CANCELED"` / `__CANCEL__ === true` /
    `name === "CanceledError"`），不引入 axios 运行时 import；取消不写 `error`，不清空已有
    `error`，但正常扣减计数；
  - `dispatch` 只维护计数、controller 登记与清理，并通过 `onStart` / `onFulfill` / `onReject`
    通知句柄，不向 runtime 写入响应数据或错误状态；并发请求的结果互不覆盖。
- scope 自动取消：仅 `autoCancel` 严格为 `true`（默认）且有活跃 `getCurrentScope()` 时注册
  `onScopeDispose(cancelAll)`；无 scope 不注册、不告警。
- 返回对象是 `shallowReadonly(reactive(...))`（不是深 `readonly`）：保证 Promise / response /
  data 不被深度代理，同时顶层只读、属性自动解包。模板与脚本不要解构状态字段，`watch` 传
  getter；方法可安全解构（闭包不依赖 `this`）。实例级状态字段只有 `loading` /
  `pendingCount`（不要解构）；请求结果读句柄的 `data` / `error` / `response` / `canceled` /
  `status`，同样不要解构状态字段。
- 响应式句柄 `createHandle` 是响应式数据与错误状态的权威来源（`data` / `error` / `response` /
  `canceled` / `status` / `promise` 状态机）：
  - `immediate` 优先级 `config.immediate` > `options.immediate` > `true`；`immediate: false`
    返回 `idle` 句柄（不创建 controller、不占 `pendingCount`、`promise = null`）；
  - 每次 `execute()` 递增 `attempt` token，在途时先取消句柄自己的上一 controller；旧请求
    后续 settle 因 token 不匹配不得覆盖新请求的句柄状态；`finalize` 仍正常扣减 runtime
    计数并清理 controller；
  - `onFulfill` / `onReject` 更新句柄；取消时 `status = "canceled"`、`canceled = true`、
    `error` 保持 `null`；成功 / 重试开始清 `error` 与 `canceled`，`data` / `response` 保留
    旧值直到成功替换；非取消失败写 `error`，不清空已有 `data` / `response`；成功时
    `data = response.data`、`error = null`、`canceled = false`，`readResponseData` 吞掉 data
    getter 抛错（句柄 `data` 为 `undefined`）；多个句柄并发时状态互不影响；
  - `handle.promise` 保留底层 Promise 引用（不代理），内部挂空 `catch` 防止仅消费模板状态时
    触发 unhandledrejection；`await handle.promise` / `execute()` 仍能收到原始 rejection。
- `useSyncHttp` 不提供 `immediate`（选项类型 `Omit<UseHttpOptions, "immediate">`），调用即返回
  axios Promise；`getUri` 用 `Reflect.apply` 保留 `this` 绑定，不纳入计数与取消。
- 入参兜底矩阵：`options` 的 `null` / 非对象 / 数组 / 抛错 Proxy；显式非法 `instance` 与无可用
  实例均抛 `TypeError`；`config` 的 `undefined` / `null` / 非对象 / 数组 / 抛错 getter 按空配置
  处理，非法字段逐项丢弃；`cancelKey` 仅非空字符串；`immediate` / `autoCancel` 仅严格
  boolean；用户 signal 形状校验。
- 公共类型契约：`useHttp` / `useSyncHttp` 的 `options` 可省略且可 `null`；`request` 的 config
  可省略且可 `null`（公共接口 `request(config?: ... | null)`）；其余 URL / data 类请求方法的
  config 均可省略且可 `null`（`get` / `delete` / `head` / `options` / `post` / `put` / `patch` /
  `postForm` / `putForm` / `patchForm` 的 `config?: ... | null`）。`useSyncHttp` 使用
  `UseHttpRequestConfig`；`useHttp` 使用在 `UseHttpRequestConfig` 上增加 `immediate` /
  `initialData` 的 `UseHttpReactiveConfig`。签名不得要求调用方用 `as never` 等断言绕过
  `null` / 省略调用；运行时 `parseConfig` 仍对上述非法输入兜底。
- axios 仅作为**可选 peer 依赖**（`peerDependenciesMeta.axios.optional`）且只 `import type`；
  构建产物 `dist/use-http.js` 不得出现 axios 运行时 import。`use-http` 子路径必须在
  `tsup.config.ts` entry 与 `package.json` `exports`（`types` / `import` / `default`）同时登记。

## useEnvironment

- `canUseDOM` 在模块加载时确定；node / SSR 下所有值退化为 0 / false / 竖屏。
- `readViewportSize` 只在 `innerWidth` / `documentElement.clientWidth` 之间回退，
  最后返回 0；不要把 `screen.width/height` 当视口。0 是合法状态，方向由
  `resolveOrientation` 回退 orientation API。
- `useEnvironment()` 或 `setupEnvironment()` 首次调用时懒创建 `useColorMode` 与 watcher
  （`initialized` 防重复）。两者都必须放在 detached `effectScope(true)` 里：直接创建会绑定到
  首次调用方的组件 scope，卸载后 watcher 被销毁而 `initialized` 阻止重建，DOM 永久冻结。
- 初始化在 `try/catch` 里进行：失败时停止并清空 detached scope、`colorMode` / `isDark` /
  `state` / `stopEnvironmentWatch` 与 class 配置，且**不置位** `initialized`，然后原样
  rethrow。受限 WebView（`querySelector` 抛错）等场景下第二次调用必须能重试成功，
  不要回滚成通用错误、也不要吞掉原始异常。
- 初始化前先用 `readStoredRawValue` 快照 storageKey 的原值，失败回滚时仅当「快照为 null（初始化前不存在）且失败后存在」才 `removeItem`；快照为已存在或读不到（Safari 隐私模式 / SSR）时一律不删。残留来源是 `useColorMode` 的 read-time writeDefaults 在读取阶段写回 `initialValue`。所有 `localStorage` 访问必须 `canUseDOM` + `try/catch`。
- 首次初始化会先调用一次 `refreshViewport()`：runtime 创建时读到的视口可能已过期
  （预渲染、隐藏容器、首帧 0），不补读会让 `width` / `height` 停在旧值直到下一次 resize。
- 配置（`storageKey` / `lightClass` / `darkClass`）只在首次初始化时读取，之后固定；
  不要把这些状态挪回模块顶层，否则会锁定默认值，`setupEnvironment()` 再也传不进来。
- `setupEnvironment()` 在初始化之后调用且传了 `options` 时不会生效：仅在
  `import.meta.env?.DEV === true` 下 `console.warn`（不引入 `process` / Node 内置模块），
  已生效的配置保持不变。
- DOM 副作用写在 `<html>`：`data-theme`、`data-orientation`、`data-orientation-source`、
  `style.color-scheme`。默认**不写**第三方 UI 的亮色 / 暗色 class，只由 `useColorMode`
  维护 `.light` / `.dark`；Vant 4 等通过 `lightClass` / `darkClass` 显式开启。
  两个 class 名不应相同。
- `lightClass` / `darkClass` 只接受**单个 class 名**：不带前导 `.`，不含空格、逗号、
  制表符、换行等字符。合法字符串原样传给 `classList.toggle()`，不做拆分 / 裁剪；
  带空白会抛 `InvalidCharacterError`，带 `.` 或逗号会成为类名本身。不要“顺手”加合法性
  处理（如自动 trim 或拆分），那会改变既有语义；需要校验时只加文档或 dev 告警。
  例外：非字符串 / 空字符串值在 `0.6.1` 起被忽略（视为未配置），因为把它们传给
  `classList` 只会产生错误类名或原生 `TypeError`；这不属于“修正用户传入的 class 名”。
- 主题来源是 `useColorMode`（默认 storage key `vueboot-color-mode`，默认 `auto`）。
  它自动维护 `<html>` 上的 `.light` / `.dark` class；项目样式依赖这两个 class，
  不要为了“减少副作用”改成别的选择器（本包不实现 `selector`）。旧版本 key 为 `h5.color-mode`，
  升级时可由使用方显式传回。
- 方向优先级：viewport 可用时以其为准；与 `screen.orientation` 一致标 `screen`，
  与 `window.orientation` 一致标 `window.orientation`，都冲突标 `viewport`；
  viewport 不可用才回退 orientation API，最后兜底 `portrait` 并标 `fallback`
  （表示猜测，不要当成真实读数）。不要简化成“优先 screen API”，
  iOS / 微信 WebView 的 `screen.orientation` 可能长期停在错误值。
- 监听：`resize` / `orientationchange` / `pageshow` / `visualViewport.resize`；
  `resize` 与 `visualViewport.resize` 用 rAF 合帧（每帧最多读一次布局），
  `orientationchange` / `pageshow` 才使用 120ms 延迟补读。
- HMR：`hot.dispose` 必须移除监听、清理定时器与 rAF、停止环境 watcher 和 detached scope。
  模块级 `preferredDark` 由 `mediaScope`（detached `effectScope`）持有，`hot.dispose` 必须
  `mediaScope.stop()`，否则 HMR 每次重挂一个 `matchMedia` 监听。
- 单例是进程级共享；SSR 需要请求级主题时不要依赖本模块。

## useUserAgent

- 首次调用 `useUserAgent()` 时解析一次 UA；`pageshow`（BFCache / 返回）时重新解析。
- 形态判定：`isMobile` / `isTablet` / `isDesktop` 互斥，平台无法识别时（`osName`
  为 null）三者全为 false。新增平台时保持“未知不臆测”，不要用 `!isMobile && !isTablet`
  直接推导桌面。
- `readUserAgentSnapshot()` 以 `window` + `document` 同时存在作为“真浏览器”判断。
  Node 21+ / Deno / Bun 自带 `navigator`，只判断 `typeof navigator` 会把
  `Node.js/22` 当成桌面浏览器；SSR 下必须返回空快照。服务端按请求 UA 判断时用
  纯函数 `parseUserAgent({ userAgent })`，不要依赖模块级快照。
- UA 为空时不要直接返回纯 EMPTY 快照：`isTouch` 与 `hasWeixinBridge` 不依赖 UA，
  必须保留；平台 / 形态 / 浏览器仍保持 unknown，不能臆测。
- `readAndroidVersionFromClientHints()` 必须吞掉所有异常并返回 `null`；
  它会异步补写被 Chromium 冻结的 Android 版本，只在快照未被新刷新替换时写入。
- `refreshUserAgent()` 同步替换快照后返回 UA-CH 补写 Promise；调用方可以 await，但首屏不依赖。
- 解析规则细节（品牌 / 内核 / App 容器）分散在 `user-agent.ts` 的规则常量与
  `parseUserAgent` 分段注释中，改动前先通读；
  `isChrome` / `isEdge` 是品牌布尔，内核看 `isWebKit` / `isBlink` / `isGecko` / `isChromium`。
- 纯函数 `parseUserAgent` / `resolveOrientation` / `compareVersion` 不依赖 Vue，
  SSR 或 node 场景优先使用它们。
- **入参兜底**：`parseUserAgent` / `resolveOrientation` / `compareVersion` / `useColorMode`
  等公开入口必须容忍 `null` / 非对象 / 错误类型：纯函数按空快照或 fallback 处理，
  非有限尺寸视为不可用，非法主题值忽略。不得因未校验而抛原生 `TypeError`；
  `lightClass` / `darkClass` 的「原样传给 `classList.toggle`」契约除外。
  - 类型签名必须与运行时兜底一致：`parseUserAgent(input?)`、
    `resolveOrientation(input?: Partial<OrientationInput> | null)`、
    `useColorMode(options?: ... | null)`、`setupEnvironment(options?: ... | null)`。
  - `detectTouchSupport` 与 `detectDeviceCapabilities` 必须共用 `toFiniteNumber` 归一化
    `maxTouchPoints`；`"5"` 不能再被隐式转换成有触屏。
  - `readUserAgentSnapshot` 读取 `navigator.userAgent` 必须 `try/catch`：getter 抛错 /
    非字符串按空 UA 处理，能力探查结果保留。
  - `useEventListener` 对非空字符串 event + 函数 listener 之外的入参返回 noop，不抛错。
  - `useColorMode` 的 `storageKey` 非字符串 / 空串回落默认 key；自定义 `storage` 不是
    Web Storage 形状时按不可用处理；布尔选项只认严格 `boolean`，其余值回退默认。
  - `parseUserAgent` / `resolveOrientation` / `useColorMode` / `setupEnvironment` 在入口
    拷贝白名单字段，Proxy / 抛错 getter 按「未提供」处理，后续不再触碰原输入对象。
  - `ComposablesPlugin.install` 对非法 app 跳过安装（dev 告警），对非对象 options 按缺省处理。

## 测试

- node 环境无 DOM；`user-agent.test.ts` / `user-agent-real-uas.test.ts` 覆盖纯解析，
  `orientation.test.ts` 覆盖方向判定边界。
- `use-user-agent.test.ts` stub `navigator` 后必须：
  1. `await ua.refreshUserAgent()`；
  2. `finally` 里 `vi.unstubAllGlobals()` 并再次 `await ua.refreshUserAgent()`。
- `use-environment.test.ts` 会修改主题模式，结束前恢复 `auto`，避免污染后续用例。
- 需要 DOM 副作用时用 `__tests__/dom-stub.ts`：先 `createDomStub()` 再动态
  `import("../useEnvironment")`，因为 `canUseDOM` 仍在模块加载时确定（首次调用才注册监听）。
  `use-environment-dom.test.ts` 覆盖组件 scope 卸载、resize 合帧与 orientationchange 补读。
- `use-environment-updates.test.ts` 覆盖 README / API「响应式与更新时机」的契约：
  `resize`（含尺寸未变时仍重写 `<html>`）、`orientationchange`、`pageshow`、
  系统亮暗切换与跨标签页 `storage` 都会自动更新状态。新增触发源时同步补用例与文档表格。
- 内联实现与插件新增 6 个用例文件：`use-event-listener` / `use-preferred-dark` /
  `use-color-mode` / `use-color-mode-ssr` / `use-color-mode-component-warning` /
  `composables-plugin`。每个实例用 `effectScope()` 包裹并 `stop()`，文件末尾 `dom.restore()`；
  模块级单例（environment / UA / `preferredDark`）应在 `afterAll` 尽量还原（主题设回
`auto`、UA 刷新为空快照），但模块内部没有 reset 入口，`initialized` 与 runtime 无法重置；
因此 `--no-isolate` 不是受支持的验收模式，CI 使用默认逐文件隔离。
- `use-color-mode.test.ts` 覆盖 clear 不回写、非法存量值、setter 非法值、
  `getComputedStyle` 抛错后 head 无残留、自定义 storage 后端、`disableTransition: false`、
  storage 访问抛错与 `querySelector` 返回 null 的降级；`use-color-mode-component-warning.test.ts`
  用自定义渲染器验证组件内 dev 只告警一次。
- `use-media-query-fallback.test.ts` 覆盖 `matchMedia` 抛错、旧 `addListener` 分支、
  无 scope 注册与 `addListener` 抛错；`use-environment-degraded.test.ts` 覆盖 storage /
  `window.orientation` 读取失败、`visualViewport.resize` 与同帧 resize 合并。
- `use-user-agent-bootstrap.test.ts` 在真实 window 下首次解析快照、UA-CH 异步补写与
  `pageshow` 刷新；`user-agent-touch.test.ts` 覆盖触屏能力回退与 UA-CH 失败。
  `use-user-agent.test.ts` 的真实 UA 用例同时断言各平台 / 品牌 / 内核属性。
- `dom-stub.ts` 新增能力：`prefersDark`（切换系统暗色）、`fireMediaQuery()`、
  `fire(type, event)`（派发任意 window 事件）、`createdStyles` / `headChildren`
  （断言切换主题时临时 `<style>` 的注入与清理）。
- 新增方向 / UA 场景优先补纯函数用例，不要在 composable 测试里重复造场景。
- `input-validation.test.ts` 覆盖 `parseUserAgent` / `resolveOrientation` / `useColorMode` /
  `setThemeMode` 的 `null` / 错误类型 / 非有限数兜底；模块级单例需在 `finally` 还原。
- HTTP 测试：三个 HTTP 测试已去除实例级 `data` / `error` / `clearError` 断言，改为验证句柄的
  权威状态、实例只维护 `pendingCount` / `loading`。
  - `use-http.test.ts`：`setupHttp` 校验 / 覆盖 / 清空与调用时快照、选项兜底、Promise 风格
    转发与取消、`cancelKey` 同 key 互斥与不同 runtime 隔离、作用域自动取消、
    `AbortController` 降级与取消错误形状；并发只断言实例计数，结果由各自 Promise 交付；
    响应的 data getter 抛错 / 非对象响应时 Promise 原样完成；方法可解构、状态属性为只读
    解包值；`useHttp` / `useSyncHttp` 返回对象均不含实例级 `data` / `error` / `clearError`
    （`in` 与自有键均检查）。
  - `use-http-reactive.test.ts`：响应式句柄状态迁移（成功写 `data` / `response`、失败只写
    本句柄 `error`、取消标记 `canceled`）、`immediate` / `initialData` / `execute()` 返回并
    更新 `promise` / 重试清 `error` 与 `canceled` 并保留旧 `data` / `response`；`execute()`
    竞态与旧请求隔离（旧请求拒绝或晚 settle、忽略 abort 后成功均不覆盖新状态，旧请求仍
    正常扣减实例计数）；句柄 `cancel()` 幂等、`cancelKey`、scope 自动取消与用户 signal；
    `AbortController` 降级；配置剥离与 `null` / 数组 / 抛错 Proxy 读取失败兜底；实例同步
    抛错 / 缺方法进入句柄 `error`，data getter 抛错时句柄 `data` 为 `undefined`；取消
    错误的不同形状均标记 `canceled` 且不写 `error`，字符串 / 抛错 Proxy 等非取消错误写入
    句柄 `error`；同实例并发句柄互相独立，一个句柄成功不清除另一句柄的 `error`，实例只
    维护 `pendingCount` / `loading`；不同 `useHttp` runtime 的 `cancelKey`、计数与句柄状态
    互相隔离。
  - `use-http-boundary.test.ts`：边界数据 `response.data` / `initialData` 的
    `null` / `0` / `false` / `""` / 嵌套对象，同步返回值、非对象响应（句柄 `data` 为
    `undefined`）、非对象 rejection；字段级抛错 getter、自有 `__proto__` 键与原型隔离、
    `cancelKey` 非字符串 / 空串 / symbol 被忽略且空白字符串作为 key 生效、options
    无原型对象 / 抛错 getter、非实例对象、`setupHttp(null)` 后旧实例快照；`post(url)`
    省略 data 的占位；`request()` /
    `request(undefined)` / `request(null)` 与两种风格所有请求方法 `config = null` 的真实类型
    直接调用（无类型断言，共 26 次转发）；用户 signal 的抛错 getter / 同步 abort /
    `reason` 透传、`AbortController` 非法形状与 abort 回退、不可用时 cancelKey 不互斥；
    cancelKey 与 `execute` 竞态：手动 cancel 后立刻发同 key 新请求旧 settle 不误删映射、
    句柄进入同 cancelKey 取消已有请求、连续 `execute` 只保留最后一次状态、成功后 cancel
    保留旧 `data` / `response`、旧请求错误或忽略 abort 后成功均不覆盖新句柄、内部 catch
    抑制 unhandledRejection。
  - `http-test-helpers.ts` 是假 axios 实例 / 可控请求 / 假 signal 辅助。模块级默认实例需在
    `beforeEach` / `afterEach` 调用 `setupHttp(null)` 还原；`vi.stubGlobal("AbortController", ...)`
    需在 `finally` 里 `vi.unstubAllGlobals()`。

```bash
pnpm test
pnpm typecheck
```

## 改动检查清单

1. 是否新增了可写状态或返回了内部 ref，破坏 readonly 契约？
2. 是否在模块顶层直接访问 DOM 而没有 `canUseDOM` / `typeof` 保护？
3. HMR 清理是否覆盖新增的监听、定时器、watcher？
4. UA 解析规则变化是否补了真实 UA 语料测试？
5. 测试是否恢复了 stub 与单例状态？
6. 源码与 `dist` 中是否都没有 `@vueuse` 引用？
7. 新增 / 调整子路径入口时，是否同时登记了 `tsup` entry、`package.json` 的 `exports`
   （`types` + `import` + `default`）与 `API.md` 入口表？
8. 是否在模块顶层调用了 `ref` / `computed` / `effectScope` / `useEventListener`？改完要确认
   `dist/*.js` 顶层只有 import/export、常量与函数声明。
