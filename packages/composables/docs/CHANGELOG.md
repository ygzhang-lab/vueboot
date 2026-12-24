# @vueboot/composables

## 1.1.2

### Patch Changes

- **UA 自动刷新补全**：`useUserAgent` 在原有 `pageshow` 自动刷新之外，新增监听 `window.focus` 与 `document.visibilitychange`（仅在 `visibilityState === "visible"` 时）：先比较 `navigator.userAgent` 与当前快照的 `rawUserAgent`，不同才重新解析并替换快照，未变化不触发任何响应式更新；`navigator.userAgent` / `visibilityState` 读取抛错时安全跳过。`pageshow` 语义不变，`refreshUserAgent()` 仍可手动调用；HMR `hot.dispose` 覆盖全部监听。
- **微信识别优化与异步复核**：`isWeChat` 自 `1.1.2` 起只认 UA 中的 `MicroMessenger` 标记——UA 不含关键字符串时直接为 `false`（不再用 `hasWeixinBridge` 兜底，空 UA 恒为 `false`），纯函数 `parseUserAgent` 中 `hasWeixinBridge` 入参不再影响 `isWeChat`（字段保留兼容）；UA 命中时先标记为 `true`，`useUserAgent` 随后后台复核桥接：`WeixinJSBridge` / `__wxjs_environment` 已存在则保持 `true`，否则监听 `document` 的 `WeixinJSBridgeReady`，3 秒超时未检测到则把 `isWeChat` 补写为 `false`。每次刷新会取消上一次未完成的复核，旧超时不会覆盖新快照；`await refreshUserAgent()` 不等待这 3 秒；超时后若桥接就绪，`focus` / `visibilitychange` 会重新复核。
- useSyncHttp **Promise 风格入口更名**：Promise 风格入口自 `1.1.2` 起更名为 `useHttpPromise`。原名 `useSyncHttp` 是依据 async/await 同步等等请求场景进行命名，容易被误解为同步（阻塞式）函数入口，该入口实际返回 Promise、是异步调用风格；`useHttpPromise` 与响应式风格的 `useHttp` 形成「响应式句柄 vs Promise 异步调用」的清晰对照。为遵守 `1.x` 不删除 / 不改名公共导出的约定，旧名 `useSyncHttp` 及类型 `UseSyncHttp` / `UseSyncHttpOptions` 保留为 `@deprecated` 兼容别名，行为完全一致，计划在 `2.0.0` 移除。

## 1.1.1

> 随 Changesets `fixed` 组与 `@vueboot/http` 同步升至 `1.1.1`；本包无功能变更。

## 1.1.0

> `1.1.0` 预防性兜底加固（仅加固与文档，不新增公开接口、不改函数签名、不收紧已接受入参）。

### Patch Changes

- **SSR 默认实例警示（CMP-01 / CMP-07）**：`setupHttp` 在服务端环境（无 `window`）注入非 `null` 实例时，dev 构建输出一次 `console.warn`，提示默认实例是跨请求共享的全局可变单例，SSR 应在每请求内使用 `useHttp({ instance })` / `useSyncHttp({ instance })`；文档同步明确默认实例可被同源代码替换、以及快照发生在 `useHttp()` / `useSyncHttp()` 调用时。
- **无作用域重复调用告警（CMP-02）**：无活跃 `effectScope` 时重复调用 `useColorMode()` 或 `usePreferredDark()` / `useMediaQuery()` 会累积 `matchMedia` / `storage` 监听与 watcher；自第二次起 dev 构建输出一次告警，文档明确应在模块 / 应用级只创建一次。
- **主题 class 失败降级（CMP-03）**：`lightClass` / `darkClass` 含空白时 dev 构建告警（仍原样透传、不 trim / 不拆分）；`applyEnvironment` 中 `classList.toggle` 抛错（`InvalidCharacterError` 或受限 DOM）被捕获并降级跳过、dev 告警一次，不再中断 watcher 队列或初始化。
- **受限 DOM 与 rAF 容错（CMP-03 / CMP-04）**：`applyEnvironment` 的 `dataset.*` / `style.colorScheme` / `classList.toggle` 每项写入独立 `try/catch`，任一项失败只跳过该项；`requestViewportFrame` / `cancelViewportFrame` 调用 rAF 抛错时降级 `setTimeout` / `clearTimeout` 并记住降级，回退定时器时间戳改用 `Date.now()`；HMR `hot.dispose` 各清理步骤逐项容错，前一步异常不再跳过 `mediaScope.stop()` 等后续清理。
- **初始化回滚误删修复（CMP-05）**：`discardStorageDefaults` 仅当当前存储值仍等于本次 `writeDefaults` 写入的 `"auto"` 时才 `removeItem`，避免误删其他标签页在回滚窗口内写入的主题偏好。
- **文档警示（CMP-06 / CMP-08 / 探测信息）**：`docs/http.md`、`docs/API.md`、`README.md` 补充 axios 错误对象（`config.headers` / `request` / `response`）上报前需脱敏、取消错误结构化判定误命中的后果（句柄 `error` 为 `null`、Promise 仍 reject 原错误）；`README.md`、`docs/design.md`、`docs/API.md` 明确 UA / 方向 / 视口 / `isWeChat` / `isTouch` 等探测信息可被伪造，不能作为支付、风控、鉴权或强制升级依据。修正 `docs/utilities.md` 中插件非法 app 告警“一次”的错误描述（实际每次非法安装都会告警）。

