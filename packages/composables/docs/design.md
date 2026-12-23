# @vueboot/composables — Vue 3 主题 / 横竖屏 / User-Agent 与 HTTP 请求封装（设计说明）

← [VueBoot](../../../README.md) · [@vueboot/composables 使用指南（README）](../README.md) · [接口参考（API）](./API.md)

本文说明 `@vueboot/composables` 的设计取舍、内部约束、依赖边界，以及适用于 / 不适用于哪些项目。字段、签名与边界条件的完整清单看 [API](./API.md)；Vue 3 使用步骤看 [README](../README.md)。

## 定位

`@vueboot/composables` 是面向 Vue 3 项目的环境状态与请求封装包，提供三块能力与两个不依赖 Vue 的子路径入口：

```text
@vueboot/composables（src/index.ts）
  ├─ 环境状态
  │    ├─ useEnvironment / setupEnvironment（src/useEnvironment.ts、src/environment.ts）
  │    ├─ useColorMode（src/useColorMode.ts）
  │    ├─ usePreferredDark（src/useMediaQuery.ts）
  │    ├─ useEventListener（src/useEventListener.ts）
  │    └─ ComposablesPlugin（src/plugin.ts）
  ├─ User-Agent 状态
  │    └─ useUserAgent（src/useUserAgent.ts、src/use-user-agent.ts）
  └─ 无 Vue 依赖的子路径（解析 / 方向 / 版本工具为纯函数；能力探查读取 navigator / window 但全部守卫降级）
       ├─ @vueboot/composables/user-agent（src/user-agent.ts）
       └─ @vueboot/composables/orientation（src/orientation.ts）

@vueboot/composables/use-http（src/useHttp.ts，独立子路径）
  └─ setupHttp / useHttp / useHttpPromise：Axios 请求封装，axios 仅作类型引用
```

- **环境状态**：主题（`auto` / `light` / `dark`）、横竖屏与视口尺寸，自动同步到 `<html>` 属性与 `.light` / `.dark` class。
- **User-Agent**：解析操作系统、设备形态、浏览器 / 内核、App 容器与版本，并提供版本比较与能力探查。
- **HTTP 请求封装**：对接任意 axios 实例，提供响应式请求句柄（`useHttp`）与 Promise 风格（`useHttpPromise`），处理取消、`cancelKey` 互斥与 loading / pendingCount。
- **纯函数与能力探查入口**：`parseUserAgent` / `resolveOrientation` / 版本工具与能力探查不依赖 Vue，可在 Node / SSR 中按请求显式调用（能力探查在 SSR 下返回安全默认值）。

## 核心设计取舍

### 模块级单例与只读响应式

`useEnvironment()` / `useUserAgent()` 返回模块级单例 `readonly(reactive(...))`，多次调用得到同一个对象。
属性由内部 `computed` 自动解包，因此：

- 模板与脚本直接写 `env.isPortrait` / `ua.isWeChat`，**不要写 `.value`**；
- **解构会丢响应性**，`watch` 必须传 getter：`watch(() => ua.isWeChat, cb)`；
- 写入口只有 `env.setThemeMode(mode)` 与 `ua.refreshUserAgent()`；主题可直接使用 `useColorMode()` 返回的可写 ref；
- 新增字段时在工厂里加 `computed(() => snapshot.value.x)`，不把内部 ref / snapshot 暴露出去。

单例是**进程级共享**：同一页面内多个 Vue App 共用同一份环境与 UA 状态；SSR 进程内也共享，不是每请求隔离。需要请求级判断时请显式调用纯函数（`parseUserAgent` / `resolveOrientation` / 版本工具）。

### 懒初始化与 tree-shaking（0.4.0 起）

主入口与子路径模块在 import 时**不产生副作用**：不调用 `ref` / `computed` / `effectScope` / 事件监听，不解析 UA、不读布局 / 不写 DOM。
初始化推迟到首次调用 `useEnvironment()` / `setupEnvironment()` / `useUserAgent()`，因此 `package.json` 设置
`sideEffects: false`，打包器可以按导出摇树。模块加载期只做 `typeof window` / `typeof document` 的 SSR 判定，不读取任何浏览器属性、不读布局、不注册监听、不写 DOM；`window.requestAnimationFrame` 能力探测推迟到首次需要合帧时读取并缓存。

