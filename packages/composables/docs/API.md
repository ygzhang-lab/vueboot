# @vueboot/composables — 接口参考

← [VueBoot](../../../README.md) · [@vueboot/composables 使用指南（README）](../README.md) · [CHANGELOG](./CHANGELOG.md)

`@vueboot/composables — Vue 3 主题 / 横竖屏 / User-Agent 与 HTTP 请求封装`。本文件是接口参考（入口清单、字段表、签名、DOM 副作用时序、解析规则、执行顺序、错误形状与边界条件）；用户用法与常见问题看 [README](../README.md)。

按主题拆分的深入说明：

- [设计说明](./design.md)（设计取舍、约束、依赖、适用与不适用场景、职责边界）
- [环境与主题](./environment.md)（`useEnvironment` / `setupEnvironment` / `useColorMode`、方向判定、DOM 副作用、跨标签页与初始化回滚）
- [User-Agent](./user-agent.md)（解析规则、能力探查、UA-CH 补写、版本工具、已知限制）
- [HTTP 请求](./http.md)（`setupHttp`、`useHttp` 响应式句柄、`useHttpPromise`、取消与 `cancelKey`）
- [插件与工具函数](./utilities.md)（`ComposablesPlugin`、`usePreferredDark`、`useEventListener`）

依赖：`vue` 3.5+（peer `^3.5.0`）；`@vueboot/composables/use-http` 子路径另需 `axios` 1.7+（可选 peer `^1.7.0`，仅类型引用，运行时零依赖）。

## 版本约定

`0.3.0` 是本包第一个公开版本；更早的版本号（初始发布 / 预发布线）在 npm 上已标记为弃用，不再作为可用版本出现。

本文件中的接口都自 `0.3.0` 起提供，表格的「版本」列即引入版本；`0.3.0` 这一版内发生的行为变更，在对应条目末尾标注「0.3.0 变更」。

`0.3.3` 起：三个工具函数 `useColorMode` / `usePreferredDark` / `useEventListener` 改为包内实现（不再从 `@vueuse/core` 引入），并作为公共导出新增；同时新增 `ComposablesPlugin`。新接口的「版本」列均为 `0.3.3`。

`0.4.0` 起：主入口与两个新子路径入口在 **import 时不再产生任何副作用**——不再解析 UA、不再注册
`window` / `matchMedia` 监听，打包器可以按导出摇树（`package.json` 的 `sideEffects` 为
`false`）；这些初始化推迟到首次调用 `useEnvironment()` / `setupEnvironment()` /
`useUserAgent()`。同时新增 `./environment`、`./use-user-agent` 两个子路径入口；主入口的导出集合、
`./user-agent` 与 `./orientation` 的语义均不变。`canUseDOM` 仍在模块加载时确定（SSR 判定不变），
变化的只是「不再在 import 时解析 UA / 读布局 / 装监听」。

`0.6.1` 起：`parseUserAgent` / `resolveOrientation` / `useColorMode` / `setupEnvironment`
以及 `ComposablesPlugin.install` 的签名放宽到与运行时兜底一致（允许 `null` / 省略尺寸）；
`detectTouchSupport` 对字符串 `maxTouchPoints` 使用与能力探查相同的归一化；
`useEventListener` 对非法 event / listener / 抛错 getter 的 target 返回 noop；
`readUserAgentSnapshot` 对抛错的 `userAgent` getter 按空 UA 处理。

`0.9.0` 起：新增子路径入口 `@vueboot/composables/use-http`，提供响应式风格 `useHttp`、Promise 风格 `useHttpPromise` 与模块级默认实例初始化 `setupHttp`。`axios` 声明为可选 peer 依赖（`peerDependenciesMeta.axios.optional`），源码只做 `import type`，运行时零依赖；`useHttp` / `useHttpPromise` 不从主入口导出。

`1.1.2` 起：Promise 风格入口由 `useSyncHttp` 更名为 `useHttpPromise`。重命名原因是原名中的 `Sync` 容易被理解为「同步（阻塞式）请求」，而该入口实际返回 Promise、属于异步调用风格，易造成选型与阅读误解；`useHttpPromise` 直接表明其返回 Promise 的调用形态，与响应式风格的 `useHttp` 形成「响应式句柄 vs Promise 调用」的明确对照。类型 `UseSyncHttp` / `UseSyncHttpOptions` 同样存在上述歧义，一并规范为 `UseHttpPromise` / `UseHttpPromiseOptions`。为遵守 `1.x` 不删除 / 不改名公共导出的约定，旧名 `useSyncHttp`、`UseSyncHttp`、`UseSyncHttpOptions` 暂保留为兼容别名并标注 `@deprecated`，行为与 `useHttpPromise` 完全一致，计划在 `2.0.0` 移除；新代码请使用 `useHttpPromise`。

当前版本为 `1.1.2`（`@vueboot/composables` 功能补丁版本：Promise 风格入口更名为 `useHttpPromise` 并保留 `useSyncHttp` 弃用别名；`useUserAgent` 自动刷新补全与微信桥接异步复核）；上一已发布版本为 `1.1.1`（随 `fixed` 组同步版本，无功能变更），`1.1.0` 与 `1.0.0` 均已发布。`1.0.0` 为文档与测试整理、非破坏性入参兜底与异常安全加固，并将运行时错误与开发期告警文案统一为英文；不改变公开 API 签名与默认行为。非破坏性入参兜底与异常安全加固统一标注为「**`1.0.0`**」：

- 入口白名单字段逐字段安全读取：`parseUserAgent` 的输入、`resolveOrientation` 的输入以及 `useColorMode` / `setupEnvironment` / `useHttp` / `useHttpPromise` 的 `options` 在单个字段 getter 抛错时只丢弃该字段，其余字段继续生效（此前整个输入 / 选项对象按空配置处理）；
- 形状守卫内安全调用 `Array.isArray`：`setupHttp` / `options.instance` 的实例判定（`isAxiosInstanceLike`）、`useColorMode` 的 `storage` 判定（`isStorageLike`）、`ComposablesPlugin` 的 `options` 判定，以及 `parseUserAgent` / `resolveOrientation` 的输入判定把 `Array.isArray` 放入 `try/catch`（`useHttp` 的 `options` / `config` 形状判定维持在 `try/catch` 内）；数组冒充对象按空快照 / 全部读数不可用处理，revoked Proxy 不再透出原生 `TypeError`（按非法实例 / 不可用 / 空配置 / 缺省 / 空输入处理）；
- `ComposablesPlugin.install` 只安全读取一次 `app.config.globalProperties` 并写入 `$env`，避免重复读取抛错 getter；
- `useEnvironment` 视口数值归一为有限正数（抛错 / 非有限数字 / 非正数 / 非数字按 `0` 并继续回退 `clientWidth` / `clientHeight`），`screen.orientation.angle` 非有限数按 `0` 处理；`document.documentElement`、`window.visualViewport`、`window.requestAnimationFrame` 读取抛错时按不可用降级（跳过属性写入 / 不挂监听 / 首次合帧时探测并回退 `setTimeout`），不再中断初始化；
- `useMediaQuery` / `usePreferredDark` 对 `window.matchMedia` 属性读取、`mql.matches`、`mql.addEventListener`、`mql.addListener` 的属性读取抛错统一用安全读取降级为 `undefined`（`false` / 不走对应分支），不再向外同步上抛。

## 入口清单

| 入口                                  | 导出                                                                                                    | 说明                                             | 版本  |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ----- |
| `@vueboot/composables`                | `useEnvironment` / `setupEnvironment`                                                                   | 主题、横竖屏、视口状态                           | 0.3.0 |
| `@vueboot/composables`                | `useUserAgent`                                                                                          | UA 响应式状态与方法                              | 0.3.0 |
| `@vueboot/composables`                | `useColorMode`                                                                                          | 可写主题模式 ref（持久化 + 同步 `<html>` class） | 0.3.3 |
| `@vueboot/composables`                | `usePreferredDark`                                                                                      | 系统是否偏好暗色（只读）                         | 0.3.3 |
| `@vueboot/composables`                | `useEventListener`                                                                                      | 可停止的静态 target 事件监听                     | 0.3.3 |
| `@vueboot/composables`                | `ComposablesPlugin`                                                                                     | `app.use()` 安装，提供 `$env` 与三个工具方法     | 0.3.3 |
| `@vueboot/composables`                | `compareVersion` / `isVersionKnown` / `isVersionAtLeast`                                                | 版本工具（纯函数）                               | 0.3.0 |
| `@vueboot/composables`                | `detectDeviceCapabilities`                                                                              | UA 之外的 JS 能力探查                            | 0.3.0 |
| `@vueboot/composables/user-agent`     | `parseUserAgent` / `readUserAgentSnapshot` / `detectTouchSupport` / `readAndroidVersionFromClientHints` / `detectDeviceCapabilities` / `compareVersion` / `isVersionKnown` / `isVersionAtLeast` | 纯解析、能力探查与版本工具                     | 0.3.0 |
| `@vueboot/composables/orientation`    | `resolveOrientation`                                                                                    | 纯方向判定                                       | 0.3.0 |
| `@vueboot/composables/environment`    | `useEnvironment` / `setupEnvironment`                                                                   | 主题、横竖屏、视口状态的窄入口                   | 0.4.0 |
| `@vueboot/composables/use-user-agent` | `useUserAgent`                                                                                          | UA 响应式状态的窄入口                            | 0.4.0 |
| `@vueboot/composables/use-http`       | `setupHttp` / `useHttp` / `useHttpPromise`（`useSyncHttp` 为兼容别名）                                    | Axios 请求封装（响应式句柄 / Promise 风格）      | 0.9.0（`useHttpPromise` 自 `1.1.2`） |

类型随之导出：

- 主入口：`ThemeMode` / `EnvironmentOptions` / `EnvironmentState` / `Orientation` / `OrientationSource` /
  `UserAgentState` / `UserAgentSnapshot` / `OSName` / `BrowserName` / `KernelName` /
  `InAppWebViewName` / `DeviceCapabilities`（自 `0.3.0` 起），以及 `ColorMode` / `UseColorModeOptions`
  （自 `0.3.3` 起）。
- `user-agent` 子路径：导出上述 UA 值函数与类型 `VersionInput` / `UserAgentClientHints` / `UserAgentInput` /
  `DeviceCapabilities` / `UserAgentSnapshot` / `OSName` / `BrowserName` / `KernelName` / `InAppWebViewName`
  （自 `0.3.0` 起）。
- `orientation` 子路径：导出 `resolveOrientation` 与类型 `Orientation` / `OrientationSource` /
  `OrientationInput` / `OrientationResult`（自 `0.3.0` 起）。

