# AGENTS.md — @vueboot/composables

主题 / 方向 / User-Agent 运行时状态。先读 [`README.md`](README.md)；本文件列响应式与副作用契约。

## 文件职责

- `useEnvironment.ts`：主题模式、暗色、横竖屏、视口尺寸；模块加载时安装 DOM 监听。
- `orientation.ts`：纯函数方向判定（无 DOM、可单测）。
- `user-agent.ts`：纯函数 UA 解析、版本工具、能力探查（读 `navigator` / `window`，但可安全降级）。
- `useUserAgent.ts`：UA 单例、响应式门面、UA-CH 补写、pageshow 刷新。
- `index.ts`：导出两个 composable、`setupEnvironment`、UA 版本工具与公共类型；
  `parseUserAgent` / `resolveOrientation` 等纯函数需要从具体文件导入。

## 响应式契约（不可破坏）

- 两个 composable 返回 **模块级单例** `readonly(reactive(...))`，多次调用 `===`。
- 属性访问时 ref / computed 已解包：写 `env.isPortrait` / `ua.isWeChat`，
  **不要** `.value`，**不要**解构（会丢响应性）。
- 监听必须传 getter：`watch(() => ua.isWeChat, cb)`；`watch(ua.isWeChat, cb)` 无效。
- 写入口只有 `env.setThemeMode(mode)` 与 `ua.refreshUserAgent()`；不要暴露可写 ref。
- 新增属性时直接加 `computed(() => snapshot.value.x)` 到 `reactive` 工厂里，
  不要把内部 ref / snapshot 暴露出去。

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
- 初始化前先用 `readStoredRawValue` 快照 storageKey 的原值，失败回滚时仅当「快照为 null（初始化前不存在）且失败后存在」才 `removeItem`；快照为已存在或读不到（Safari 隐私模式 / SSR）时一律不删。残留来源是 `useStorage` 的 `writeDefaults` 在读取阶段写回 `initialValue`。所有 `localStorage` 访问必须 `canUseDOM` + `try/catch`。
- 首次初始化会先调用一次 `refreshViewport()`：模块加载时读到的视口可能已过期
  （预渲染、隐藏容器、首帧 0），不补读会让 `width` / `height` 停在旧值直到下一次 resize。
- 配置（`storageKey` / `lightClass` / `darkClass`）只在首次初始化时读取，之后固定；
  不要把这些状态挪回模块顶层，否则会锁定默认值并让 import 重新产生存储副作用。
- `setupEnvironment()` 在初始化之后调用且传了 `options` 时不会生效：仅在
  `import.meta.env?.DEV === true` 下 `console.warn`（不引入 `process` / Node 内置模块），
  已生效的配置保持不变。
- DOM 副作用写在 `<html>`：`data-theme`、`data-orientation`、`data-orientation-source`、
  `style.color-scheme`。默认**不写**第三方 UI 的亮色 / 暗色 class，只由 `useColorMode`
  维护 `.light` / `.dark`；Vant 4 等通过 `lightClass` / `darkClass` 显式开启。
  两个 class 名不应相同。
- 主题来源是 `useColorMode`（默认 storage key `vueboot-color-mode`，默认 `auto`）。
  它自动维护 `<html>` 上的 `.light` / `.dark` class；项目样式依赖这两个 class，
  不要为了“减少副作用”给它传自定义 `onChanged`。旧版本 key 为 `h5.color-mode`，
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
- 单例是进程级共享；SSR 需要请求级主题时不要依赖本模块。

## useUserAgent

- 模块加载时解析一次 UA；`pageshow`（BFCache / 返回）时重新解析。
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
- 解析规则细节（品牌 / 内核 / App 容器）在 `user-agent.ts` 顶部注释，改动前先读；
  `isChrome` / `isEdge` 是品牌布尔，内核看 `isWebKit` / `isBlink` / `isGecko` / `isChromium`。
- 纯函数 `parseUserAgent` / `resolveOrientation` / `compareVersion` 不依赖 Vue，
  SSR 或 node 场景优先使用它们。

## 测试

- node 环境无 DOM；`user-agent.test.ts` / `user-agent-real-uas.test.ts` 覆盖纯解析，
  `orientation.test.ts` 覆盖方向判定边界。
- `use-user-agent.test.ts` stub `navigator` 后必须：
  1. `await ua.refreshUserAgent()`；
  2. `finally` 里 `vi.unstubAllGlobals()` 并再次 `await ua.refreshUserAgent()`。
- `use-environment.test.ts` 会修改主题模式，结束前恢复 `auto`，避免污染后续用例。
- 需要 DOM 副作用时用 `__tests__/dom-stub.ts`：先 `createDomStub()` 再动态
  `import("../useEnvironment")`，因为模块加载时就会读取 `window` / `document`。
  `use-environment-dom.test.ts` 覆盖组件 scope 卸载、resize 合帧与 orientationchange 补读。
- 新增方向 / UA 场景优先补纯函数用例，不要在 composable 测试里重复造场景。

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
