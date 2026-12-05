# @vueboot/composables — 接口参考

← [VueBoot](../../README.md) · [Composables 使用指南（README）](./README.md)

本文件是接口参考（字段表、签名、DOM 副作用时序、解析规则）；用户用法与常见问题看 [README](./README.md)。

依赖：`vue` 3.5+。

## 版本约定

`0.3.0` 是本包第一个公开版本；更早的版本号（初始发布 / 预发布线）在 npm 上已标记为弃用，不再作为可用版本出现。

本文件中的接口都自 `0.3.0` 起提供，表格的「版本」列即引入版本；`0.3.0` 这一版内发生的行为变更，在对应条目末尾标注「0.3.0 变更」。

`0.3.3` 起：三个工具函数 `useColorMode` / `usePreferredDark` / `useEventListener` 改为包内实现（不再从 `@vueuse/core` 引入），并作为公共导出新增；同时新增 `ComposablesPlugin`。新接口的「版本」列均为 `0.3.3`。

`0.4.0` 起：主入口与两个新子路径入口在 **import 时不再产生任何副作用**——不再解析 UA、不再注册
`window` / `matchMedia` 监听，打包器可以按导出摇树（`package.json` 的 `sideEffects` 为
`false`）；这些初始化推迟到首次调用 `useEnvironment()` / `setupEnvironment()` /
`useUserAgent()`。同时新增 `./environment`、`./use-user-agent` 两个子路径入口；主入口的导出集合、
`./user-agent` 与 `./orientation` 的语义均不变。`canUseDOM` 仍在模块加载时确定（SSR 判定不变），
变化的只是「不再在 import 时读 DOM / 装监听」。

`0.6.1` 起：`parseUserAgent` / `resolveOrientation` / `useColorMode` / `setupEnvironment`
以及 `ComposablesPlugin.install` 的签名放宽到与运行时兜底一致（允许 `null` / 省略尺寸）；
`detectTouchSupport` 对字符串 `maxTouchPoints` 使用与能力探查相同的归一化；
`useEventListener` 对非法 event / listener / 抛错 getter 的 target 返回 noop；
`readUserAgentSnapshot` 对抛错的 `userAgent` getter 按空 UA 处理。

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
| `@vueboot/composables/user-agent`     | `parseUserAgent` / `readUserAgentSnapshot` / `detectTouchSupport` / `readAndroidVersionFromClientHints` | 纯解析与能力探查                                 | 0.3.0 |
| `@vueboot/composables/orientation`    | `resolveOrientation`                                                                                    | 纯方向判定                                       | 0.3.0 |
| `@vueboot/composables/environment`    | `useEnvironment` / `setupEnvironment`                                                                   | 主题、横竖屏、视口状态的窄入口                   | 0.4.0 |
| `@vueboot/composables/use-user-agent` | `useUserAgent`                                                                                          | UA 响应式状态的窄入口                            | 0.4.0 |

类型随之导出：主入口有 `ThemeMode` / `EnvironmentOptions` / `EnvironmentState` /
`UserAgentState` / `UserAgentSnapshot` / `OSName` / `BrowserName` / `KernelName` /
`InAppWebViewName` / `DeviceCapabilities` / `Orientation` / `OrientationSource`；
`user-agent` 子路径另导出 `UserAgentInput` / `UserAgentClientHints` / `VersionInput`，
`orientation` 子路径另导出 `OrientationInput` / `OrientationResult`。
上述类型同样自 `0.3.0` 起导出。

两个窄入口同样带类型：`environment` 子路径导出 `EnvironmentOptions` / `EnvironmentState` /
`ThemeMode`，`use-user-agent` 子路径导出 `UserAgentState`（均自 `0.4.0` 起）。