两个窄入口同样带类型：`environment` 子路径导出 `EnvironmentOptions` / `EnvironmentState` /
`ThemeMode`，`use-user-agent` 子路径导出 `UserAgentState`（均自 `0.4.0` 起）。

`use-http` 子路径导出 `setupHttp` / `useHttp` / `useHttpPromise` 以及类型 `UseHttpOptions` /
`UseHttpPromiseOptions` / `UseHttpRequestConfig` / `UseHttpReactiveConfig` / `UseHttp` /
`UseHttpPromise` / `HttpRequestHandle` / `HttpRequestStatus`（均自 `0.9.0` 起）；`1.1.2` 起
`useHttpPromise` / `UseHttpPromise` / `UseHttpPromiseOptions` 为规范名称，旧名 `useSyncHttp` /
`UseSyncHttp` / `UseSyncHttpOptions` 保留为 `@deprecated` 兼容别名，计划在 `2.0.0` 移除。

`ThemeMode` 保留为 `ColorMode` 的等价别名（`useEnvironment` 继续导出 `ThemeMode`）。

> `parseUserAgent` 与 `resolveOrientation` **不在主入口桶导出**，必须从子路径导入：
>
> ```ts
> import { parseUserAgent } from "@vueboot/composables/user-agent";
> import { resolveOrientation } from "@vueboot/composables/orientation";
> ```

## 响应式与更新时机

两个 composable 都返回模块级单例 `readonly(reactive(...))`，字段是内部 `computed`，
属性访问时已解包。因此**解构会丢响应性**，`watch` 必须传 getter（`watch(() => ua.isWeChat, cb)`）。
状态只在下列时机刷新，其余时间保持上一次的读数：

| 触发源                      | 更新的状态                                                  | 更新方式                                                                    |
| --------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------- |
| `window.resize`             | `width` / `height` / 方向相关字段与 `<html>` 属性            | rAF 合帧后重读视口，每帧最多读一次布局                                      |
| `visualViewport.resize`     | 同上                                                        | 同样合帧；`visualViewport` 不存在时不挂监听                                 |
| `window.orientationchange`  | 同上                                                        | 立即重读一次，再延迟 120ms 补读（iOS 的尺寸更新可能晚于事件）               |
| `window.pageshow`           | 同上 + `UserAgentState`                                     | 重读视口 / 方向，并重新解析 UA（BFCache 恢复、页面返回）                    |
| `window.focus`              | `UserAgentState`（仅原始 UA 变化时）                        | 重读 `navigator.userAgent` 与当前快照比较，不同才重新解析（`1.1.2`）         |
| `document.visibilitychange` | 同上                                                        | 仅在 `visibilityState === "visible"` 时比较并刷新（`1.1.2`）                |
| 系统亮暗模式切换            | `isDark` / `colorTheme` / `<html>` 属性                      | `matchMedia("(prefers-color-scheme: dark)")` 的 `change` 事件               |
| 其他标签页修改主题          | `colorMode` / `isDark` / `.light` / `.dark` class           | `useColorMode` 的跨标签页 `storage` 同步                                    |
| `env.setThemeMode()`        | 同上                                                        | 唯一主题写入口                                                              |
| `ua.refreshUserAgent()`     | `UserAgentState` 全部字段                                   | 同步替换快照，返回的 Promise 在 UA-CH 补写后 resolve                        |
| UA-CH 异步补写              | 仅 `osVersion`                                              | 首次解析后补写被冻结的 Android 版本；快照已被新一次刷新替换时放弃本次写入   |
| 微信桥接复核                | 仅 `isWeChat`（`true` → `false`）                           | UA 含 `MicroMessenger` 且无桥接时监听 `document` 的 `WeixinJSBridgeReady`，3 秒超时未就绪则置 `false`（`1.1.2`） |

补充说明：

- 上述时序自 `0.3.0` 起；`0.4.0` 起监听改为首次调用时懒注册，触发时机与绑定位置不变。
- 监听注册在包内部的 detached `effectScope` 上，调用方组件卸载不会移除，也不需要手动清理。
- **UA 不做持续观测**：页面存活期内 UA 基本不变，除 `pageshow`、`window.focus`、
  `document.visibilitychange`（自 `1.1.2` 起，仅回到可见且原始 UA 与快照不同才刷新）与
  `refreshUserAgent()` 外不会重算。切换桌面 / 移动模式、或首屏 UA 读数不可信时，仍可手动
  `await ua.refreshUserAgent()`。
- `parseUserAgent` 的 `screenShortSide` 只在解析时采样一次，后续窗口缩放**不会**重算
  UA 形态字段（`isMobile` / `isTablet` / `isDesktop`）；设备屏幕短边通常不随窗口变化，
  若首屏在特殊容器里读到 `0`，同样需要手动刷新。
- `refreshViewport()` 每次都赋新对象，watcher 按引用触发，因此每次 `resize` 合帧都会重写
  一次 `<html>` 属性（值未变时写入内容相同）。
- 无 DOM（SSR / Node）时不注册任何监听，状态保持不变，见「SSR 降级」。

## setupEnvironment / useEnvironment

```ts
function setupEnvironment(options?: EnvironmentOptions | null): void;
function useEnvironment(): EnvironmentState;
```

以上两个入口自 `0.3.0` 起提供。

`setupEnvironment(options)` 与 `useEnvironment()` 都会触发首次初始化（懒创建
`useColorMode`、watcher 与 DOM 同步）。**配置只在首次初始化之前生效**：初始化之后
再调用带 `options` 的 `setupEnvironment()` 会被忽略（仅在 dev 构建下
`console.warn`，生产构建静默、不抛错），已生效的 `storageKey` / `lightClass` /
`darkClass` 保持不变。（0.3.0 变更）

当前边界：初始化之后只要传入的 `options` 为 truthy（含非对象 / 数组等非法值）就会在 dev 下告警；
`null` / `undefined` / `""` / `0` / `false` 不告警。

入参兜底：`options` 为 `null` / 非对象 / 数组 / revoked Proxy 时按缺省配置处理；入口按白名单逐字段
安全读取，单个字段 getter 抛错只丢弃该字段（`1.0.0`）。

### EnvironmentOptions

| 字段         | 类型             | 默认值                 | 说明                                                                             | 版本  |
| ------------ | ---------------- | ---------------------- | -------------------------------------------------------------------------------- | ----- |
| `storageKey` | `string`         | `"vueboot-color-mode"` | 主题持久化 key；同 origin 多应用应各用不同 key，兼容旧版本可传 `"h5.color-mode"`；非字符串 / 空串回落默认值（0.6.1） | 0.3.0 |
| `lightClass` | `string \| null` | 不写                   | 额外写的第三方 UI 亮色 class（如 `van-theme-light`）；仅支持单个 class 名        | 0.3.0 |
| `darkClass`  | `string \| null` | 不写                   | 额外写的第三方 UI 暗色 class（如 `van-theme-dark`）；仅支持单个 class 名，不应与 `lightClass` 相同 | 0.3.0 |

`lightClass` / `darkClass` **只接受单个 class 名**（一个 token）：

- 不要带前导 `.`：传 `"van-theme-dark"`，不要传 `".van-theme-dark"`；后者会按原样成为
  类名 `.van-theme-dark`，CSS 选择器 `.van-theme-dark` 匹配不到。
- 不能包含空格、逗号、制表符、换行等空白 / 分隔字符：`classList` 不会拆分或规范化，
  带空白字符时直接抛 `InvalidCharacterError`，逗号则会成为类名的一部分。
- 合法的字符串 class 名在首次初始化时原样使用，本包不做 trim、拆分或格式修正；
  带空白 / 前导 `.` 等格式问题不会被自动纠正。自 `0.6.1` 起，非字符串或空字符串值
  会被忽略（视为未配置），不再传给 `classList.toggle()`。

`.light` / `.dark` 始终由 `useColorMode` 维护，不受上面两个 class 配置影响。

### ThemeMode

`"auto" | "light" | "dark"`，默认 `"auto"`（跟随系统偏好）。写入口只有
`env.setThemeMode(mode)`。
自 `0.3.0` 起提供。

### EnvironmentState 字段

| 字段                   | 类型                        | 含义                                                                         | 版本  |
| ---------------------- | --------------------------- | ---------------------------------------------------------------------------- | ----- |
| `colorMode`            | `ThemeMode`                 | 当前主题模式（`auto` 跟随系统）                                              | 0.3.0 |
| `isDark`               | `boolean`                   | 解析后的暗色状态                                                             | 0.3.0 |
| `colorTheme`           | `"light" \| "dark"`         | 解析后的主题名，等于 `isDark ? "dark" : "light"`                             | 0.3.0 |
| `isPortrait`           | `boolean`                   | 是否竖屏（`resolvedOrientation === "portrait"`）                             | 0.3.0 |
| `resolvedOrientation`  | `Orientation`               | 最终方向：`"portrait" \| "landscape"`                                        | 0.3.0 |
| `orientationSource`    | `OrientationSource`         | 方向判定来源：`"screen" \| "window.orientation" \| "viewport" \| "fallback"` | 0.3.0 |
| `orientation`          | `string \| undefined`       | `screen.orientation.type` 原值，不可用时 `undefined`                         | 0.3.0 |
| `angle`                | `number`                    | `screen.orientation.angle`，不可用时 `0`                                     | 0.3.0 |
| `orientationSupported` | `boolean`                   | `screen.orientation.type` 是否可读                                           | 0.3.0 |
| `width`                | `number`                    | 视口宽（CSS 像素）；不可读时 `0`                                             | 0.3.0 |
| `height`               | `number`                    | 视口高（CSS 像素）；不可读时 `0`                                             | 0.3.0 |
| `setThemeMode`         | `(mode: ThemeMode) => void` | 唯一主题写入口；非 `"auto"` / `"light"` / `"dark"` 的输入被忽略，保持当前主题（自 `0.5.0` 起） | 0.3.0 |

视口尺寸只在 `window.innerWidth` / `documentElement.clientWidth` 之间回退，最后为
`0`；**不会**用 `screen` 的物理尺寸代替视口。`0` 是合法状态。读取数值经有限数归一：
抛错 / 非有限数字（`NaN` / `Infinity`）/ 字符串按不可用处理并继续回退；`document.documentElement`
读取抛错时 `clientWidth` / `clientHeight` 回退不可用（若 `innerWidth` / `innerHeight` 也不可用则视口为
`0`）且跳过 `<html>` 属性写入（`1.0.0`）。