← [VueBoot](../../../README.md) · [@vueboot/composables 使用指南（README）](../README.md) · [接口参考（API）](./API.md)

## 1.0.0

> 本包随 Changesets `fixed` 组与其他四包同步升至 `1.0.0`。

### Major Changes

- **运行时错误与开发期告警文案统一改为英文**：`setupHttp` / `useHttp` / `useEnvironment` 抛出的 `TypeError` / `Error` message 以及 `ComposablesPlugin` / `useColorMode` / `setupEnvironment` 的 `console.warn` 开发期告警全部改为英文。开发期告警的触发条件（`import.meta.env?.DEV === true`、同文案去重）与兜底行为不变，文档与测试断言已同步。

### Patch Changes

- 文档与测试整理：
  - 重构 README 为 Vue 3 项目工作流（入口初始化、主题、方向视口、User-Agent、HTTP 请求、插件工具、窄入口、落地建议 + QA + API 速查）。
  - 新增 `docs/` 专题文档（`design.md`、`environment.md`、`user-agent.md`、`http.md`、`utilities.md`），并将 `API.md` 与 `CHANGELOG.md` 迁入 `docs/`（`package.json` 的 `files` 改为发布 `dist`、`docs`、`README.md`）；重写 `AGENTS.md` 文档地图、不变量、测试清单与改动检查清单。
  - 补强测试并规范中文描述 / 清理吞异常辅助代码；34 个测试文件 / 440 条用例，覆盖率语句 98.39% / 分支 98.20% / 函数 99.09% / 行 98.82%。
  - 修正入口清单与类型导出、`setupEnvironment` 初始化后 truthy options 告警边界、`useColorMode` 默认 key 与组件作用域告警范围、HTTP 取消状态与 `cancelKey` 登记时机、UA 解析 / 能力探查 / UA-CH 平台规则、`useEventListener` / `usePreferredDark` 降级边界等文档描述，并补充 `docs/API.md` 的「边界条件与当前边界」及已知源码边界。
- 入参兜底与异常安全加固（不改变合法输入的默认行为）：
  - `parseUserAgent` / `resolveOrientation` 的输入与 `useColorMode` / `setupEnvironment` / `useHttp` / `useSyncHttp` 的 `options` 改为逐字段安全读取：单个字段 getter 抛错只丢弃该字段，数组冒充对象与 revoked Proxy 输入按空快照 / 全部读数不可用处理。
  - `isAxiosInstanceLike`、`isStorageLike` 与 `ComposablesPlugin` 的 options 形状守卫把 `Array.isArray` 移入 `try/catch`，revoked Proxy 不再透出原生 `TypeError`；`ComposablesPlugin.install` 只安全读取一次 `app.config.globalProperties` 后写入 `$env`。
  - `useEnvironment` 视口数值归一为有限正数、`screen.orientation.angle` 非有限数按 `0`；`document.documentElement` / `window.visualViewport` / `window.requestAnimationFrame` / `window.matchMedia` 读取抛错按不可用降级；`useMediaQuery` 对 `window.matchMedia` / `mql.matches` / `mql.addEventListener` / `mql.addListener` 属性读取统一安全读取。

## 0.9.0

### Minor Changes

- b919347: 新增 `@vueboot/composables/use-http` 子路径，导出 `setupHttp`、`useHttp`、`useSyncHttp`，用于接入默认 Axios 实例并发起可取消的请求：
  
  - `useHttp` 发起请求时返回响应式句柄，由句柄以 `data`、`error`、`response` 等状态承载单次请求的结果与错误；实例提供 `loading`、`pendingCount`、`cancel` 与 `cancelAll`。
  - 支持通过 `cancel` / `cancelAll` 手动取消在途请求，通过 `cancelKey` 在单次 `useHttp` / `useSyncHttp` 运行时内保持同 key 请求互斥，并在活跃的组件作用域销毁时自动取消该运行时尚未完成的请求。
  - 响应式句柄的 `execute` 支持重试；各请求方法及 `request` 的 `config` 均可省略或传入 `null`。
  - `useSyncHttp` 以 Promise 风格提供请求方法，并同样支持取消、`cancelKey` 互斥与作用域自动取消。