`ColorMode` / `UseColorModeOptions` 自 `0.3.3` 起从主入口导出；`ThemeMode` 同时保留为
`ColorMode` 的等价别名（`useEnvironment` 继续导出 `ThemeMode`）。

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
| 系统亮暗模式切换            | `isDark` / `colorTheme` / `<html>` 属性                      | `matchMedia("(prefers-color-scheme: dark)")` 的 `change` 事件               |
| 其他标签页修改主题          | `colorMode` / `isDark` / `.light` / `.dark` class           | `useColorMode` 的跨标签页 `storage` 同步                                    |
| `env.setThemeMode()`        | 同上                                                        | 唯一主题写入口                                                              |
| `ua.refreshUserAgent()`     | `UserAgentState` 全部字段                                   | 同步替换快照，返回的 Promise 在 UA-CH 补写后 resolve                        |
| UA-CH 异步补写              | 仅 `osVersion`                                              | 首次解析后补写被冻结的 Android 版本；快照已被新一次刷新替换时放弃本次写入   |

补充说明：

- 上述时序自 `0.3.0` 起；`0.4.0` 起监听改为首次调用时懒注册，触发时机与绑定位置不变。
- 监听注册在包内部的 detached `effectScope` 上，调用方组件卸载不会移除，也不需要手动清理。
- **UA 不做持续观测**：页面存活期内 UA 基本不变，除 `pageshow` 与 `refreshUserAgent()` 外
  不会重算。切换桌面 / 移动模式、或首屏 UA 读数不可信时，请手动 `await ua.refreshUserAgent()`。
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
`0`；**不会**用 `screen` 的物理尺寸代替视口。`0` 是合法状态。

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

- `options` 与 `EnvironmentOptions` 相同；不传 / `null` / 非对象时交给 `useEnvironment()` 的懒初始化用默认配置。
- `app` 缺少 `config.globalProperties`（含抛错 getter 的 Proxy）时跳过安装并输出 dev 告警，不抛原生 `TypeError`（`0.6.1`）。
- **安装即初始化**：`options` 只能在 `app.use()` 时给；初始化之后再调用带 `options` 的
  `setupEnvironment()` 不会生效；**dev 构建**下会 `console.warn` 提示，生产构建静默。
- `$env` 的类型经 `ComponentCustomProperties` 增强声明，模板与选项式 API 中既可写
  `$env`，也可写 `this.$env`。
- 插件对象上同时挂有三个工具函数（`ComposablesPlugin.useColorMode` 等），与主入口具名导出
  是同一实现，按需取用即可。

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
| `storageKey`             | `string`    | `"vueuse-color-scheme"` | 持久化 key                                                             | 0.3.3 |
| `initialValue`           | `ColorMode` | `"auto"`                | storage 中不存在值时使用的主题                                         | 0.3.3 |
| `emitAuto`               | `boolean`   | `false`                 | 读到的值是否保留 `"auto"`；`false` 时读到系统解析后的 `light` / `dark` | 0.3.3 |
| `storage`                | `Storage`   | `window.localStorage`   | 自定义 storage 后端                                                    | 0.3.3 |
| `listenToStorageChanges` | `boolean`   | `true`                  | 是否监听跨标签页的 `storage` 事件                                      | 0.3.3 |
| `disableTransition`      | `boolean`   | `true`                  | 切换主题时是否临时禁用 CSS 过渡                                        | 0.3.3 |

### 返回值与行为

- **返回值**：`WritableComputedRef<ColorMode>`。读取受 `emitAuto` 影响（`false` 时 `"auto"`
  返回解析后的 `"light"` / `"dark"`）；写入会持久化到 storage 并同步 DOM，`env.setThemeMode()`
  内部走的就是这条链路。
- **持久化格式**：storage 里存原始字符串 `"auto"` / `"light"` / `"dark"`，不做 JSON 序列化；
  读取时按三值校验，非法存量值回落到 `initialValue`（见下）。
- **选项校验**：`initialValue` 若不是 `"auto"` / `"light"` / `"dark"`（JS 调用方绕过类型时可能发生），
  回落到 `"auto"`，不会把非法值写进 storage。`storageKey` 非字符串或为空时回落到默认 key；
  `storage` 不是 Web Storage 形状（缺少 `getItem` / `setItem` / `removeItem`）时按不可用处理（`0.6.1`）。
  布尔选项 `emitAuto` / `listenToStorageChanges` / `disableTransition` 只认严格 `boolean`，
  其它值回退默认；`options` 属性读取抛错（Proxy）时按空配置处理（`0.6.1`）。