首次初始化会补读一次视口（`rt.refreshViewport()`），并创建 detached `effectScope(true)` 中的
`useColorMode` / watcher / 状态。初始化失败时回滚 `environmentScope`、`colorMode`、`isDark`、`state`、
`stopEnvironmentWatch` 与 class 配置，不置位 `initialized`，原样 rethrow 原始异常；已创建的 runtime
保留。失败回滚仅删除「初始化前不存在（快照为 `null`）且失败后存在」的主题 storage 键，已有值或读取状态
未知（Safari 隐私模式 / SSR）时一律不删（0.3.0）。

## ComposablesPlugin

```ts
interface ComposablesPlugin {
  install(app: App, options?: EnvironmentOptions | null): void;
  useColorMode: typeof useColorMode;
  usePreferredDark: typeof usePreferredDark;
  useEventListener: typeof useEventListener;
}
```

自 `0.3.3` 起提供。

`app.use(ComposablesPlugin, options)` 等价于在应用入口最先调用
`setupEnvironment(options)`，随后把 `useEnvironment()` 的返回值挂到
`app.config.globalProperties.$env`：

- `options` 与 `EnvironmentOptions` 相同；不传 / `null` / 非对象 / 数组 / revoked Proxy 时交给 `useEnvironment()` 的懒初始化（未初始化时按默认配置，不触发 `setupEnvironment` 调用；数组与 revoked Proxy 的守卫异常在 `1.0.0` 捕获）；`options` 为合法对象时，单个字段 getter 抛错只丢弃该字段（`1.0.0`）。
- `app` 不是对象、缺少 `config.globalProperties`（含抛错 getter 的 Proxy / revoked Proxy）时跳过安装并输出 dev 告警，不抛原生 `TypeError`（形状校验自 `0.6.1` 起）；`app.config.globalProperties` 只安全读取一次并写入 `$env`，后续不再触碰原 `app` 对象（`1.0.0`）。
- **安装即初始化**：`options` 只能在 `app.use()` 时给；初始化之后再调用带 `options` 的
  `setupEnvironment()` 不会生效；**dev 构建**下会 `console.warn` 提示，生产构建静默。
- 非法 `app` 只在 dev 构建（`import.meta.env?.DEV === true`）下输出一条 `console.warn`（每次非法安装都会输出，不是一次性告警），生产构建静默且不抛错。
- `$env` 的类型经 `ComponentCustomProperties` 增强声明，模板与选项式 API 中既可写
  `$env`，也可写 `this.$env`。
- 插件对象上同时挂有三个工具函数（`ComposablesPlugin.useColorMode` 等），与主入口具名导出
  是同一实现，按需取用即可。

## setupHttp / useHttp / useHttpPromise

```ts
function setupHttp(instance: AxiosInstance | null): void;
function useHttp(options?: UseHttpOptions | null): UseHttp;
function useHttpPromise(options?: UseHttpPromiseOptions | null): UseHttpPromise;
/** @deprecated 自 1.1.2 起请改用 useHttpPromise；仅为 1.x 兼容别名，将在 2.0.0 移除 */
function useSyncHttp(options?: UseHttpPromiseOptions | null): UseHttpPromise;
```

以上入口自 `0.9.0` 起提供，只能从 `@vueboot/composables/use-http` 导入。
`useHttpPromise` 自 `1.1.2` 起为 Promise 风格入口的规范名称；`useSyncHttp` 是其 `@deprecated`
兼容别名（行为与实现完全一致，等价于转发调用 `useHttpPromise`），仅用于保证 `1.x` 既有导入不破坏，
计划在 `2.0.0` 移除。

- `useHttp` 是**响应式风格**：调用 `get` / `post` 等方法立即（或延迟）返回响应式句柄
  `HttpRequestHandle<T>`，句柄自带 `status` / `loading` / `data` / `response` / `error` /
  `canceled` / `promise` 与 `execute()` / `cancel()`。
- `useHttpPromise` 是 **Promise 风格**：方法与 axios 对应方法同名、参数顺序一致（`config`
  额外接受 `null`），调用即返回 `Promise<R>`。`useSyncHttp` 作为 `@deprecated` 兼容别名提供
  完全相同的签名与行为（`1.1.2` 新增规范名，`2.0.0` 计划移除旧名）。
- 两者共用 `setupHttp` 注入的模块级默认实例与同一套内部请求执行逻辑；每次调用
  `useHttp()` / `useHttpPromise()` 创建独立运行时（各自的 `pendingCount`、`loading`、
  `cancelKey` 映射与在途 controller 集合），互不串扰。
- 两种入口的实例级只暴露 `loading`、`pendingCount`、`cancel(cancelKey)` 与
  `cancelAll(reason?)`，不提供实例级 `data` / `error` / `clearError`；请求成功、失败或取消
  都不会写任何实例级 `data` / `error`，只影响 `pendingCount` 与句柄状态 / Promise。
  响应式请求的数据、响应、错误与取消状态只由各自的 `HttpRequestHandle` 持有；
  `useHttpPromise` 仅通过返回的 Promise 交付结果或错误。
- 默认实例在 `useHttp()` / `useHttpPromise()` 调用时快照，之后 `setupHttp` 变化不影响已创建实例。

### setupHttp

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `instance` | `AxiosInstance \| null` | 默认 axios 实例；`null` 清空默认实例 |

- 允许重复调用覆盖，后者生效；
- 实例形状校验：`request` / `get` / `delete` / `head` / `options` / `post` / `put` / `patch` /
  `postForm` / `putForm` / `patchForm` / `getUri` 必须为函数；读取属性使用 `try/catch`，
  Proxy / 抛错 getter / revoked Proxy 按非法处理；`Array.isArray` 也在 `try/catch` 内（`1.0.0`）；
  实例可以是普通对象或可调用函数对象（`axios.create()` 返回带方法的函数）；不修改传入实例；
- 非法入参（`undefined`、`null` 以外的非对象、数组、缺少方法、revoked Proxy）抛 `TypeError`，且不污染原默认实例；`null` 清空默认实例。
- **默认实例是模块级全局可变单例**（`1.1.0` 警示）：同源代码可调用 `setupHttp` 替换它，之后新建且未显式传 `instance` 的 runtime 会被劫持；应用入口在可信阶段设置，避免被中间库改写。
- **SSR 禁止用 `setupHttp` 注入请求级实例**（`1.1.0` 加固）：每请求改用 `useHttp({ instance })` / `useHttpPromise({ instance })`；无 `window` 的服务端调用非 `null` `setupHttp` 时，dev 构建一次性 `console.warn` 提示（生产静默，不改变行为）。

### UseHttpOptions / UseHttpPromiseOptions

`UseHttpPromiseOptions` 自 `1.1.2` 起为规范名称（`1.1.2` 前名称为 `UseSyncHttpOptions`，现保留为
`@deprecated` 等价别名，计划在 `2.0.0` 移除）。

| 选项 | 类型 | 默认值 | 说明 | 版本 |
| --- | --- | --- | --- | --- |
| `instance` | `AxiosInstance \| null` | 无 | 本次使用的 axios 实例；省略或 `null` 时使用 `setupHttp` 的默认实例 | 0.9.0 |
| `autoCancel` | `boolean` | `true` | 活跃 scope 销毁时自动取消在途请求；仅严格 `boolean` 生效 | 0.9.0 |
| `immediate` | `boolean` | `true` | 仅 `useHttp`：调用请求方法时是否立即发起请求；仅严格 `boolean` 生效。`UseHttpPromiseOptions = Omit<UseHttpOptions, "immediate">` | 0.9.0 |

入参兜底（`options` 与 `instance`）：

- `options` 省略 / `undefined` / `null` / 非对象 / 数组 / revoked Proxy / 形状读取抛错 → 按默认配置处理，
  后续不再触碰原对象；
- 入口按白名单逐字段读取 `instance` / `autoCancel` / `immediate`，单个字段 getter 抛错只丢弃该字段，
  其余选项继续生效（`1.0.0`）；
- 显式传入非法 `options.instance` → 抛 `TypeError`（即使存在默认实例也不静默回退）；
- 未传 `instance` 且没有默认实例 → 抛 `TypeError`（提示先 `setupHttp` 或传 `instance`）；
- `autoCancel`（以及 `useHttp` 的 `immediate`）非严格 `boolean` 回退默认。

### UseHttpRequestConfig / UseHttpReactiveConfig

```ts
type UseHttpRequestConfig<D = any> = AxiosRequestConfig<D> & {
  cancelKey?: string;
};

interface UseHttpReactiveConfig<T = any, D = any>
  extends UseHttpRequestConfig<D> {
  immediate?: boolean; // 单次覆盖 UseHttpOptions.immediate，默认沿用选项
  initialData?: T; // 请求成功前句柄 data 的初始值
}
```

- `cancelKey` 仅非空字符串生效；同一次 `useHttp` / `useHttpPromise` 运行时内同 key 新请求会先
  取消旧的在途请求；非法值（非字符串 / 空串）按未提供处理；
- `immediate` / `initialData` 仅 `useHttp` 生效（`useHttpPromise` 仍将其视为自定义字段并在
  转发前剥离）；`immediate` 优先级：`config.immediate` > `options.immediate` > `true`；
  非严格 `boolean` 按未设置处理；
- `cancelKey` / `immediate` / `initialData` / `signal` 四个自定义字段在转发给 axios 前被剥离
  （`signal` 由内部注入 / 合并），不修改调用方对象；`config` 每次执行（含每次 `execute()`）
  浅拷贝，同一配置对象多次请求不会串用 signal；
- 所有请求方法（含 `request`）的 `config` 均可省略，也可显式传 `undefined` / `null`；
  省略、`undefined`、`null`、非对象、数组、函数、不可遍历 Proxy 或 revoked Proxy 按空配置处理；
  可遍历对象只复制自有可枚举字符串键并逐字段读取，单个字段 getter 抛错只丢弃该字段，其余字段
  继续保留；配置拷贝使用无原型对象，自有 `__proto__` 键不会污染原型，原型链属性不会被复制；
- `config.signal` 与内部 controller 合并链接（用户 signal 已取消时立即取消并透传 `reason`；
  请求 settle 后解绑监听）；非 AbortSignal 形状（需具备函数类型 `addEventListener` 与
  `removeEventListener`）或读取抛错的 `signal` 被忽略（`AbortController` 不可用时也不会透传非法 signal）；
  `signal.aborted` getter 抛错时按未提供处理（不链接监听，内部 signal 照常注入）。

### useHttpPromise 返回值 `UseHttpPromise`

返回值类型 `UseHttpPromise` 自 `1.1.2` 起为规范名称（`1.1.2` 前名称为 `UseSyncHttp`，现保留为
`@deprecated` 等价别名 `type UseSyncHttp = UseHttpPromise`，计划在 `2.0.0` 移除）。
`useSyncHttp()` 返回同一结构。

