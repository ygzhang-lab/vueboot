# @vueboot/composables 环境与主题专题（useEnvironment / useColorMode）

← [VueBoot](../../../README.md) · [@vueboot/composables 使用指南（README）](../README.md) · [接口参考（API）](./API.md)

本专题面向 Vue 3 项目，说明主题模式、横竖屏与视口状态的工作流程、DOM 副作用、跨标签页同步、初始化回滚与 SSR 降级。完整字段表与版本标注见 [API](./API.md#setupenvironment--useenvironment)。

## 1 工作流程

```text
应用入口 setupEnvironment(options)（或 app.use(ComposablesPlugin, options)）
  → 首次 useEnvironment() 懒初始化：useColorMode + detached effectScope + 监听
  → 组件 / 模板读取 env 只读属性（自动解包）
  → 用户写主题：env.setThemeMode("dark" | "light" | "auto")
  → 自动同步 <html> 属性 / class、storage，并响应系统与跨标签页变化
```

```ts
// main.ts
import { createApp } from "vue";
import App from "./App.vue";
import { setupEnvironment } from "@vueboot/composables";

setupEnvironment({
  storageKey: "my-app-color-mode",
  lightClass: "van-theme-light",
  darkClass: "van-theme-dark",
});

createApp(App).mount("#app");
```

```vue
<script setup lang="ts">
import { computed } from "vue";
import { useEnvironment } from "@vueboot/composables";

const env = useEnvironment();
const themeLabel = computed(() =>
  env.isDark ? "切换为亮色" : "切换为暗色",
);
</script>

<template>
  <p>当前模式：{{ env.colorMode }}（{{ env.colorTheme }}）</p>
  <p>视口：{{ env.width }} × {{ env.height }}，{{ env.isPortrait ? "竖屏" : "横屏" }}</p>
  <button @click="env.setThemeMode(env.isDark ? 'light' : 'dark')">
    {{ themeLabel }}
  </button>
</template>
```

落地推荐：

- `setupEnvironment(options)` 必须在首次 `useEnvironment()` 之前调用（通常在应用入口、`app.mount()` 之前）。也可以使用 `app.use(ComposablesPlugin, options)`，效果等价并把 `$env` 挂到全局属性（见 [插件与工具函数](./utilities.md)）。
- 组件里直接读 `env.xxx`，**不要解构**（会丢响应性），**不要写 `.value`**；`watch` 必须传 getter：`watch(() => env.isDark, cb)`。
- 主题写入口只有 `env.setThemeMode(mode)`；需要可写的主题 ref 时直接在模块 / 应用级作用域调用 `useColorMode()`。

## 2 配置与环境状态

### 2.1 EnvironmentOptions

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `storageKey` | `string` | `"vueboot-color-mode"` | 主题持久化 key；同 origin 多应用应各用不同 key。兼容旧版本可传 `"h5.color-mode"`。非字符串 / 空串回落默认值（0.6.1） |
| `darkClass` | `string \| null` | 不写 | 额外写的第三方 UI 暗色 class（如 `van-theme-dark`）；仅支持单个 class 名 |
| `lightClass` | `string \| null` | 不写 | 额外写的第三方 UI 亮色 class（如 `van-theme-light`）；仅支持单个 class 名，不应与 `darkClass` 相同 |

- **`lightClass` / `darkClass` 原样传给 `classList.toggle`**：只接受单个 class 名，不带前导 `.`，不含空格、逗号、制表符、换行等字符。本包不做 trim、拆分或格式修正；带 `.` 或逗号会成为类名本身。非字符串 / 空字符串值自 `0.6.1` 起被忽略（视为未配置）。自 `1.1.0` 起：配置含空白时 dev 构建输出告警；`classList.toggle` 抛错（`InvalidCharacterError`、DOM 受限等）被捕获并降级跳过该 class，不再中断 watcher 队列或初始化（首次失败会输出一次 dev 告警）。
- `lightClass` 与 `darkClass` 相同时只维护一个 class（亮色时移除、暗色时添加），不会互相覆盖。
- `.light` / `.dark` 始终由 `useColorMode` 维护，不受这两个配置影响。
- **配置只在首次初始化时读取一次，之后固定**：首次初始化之后调用带 `options` 的 `setupEnvironment()` 会被忽略；仅在 dev 构建（`import.meta.env?.DEV === true`）下 `console.warn` 提示，生产构建静默、不抛错。当前实现中，只要传入的 `options` 为 truthy（含非对象 / 数组等非法值）就会告警；`null` / `undefined` / `""` / `0` / `false` 不告警。
- 选项形状容错（`1.0.0` 加固）：`null` / 非对象 / 数组 / revoked Proxy 按缺省配置；单个字段 getter 抛错只丢弃该字段，其余字段继续生效。

### 2.2 EnvironmentState 字段

| 字段 | 含义 |
| --- | --- |
| `colorMode` | 当前主题模式：`"auto" \| "light" \| "dark"`（原始模式，不因 `auto` 变成亮 / 暗） |
| `isDark` | 解析后的暗色状态（`auto` 时跟随系统） |
| `colorTheme` | `"light" \| "dark"`，等于 `isDark ? "dark" : "light"` |
| `isPortrait` | 是否竖屏（`resolvedOrientation === "portrait"`） |
| `resolvedOrientation` | `"portrait" \| "landscape"` |
| `orientationSource` | `"screen" \| "window.orientation" \| "viewport" \| "fallback"` |
| `orientation` | `screen.orientation.type` 原值，不可用时 `undefined` |
| `angle` | `screen.orientation.angle`，不可用时 `0` |
| `orientationSupported` | `screen.orientation.type` 是否可读 |
| `width` / `height` | 视口宽高（CSS 像素）；不可读时 `0` |
| `setThemeMode(mode)` | 唯一主题写入口；非三值输入被忽略并保持当前主题（0.5.0） |

- 状态对象是 `readonly(reactive(...))`，属性访问时已解包。
- 多次 `useEnvironment()` 返回同一对象；`setupEnvironment()` 本身不返回状态，但会触发同样的首次初始化。
- 非法 `setThemeMode` 输入（`undefined` / `null` / 任意字符串）被忽略，不会静默落到 `light`。

## 3 主题模式与持久化

### 3.1 模式语义

- `"auto"`：跟随系统 `prefers-color-scheme`；系统切换时自动更新 `isDark` / `colorTheme` / `<html>`。
- `"light"` / `"dark"`：固定模式，不受系统偏好影响。
- 默认 `storageKey` 为 `"vueboot-color-mode"`；旧版本使用 `"h5.color-mode"`，升级时可显式传回以保留用户偏好。
- 默认只维护 `.light` / `.dark` class；Vant 4 等需要 `lightClass` / `darkClass` 显式开启。

### 3.2 持久化格式与边界

- storage 存原始字符串 `"auto"` / `"light"` / `"dark"`，不做 JSON 序列化。
- **read-time writeDefaults**：读取时 key 不存在会**同步**把 `initialValue`（`useEnvironment` 内部固定 `"auto"`）写回 storage，在 `useColorMode` 返回前完成；`useEnvironment` 初始化失败回滚依赖这个时机。
- **非法存量值**：storage 里的值不在三值内时回落到 `initialValue`，**不采用也不改写**该数据（不会把未知数据覆盖掉）。
- **非法写入**：setter 传入非法值直接忽略，不写 storage；`initialValue` 本身非法时回落 `"auto"`。
- 每次 storage 写入后会尝试派发合成 `StorageEvent` 通知同文档其他监听者；`StorageEvent` 构造器不可用或抛错时静默跳过。
- 写入通过 `watch(store, write, { flush: "pre" })` 异步完成（微任务）；需要在写入后断言 storage 时等待一次 `nextTick()`。

### 3.3 跨标签页同步

- 只监听 `window` 的 `storage` 事件，要求 **`storageArea` 与 `storageKey` 同时匹配**；默认开启，可用 `useColorMode({ listenToStorageChanges: false })` 关闭（`useEnvironment` 内部始终开启）。
- 其他标签页 `clear()` 派发 `key === null`：本地回到 `initialValue`，且**不回写 storage**（storage 保持为空）。
- 其他标签页 `removeItem` 导致 `newValue === null` 或 `newValue` 非三值时，同样回到 `initialValue`。
- `newValue` 与当前内存值相同时直接跳过，避免本文件派发的合成事件回流成回写风暴。
- 跨标签页同步用内部 `pendingExternalValue` 抑制一次回写：外部事件（含 `key === null`）只改内存，不回写 storage；若外部事件同步后本地在回写前又改成不同值，则照常把最新值写回。

### 3.4 禁用过渡

- `disableTransition` 默认 `true`：切换主题时注入临时 `<style>` 把整页过渡压掉（`*` / 伪元素 `transition: none !important`），读一次 `getComputedStyle(...).opacity` 强制重排后移除临时样式。
- 样式注入失败时退化为「带过渡地切换」，class 仍然正确；`getComputedStyle` 抛错、`head.removeChild` 抛错都不会残留临时 `<style>`。
- `disableTransition: false` 时直接切 class，不注入临时样式。

### 3.5 直接使用 useColorMode

`useEnvironment` 内部在 detached `effectScope` 中创建 `useColorMode({ storageKey, initialValue: "auto", emitAuto: true })`。业务直接调用时注意：

| 选项 | 默认值 | 说明 |
| --- | --- | --- |
| `storageKey` | `"vueuse-color-scheme"` | 持久化 key；非字符串 / 空串回落默认 key |
| `initialValue` | `"auto"` | storage 无值时使用的主题；非法值回落 `"auto"` |
| `emitAuto` | `false` | `true` 时读回原始 `"auto"`；`false` 时返回解析后的 `"light"` / `"dark"` |
| `storage` | `window.localStorage` | 自定义后端；需具备 `getItem` / `setItem` / `removeItem` 方法且不是数组，非法 / 抛错 / revoked Proxy 按不可用处理 |
| `listenToStorageChanges` | `true` | 是否监听跨标签页 `storage` 事件 |
| `disableTransition` | `true` | 切换主题时是否禁用 CSS 过渡 |

- 布尔选项只认严格 `boolean`，非布尔值回退默认（`"false"` 不会被当成 `true` 或 `false`）。
- **请在模块 / 应用级作用域创建**：在组件 `setup()` 内创建时，组件卸载后持久化与 `<html>` 同步都会停止；dev 构建下同一模块只 `console.warn` 一次，生产静默。
- **异常边界**：`document.querySelector("html")` 及其后的 `classList` 操作异常**向上抛**（`useEnvironment` 的初始化回滚依赖它）；storage 读写、合成 `StorageEvent`、禁过渡 `<style>` 注入 / 摘除与 `getComputedStyle` 的异常全部吞掉。
- **SSR 降级**：无 `window` / `document` 时默认退化为纯内存 ref（不读写 `localStorage`、不监听、不抛错、写入只改内存）；若显式传入合法的自定义 `storage`，仍会读写该后端，但不会注册跨标签页监听，也不会写 `<html>`。
- 与 VueUse 的差异（未实现的选项清单）见 [API](./API.md#与-vueuse-的差异)。

## 4 横竖屏与视口状态

### 4.1 判定规则

`resolveOrientation(input?)` 接收 `{ screenType?, legacyWindowOrientation?, width, height }`，返回 `{ value, source }`：

1. `width` / `height` 都是有限正数时以 viewport 为准：
   - 与 `screen.orientation` 推断一致 → `source: "screen"`；
   - 否则与 `window.orientation`（`±90` / `±270` 为横屏）一致 → `source: "window.orientation"`；
   - 都冲突 → `source: "viewport"`。
2. viewport 不可用时回退 orientation API（`screen` 优先于 `window.orientation`）。
3. 三者都读不到 → 返回 `"portrait"` + `source: "fallback"`（猜测，不是真实读数）。

```ts
import { resolveOrientation } from "@vueboot/composables/orientation";

resolveOrientation({ width: 390, height: 844 });
// { value: "portrait", source: "viewport" }

resolveOrientation({ screenType: "landscape-primary", width: 390, height: 844 });
// { value: "portrait", source: "viewport" } —— 过期的 screen.orientation 不覆盖真实视口
```

- `screen.orientation.type` 支持 `portrait-primary` / `portrait-secondary` / `portrait` 与 `landscape-primary` / `landscape-secondary` / `landscape`；其他值忽略。
- `window.orientation` 只接受有限数字：`Math.abs(value) === 90 || 270` 为横屏，其余（含 `180`）为竖屏；非数字 / `NaN` / `Infinity` 忽略。
- `width` / `height` 只接受有限正数；`0`、负数、非数字、`NaN` / `Infinity` 均视为 viewport 不可用。
- 入参兜底（0.5.0 / 0.6.1 / `1.0.0`）：`null` / 非对象 / 数组 / 单字段 getter 抛错按字段不可用处理，不抛原生 `TypeError`；签名允许省略尺寸并直接传 `null`。

### 4.2 视口尺寸来源

- 只从 `window.innerWidth` / `documentElement.clientWidth` 读取，先读 `innerWidth`，为 `0` / 非有限数字 / 抛错时回退 `clientWidth`，最后为 `0`；高度同理。
- **不使用 `screen.width/height` 物理尺寸**：两者单位与语义不同，混用会把方向判错。
- `0` 是合法状态（预渲染、隐藏容器、`display: none`、首帧、SSR），此时方向可回退 orientation API，不会臆造尺寸。
- 首次初始化时会补读一次视口（`rt.refreshViewport()`），修正预渲染 / 隐藏容器 / 首帧读到的旧值，不需要等下一次 `resize`。
- `document.documentElement` 或 `innerWidth` / `innerHeight` getter 抛错时按不可用处理（`1.0.0`），不中断初始化。

### 4.3 DOM 副作用

初始化后内部 watcher 把结果写到 `<html>`：

| 目标 | 值 |
| --- | --- |
| `data-theme` | `"dark"` / `"light"` |
| `data-orientation` | `"portrait"` / `"landscape"` |
| `data-orientation-source` | `"screen"` / `"window.orientation"` / `"viewport"` / `"fallback"` |
| `style.color-scheme` | `"dark"` / `"light"` |
| class | `.light` / `.dark`（由 `useColorMode` 维护）+ 可选 `lightClass` / `darkClass` |

- 只维护 `<html>` 上的上述属性与 class；`document.querySelector("html")` 由 `useColorMode` 裸调。自 `1.1.0` 起，`document.documentElement` 读取抛错或 `dataset` / `style` / `classList` 任一项读写抛错时只跳过该项写入，其余副作用与 watcher 继续执行；`lightClass` / `darkClass` 的 `classList.toggle` 失败同样降级跳过并 dev 告警。
- 每次 `resize` 合帧都会赋新视口对象，watcher 按引用触发，因此即使尺寸未变也会重写一次 `<html>` 属性（值相同）。

## 5 响应式与更新时机

| 触发源 | 更新的状态 | 更新方式 |
| --- | --- | --- |
| `window.resize` | `width` / `height` / 方向相关字段与 `<html>` 属性 | `requestAnimationFrame` 合帧后重读视口，每帧最多读一次布局；无 rAF、getter 抛错或 rAF 调用抛错（`1.1.0`）时降级 `setTimeout(…, 16)`，回调时间戳用 `Date.now()` |
| `visualViewport.resize` | 同上 | 同样合帧；`visualViewport` 不存在或读取抛错时不挂监听 |
| `window.orientationchange` | 同上 | 立即重读一次，再延迟 **120ms** 补读（iOS 尺寸更新可能晚于事件）；连续事件只保留最后一次定时器 |
| `window.pageshow` | 同上 + `UserAgentState` | 重读视口 / 方向（立即 + 120ms 补读），并重新解析 UA（BFCache 恢复、页面返回） |
| 系统亮暗模式切换 | `isDark` / `colorTheme` / `<html>` 属性 | `matchMedia("(prefers-color-scheme: dark)")` 的 `change` 事件 |
| 其他标签页修改主题 | `colorMode` / `isDark` / `.light` / `.dark` class | `useColorMode` 的跨标签页 `storage` 同步 |
| `env.setThemeMode()` | 同上 | 唯一主题写入口 |
| `ua.refreshUserAgent()` | `UserAgentState` 全部字段 | 同步替换快照，返回的 Promise 在 UA-CH 补写后 resolve |
| UA-CH 异步补写 | 仅 `osVersion` | 首次解析后补写被冻结的 Android 版本；快照已被新一次刷新替换时放弃写入 |

补充：

- 监听在**首次初始化**时注册，挂在包内部 detached `effectScope` 上，调用方组件卸载不会移除，也不需要手动清理。
- `resize` / `visualViewport.resize` 不使用 120ms 补读；120ms 补读只挂在 `orientationchange` / `pageshow`。
- UA 不做持续观测；`parseUserAgent` 的 `screenShortSide` 只在解析时采样一次，窗口缩放不会重算 UA 形态字段。
- 无 DOM（SSR / Node）时不注册任何监听，状态保持静态默认值。

## 6 初始化失败、回滚与存储清理

`setupEnvironment()` 与 `useEnvironment()` 都会触发首次初始化（懒创建 `useColorMode`、watcher 与 DOM 同步）。初始化过程：

1. 读取并冻结配置（`storageKey` / `lightClass` / `darkClass`）；先快照 `storageKey` 的原始值（`null` 表示确实不存在，`undefined` 表示读不到 / 不确定）。
2. 创建 / 复用 runtime（视口、方向、媒体查询监听）；首次补读一次视口（`rt.refreshViewport()`）。
3. 在 detached `effectScope(true)` 中创建 `useColorMode`、内部 computed、`state` 与 watcher，立即应用一次 `<html>` 属性。
4. 只有成功后才置位 `initialized = true`。

**失败回滚**（例如受限 WebView 中 `document.querySelector("html")` 抛错）：

- 停止并清空 `environmentScope`、`colorMode` / `isDark` / `state` / `stopEnvironmentWatch` 与 class 配置；
- **不置位** `initialized`，然后**原样 rethrow** 原始异常（不包装成通用错误）；
- 环境恢复后再次调用 `useEnvironment()` 会重新初始化并可成功（`use-environment-init-recovery.test.ts` 覆盖）；
- 清理本次 `useColorMode` 在读取阶段写回的默认主题值：仅当「初始化前快照为 `null`（确实不存在）且失败后 key 存在」才 `removeItem`；初始化前已有用户主题值或状态未知（Safari 隐私模式 / 读不到 / SSR）时一律不删；
- runtime 已创建则保留（监听跨初始化失败存活是既有语义）。

## 7 SSR 降级

- `canUseDOM`（`window` + `document` 同时存在）在模块加载时确定，为 `false` 时不访问 DOM、不注册监听。
- 初始状态：`width` / `height` 为 `0`，`orientation` 为 `undefined`，`angle` 为 `0`，`orientationSupported` 为 `false`，`resolvedOrientation` 为 `"portrait"`，`orientationSource` 为 `"fallback"`。
- 主题默认退化为纯内存 ref：不读写 `localStorage`、不碰 `<html>`、不抛错（显式传入合法自定义 `storage` 时仍读写该后端，但不注册监听）。
- 服务端首屏不要依赖 `isMobile` / `isPortrait` 决定渲染分支，否则会出现 hydration 不一致；需要按请求判断时使用纯函数子路径，再把结果传给客户端。
- 模块级状态在同一 Node 进程内共享，不是每请求隔离；需要请求级主题时不要依赖本模块。

## 8 HMR 清理

- 首次创建 runtime 时注册 `import.meta.hot?.dispose`：移除 window / visualViewport / matchMedia 监听（`mediaScope.stop()`）、清理 `orientationchange` / `pageshow` 的 120ms 定时器与 rAF 回调、停止环境 watcher 与 `environmentScope`。
- 模块级 `preferredDark` 由 detached `mediaScope` 持有，`hot.dispose` 必须 `mediaScope.stop()`，否则 HMR 每次重挂一个 `matchMedia` 监听。
- 懒初始化保证 import 期不注册 HMR dispose，只有真正创建 runtime 后才挂。

## 9 落地推荐与边界提醒

- **先 `setupEnvironment()` 再首次 `useEnvironment()`**；插件方式 `app.use(ComposablesPlugin, options)` 只能在安装时传 options。
- **同源多个应用使用不同 `storageKey`**，避免主题互相串；旧版本升级可传 `"h5.color-mode"` 保留用户偏好。
- **第三方 UI class 传单个 class 名**：`"van-theme-dark"` 而不是 `".van-theme-dark"` 或 `"van-theme-dark other"`。
- **不要解构状态、不要写 `.value`、`watch` 传 getter**。
- **`useColorMode()` 不要在组件 `setup()` 内随意创建**：组件卸载后持久化与 `<html>` 同步停止；dev 构建仅告警一次。
- **SSR 只用纯函数做请求级判断**，客户端首屏避免按设备分支渲染。
- **主题相关 CSS 依赖 `.light` / `.dark` 与 `html[data-theme]` / `data-orientation`**；本包默认只维护 `.light` / `.dark`，不会自动写第三方 UI class，需要时通过 `lightClass` / `darkClass` 显式开启。
- **视口为 `0` 属正常降级态**，不要把它当作真实设备尺寸；需要物理尺寸请直接读 `window.screen`。
- **初始化失败可重试**：捕获错误后等待环境恢复再调 `useEnvironment()`；不要吞掉原始异常。