- **read-time writeDefaults**：读取阶段若 key 不存在，会**同步**把 `initialValue` 写回 storage，
  在函数返回前完成；`useEnvironment` 的初始化回滚依赖这个时机。
- **DOM 副作用**：只维护 `<html>` 上的 `.light` / `.dark`，不改 `data-*` 属性。
- **禁过渡**：`disableTransition` 为 `true` 时，切换前注入临时 `<style>` 把过渡压掉，读取一次
  `getComputedStyle` 后移除；`getComputedStyle` 抛错时临时 `<style>` 仍会被移除（`try/finally`），
  不会残留在 `<head>`。
- **跨标签页同步**：监听 `window` 的 `storage` 事件，要求 `storageArea` 与 key 都匹配；
  `key === null`（其他标签页 `clear()`）回到 `initialValue`；与当前值相同则跳过。写入 storage
  时派发合成 `StorageEvent`，构造器不可用时静默跳过。**收到外部事件后本地不回写 storage**，
  包括其他标签页 `clear()`（`key === null`）的情况——切回 `initialValue` 只是内存状态，
  storage 保持为空。
- **存量非法值**：storage 中的值不在 `"auto"` / `"light"` / `"dark"` 三值内时回落到
  `initialValue`，**不采用也不改写**该数据；通过返回值 setter 写入非法值时直接忽略
  （不写进 storage）。
- **创建作用域**：在组件 `setup()` 内创建时，组件卸载后持久化与 `<html>` 同步都会停止；
  **dev 构建**下首次调用会 `console.warn` 一次（同一条文案只告警一次，生产静默）。
  建议在模块或应用级作用域创建（`useEnvironment` 内部就是在 detached `effectScope` 里创建的）。
- **SSR 降级**：无 `window` / `document` 时退化为纯内存 ref，不监听、不抛错。
- **异常边界**：`document.querySelector("html")` 及其后的 `classList` 操作异常**向上抛**
  （`useEnvironment` 的初始化回滚依赖它）；storage 读写、合成 `StorageEvent`、禁过渡 `<style>`
  注入与 `getComputedStyle` 的异常一律吞掉。

## usePreferredDark

```ts
function usePreferredDark(): ComputedRef<boolean>;
```

自 `0.3.3` 起提供。等价于 `useMediaQuery("(prefers-color-scheme: dark)")`，返回只读
`ComputedRef<boolean>`；`useMediaQuery` 是内部实现，不从任何入口导出。`window` 或
`matchMedia` 不可用（含非法 query）时恒为 `false`，不抛错。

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
- **降级**：空 target、`event` 不是非空字符串、`listener` 不是函数、target 不可注册、
  target 属性读取抛错（Proxy / 抛错 getter）或注册抛错时返回 noop，从不抛错
  （显式守卫自 `0.6.1` 起）。

## 与 VueUse 的差异

以下 VueUse 选项 / 能力本包**未实现**（`0.3.3`）：

- `selector`：固定操作 `<html>` 元素，不可改。
- `attribute`：固定写 `class`，不支持改为其它属性。
- `modes`：固定三值 `"auto"` / `"light"` / `"dark"`，不可扩展。
- `storageRef`：自定义后端只能通过 `storage` 传给 storage 实例。
- `onChanged`：不提供切换回调，用 `watch` 监听返回值。
- `writeDefaults: false`：没有该开关，读取阶段一定写回 `initialValue`。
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
  （`visualViewport` 不存在时不挂）。这些监听在**首次初始化**（首次 `useEnvironment()` /
  `setupEnvironment()`）时注册，挂在包内部的 detached `effectScope` 上，调用方组件卸载
  不会移除它们。
- **`resize` 合帧**：用 `requestAnimationFrame` 合帧，每帧最多读取一次布局；无 rAF 的
  环境降级为 `setTimeout(…, 16)`。`visualViewport.resize` 同样合帧。
- **`orientationchange` / `pageshow`**：立即读取一次，再延迟 **120ms** 补读一次
  （iOS 的 `orientationchange` 可能早于尺寸更新）。120ms 补读不挂在 `resize` 上。