- 监听与 watcher 必须注册在 detached `effectScope(true)` 中：否则 `useEventListener` 的 `onScopeDispose` 会绑定到首次调用方的组件 scope，组件卸载后监听被摘除，而模块级单例仍被缓存，导致状态永久冻结。
- 初始化失败时回滚内部状态但不重置已创建的 runtime（监听跨失败存活是既有语义）；`setupEnvironment()` 配置只在首次初始化时读取。
- HMR `hot.dispose` 在首次创建时注册，用于摘除 window 监听、定时器、rAF、`mediaScope`、环境 watcher 与 `environmentScope`。
- 模块顶层禁止调用 `ref` / `computed` / `shallowRef` / `reactive` / `readonly` / `effectScope` / `useEventListener`，否则打包器无法证明模块无副作用。
- `canUseDOM`（`typeof window !== "undefined" && typeof document !== "undefined"`）在模块加载时确定，SSR 判定不随懒初始化改变；`animationFrameSupported` 在首次合帧时确定并缓存。

### DOM / SSR 安全

除下文列出的故意上抛路径与已知属性读取边界外，浏览器 API 访问前都有守卫或在 `try/catch` 中执行：读取失败按不可用降级；`1.1.0` 起 `applyEnvironment` 的各项 DOM 写入（`dataset` / `style` / `classList.toggle`）、`requestAnimationFrame` / `cancelAnimationFrame` 调用与 HMR `hot.dispose` 清理步骤均逐项 `try/catch`，失败只跳过该项或降级到 `setTimeout`（时间戳用 `Date.now()`），不会中断初始化、事件回调或后续清理；无 DOM 时退化为安全的静态状态（`0` / `false` / `"portrait"` / `"fallback"`），不抛错。

关键边界：

- `useColorMode` 的 `document.querySelector("html")` 与随后的 `classList` 是**唯一故意向上抛错**的路径（受限 WebView 场景由 `useEnvironment` 捕获并回滚初始化），不得包 `try/catch`；storage、`getComputedStyle`、禁过渡 `<style>` 注入 / 摘除、合成 `StorageEvent` 的异常一律吞掉。
- 禁用过渡的临时 `<style>` 必须用 `try/finally` 摘除，`getComputedStyle` 或 `classList` 抛错时也不能残留。
- 视口尺寸读取、方向 API、`visualViewport`、`documentElement`、`requestAnimationFrame` 的读取异常均按不可用处理：抛错 / 非有限数字 / 非正数（视口）归一为 `0` 或跳过，`screen.orientation.angle` 非有限数按 `0`，不会中断初始化（rAF 在首次合帧时探测并缓存）。
- `usePreferredDark` 无 `window` / `document` / `matchMedia` 缺失 / `matchMedia()` 调用抛错 / `window.matchMedia` 与 `mql.matches` / `addEventListener` / `addListener` 属性读取抛错 / 非法 query 时恒为 `false`（属性读取 `1.0.0` 用 `safeRead` 守卫）；老 Safari 只有 `addListener` 时同样按 scope 守卫注册与摘除。

### 主题持久化与 `<html>` 同步

`useColorMode` 是包内内联实现（0.3.3 起，不再依赖 `@vueuse/core`），只实现本包用到的选项：

- storage 存原始字符串 `"auto"` / `"light"` / `"dark"`，不做 JSON 序列化；
- read-time writeDefaults：读取阶段发现 key 不存在时**同步**写回 `initialValue`，函数返回前完成；
- storage 中只接受三值；非法存量值回落 `initialValue` 且**不改写**未知数据；setter 非法写入忽略；
- 只维护 `<html>` 的 `.light` / `.dark` class，不写 `data-*` 属性；第三方 UI 的亮 / 暗 class 由 `setupEnvironment({ lightClass, darkClass })` 配置；
- 跨标签页 `storage` 事件同步要求 `storageArea` 与 key 同时匹配；外部事件（含 `key === null` 的 `clear()`）只改内存不回写 storage；合成 `StorageEvent` 用于同文档通知，构造失败静默跳过；
- 组件 `setup()` 内创建时，在 dev 构建（`import.meta.env?.DEV === true`）下同一模块只告警一次；无活跃 scope 时重复调用 `useColorMode` / `usePreferredDark` 也从第二次起 dev 告警一次；生产静默，不使用 `process`。
- 探针类信息（User-Agent、方向 / 视口、`isWeChat`、`isTouch` 等）可被客户端、扩展或请求头伪造，只适合做展示与渐进增强，不得作为支付、风控、鉴权或强制升级等安全决策依据。