方法与 `AxiosInstance` 对应方法同名，参数顺序与泛型参数一致；`config` 均可省略且可为
`null`（省略 / `undefined` / `null` 按空配置处理），返回由 `R` 决定的 Promise，默认
`R = AxiosResponse<T>`：

| 方法 | 签名 |
| --- | --- |
| `request` | `<T = any, R = AxiosResponse<T>, D = any>(config?: UseHttpRequestConfig<D> \| null) => Promise<R>` |
| `get` / `delete` / `head` / `options` | `<T = any, R = AxiosResponse<T>, D = any>(url: string, config?: UseHttpRequestConfig<D> \| null) => Promise<R>` |
| `post` / `put` / `patch` / `postForm` / `putForm` / `patchForm` | `<T = any, R = AxiosResponse<T>, D = any>(url: string, data?: D, config?: UseHttpRequestConfig<D> \| null) => Promise<R>` |
| `getUri` | `AxiosInstance["getUri"]`（同步透传，不纳入 `pendingCount` / 取消；方法不可用 / 调用抛错时同步抛出，不转为 rejected Promise） |

| 状态 / 方法 | 类型 | 说明 |
| --- | --- | --- |
| `loading` | `boolean` | 只读自动解包；等价于 `pendingCount > 0` |
| `pendingCount` | `number` | 只读自动解包；本运行时内全部在途请求数 |
| `cancel(cancelKey)` | `(cancelKey: string) => void` | 取消指定 key 的在途请求；无效 / 不存在时无操作 |
| `cancelAll(reason?)` | `(reason?: unknown) => void` | 取消本运行时全部在途请求；幂等，`reason` 透传 `AbortController.abort` |

- 实例级只有 `loading` / `pendingCount` 与 `cancel(cancelKey)` / `cancelAll(reason?)`；
  `useHttpPromise` 不提供句柄，也没有实例级 `data` / `error` / `clearError`，响应或错误只通过
  返回的 Promise 交付；
- 返回对象为 `shallowReadonly(reactive(...))`（与 `useHttp` 相同）：方法可安全解构，
  状态字段访问即解包，**不要解构状态字段**（会丢响应性），`watch` 必须传 getter；
- 方法返回的 Promise 保留 axios 的 resolve 值 / reject 原因，不包装或改写
  `AxiosResponse` / `AxiosError` / 取消错误；
- 实例方法同步抛错（或实例缺少方法）转为 rejected Promise，不向调用方同步抛出；
  `pendingCount` 在该请求 settle 时回减；
- 实例级状态更新（两种风格共用）：每次请求开始时 `pendingCount + 1`；成功、非取消失败、
  取消或实例方法同步抛错在该请求 settle 时 `pendingCount - 1`，每个请求只减一次，`loading`
  始终等价于 `pendingCount > 0`。成功、失败与取消均不写任何实例级 `data` / `error`，
  只影响 `pendingCount` 与句柄状态 / Promise；`useHttpPromise` 没有句柄，仅通过 Promise
  交付结果或错误。

### useHttp 返回值 `UseHttp`

方法与上方 `UseHttpPromise` 同名（`request` / `get` / `delete` / `head` / `options` / `post` /
`put` / `patch` / `postForm` / `putForm` / `patchForm`），参数配置为
`UseHttpReactiveConfig<T, D>`，返回 `HttpRequestHandle<T>`；没有 `getUri`。所有请求方法的
`config` 均可省略且可为 `null`（省略 / `undefined` / `null` 按空配置处理）：

| 方法 | 签名 |
| --- | --- |
| `request` | `<T = any, D = any>(config?: UseHttpReactiveConfig<T, D> \| null) => HttpRequestHandle<T>` |
| `get` / `delete` / `head` / `options` | `<T = any, D = any>(url: string, config?: UseHttpReactiveConfig<T, D> \| null) => HttpRequestHandle<T>` |
| `post` / `put` / `patch` / `postForm` / `putForm` / `patchForm` | `<T = any, D = any>(url: string, data?: D, config?: UseHttpReactiveConfig<T, D> \| null) => HttpRequestHandle<T>` |

| 状态 / 方法 | 类型 | 说明 |
| --- | --- | --- |
| `loading` | `boolean` | 只读自动解包；等价于 `pendingCount > 0` |
| `pendingCount` | `number` | 只读自动解包；本运行时内全部在途请求数 |
| `cancel(cancelKey)` | `(cancelKey: string) => void` | 取消指定 key 的在途请求；无效 / 不存在时无操作 |
| `cancelAll(reason?)` | `(reason?: unknown) => void` | 取消本运行时全部在途请求；幂等，`reason` 透传 `AbortController.abort` |

- 实例级只有上表的 `loading` / `pendingCount` 与两个取消方法，没有 `data` / `error` /
  `clearError`；请求成功、失败或取消不写任何实例级 `data` / `error`，只影响
  `pendingCount` 与句柄状态 / Promise（`pendingCount` / `loading` 的更新规则见上方共用说明）；
- 响应数据、完整响应、错误与取消状态只从请求返回的 `HttpRequestHandle` 读取；
- 渲染函数中可读：`http.loading` / `http.pendingCount`；请求数据与错误从句柄读取，例如
  `const handle = http.get("/users")` 后使用 `handle.data` / `handle.error`。方法可解构：
  `const { get, post, cancelAll } = useHttp()`。

### HttpRequestHandle

```ts
type HttpRequestStatus = "idle" | "pending" | "success" | "error" | "canceled";

interface HttpRequestHandle<T = any> {
  readonly status: HttpRequestStatus;
  readonly loading: boolean;
  readonly data: T | undefined;
  readonly response: AxiosResponse<T> | null;
  readonly error: unknown | null;
  readonly canceled: boolean;
  readonly promise: Promise<AxiosResponse<T>> | null;
  execute(): Promise<AxiosResponse<T>>;
  cancel(reason?: unknown): void;
}
```

- 句柄为 `shallowReadonly(reactive(...))`，属性自动解包：模板与脚本都写 `handle.loading`，
  **不要写 `.value`**，**不要解构状态字段**；需要 ref 时用 `toRef(handle, "status")`；
  `watch` 传 getter：`watch(() => handle.loading, cb)`；
- `promise` 为原始 Promise，不经过响应式包装；成功时 `data = response.data`，响应非对象或
  读取 `response.data` 抛错按 `undefined` 处理；
- `immediate` 为 `false` 时调用方法返回 `idle` 句柄：不发请求、不创建 controller、
  不占 `pendingCount`、`promise` 为 `null`、`data` 为 `initialData`（未传则 undefined）；
- `execute()`：发起或再次发起同一请求（同一 method / url / data / 已解析配置），返回新的
  Promise 并更新 `promise`；本轮旧请求在途且存在可用内部 controller 时先取消它（取消生效时
  旧 Promise 以取消错误 reject），再以 `pending` 开始新请求；开始时清 `error` 与 `canceled`，
  `data` / `response` 保留旧值直到成功替换。只有最新一轮尝试可以更新句柄状态：旧请求后续
  成功、失败或取消都不覆盖新状态，但各请求仍正常扣减 `pendingCount`；
- `cancel(reason?)`：仅取消本次句柄当前在途请求；幂等；未在途 / 处于 idle 时无操作；
  `reason` 透传给内部 `AbortController.abort`（安全回退见下文），请求以取消错误 settle 时
  句柄转入 `canceled`；
- 当前最新一轮尝试以取消错误结束（用户 signal、句柄 `cancel()`、`cancelAll()`、
  `cancel(cancelKey)`、同 `cancelKey` 替换或作用域销毁）时 `canceled` 为 `true`，取消不写
  `error`，句柄 `error` 保持 `null`；若旧尝试因同句柄再次 `execute()` 被取消，新尝试继续
  拥有句柄，其 `canceled` 由新尝试自己的结果决定。

状态迁移：

| 事件 | `status` | `loading` | `data` | `response` | `error` | `canceled` | `promise` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `immediate: false` 创建 | `idle` | false | `initialData` / undefined | null | null | false | null |
| `immediate: true` 创建 | `pending` | true | `initialData` / undefined | null | null | false | 当前 Promise |
| `execute()` 开始 | `pending` | true | 保留旧值 | 保留旧值 | null | false | 新 Promise |
| 成功 | `success` | false | `response.data`（读取失败为 undefined） | 当前响应 | null | false | 当前 Promise |
| 非取消失败 | `error` | false | 保留旧值 | 保留旧值 | 拒绝原因 `err` | false | 当前 Promise |
| 取消 | `canceled` | false | 保留旧值 | 保留旧值 | null | true | 当前 Promise |

### 取消、cancelKey 与作用域

- 每个请求（Promise 风格、响应式句柄及每次 `execute()`）各自尝试创建独立
  `AbortController`；
- 取消来源：用户 `config.signal`、句柄 `cancel()`、`cancelAll()`、`cancel(cancelKey)`、
  同 `cancelKey` 新请求、同句柄再次 `execute()`、作用域销毁（`autoCancel: true` 且存在
  活跃 scope）；
- 实例 `cancel(cancelKey)` 仅接受非空字符串，命中后立即从 `keyed` 与 `controllers` 移除并
  abort，`pendingCount` 在该请求 settle 时回减；`cancelAll(reason?)` 清空全部登记并逐个 abort，
  幂等且 `reason` 透传 `AbortController.abort`；句柄 `cancel(reason?)` 在 `status !== "pending"`
  或没有内部 controller 时无操作，取消状态在请求以取消错误 settle 后才写入句柄；
- 仅当 `getCurrentScope()` 为真时注册 `onScopeDispose(cancelAll)`；无 scope 不注册、不告警；
- `cancelKey` 作用域为单次 `useHttp` / `useHttpPromise` 运行时，不跨运行时；同 key 新请求先
  abort 旧请求；旧请求 settle 时仅当映射仍指向自身才删除，避免误删新请求登记；旧请求被
  取消后不写入手柄 `error`，仍正常扣减 `pendingCount`；同一句柄由 `execute()` 触发的旧
  尝试也不能覆盖新尝试的句柄状态；
- 取消判定不引入 axios 运行时依赖：结构化判断 `error.code === "ERR_CANCELED"`、
  `error.__CANCEL__ === true` 或 `error.name === "CanceledError"`（属性读取 `try/catch`）；
- 内部取消使用安全 abort：`abort(reason)` 抛错时回退为无参 `abort()`，仍失败则忽略；
- `AbortController` 不可用（不存在、构造抛错，或返回对象缺少 `abort` 方法 / `signal` 非对象）
  时降级为不注入内部 signal；若传了合法用户 `signal` 则原样透传给 axios，其余能力
  （`pendingCount` / `loading`、句柄状态、用户 signal 取消）不受影响，`cancelAll` /
  `cancel(cancelKey)` / 句柄 `cancel()` 及同 `cancelKey` 新请求的替换取消变为空操作。