- **首次初始化补读**：先调用一次刷新视口的逻辑，runtime 创建时读到的旧值（预渲染、隐藏
  容器、首帧 0）会被纠正，`width` / `height` 不需要等下一次 `resize`。（0.3.0 变更）
- **detached `effectScope`**：`useColorMode` 与 watcher 创建在
  `effectScope(true)` 里，生命周期属于模块而不是首次调用方。在组件 `setup()` 里首次调用
  后，组件卸载（路由切换、`v-if`、HMR）不会停止 DOM 同步。
- **初始化失败可重试**：初始化包在 `try/catch` 中；失败时停止并清空 detached scope 与内部状态，**不置位**初始化标记，然后原样抛出该错误。环境恢复后再调用一次 `useEnvironment()` 会重新初始化。（0.3.0 变更）
- **失败回滚清理存储**：初始化前先快照 `storageKey` 的原值，失败时只删除「初始化前不存在、失败后出现」的那条记录（`useColorMode` 的 read-time writeDefaults 在读取阶段会写入 `initialValue`）；初始化前已有值或读不到（Safari 隐私模式 / SSR）时一律不删。（0.3.0 变更）
- **HMR**：`hot.dispose` 移除监听、清理定时器与 rAF、停止环境 watcher 与 detached scope。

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

入参兜底（自 `0.5.0` 起）：`input` 为 `null` / 非对象时按空对象处理；`width` / `height`
非有限数时视为 viewport 不可用，继续回退 orientation API 或 `fallback`，不会把
`landscape` 误判成 `portrait`。自 `0.6.1` 起签名放宽为
`resolveOrientation(input?: Partial<OrientationInput> | null)`，调用方可以省略尺寸，
只传 `screenType` / `legacyWindowOrientation`。

### SSR 降级

`canUseDOM`（`window` + `document` 同时存在）在模块加载时确定。为 false 时不访问 DOM，
所有值退化为 `0` / `false` / 竖屏（`resolvedOrientation: "portrait"`，
`orientationSource: "fallback"`）。

## useUserAgent

```ts
function useUserAgent(): UserAgentState;
```

自 `0.3.0` 起提供。

首次调用 `useUserAgent()` 时解析一次 UA；`pageshow`（BFCache 恢复 / 页面返回）时重新解析。
`refreshUserAgent()` 同步替换快照后返回 `Promise<void>`，在 UA-CH 补写完成后 resolve。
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

- **单次解析**：首次调用时解析一次，`pageshow` 时重新解析；不会随路由变化反复解析。
- **空 UA**：`isTouch` 与 `isWeChat`（来自 `WeixinJSBridge` / `__wxjs_environment`）不依赖
  UA，仍会保留；平台 / 形态 / 浏览器保持未知。
- **三形态互斥但不覆盖未知**：`isMobile` / `isTablet` / `isDesktop` 至多一个为 true；
  平台无法识别时（`curl`、`Node.js/22`、爬虫、裁剪过的 UA）三者都为 `false`，未知不会被
  当成桌面。屏幕短边 < 768 会把缺 `Mobile` 段的手机 UA 纠正回手机。
- **`isTouch` 是能力检查**：按 `maxTouchPoints` → `ontouchstart` → `(pointer: coarse)` 依次判断，不由 UA 推断；桌面触屏设备同样为 `true`，SSR 下为 `false`。自 `0.6.1` 起 `detectTouchSupport()` 对 `maxTouchPoints` 使用与 `detectDeviceCapabilities()` 相同的有限数归一化，字符串 / `NaN` / `Infinity` 不再被隐式转换当成有触屏。
- **品牌 vs 内核**：`isChrome` / `isEdge` / `isSafari` / `isFirefox` 是品牌布尔；内核看
  `isWebKit` / `isBlink` / `isGecko` / `isChromium`。iOS 上 Chrome / Edge / Firefox 都是
  WebKit；`isChromium` 与品牌布尔不冲突（Chromium 系都以 Blink 渲染，当前恒等于 `isBlink`）。