详细顺序与边界见 [环境与主题专题](./environment.md) 与 [API](./API.md#usecolormode)。

### 方向判定：视口优先

`resolveOrientation` 是纯函数，规则刻意不按「orientation API 优先」设计：

- iOS / 微信 H5 / 部分 WebView 的 `screen.orientation.type` 可能长期停在错误值（如竖屏时仍是 `landscape-primary`），但 `window.innerWidth` / `innerHeight` 是正确尺寸；
- 因此 viewport 可用时以其为准：与 `screen.orientation` 推断一致标 `screen`，否则与 `window.orientation` 一致标 `window.orientation`，都冲突标 `viewport`；
- viewport 不可用才依次回退 `screen.orientation`、`window.orientation`，最后兜底 `portrait` 并标 `fallback`（表示猜测，不是真实读数）。

viewport 只从 `window.innerWidth` / `documentElement.clientWidth` 回退读取，**不使用** `screen.width/height` 物理尺寸；`0` 是合法状态。

### User-Agent：纯函数解析 + 单例快照

- `parseUserAgent(input?)` 是确定性纯函数：同一输入永远返回同一结果，不读运行时环境；`readUserAgentSnapshot()` 才负责读取当前浏览器（要求 `navigator`、`window`、`document` 同时存在，避免 Node 21+ 自带 `navigator` 被误判为桌面浏览器）。
- 平台 / 形态 / 浏览器无法识别时保持 unknown：`isMobile` / `isTablet` / `isDesktop` 至多一个为 true，未知时通常三者全为 false，不用 `!isMobile && !isTablet` 推导桌面；直接命中 UA 的 `Tablet` / `Windows Phone` / `IEMobile` 标记时，对应形态布尔可能在 `osName` 为 `null` 时仍为 true（当前边界，见 API 文末）。
- 品牌布尔（`isChrome` / `isEdge` / `isSafari` / `isFirefox`）与内核布尔（`isWebKit` / `isBlink` / `isGecko` / `isChromium`）分离；`isChromium` 当前恒等于 `isBlink`。
- `isTouch` 是能力检查（`maxTouchPoints` → `ontouchstart` → `(pointer: coarse)`），不由 UA 猜测；空 UA 时 `isTouch` 与 `isWeixinBridge`/`JSBridge` 识别结果仍保留。
- Android 在 Chromium 110 起 UA 系统版本冻结为 `10`，首次解析与 `refreshUserAgent()` 后异步读取 UA-CH `platformVersion` 补写；只在快照未被新一次刷新替换时写入。
- UA 不做持续观测：只在首次调用、`pageshow` 与手动 `refreshUserAgent()` 时重算。

解析规则细节见 [User-Agent 专题](./user-agent.md)。

### HTTP 子路径：类型借用 axios、运行时零依赖

`@vueboot/composables/use-http` 是独立子路径，不从主入口导出；源码只做 `import type` 引用 axios 类型，`axios` 声明为可选 peer 依赖（`peerDependenciesMeta.axios.optional`），构建产物不含 axios 运行时 import。

- 模块级只保存 `setupHttp` 注入的默认实例；每次 `useHttp()` / `useHttpPromise()` 调用时快照，之后 `setupHttp` 变化不影响已创建实例。
- 每次调用创建独立 runtime（`pendingCount`、`controllers`、`keyed`、`cancel` / `cancelAll`），两种风格共享 `dispatch` 与取消逻辑但不共享状态。
- 实例级响应式状态只有 `loading` 与 `pendingCount`；没有实例级 `data` / `error` / `clearError`。响应式请求的结果与错误由各自的 `HttpRequestHandle` 持有，Promise 风格只通过 Promise 交付。
- 每个请求（含每次 `execute()`）创建独立 `AbortController`，合并用户 `config.signal`，settle 时解绑监听；`AbortController` 不可用时降级为不注入内部 signal，`cancel` / `cancelAll`、句柄 `cancel()` 与同 `cancelKey` 替换取消为空操作。
- 请求配置先浅拷贝并剥离 `cancelKey` / `immediate` / `initialData` / `signal`，不修改调用方对象；`cancelKey` 作用域是单次运行时；同句柄 `execute()` 用 attempt token 隔离旧请求状态。
- 取消按结构化错误形状判断（`ERR_CANCELED` / `__CANCEL__ === true` / `name === "CanceledError"`），不写句柄 `error`，正常扣减 `pendingCount`。
- `autoCancel` 严格为 `true`（默认）且存在活跃 `getCurrentScope()` 时注册 `onScopeDispose(cancelAll)`；无 scope 不注册、不告警。

执行细节、状态机与边界见 [HTTP 请求专题](./http.md) 与 [API](./API.md#setuphttp--usehttp--usehttppromise)。

### 入参兜底与异常安全

公开导出遵循仓库「入参兜底与契约约定」：

- **静默兜底**（返回 `noop` / 默认配置 / 空快照 / `fallback` / `undefined`）：
  - `parseUserAgent`、`resolveOrientation`、`useColorMode`、`setupEnvironment` 的 `null` / 非对象 / 数组 / 字段类型错误 / Proxy / 抛错 getter / revoked Proxy；
  - 入口按白名单**逐字段**拷贝：单个字段 getter 抛错只丢弃该字段，其余字段继续生效；后续不再读取原输入对象的其它字段（嵌套 `clientHints` / 自定义 `storage` 按各自路径处理）；
  - `useEventListener` 对空 target、非法 event / listener、抛错 target 返回 `noop`；
  - `ComposablesPlugin.install` 对非法 app 跳过安装（dev 告警），对非对象 / 数组 / revoked Proxy options 按缺省处理；
  - `useHttp` / `useHttpPromise` 的 `options` 与请求 `config` 按字段容错；`cancelKey` 仅非空字符串、`immediate` / `autoCancel` 仅严格 boolean；用户 signal 需具备 `addEventListener` / `removeEventListener`。
- **文档化 `TypeError`**：仅 `setupHttp` 非法实例，以及 `useHttp` / `useHttpPromise` 显式传入非法 `options.instance` 或没有可用默认实例。
- **存储 / DOM 读取异常**：`storage` 仅接受具备 `getItem` / `setItem` / `removeItem` 方法的非数组对象；revoked Proxy / 抛错 getter 按不可用处理；`window.localStorage` 访问抛错时退化为纯内存；`parseUserAgent` / `resolveOrientation` 输入的数组（含带自有属性）与 revoked Proxy 按空快照 / 全部读数不可用处理。
- **`Array.isArray` 对 revoked Proxy 会抛原生 `TypeError`**：相关形状守卫都在 `try/catch` 内调用（`isAxiosInstanceLike`、`isStorageLike`、`useColorMode` / `setupEnvironment` 的 options 守卫、`useHttp` 的 `options` / `parseConfig`、`ComposablesPlugin` 的 `readPluginOptions`）。

逐条清单与各补丁版本标注见 [API 的「边界条件与当前边界」](./API.md#边界条件与当前边界)。

## 约束

1. **ESM only**：不产出 CJS，不引入 Node 内置模块。
2. **包边界**：不 import 其他 `@vueboot/*` 包，不引入应用层代码、配置、日志实现、store；`use-http` 只 `import type` 引用 axios。
3. **DOM / SSR 安全**：访问 `window` / `document` / `navigator` / `localStorage` 前必须守卫；模块加载不读取任何浏览器属性、不注册监听、不读布局、不写 DOM（仅做 `typeof` SSR 判定）。
4. **生产判断**：只用 `import.meta.env?.DEV`，禁止 `process`；生产构建不输出开发期警告。
5. **只读契约**：`useEnvironment` / `useUserAgent` / `useHttp` / `useHttpPromise` 与请求句柄不暴露可写内部 ref；唯一写入口是 `setThemeMode`、`refreshUserAgent`、直接使用 `useColorMode()` 返回的可写 ref，以及请求句柄方法 / 运行时 `cancel` / `cancelAll`。
6. **无 Vue 依赖的子路径**：`@vueboot/composables/user-agent` 与 `@vueboot/composables/orientation` 不依赖 Vue 运行时；`user-agent` 中的能力探查会读取 `navigator` / `window`，但全部守卫降级，纯解析与版本工具不访问环境。
7. **浏览器基线**：使用 ES2020 语法与标准 `AbortController` / `Promise`；不支持的环境按文档降级。
8. **配置一次性**：`storageKey` / `lightClass` / `darkClass` 只在首次初始化时读取，之后固定；`useColorMode` 直接调用时 options 每次调用读取。
9. **文档分层**：用户用法看 `README.md`，接口与边界看 `docs/API.md`，协作者不变量看 `AGENTS.md`，专题细节看 `docs/*.md`。

## 依赖

| 依赖 | 声明方式 | 说明 |
| --- | --- | --- |
| `vue` | `peerDependencies: ^3.5.0` | 主入口、`environment`、`use-user-agent`、`use-http` 运行时使用 `ref` / `computed` / `reactive` / `readonly` / `effectScope` / `onScopeDispose` 等；`user-agent` 与 `orientation` 子路径不引用 Vue |
| `axios` | `peerDependencies: ^1.7.0`（可选 peer） | 仅 `use-http` 子路径的类型声明引用（`import type`），运行时零依赖；未安装 axios 的 Vue 项目从主入口导入不受影响 |
| 第三方运行时库 | 无 | 0.3.3 起不再依赖 `@vueuse/core` |
| 构建工具 | `tsup`（dev） | 多入口 + `splitting: true` 产出共享 chunk；输出 ESM、`.d.ts`、无 sourcemap |

## 适用于 / 不适用于

**适用**：

- Vue 3 SPA / 后台管理 / 移动端 H5：需要主题跟随系统、用户切换、跨标签页同步与 `<html>` class / 属性同步；
- 需要统一横竖屏与视口状态，且要兼容 iOS / 微信 WebView 中 `screen.orientation` 不可靠的场景；
- 需要识别微信 / 支付宝 / 今日头条 / 百度 / QQ 等 App 容器、Android / iOS / HarmonyOS 平台、浏览器品牌与内核、版本门控；
- 使用 axios 的项目需要响应式请求状态（loading / data / error / canceled）、手动取消、同 key 互斥与作用域自动取消；
- SSR / Node 需要按请求解析 UA 或方向：显式调用纯函数 `parseUserAgent` / `resolveOrientation`（或版本工具）；
- 需要全局 `$env` 或插件式安装：使用 `ComposablesPlugin`。

**不适用或需要额外考虑**：

- **SSR 请求级主题 / UA 隔离**：`useEnvironment` / `useUserAgent` 是进程级单例，不支持每请求独立状态；服务端请显式使用 `parseUserAgent({ userAgent })` / `resolveOrientation(...)`，并把结果通过 props / 状态传给客户端。
- **多个 Vue App 需要各自独立的环境状态**：模块单例全局共享；如确需隔离，需要拆分打包实例或由应用层自行管理。
- **自定义主题 selector / attribute / 多模式 / 自定义序列化 / `writeDefaults: false`**：本包未实现（见 [API 与 VueUse 的差异](./API.md#与-vueuse-的差异)）；`useColorMode` 固定操作 `<html>` class 与三值主题。
- **需要本包自动规范化 class 名**：`lightClass` / `darkClass` 只接受单个 class 名，原样交给 `classList.toggle`，不做 trim / 拆分 / 校验（非字符串与空串会被忽略）；带前导 `.` / 空格 / 逗号属于使用方错误。
- **需要持续观测 UA 或窗口缩放时重算 UA 形态**：UA 只在首次调用、`pageshow` 与 `refreshUserAgent()` 重算；`screenShortSide` 只在解析时采样一次。
- **需要 session 刷新、认证注入、响应信封解包、错误归一化**：不在本包范围内；本包 `useHttp` / `useHttpPromise` 只做请求执行、取消与响应式句柄，这些能力属于 `@vueboot/http` 或应用层。
- **没有 `AbortController` 的极端环境**：`useHttp` 仍可发请求，但内部取消 / `cancelKey` 互斥 / 作用域自动取消为空操作（有合法用户 signal 时仍透传）。
- **期望 `useHttp` 提供实例级 `data` / `error`**：从 0.9.0 起实例级只保留 `loading` / `pendingCount` 与取消方法，结果与错误读各自的请求句柄或 Promise。
- **需要 `console.warn` 被生产构建移除之外的自定义日志**：开发期告警固定走 `console.warn`，没有 logger 注入点。

## 职责边界（不得越界）

- 本包只负责**环境状态读取与同步、UA 解析、通用 axios 请求生命周期**；不做 UI、路由、状态管理库替代、接口业务字段映射或业务错误文案。
- 不要求业务项目、API 层、配置、日志实现、视图或 store 的代码进入本包。
- `@vueboot/composables/user-agent` 与 `@vueboot/composables/orientation` 不依赖 Vue，也不做请求级缓存；服务端按请求自行调用纯函数。
- `useHttp` 不包装 / 改写 `AxiosResponse` / `AxiosError` / 取消错误，也不吞掉非取消错误；错误契约由调用方与 axios 实例决定。
- 跨标签页只同步主题 `storage` 事件，不提供通用跨 tab 消息总线；通用通信请使用业务层或 `@vueboot/http` 的会话同步能力。

## 版本与发布说明

- 五个 `@vueboot/*` 包通过 Changesets `fixed` 保持同一版本号；当前已发布版本为 `1.0.0`。
- API 文档中每个接口 / 选项 / 行为变更都标注引入版本；`1.0.0` 为文档与测试整理、非破坏性入参兜底加固与运行时文案英文化，统一标注为 `1.0.0`，不改变公开 API 签名与默认行为。
- 版本变更记录维护在 [docs/CHANGELOG.md](./CHANGELOG.md)。