### 错误契约汇总

| 场景 | 结果 |
| --- | --- |
| `setupHttp` 非法实例（含 `undefined`、非对象、数组、缺少方法、Proxy / 抛错 getter / revoked Proxy） | 同步抛 `TypeError`（`Array.isArray` 异常在守卫内捕获：`1.0.0`），默认实例保持不变 |
| `useHttp` / `useHttpPromise` 显式 `options.instance` 非法（非 `null` / `undefined` 且不是合法实例） | 同步抛 `TypeError` |
| `useHttp` / `useHttpPromise` 无可用实例（未传合法 `instance` 且默认实例为空） | 同步抛 `TypeError` |
| `options` 省略 / `undefined` / `null` / 非对象 / 数组 / revoked Proxy / 读取抛错 | 按默认配置处理，不因 `options` 本身抛错；仍受「无可用实例」约束 |
| `options` 单个字段 getter 抛错 | 只丢弃该字段，其余选项继续生效（`1.0.0`） |
| `options.autoCancel` / `useHttp` 的 `options.immediate` 非法 | 仅严格 `boolean` 生效，其余回退默认 `true`，不抛错 |
| 请求 `config` 省略 / `undefined` / `null` / 非对象 / 数组 / 函数 / 不可遍历 / revoked Proxy | 按空配置处理，不抛错 |
| 请求 `config` 单个字段 getter 抛错 | 只丢弃该字段，其余字段继续保留，不抛错 |
| `cancelKey` 非字符串或为空串 / `immediate` 非严格 `boolean` / `signal` 不具备 `addEventListener` 与 `removeEventListener` 或读取抛错 | 按未提供处理，不抛错；`cancelKey` / `immediate` / `initialData` / `signal` 均不转发给 axios |
| `initialData` 任意值 | 原样作为句柄初始 `data`（含 `null` / `0` / `false` / 空串）；getter 抛错按 `undefined` 处理 |
| 请求本身失败（非取消） | 返回的 Promise 以 axios 错误 reject，不吞错；`pendingCount` 回减，`useHttp` 当前尝试句柄 `status = "error"`、`error = err`、`canceled = false`，`useHttpPromise` 仅返回 rejected Promise |
| 请求被取消 | 返回的 Promise 以取消错误 reject；`pendingCount` 回减，`useHttp` 当前尝试句柄 `status = "canceled"`、`canceled = true`、`error` 保持 `null`；不写任何实例级 `data` / `error`，`useHttpPromise` 仅返回 rejected Promise |
| 实例方法同步抛错 / 缺少方法 | 转为 rejected Promise，不向调用方同步抛出；`pendingCount` 回减，`useHttp` 当前尝试句柄转入 `error` 并记录该错误，`useHttpPromise` 仅返回 rejected Promise |

### SSR 与边界

- 不访问 `window` / `document`，Node / SSR 可直接使用；
- `useHttp()` 的响应数据、响应与错误只保存在各自的请求句柄中，不写入运行时；同一运行时内
  并发请求也各自从自己的句柄读取结果与错误，不存在实例级共享槽位；
- 无活跃 scope 时正常工作，仅不自动取消；模块级默认实例在同一进程内共享，不是每请求隔离；
  每次 `useHttp()` / `useHttpPromise()` 仍各自创建独立运行时；SSR 每请求请使用 `options.instance`
  （`1.1.0` 起服务端 `setupHttp` 有 dev 告警）；
- axios 错误对象含 `config` / `headers` / `request` / `response`，`handle.error` 与 Promise rejection
  原样交付；上报 / 序列化前需自行剥离敏感字段（`1.1.0` 警示）；
- 响应式句柄内部对 `promise` 挂了一个空 `catch`：仅消费模板状态、不 `await` 时不会触发
  `unhandledrejection`；调用 `await handle.promise` 或 `execute()` 仍能收到原始 rejection；
- `useHttpPromise` 返回的 Promise 不吞错，调用方需自行 `catch` / `try...catch`。

## useColorMode

```ts
type ColorMode = "auto" | "light" | "dark";
function useColorMode(
  options?: UseColorModeOptions | null,
): WritableComputedRef<ColorMode>;
```

自 `0.3.3` 起提供。

`ThemeMode` 保留为 `ColorMode` 的等价别名，两者取值相同。

### UseColorModeOptions

| 字段                     | 类型        | 默认值                  | 说明                                                                   | 版本  |
| ------------------------ | ----------- | ----------------------- | ---------------------------------------------------------------------- | ----- |
| `storageKey`             | `string`    | `"vueuse-color-scheme"` | 持久化 key；非字符串 / 空串回落默认 key（0.6.1）                       | 0.3.3 |
| `initialValue`           | `ColorMode` | `"auto"`                | storage 中不存在值时使用的主题；非三值回落 `"auto"`                    | 0.3.3 |
| `emitAuto`               | `boolean`   | `false`                 | 读到的值是否保留 `"auto"`；`false` 时读到系统解析后的 `light` / `dark`；仅严格 boolean | 0.3.3 |
| `storage`                | `Storage`   | `window.localStorage`   | 自定义 storage 后端；需具备 `getItem` / `setItem` / `removeItem` 方法（0.6.1），数组按不可用处理（`1.0.0`） | 0.3.3 |
| `listenToStorageChanges` | `boolean`   | `true`                  | 是否监听跨标签页的 `storage` 事件；仅严格 boolean                      | 0.3.3 |
| `disableTransition`      | `boolean`   | `true`                  | 切换主题时是否临时禁用 CSS 过渡；仅严格 boolean                        | 0.3.3 |

表中默认 `storageKey` 是直接调用 `useColorMode()` 的默认值；`useEnvironment()` 内部传入
`"vueboot-color-mode"`。

### 返回值与行为

- **返回值**：`WritableComputedRef<ColorMode>`。读取受 `emitAuto` 影响（`false` 时 `"auto"`
  返回解析后的 `"light"` / `"dark"`）；写入会持久化到 storage 并同步 DOM，`env.setThemeMode()`
  内部走的就是这条链路。
- **持久化格式**：storage 里存原始字符串 `"auto"` / `"light"` / `"dark"`，不做 JSON 序列化；
  读取时按三值校验，非法存量值回落到 `initialValue`（见下）。
- **选项校验**：`initialValue` 若不是 `"auto"` / `"light"` / `"dark"`（JS 调用方绕过类型时可能发生），
  回落到 `"auto"`，不会把非法值写进 storage。`storageKey` 非字符串或为空时回落到默认 key；
  `storage` 不是 Web Storage 形状（缺少 `getItem` / `setItem` / `removeItem` 任一函数，或为数组 /
  revoked Proxy / 抛错 getter）时按不可用处理（形状校验自 `0.6.1` 起；数组判定与守卫内
  `Array.isArray` `1.0.0`），自定义 storage 不可用或未传且无 DOM 时退化为纯内存。
  显式传 `storage: null` 按不可用处理（纯内存），不会回退 `window.localStorage`。
  布尔选项 `emitAuto` / `listenToStorageChanges` / `disableTransition` 只认严格 `boolean`，
  其它值回退默认。`options` 为 `null` / 非对象 / 数组 / revoked Proxy 时按空配置处理（`0.6.1` / revoked Proxy `1.0.0`）；
  入口逐字段安全读取，单个字段 getter 抛错只丢弃该字段，其余选项继续生效（`1.0.0`）。
- **read-time writeDefaults**：读取阶段若 key 不存在，会**同步**把 `initialValue` 写回 storage，
  在函数返回前完成；`useEnvironment` 的初始化回滚依赖这个时机。
- **DOM 副作用**：只维护 `<html>` 上的 `.light` / `.dark`，不改 `data-*` 属性；
  `document.querySelector("html")` 返回 `null` 或节点缺少 `classList` 时跳过 class 写入，不抛错。
- **禁过渡**：`disableTransition` 为 `true` 时，切换前注入临时 `<style>` 把过渡压掉，读取一次
  `getComputedStyle` 后移除；`getComputedStyle` 抛错时临时 `<style>` 仍会被移除（`try/finally`），
  不会残留在 `<head>`。临时样式 `createElement` / `head.appendChild` 抛错时退化为带过渡切换 class；
  `head.removeChild` 抛错时忽略，class 仍切换成功。
- **跨标签页同步**：监听 `window` 的 `storage` 事件，要求 `storageArea` 匹配；`event.key === null`
  （其他标签页 `clear()`）回到 `initialValue`；否则要求 `key === storageKey`。`newValue` 为 `null`
  或非法值时回到 `initialValue`；与当前值相同则跳过。写入 storage 时派发合成 `StorageEvent`，
  构造器不可用或抛错时静默跳过。**收到外部事件后本地不回写 storage**，包括其他标签页 `clear()`
  （`key === null`）的情况——切回 `initialValue` 只是内存状态，storage 保持为空；若外部事件同步后、
  本地回写前又把主题改成不同值，则照常把最新值写回。内部用 `pendingExternalValue` 抑制一次回写；
  storage 写入通过 `watch(store, write, { flush: "pre" })` 在微任务中执行。
- **存量非法值**：storage 中的值不在 `"auto"` / `"light"` / `"dark"` 三值内时回落到
  `initialValue`，**不采用也不改写**该数据；通过返回值 setter 写入非法值时直接忽略
  （不写进 storage）。
- **创建作用域**：在组件 `setup()` 内创建时，组件卸载后持久化与 `<html>` 同步都会停止；
  **dev 构建**（`import.meta.env?.DEV === true`）下同一模块只 `console.warn` 一次（模块级标记
  `warnedComponentScope`，生产构建静默）。
  建议在模块或应用级作用域创建（`useEnvironment` 内部就是在 detached `effectScope` 里创建的）。
- **无作用域重复调用（`1.1.0`）**：无活跃 `effectScope` 时重复调用 `useColorMode()` 会累积 `matchMedia` / `storage` 监听与 watcher；
  dev 构建从第二次起 `console.warn` 一次，请在模块 / 应用级只创建一次。
- **SSR 降级**：无 `window` / `document` 时不挂 `storage` 监听、`apply` 直接返回；未传有效自定义 `storage`
  时退化为纯内存 ref（传入合法自定义 `storage` 时仍会同步读写它），不抛错。
- **异常边界**：`document.querySelector("html")` 及其后的 `.light` / `.dark` `classList` 操作异常**向上抛**
  （`useEnvironment` 的初始化回滚依赖它）；storage 读写（含 `setItem` 配额异常、`getItem` / `setItem` 抛错）、
  合成 `StorageEvent`、禁过渡 `<style>` 注入 / 摘除与 `getComputedStyle` 的异常一律吞掉。
  `useEnvironment` 的第三方 `lightClass` / `darkClass` `classList.toggle` 异常自 `1.1.0` 起捕获并降级跳过（不向上抛）。