- **内核版本与 WebView 版本不同**：WebKit 取 `AppleWebKit/` 版本（如 `"605.1.15"`），Gecko 取 Firefox 版本，Blink 取 UA 里的 Chromium 基线（Chromium 版 Edge 的缩减 UA 没有 `Chrome/` 时用 `Edg/` 兜底）；App 私有 WebView 的 `browserVersion` 是 XWEB / TBS 构建号，`kernelVersion` 才是底层 Chromium 基线。
- **`osVersion` 的已知限制**：Android 在 Chromium 110 起被 UA 冻结为 `10`，此时异步用 UA-CH `getHighEntropyValues(["platformVersion"])` 补写，失败静默忽略，且只在快照未被新一次刷新替换时写入；iOS 26+ 的 UA 系统版本冻结在 18.6，此时取 Safari 的 `Version/`，iPadOS 桌面版 UA 没有 iPhone OS 段，同样退化为 `Version/`；Windows 只有 NT 版本，Windows 10 / 11 都是 `"10.0"`，无法区分；Linux 与识别不出的系统为 `null`。`refreshUserAgent()` 返回的 Promise 在补写后 resolve。
- **App 容器**：`isWeChat` / `isAlipay` / `isToutiao` / `isBaidu` / `isQQ` 与对应 `*Version`
  独立于 `browserName`；`browserName` 报 App 实际使用的 WebView（如微信 Android 报
  `xweb` / `tbs`，iOS 报 `safari`），不报 App 名。
- **`deviceBrand` 是尽力推断**：先匹配显式品牌名（Apple / Samsung / Huawei / Xiaomi / Google / vivo / OPPO / OnePlus / realme / Honor 等），再用常见厂商型号前缀（`SM-`、`ELS-AN00`、`M2012K11AC`、`V2134A` 等）补充；Android UA 多数只报型号，覆盖不全是正常的，识别不出为 `null`。

## SSR 行为

- `readUserAgentSnapshot()` 要求**真实浏览器环境**（`window` + `document` 同时存在）。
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

  入参兜底（自 `0.5.0` 起）：`input` 为 `null` / 非对象时按空快照处理；`userAgent`
  非字符串按空 UA；`touch` 仅接受布尔；`maxTouchPoints` / `screenShortSide` 非有限数
  按不可用处理；`clientHints` 非对象或字段类型不符时视为拿不到版本。
  自 `0.6.1` 起签名放宽为 `parseUserAgent(input?: UserAgentInput | null)`，可以省略参数。

- 首屏不要依赖 `isMobile` 决定渲染分支，否则会出现 hydration 不一致。
- 模块级状态在同一 Node 进程内共享，不是每请求隔离；需要请求级主题时不要依赖本模块。

## 版本工具

| 函数               | 签名                                                       | 语义                                                                                             | 版本  |
| ------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----- |
| `compareVersion`   | `(a: VersionInput, b: VersionInput) => number`             | 按 `.` / `_` / `-` / `+` 分段做数值比较，缺位补 0；`a > b` 返回 `1`，相等 `0`，`a < b` 返回 `-1` | 0.3.0 |
| `isVersionKnown`   | `(version: VersionInput) => boolean`                       | 至少有一段能解析出数字时为 `true`，用来区分「低版本」与「拿不到版本」                            | 0.3.0 |
| `isVersionAtLeast` | `(version: VersionInput, target: VersionInput) => boolean` | 等价于 `compareVersion(version, target) >= 0`                                                    | 0.3.0 |

以上工具自 `0.3.0` 起提供，也可从 `useUserAgent()` 上取用。

`VersionInput = string | number | null | undefined`；`null` / `undefined` / 空串视为 0。
分段只做数值比较，不实现 SemVer 预发布语义（`"1.0.0-beta.1"` 会大于 `"1.0.0"`）。

```ts
compareVersion("16.5", "16.4"); // 1
compareVersion("13", "13.0.0"); // 0
isVersionKnown(ua.osVersion); // 拿不到版本时先判断，再做特性门控
isVersionAtLeast(ua.osVersion, "16.4");
```