## 0.8.0

No changes in this release.

## 0.7.0

### Minor Changes

- 0b2735f: `@vueboot/http` 会话刷新可靠性加固（0.7.0）：
  
  - `invalid` / `refresh-failed` 事件的 payload 新增脱敏 `error` 与 `recoverable`，
    业务可区分客户端主动刷新的瞬态失败（network / timeout / HTTP >= 500）与服务端权威失效，
    避免网络抖动把用户踢回登录页。
  - `SessionOptions` / `CreateHttpOptions` 新增可选 `isRecoverableError(error, reasons)`，
    可覆盖默认瞬态判定；只认严格 `true`，回调抛错按 `false` 处理。
  - `markInvalid` 支持携带 `error`（`markInvalid(reason, error?)`），统一脱敏后写入 payload；
    事件派发顺序保持 `invalid` → `change` → `refresh-failed` 不变。
  - 修复 `bootstrap` 刷新失败污染认证冷却的问题：失败不再写入 `unauthorized` 冷却，
    `isCoolingDown("bootstrap")` 恒为 `false`，同一 tab 的 401 刷新可立即重试。
  - 新增跨 tab 刷新单飞：启用 Web Locks 时同一存储的多个 tab 串行刷新，
    锁内重读存储并直接采纳更新的快照；无 `navigator.locks` 时保持原有行为。
    新增可选 `refreshLockName`（`string | false`），`createHttp` 按 `storage.key` 派生；
    显式配置锁名但 `storage: false` 时锁不会生效，开发期给出提示。

## 0.6.1

### Patch Changes

- a9ee0b3: composables 入参兜底与文档加固：`parseUserAgent` / `resolveOrientation` / `useColorMode` / `setupEnvironment` 签名与运行时兜底对齐；`detectTouchSupport` 与能力探查共用 `maxTouchPoints` 归一化，navigator / screen / UA-CH 读取异常安全；`useEventListener` 对非法 event/listener/抛错 target 返回 noop；`ComposablesPlugin` 校验 app 形状；布尔选项只认严格 `boolean`；补全 JSDoc 与示例/API 说明。

## 0.6.0

No changes in this release.

## 0.5.0

### Patch Changes

- 0fd5701: 加固全部公共导出函数的入参校验：`null`、`undefined`、错误类型、`Symbol`、畸形对象不再触发原生 `TypeError`，改为文档化的兜底值、显式 `TypeError` 或既有业务错误；补齐每个包对应测试。

## 0.4.2

No changes in this release.

## 0.4.1

No changes in this release.

## 0.4.0

### Minor Changes

- `useEnvironment` / `useUserAgent` 改为首次调用时懒初始化：import 不再解析 UA、不再注册 `window` / `matchMedia` 监听，HMR dispose 也改为在首次创建时注册；`package.json` 的 `sideEffects` 改为 `false`，`tsup` 开启 `splitting` 产出共享 chunk，主入口未被使用的模块可被 tree-shake。新增 `@vueboot/composables/environment`（主题 / 横竖屏 / 视口状态）与 `@vueboot/composables/use-user-agent`（UA 响应式状态）两个子路径入口。主入口的导出集合、`./user-agent` 与 `./orientation` 的语义均不变；`canUseDOM` 仍在模块加载时确定（SSR 判定不变），变化的只是不再在 import 时读 DOM / 装监听。

## 0.3.3

### Patch Changes

- 8a6824d: `@vueboot/composables`：内联原先依赖 `@vueuse/core` 的 `useEventListener` / `usePreferredDark` / `useColorMode`，移除该依赖（包内已无第三方运行时依赖，peer 只剩 `vue` 3.5+）；三个函数同时作为公共导出新增，并提供 `ComposablesPlugin`（安装后可用 `$env`）；跨标签页 storage 同步、切换主题时禁用过渡、读取阶段写回默认值（read-time writeDefaults）、storage 中原始 `"auto"` / `"light"` / `"dark"` 的持久化格式与 `<html>` 上的 `.light` / `.dark` 行为均保持不变。
- 8a6824d: `@vueboot/event`：`once` 返回的卸载函数改为复用 `on` 的 O(1) 定向删除，`off(event, handler)` 改为直接遍历 `Set` 边删，去掉快照数组分配；公开 API、派发快照与错误上报语义不变。
- 1457728: 文档分层：每个包的 README 聚焦用户用法与 FAQ，实现级接口细节拆到同目录 API.md，README/API 顶部回链项目根 README；API.md 一并加入各包发布产物（`files`）。

## 0.3.2

No changes in this release.

## 0.3.1

### Patch Changes