## usePreferredDark

```ts
function usePreferredDark(): ComputedRef<boolean>;
```

自 `0.3.3` 起提供。等价于 `useMediaQuery("(prefers-color-scheme: dark)")`，返回只读
`ComputedRef<boolean>`；`useMediaQuery` 是内部实现，不从任何入口导出。`window` / `document` 缺失、
`matchMedia` 不是函数、`window.matchMedia` / `mql.matches` / `mql.addEventListener` / `mql.addListener`
属性读取抛错、`matchMedia()` 调用抛错或 query 非法时恒为 `false`，不抛错。
有 `addEventListener` 时注册 `change` 监听并随 scope 清理；老 Safari 只有 `addListener` /
`removeListener` 时同样按 `getCurrentScope()` 守卫注册与摘除，`addListener` 抛错保持初始值，
`removeListener` 抛错忽略（属性读取异常由安全读取兜底，`1.0.0` 加固）。无活跃 `effectScope` 时重复调用会累积 `matchMedia` 监听，自 `1.1.0` 起从第二次起 dev 构建 `console.warn` 一次。

## useEventListener

```ts
function useEventListener<E extends Event = Event>(
  target: EventTarget | null | undefined,
  event: string,
  listener: (event: E) => void,
  options?: boolean | AddEventListenerOptions,
): () => void;
```

自 `0.3.3` 起提供。

- **静态 target**：只接受已经确定的 `EventTarget`，不支持 ref / `toValue`；调用方负责在
  target 就绪后再调用。
- **返回值**：幂等的 `stop()`，重复调用只移除一次监听。
- **scope 自动清理**：有活跃 `effectScope` 时随 scope 释放自动摘除；没有 scope 时只依赖手动
  `stop()`。
- **降级**：空 target、`event` 不是非空字符串、`listener` 不是函数、target 没有函数
  `addEventListener`、target 属性读取抛错（Proxy / 抛错 getter）或注册抛错时返回 noop，从不抛错
  （显式守卫与降级行为自 `0.6.1` 起）；`removeEventListener` 抛错时忽略，`stop()` 仍不向外抛错。
- **无 scope**：不调用 `onScopeDispose`（避免 Vue 告警），只依赖返回的 `stop()`；`stop()` 幂等，
  作用域自动清理与手动 `stop()` 同时触发也只移除一次监听。

## 与 VueUse 的差异

以下 VueUse 选项 / 能力本包**未实现**（`0.3.3`）：

- `selector`：固定操作 `<html>` 元素，不可改。
- `attribute`：固定写 `class`，不支持改为其它属性。
- `modes`：固定三值 `"auto"` / `"light"` / `"dark"`，不可扩展。
- `storageRef`：自定义后端只能通过 `storage` 传给 storage 实例。
- `onChanged`：不提供切换回调，用 `watch` 监听返回值。
- `writeDefaults: false`：没有该开关，读取阶段发现 key 不存在时会同步写回 `initialValue`。
- `initOnMounted`：读取在调用时同步完成，不等挂载。
- `mergeDefaults`：不合并已存对象，storage 里只有单个字符串。
- `serializer`：不自定义序列化，固定存原始字符串。
- `ssrWidth`：不做 SSR 宽度推断，无 `matchMedia` 时 `usePreferredDark` 恒为 `false`。

## DOM 副作用与时序

初始化后，内部 watcher 把结果写到 `<html>`：

| 目标                      | 值                                                                            |
| ------------------------- | ----------------------------------------------------------------------------- |
| `data-theme`              | `"dark"` / `"light"`                                                          |
| `data-orientation`        | `"portrait"` / `"landscape"`                                                  |
| `data-orientation-source` | `"screen"` / `"window.orientation"` / `"viewport"` / `"fallback"`             |
| `style.color-scheme`      | `"dark"` / `"light"`                                                          |
| class                     | `.light` / `.dark`（由 `useColorMode` 维护）+ 可选 `lightClass` / `darkClass` |

- **监听的事件**：`resize`、`orientationchange`、`pageshow`、`visualViewport.resize`
  （`visualViewport` 不存在或读取抛错时不挂）。这些监听在**首次初始化**（首次
  `useEnvironment()` / `setupEnvironment()`）时注册，挂在包内部的 detached `effectScope`
  上，调用方组件卸载不会移除它们。
- **`resize` 合帧**：用 `requestAnimationFrame` 合帧，每帧最多读取一次布局；无 rAF 或
  `window.requestAnimationFrame` 读取抛错的环境降级为 `setTimeout(…, 16)`（首次真正需要合帧时探测并缓存，
  `1.0.0`）。`visualViewport.resize` 同样合帧。
- **视口读取**：`window.innerWidth` / `innerHeight` 读取抛错 / 非有限数字 / 非正数（含负数）按不可用
  处理并回退 `clientWidth` / `clientHeight`；`document.documentElement` 读取抛错时 `clientWidth` /
  `clientHeight` 回退不可用并跳过 `<html>` 属性写入；`screen.orientation.angle` 非有限数按 `0`
  （`1.0.0`）。
- **`orientationchange` / `pageshow`**：立即读取一次，再延迟 **120ms** 补读一次
  （iOS 的 `orientationchange` 可能早于尺寸更新）。120ms 补读不挂在 `resize` 上。
- **首次初始化补读**：先调用一次刷新视口的逻辑，runtime 创建时读到的旧值（预渲染、隐藏
  容器、首帧 0）会被纠正，`width` / `height` 不需要等下一次 `resize`。（0.3.0 变更）
- **detached `effectScope`**：`useColorMode` 与 watcher 创建在
  `effectScope(true)` 里，生命周期属于模块而不是首次调用方。在组件 `setup()` 里首次调用
  后，组件卸载（路由切换、`v-if`、HMR）不会停止 DOM 同步。
- **初始化失败可重试**：初始化包在 `try/catch` 中；失败时停止并清空 detached scope 与内部状态，**不置位**初始化标记，然后原样抛出该错误。环境恢复后再调用一次 `useEnvironment()` 会重新初始化。（0.3.0 变更）已创建的 runtime（视口 / 方向 / 媒体查询监听）跨失败保留，不会重建。
- **失败回滚清理存储**：初始化前先快照 `storageKey` 的原值，失败时只删除「初始化前不存在、失败后出现」的那条记录（`useColorMode` 的 read-time writeDefaults 在读取阶段会写入 `initialValue`）；初始化前已有值或读不到（Safari 隐私模式 / SSR）时一律不删。自 `1.1.0` 起还要求当前值仍等于本次写入的默认值 `"auto"`，避免误删其他标签页在回滚窗口内写入的主题偏好。（0.3.0 变更 / 1.1.0 加固）
- **HMR**：`hot.dispose` 移除监听、清理定时器与 rAF、停止环境 watcher 与 detached scope；自 `1.1.0` 起每一步独立 `try/catch`，前一步异常不会跳过后续清理。

### 方向判定规则

`resolveOrientation(input)` 的输入是 `{ screenType?, legacyWindowOrientation?, width, height }`，
返回 `{ value, source }`：

1. `width` / `height` 都大于 0 时以 viewport 为准：
   - 与 `screen.orientation` 推断结果一致 → `source: "screen"`；
   - 否则与 `window.orientation`（`90` / `270` 为横屏）一致 → `source: "window.orientation"`；
   - 都冲突 → `source: "viewport"`。
2. viewport 不可用时回退 orientation API（`screen` 优先于 `window.orientation`）。
3. 三者都读不到 → 返回 `"portrait"` + `source: "fallback"`（表示猜测，不是真实读数）。

原因：iOS / 微信 WebView 的 `screen.orientation` 可能长期停在错误值，不能无条件信任。

入参兜底（自 `0.5.0` 起）：`input` 为 `null` / 非对象 / 数组时按全部读数不可用处理；`width` /
`height` 非有限数或非数字时视为 viewport 不可用，继续回退 orientation API 或 `fallback`，不会把
`landscape` 误判成 `portrait`。自 `0.6.1` 起签名放宽为
`resolveOrientation(input?: Partial<OrientationInput> | null)`，调用方可以省略尺寸，
只传 `screenType` / `legacyWindowOrientation`。自 `1.0.0` 起入口逐字段安全读取，Proxy / 单个字段
getter 抛错只丢弃该字段，其余读数继续参与判定；数组冒充对象（含带自有属性的数组）与 revoked Proxy
输入按全部读数不可用处理。

### SSR 降级

`canUseDOM`（`window` + `document` 同时存在）在模块加载时确定。为 false 时不访问 DOM、不注册监听，
所有值退化为 `0` / `false` / 竖屏（`resolvedOrientation: "portrait"`，
`orientationSource: "fallback"`）；主题默认退化为纯内存 ref（显式传入合法自定义 `storage` 时仍会同步读写该后端）。

## useUserAgent

```ts
function useUserAgent(): UserAgentState;
```

自 `0.3.0` 起提供。

首次调用 `useUserAgent()` 时解析一次 UA；`pageshow`（BFCache 恢复 / 页面返回）时重新解析；
自 `1.1.2` 起，`window.focus` 与 `document.visibilitychange`（变为 `visible`）时也会重读
`navigator.userAgent`，与当前快照不同才重新解析（未变化不替换快照、不触发响应式更新）。
`refreshUserAgent()` 同步替换快照后返回 `Promise<void>`，在 UA-CH 补写完成后 resolve；
微信桥接复核在后台进行，**不阻塞** `refreshUserAgent()` 返回。

自 `1.1.2` 起 `isWeChat` 判定与复核：
- UA 不含 `MicroMessenger`：直接为 `false`，不做桥接检测（即使 `window.WeixinJSBridge` 存在）；
- UA 含 `MicroMessenger`：先为 `true`（同步可读），再复核桥接：
  - `window` 上已存在 `WeixinJSBridge` 或 `__wxjs_environment`：保持 `true`，不创建定时器；
  - 否则监听 `document` 的 `WeixinJSBridgeReady`（最长 3 秒）：事件先到保持 `true` 并清理定时器；
    3 秒超时仍未就绪则把快照的 `isWeChat` 补写为 `false`；
- 每次刷新 / 首次解析都会取消上一次未完成的复核；旧超时不得覆盖新快照；HMR 清理同样取消复核；
- 复核超时置 `false` 后若桥接就绪，`focus` / `visibilitychange` 时若原始 UA 仍含 `MicroMessenger` 且桥接已存在，会重新复核。

状态是模块级单例 `readonly(reactive(...))`，属性已解包。

### UserAgentState 字段