- 补齐 `Session` 的运行时导出：`@vueboot/http` 的入口现在把 `Session` 作为值导出，并补 `SessionOptions` / `SessionRefresh` 类型导出，与 `index.d.ts` 保持一致；`createHttp` 产出的 `session` 与 `new Session(options)` 是同一个类，构造参数类型为 `SessionOptions`。
- 收窄 `@vueboot/http` 的装配期 origin 警告：只有 `baseURL` 本身是绝对 / 协议相对地址却解析不出 origin（属配置缺陷）时才提示；相对 `baseURL`（如 `/api`）在没有 `location` 的 node / SSR / 测试环境属正常配置，不再告警。生产构建不输出，且不改变认证头注入行为。

## 0.3.0

### Patch Changes

- 495aa05: `useEnvironment` 初始化健壮性：首次初始化失败时回滚环境状态并允许下次重试（不再永久抛错）；首次初始化补读一次视口，避免在隐藏容器 / 预渲染场景一直停留在 0；首次初始化之后再调用 `setupEnvironment()` 会在 dev 下给出警告。初始化失败回滚时还会删除本次由 `useStorage` 写下的默认主题值（只有初始化前不存在的 key 才删，已有用户主题值保持原样）；存储访问带 `canUseDOM` + `try/catch` 守卫。
- f54e70d: 关闭 esbuild / tsup 的 sourcemap 输出：四个包的 `dist` 不再附带 `*.js.map`，构建产物不包含任何源码映射或源码文本
  （此前仅去掉 `sourcesContent`，仍会发布行列映射文件）。包体积与发布内容随之收敛。
- f54e70d: 补齐 `main` 字段（指向 `./dist/index.js`）：让忽略 `exports` 的旧解析器（webpack 4、
  旧 Jest resolver）落到确定入口，而不是报 "Cannot find module"。

## 0.2.0

### Minor Changes

- 4522306: 安全与生命周期修复：
  
  - `useEnvironment` 的环境 watcher 改用 detached `effectScope`，在组件 `setup()` 中首次调用后，
    组件卸载（路由切换 / `v-if` / HMR）不会再冻结 `<html>` 上的主题与方向属性
  - `readUserAgentSnapshot()` 要求 `window` + `document` 同时存在；Node 21+ / Deno / Bun
    自带 `navigator` 时 SSR 返回空快照，不再把 `Node.js/22` 判成桌面浏览器
  - 经典 Opera 正则改为有界匹配，消除重复 `Opera` 长输入上的二次回溯
  - `resize` / `visualViewport.resize` 改用 `requestAnimationFrame` 合帧（无 rAF 时回退
    `setTimeout`）；120ms 延迟补读只保留给 `orientationchange` / `pageshow`
  - `resolveOrientation` 在没有任何可用读数时返回 `source: "fallback"`，不再冒充 `viewport`
  - 未知 UA（`curl` / `Node.js/22` / 爬虫等）不再被判为桌面：`isDesktop` 仅在平台
    可识别且非移动 / 平板时为 true，`isMobile` / `isTablet` / `isDesktop` 可能全为 false
  - 视口为 0（预渲染、隐藏容器、首帧）时 `width` / `height` 保持 0，不再回退到
    `screen` 物理尺寸
  - 主题 storage key 与第三方亮色 / 暗色 class 改为可配置：
    `setupEnvironment({ storageKey, lightClass, darkClass })`。
    默认 key 改为 `vueboot-color-mode`；默认只维护 `.light` / `.dark`，不再写
    `.van-theme-dark` 等第三方 class
  - `prepublishOnly` 增加仓库测试、包级 typecheck 与构建
  
  ### 迁移提示
  
  - `orientationSource` 联合类型新增 `"fallback"`；穷举判断需要补分支
  - 未知 UA / 平台无法识别时 `isDesktop` 现在为 `false`。把 `isDesktop` 当作
    “非移动端”else 分支的代码，需要显式处理三者为 false 的未知状态
  - 视口不可读时 `width` / `height` 为 0；需要估算设备尺寸的场景请直接用
    `window.screen`，不要依赖本 composable
  - SSR / Node 环境下 `useUserAgent()` 现在返回空快照（`isDesktop` 等为 false / null）；
    服务端按请求 UA 判断请显式调用 `parseUserAgent({ userAgent })`
  - 主题默认 storage key 从 `h5.color-mode` 变为 `vueboot-color-mode`；
    需要保留用户已保存的旧偏好时传 `setupEnvironment({ storageKey: "h5.color-mode" })`
  - Vant 4 等依赖第三方亮色 / 暗色 class 的项目需要显式配置
    `setupEnvironment({ lightClass: "van-theme-light", darkClass: "van-theme-dark" })`；
    默认不再写这些 class
  - 主题配置只在首次 `useEnvironment()` / `setupEnvironment()` 时生效；
    请在应用入口先调用 `setupEnvironment(options)`