| 分组     | 字段                                                                                                                                              | 版本  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 平台     | `isAndroid` / `isIOS` / `isHarmony` / `isIPad` / `isIPhone` / `osName` / `osVersion` / `deviceBrand`                                              | 0.3.0 |
| 形态     | `isMobile` / `isTablet` / `isDesktop` / `isTouch`                                                                                                 | 0.3.0 |
| 浏览器   | `isChrome` / `isSafari` / `isEdge` / `isFirefox` / `browserName` / `browserVersion`                                                               | 0.3.0 |
| 内核     | `isWebKit` / `isBlink` / `isGecko` / `isChromium` / `kernelName` / `kernelVersion`                                                                | 0.3.0 |
| App 容器 | `isWeChat` / `isAlipay` / `isToutiao` / `isBaidu` / `isQQ` 与 `wechatVersion` / `alipayVersion` / `toutiaoVersion` / `baiduVersion` / `qqVersion` | 0.3.0 |
| 原始值   | `userAgent`（`navigator.userAgent` 快照）                                                                                                         | 0.3.0 |
| 方法     | `refreshUserAgent()` / `compareVersion()` / `isVersionAtLeast()` / `isVersionKnown()`                                                             | 0.3.0 |

关键类型（均自 `0.3.0` 起导出）：`osName` 为 `OSName`（`Android` / `iOS` / `iPadOS` / `HarmonyOS` / `Windows` / `Windows Phone` / `macOS` / `ChromeOS` / `Linux` / `null`）；`browserName` 为 `BrowserName`，取值包括浏览器品牌（`chrome` / `safari` / `edge` / `firefox`）、常见 Chromium 套壳（`opera` / `samsung` / `uc` / `qqbrowser` / `huawei` / `miui` / `quark` / `weibo` / `360` / `vivaldi` / `yandex` / `brave` / `whale` / `maxthon` / `sogou`）、没有独立品牌标记的 Chromium 套壳 `chromium`，以及 App 实际使用的私有 WebView（`xweb` / `tbs` / `uws` / `ttwebview` / `t7`），无法识别为 `null`；`kernelName` 为 `KernelName`（`webkit` / `blink` / `gecko` / `edgehtml` / `arkweb` / `null`）；所有版本字段为 `string | null`。

### 解析规则

- **单次解析**：首次调用时解析一次，`pageshow` 时重新解析；自 `1.1.2` 起在 `window.focus` / `document.visibilitychange`（可见）时按原始 UA 是否变化按需刷新。不会随路由变化反复解析。`screenShortSide` 只在解析时采样一次，窗口缩放不会重算形态字段。
- **空 UA**：`isTouch` 按能力探查保留（不依赖 UA）；自 `1.1.2` 起 `isWeChat` 只认 UA 里的 `MicroMessenger`，空 UA 恒为 `false`（不再用 `hasWeixinBridge` 兜底）；平台 / 形态 / 浏览器保持未知。
- **平台优先级（互斥）**：HarmonyOS（`/HarmonyOS|OpenHarmony|ArkWeb/i`）→ Android（未命中 HarmonyOS 且 `/Android/i`）→ iOS / iPad（`/iPhone|iPad|iPod/i` 或 iPadOS 桌面版信号）→ Windows Phone → Windows → ChromeOS（`/CrOS/i`）→ macOS（`/Macintosh|Mac OS X/i`）→ Linux（`/Linux|X11/i`）→ `null`。命中 HarmonyOS 时 `isAndroid` / `isIOS` / `isIPad` 均为 `false`。`isIPhone = isIOS && !isIPad`。
- **iPadOS 桌面版识别**：UA 为 `Macintosh` 且 `hasIOSStandalone === true` 或 `maxTouchPoints > 1`；否则普通 Mac 为 `macOS` + `isDesktop`。
- **三形态互斥但不覆盖未知**：`isMobile` / `isTablet` / `isDesktop` 至多一个为 true；
  平台无法识别时（`curl`、`Node.js/22`、爬虫、裁剪过的 UA 等）通常三者都为 `false`，未知不会被
  当成桌面；`isDesktop = !isMobile && !isTablet && osName !== null`。例外：`isTablet` 直接看 UA 的
  `Tablet` 标记、`isMobile` 直接看 `Windows Phone|IEMobile` 标记，两者不依赖 `osName`，因此仅含这些
  标记的裁剪 UA 可能得到 `isTablet = true` 或 `isMobile = true` 且 `osName = null`（当前边界，见文末）。
  平板判定为 `isIPad` 或 UA 含 `Tablet` 或 Android 不含 `Mobile` 且屏幕短边不窄于 768；HarmonyOS 命中 `\bPC\b|Desktop` 时不算手机 / 平板。屏幕短边在 `(0, 768)` 会把缺 `Mobile` 段的手机 UA 纠正回手机。
- **探测信息不是安全边界（`1.1.0` 说明）**：`User-Agent`、方向 / 视口、`isWeChat`、`isTouch` 等均可被客户端或请求头伪造，不得用于支付、风控、鉴权或强制升级决策。
- **`isTouch` 是能力检查**：按 `maxTouchPoints` → `ontouchstart` → `(pointer: coarse)` 依次判断，不由 UA 推断；桌面触屏设备同样为 `true`，SSR 下为 `false`。自 `0.6.1` 起 `detectTouchSupport()` 对 `maxTouchPoints` 使用与 `detectDeviceCapabilities()` 相同的有限数归一化，字符串 / `NaN` / `Infinity` 不再被隐式转换当成有触屏。`touch` 输入只认严格布尔，否则回落 `maxTouchPoints > 0`。
- **品牌 vs 内核**：`isChrome` / `isEdge` / `isSafari` / `isFirefox` 是品牌布尔；内核看
  `isWebKit` / `isBlink` / `isGecko` / `isChromium`。iOS 上 Chrome / Edge / Firefox 都是
  WebKit；`isChromium` 与品牌布尔不冲突（Chromium 系都以 Blink 渲染，当前恒等于 `isBlink`）。`isSafari` 需同时有 `Safari/` 与 `Version/` 且不命中 `NON_SAFARI_PATTERN`；`isChrome` 要求 `Chrome/` 或 `CriOS/` 版本且不命中 `NON_CHROME_CHROMIUM_PATTERN`。老 Edge（`Edge/`）带 `Chrome/` 但不算 Blink，内核为 `edgehtml`。
- **browserName 判定顺序**：品牌（`edge` → `firefox` → `safari` → `chrome`）→ App 私有 WebView（非 WebKit 平台的 `xweb` / `tbs` / `uws` / `ttwebview` / `t7`）→ 常见 Chromium 套壳（`BROWSER_SKINS` 顺序）→ iOS / 桌面 WebKit 报 `safari`（版本取 `Version/`，拿不到用 `osVersion`）→ Chromium 兜底报 `chromium` → `null`。
- **内核版本与 WebView 版本不同**：WebKit 取 `AppleWebKit/` 版本（如 `"605.1.15"`；缺少该标记时 iOS 取 `osVersion`、其他取 `safariVersion`），Gecko 取 Firefox 版本，老 Edge 取 `Edge/`，ArkWeb 取 `ArkWeb/`，Blink 取 UA 里的 Chromium 基线（Chromium 版 Edge 的缩减 UA 没有 `Chrome/` 时用 `Edg/` 兜底）；App 私有 WebView 的 `browserVersion` 是 XWEB / TBS 构建号，`kernelVersion` 才是底层 Chromium 基线。
- **`osVersion` 的已知限制**：Android 在 Chromium 110 起被 UA 冻结为 `10`，此时异步用 UA-CH `getHighEntropyValues(["platformVersion"])` 补写，失败静默忽略，且只在快照未被新一次刷新替换时写入；UA-CH `platform` 缺省时仍按 Android 解析，存在但不是字符串或不是 `Android`（忽略大小写）时忽略；`platformVersion` 取主版本（`"14.0.0"` → `"14"`），无前导数字返回 `null`；iOS 26+ 的 UA 系统版本冻结在 18.6，Safari 的 `Version/` 大于 UA 里的系统版本时取 `Version/`；iPadOS 桌面版 UA 没有 iPhone OS 段，同样退化为 `Version/`；Windows 只有 NT 版本，Windows 10 / 11 都是 `"10.0"`，无法区分；HarmonyOS 取 `HarmonyOS|OpenHarmony` 标记版本（不取 `ArkWeb/`）；Linux 与识别不出的系统为 `null`。`refreshUserAgent()` 返回的 Promise 在补写后 resolve。
- **App 容器**：`isWeChat`（自 `1.1.2` 起只认 UA 的 `MicroMessenger`；`useUserAgent` 再异步复核桥接，纯函数 `parseUserAgent` 不做异步复核，`hasWeixinBridge` 入参不再影响 `isWeChat`）/ `isAlipay`（`AlipayClient` 或 `AliApp(AP/`）/ `isToutiao`（`NewsArticle/` 或 `ToutiaoMicroApp/`）/ `isBaidu`（`baiduboxapp/`）/ `isQQ`（`QQ/x`、`V1_AND_SQ_`、`V1_IPH_SQ_` 或 `QBWebViewType/`；QQ 浏览器 `MQQBrowser/` 不算）与对应 `*Version` 独立于 `browserName`；版本回退依次为 `MicroMessenger/`、`AlipayClient/` → `AliApp(AP/...)`、`NewsArticle/` → `ToutiaoMicroApp/`、`baiduboxapp/`、`QQ/` → `V1_AND_SQ_` → `V1_IPH_SQ_`。`browserName` 报 App 实际使用的 WebView（如微信 Android 报 `xweb` / `tbs`，iOS 报 `safari`），不报 App 名。
- **`deviceBrand` 是尽力推断**：先匹配显式品牌名（Apple / Samsung / Huawei / Honor / Google / Xiaomi / OnePlus / OPPO / vivo / realme / Sony / LG / Motorola / Nokia / Lenovo / Meizu / ZTE / Nubia / TCL / ASUS / HTC 等），再用常见厂商型号前缀（`SM-`、`ELS-AN00`、`M2012K11AC`、`V2134A` 等）补充；Android UA 多数只报型号，覆盖不全是正常的，识别不出为 `null`。
- **能力探查**：`detectDeviceCapabilities()` 的 `maxTouchPoints` / `screenShortSide` 经有限数归一（错误类型 / `NaN` / `Infinity` / 抛错 → `0`）；`hasIOSStandalone` 只判断 `"standalone" in navigator`；`hasWeixinBridge` 只判断 `"WeixinJSBridge" in window || "__wxjs_environment" in window`（不读值；自 `1.1.2` 起仅保留在能力探查结果与 `useUserAgent` 桥接复核中，不再影响 `isWeChat`）；`screenShortSide` 仅当屏幕宽高都 `> 0` 时取 `min`。`readAndroidVersionFromClientHints()` 对缺少能力、非 Android、字段缺失、getter 抛错、Promise reject 均返回 `null`。

## SSR 行为

- `readUserAgentSnapshot()` 要求**真实浏览器环境**（`navigator`、`window`、`document` 同时存在）。
  Node 21+ / Deno / Bun 自带 `navigator`，但仍返回空快照（全部 `false` / `null`），不会把
  `Node.js/22` 当成桌面浏览器。`navigator.userAgent` getter 抛错或返回非字符串时同样按空 UA
  处理（`0.6.1`），能力探查结果仍然保留。
- 服务端按请求头判断时，显式调用纯函数：

  ```ts
  import { parseUserAgent } from "@vueboot/composables/user-agent";

  const rawHeader = req.headers["user-agent"];
  const ua = parseUserAgent({
    userAgent: Array.isArray(rawHeader) ? rawHeader[0] ?? "" : rawHeader ?? "",
  });
  ```

  `parseUserAgent(input)` 不读运行时环境，同一份输入永远得到同一份结果；辅助输入可选
  `maxTouchPoints` / `touch` / `hasIOSStandalone` / `screenShortSide` / `hasWeixinBridge` /
  `clientHints`。

  入参兜底（自 `0.5.0` 起）：`input` 为 `null` / 非对象 / 数组时按空快照处理；`userAgent`
  非字符串按空 UA；`touch` / `hasIOSStandalone` / `hasWeixinBridge` 仅接受严格布尔（`hasWeixinBridge` 自 `1.1.2` 起不影响 `isWeChat`）；
  `maxTouchPoints` / `screenShortSide` 非有限数按不可用处理；`clientHints` 非对象、platform
  非字符串或非 Android、platformVersion 非字符串时视为拿不到版本（`platform` 缺省时仍按 Android 解析）。
  自 `0.6.1` 起签名放宽为 `parseUserAgent(input?: UserAgentInput | null)`，可以省略参数。
  自 `1.0.0` 起入口逐字段安全读取，Proxy / 单个字段 getter 抛错只丢弃该字段，其余字段继续解析；
  数组冒充对象（含带自有属性的数组）与 revoked Proxy 输入按空快照处理；后续不再读取原输入对象的其它字段
  （嵌套 `clientHints` 在解析系统版本时按其自身字段安全读取）。

- 首屏不要依赖 `isMobile` 决定渲染分支，否则会出现 hydration 不一致。
- 模块级状态在同一 Node 进程内共享，不是每请求隔离；需要请求级主题时不要依赖本模块。

## 版本工具

| 函数               | 签名                                                       | 语义                                                                                             | 版本  |
| ------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----- |
| `compareVersion`   | `(a: VersionInput, b: VersionInput) => number`             | 按 `.` / `_` / `-` / `+` 分段做数值比较，缺位补 0；`a > b` 返回 `1`，相等 `0`，`a < b` 返回 `-1` | 0.3.0 |
| `isVersionKnown`   | `(version: VersionInput) => boolean`                       | 至少有一段能解析出数字时为 `true`，用来区分「低版本」与「拿不到版本」                            | 0.3.0 |
| `isVersionAtLeast` | `(version: VersionInput, target: VersionInput) => boolean` | 等价于 `compareVersion(version, target) >= 0`                                                    | 0.3.0 |

以上工具自 `0.3.0` 起提供，也可从 `useUserAgent()` 上取用。

`VersionInput = string | number | null | undefined`；`null` / `undefined` / 空串视为 0；
字符串会 `trim()`，只有有限数字才转字符串，`NaN` / `Infinity` 与其他运行时类型（对象 / 数组 /
Symbol 等）视为空版本（0），不抛 `TypeError`。`isVersionKnown` 要求至少一段 `parseInt` 得到有限数字
（`"16.x"` 为 `true`，`"abc"` / `"v16"` 为 `false`）。分段只做数值比较，不实现 SemVer 预发布语义
（`"1.0.0-beta.1"` 会大于 `"1.0.0"`）；非数字段按 0 处理。

```ts
compareVersion("16.5", "16.4"); // 1
compareVersion("13", "13.0.0"); // 0
isVersionKnown(ua.osVersion); // 拿不到版本时先判断，再做特性门控
isVersionAtLeast(ua.osVersion, "16.4");
```

## 边界条件与当前边界

以下为源码当前语义与已知边界（不擅自改变行为，留待后续 minor 评估）：

- **模块单例**：`useEnvironment` / `useUserAgent` 为进程级单例，SSR 多请求共享，不支持请求级隔离；
  多个 Vue App 共用同一份状态。
- **`setupEnvironment` 警告条件**：首次初始化之后只要传入 truthy 的 `options`（含非法数组 / 字符串）
  就会在 dev 下告警；`null` / `undefined` / `""` / `0` / `false` 静默。配置只在首次初始化读取。
- **class 名原样透传**：`lightClass` / `darkClass` 只过滤非字符串与空串，不做 trim / 拆分 / 合法性
  校验；带 `.` / 空格 / 逗号的语义见上文。自 `1.1.0` 起含空白时 dev 构建告警，`classList.toggle` 抛错被捕获并降级跳过（不再中断 watcher / 初始化）。
- **`useColorMode` 默认 key**：直接调用默认 `"vueuse-color-scheme"`，`useEnvironment` 内部使用
  `"vueboot-color-mode"`；旧版本 `"h5.color-mode"` 不自动迁移。
- **`useColorMode` 作用域**：组件 `setup()` 内创建会随组件卸载失效，dev 仅告警一次；`useEnvironment`
  内部在 detached scope 创建不受影响。
- **初始化失败回滚**：runtime 保留不重建；初始化前 storage 读取状态未知或当前值已不是本次写入的默认值时不删除。
- **SSR 判定时机**：`canUseDOM` 在模块加载时确定，之后修改全局 `window` / `document` 不会改变它；
  `useEnvironment` 的 `window.requestAnimationFrame` 能力探测推迟到首次真正需要合帧
  （`requestViewportFrame` / `cancelViewportFrame`）时读取一次并缓存为 `animationFrameSupported`
  （读取抛错按不支持处理并缓存，之后修改全局 `requestAnimationFrame` 不再影响结论）。
  因此 import 期不读取任何浏览器属性，仅做 `typeof window` / `typeof document` 判定。
- **视口为 0**：合法状态，不以 `screen` 物理尺寸兜底；方向可回退 orientation API 或 `fallback`。
- **数值归一范围**：`readViewportNumber` 拒绝抛错、错误类型、非有限数字与非正数（`<= 0` 按 `0` 并回退
  `clientWidth` / `clientHeight`）；`readLegacyOrientation` 与 `toFiniteNumber` 只接受有限数字；
  `screen.orientation.angle` 非有限数按 `0`（`1.0.0`）。
- **UA 形态标记与平台名解耦**：`isTablet` 的 `/Tablet/i` 与 `isMobile` 的 `/Windows Phone|IEMobile/i`
  判断不依赖 `osName`，因此仅含这些标记的裁剪 UA 可能出现 `osName = null` 但 `isTablet` 或 `isMobile`
  为 `true`；「平台未知时三形态全 false」只对不含这些标记的 UA 成立。
- **UA 观测**：只在首次调用、`pageshow`、`window.focus` / `document.visibilitychange`（可见且原始 UA 变化，`1.1.2`）、`refreshUserAgent()` 重算；`isWeChat` 自 `1.1.2` 起还可能在解析后 3 秒内由桥接复核从 `true` 补写为 `false`；`screenShortSide` 不随窗口缩放更新；
  `deviceBrand` 为尽力推断；Windows 10/11 无法区分；Android / iOS 冻结版本依赖 UA-CH / Safari `Version/`。
- **UA 纯函数类型签名**：`parseUserAgent(input?: UserAgentInput | null)`、`resolveOrientation(input?: Partial<OrientationInput> | null)`
  已放宽；`useColorMode(options?: UseColorModeOptions | null)`、`setupEnvironment(options?: EnvironmentOptions | null)`、
  `useHttp` / `useHttpPromise(options?: ... | null)` 已对齐运行时 `null` 兜底。`useUserAgent()` 无参数。
- **`useColorMode` 自定义 storage 的 SSR 行为**：无 DOM 时仍会使用传入的合法自定义 `storage` 读写；
  只有未传 / 传 `undefined` 才回落 `window.localStorage`，显式传 `storage: null` 按不可用（纯内存）处理；
  SSR 下始终不挂 `storage` 监听、不执行 `<html>` class 写入。
- **`usePreferredDark` / 内部 `useMediaQuery` 的降级范围**：`window.matchMedia`、`mql.matches`、
  `mql.addEventListener`、`mql.addListener` 的属性读取与 `matchMedia()` / `addListener()` 调用都已用
  `safeRead` / `try/catch` 守卫（属性读取 `1.0.0`），抛错按缺失 / `false` / 不走对应分支处理，不再同步上抛；
  `useEnvironment` 创建 runtime 时调用 `usePreferredDark` 也受此保护。`mql.removeListener` 调用抛错同样忽略。
- **HTTP 实例级状态**：只有 `loading` / `pendingCount` 与 `cancel` / `cancelAll`，无实例级 `data` /
  `error` / `clearError`；请求结果与错误只在各自句柄 / Promise。
- **HTTP 取消状态时机**：`handle.cancel()` 只触发 abort，状态在请求以取消错误 settle 后才变为 `canceled`；
  若实例忽略 abort，句柄保持 `pending` 直到 settle。`cancel(cancelKey)` 立即移除登记，之后再调用
  `cancelAll()` 不会再次 abort 该 controller；`pendingCount` 仍在 settle 时回减。
- **HTTP `config.signal` 合并**：`AbortController` 不可用时直接透传合法用户 signal，否则内部 signal
  与用户 signal 链接；`signal.aborted` getter 抛错时该 signal 按未提供处理（不链接、不监听，内部
  signal 仍注入），`signal.reason` getter 抛错按无 reason 取消。
- **HTTP 请求方法**：`useHttpPromise` 提供 `getUri`（不计数 / 不取消；同步透传，方法不可用 / 抛错时同步抛出，
  不转为 rejected Promise），`useHttp` 不提供；所有请求方法 `config` 可省略且可为 `null`；请求 `url` /
  `data` 原样转发给 axios，本包不校验类型。
- **开发期警告**：`ComposablesPlugin.install` 非法 app、`setupEnvironment` 初始化后配置、
  `useColorMode` 组件作用域内创建均只在 `import.meta.env?.DEV === true` 时 `console.warn`，不使用 `process`；
  其中 `useColorMode` 组件作用域告警同一模块只输出一次，其余两种每次触发都会输出。
