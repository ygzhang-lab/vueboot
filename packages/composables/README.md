# @vueboot/composables — 主题 / 横竖屏 / User-Agent

← [项目根 README](../../README.md) · [接口参考（API）](./API.md)

把每个项目都要写一遍的环境判断收敛成两行调用：主题（`auto` / `light` / `dark`）、横竖屏、
视口尺寸、以及 UA 解析出的系统 / 浏览器 / App 容器。状态是模块级单例的只读响应式对象，
同时自动把结果同步到 `<html>` 上，CSS 可以直接用。

依赖：`vue` 3.5+、`@vueuse/core` 15+。

| 入口 | 返回 | 作用 |
| --- | --- | --- |
| `useEnvironment()` | `EnvironmentState` | 主题模式、横竖屏、视口宽高 |
| `useUserAgent()` | `UserAgentState` | 系统、设备形态、浏览器、内核、App 容器 |

## 安装

```bash
pnpm add @vueboot/composables vue @vueuse/core
```

## 快速开始

```ts
import { useEnvironment, useUserAgent } from "@vueboot/composables";

const env = useEnvironment();
const ua = useUserAgent();

env.isDark;                  // boolean，跟随系统 + 用户选择后的结果
env.isPortrait;              // boolean，竖屏
env.setThemeMode("dark");    // 写主题：唯一写入口

ua.isWeChat;                 // boolean，是否微信内置浏览器
ua.osName;                   // "Android" | "iOS" | "iPadOS" | ... | null
await ua.refreshUserAgent(); // 主动重新解析（例如切换了桌面/移动模式之后）
```

> 属性已经是解包后的值：模板和脚本里都写 `env.isPortrait` / `ua.isWeChat`，**不要**再写
> `.value`。CSS 侧可以直接用 `html[data-theme="dark"]`、`html[data-orientation="portrait"]`
> 或 `.light` / `.dark` class。

## 使用约定

- **模块级单例，不要解构**：多次 `useEnvironment()` / `useUserAgent()` 返回同一个对象，
  解构（`const { isPortrait } = env`）会丢掉响应性。
- **`watch` 必须传 getter**：`watch(() => ua.isWeChat, cb)`；直接传 `ua.isWeChat` 不会触发。
- **只读 + 单一写入口**：主题只能通过 `env.setThemeMode()` 修改，UA 只能通过
  `ua.refreshUserAgent()` 重新解析，其余属性都由库维护。
- **SSR / Node 只用纯函数**：服务端渲染时状态降级为 0 / false / 竖屏；需要按请求判断时用
  子路径的 `parseUserAgent` / `resolveOrientation`（见 FAQ d）。

## FAQ

**a) 如何自定义主题持久化 key 和 Vant 等框架的亮 / 暗 class？**

用 `setupEnvironment()`，并且**必须在首次 `useEnvironment()` 之前**调用（通常放在应用入口、
`app.mount()` 之前）：

```ts
import { setupEnvironment, useEnvironment } from "@vueboot/composables";

setupEnvironment({
  storageKey: "my-app-color-mode", // 默认 "vueboot-color-mode"
  lightClass: "van-theme-light",   // 默认不写任何第三方 class
  darkClass: "van-theme-dark",     // Vant 4 用户按需开启
});

app.mount("#app");
```

默认只维护 `.light` / `.dark` 两个 class；需要兼容旧版本时传
`storageKey: "h5.color-mode"` 可保留用户已保存的主题。

**b) 为什么初始化之后再调用 `setupEnvironment()` 不生效？**

`storageKey` / `lightClass` / `darkClass` 在首次初始化时读取一次，之后固定——这样配置不会
中途变化，也避免 import 自身就产生存储副作用。初始化之后调用带 options 的
`setupEnvironment()` 会被忽略，dev 构建下会 `console.warn` 提示（生产构建静默、不抛错）。

**c) 为什么 `watch` 不触发 / 为什么不能解构？**

两者是同一个原因：状态对象是 `readonly(reactive(...))`，属性访问即求值。解构会把值复制成
普通布尔，`watch` 直接传值则拿到的是一次性快照。正确写法：
`watch(() => ua.isWeChat, cb)`。

**d) 服务端怎么做 UA / 方向判断？**

用不依赖 Vue 与 DOM 的纯函数子路径，显式把请求信息传进去：

```ts
import { parseUserAgent } from "@vueboot/composables/user-agent";

const ua = parseUserAgent({ userAgent: req.headers["user-agent"] ?? "" });
```

方向判断同理：`import { resolveOrientation } from "@vueboot/composables/orientation"`，
传入 `screenType` / `window.orientation` / 视口宽高即可。注意首屏不要用 `isMobile` 决定
渲染分支，否则会出现 hydration 不一致。

**e) 为什么 `width` / `height` 会是 `0`？**

视口尺寸只从 `window.innerWidth` / `documentElement.clientWidth` 读取，读不到时保持 `0`
（预渲染、隐藏容器、`display: none`、SSR），不会用 `screen` 的物理尺寸代替——两者语义
不同，混用会把方向判错。`0` 是合法状态，此时方向会退回到 orientation API 判断。

## 延伸阅读

- [接口参考（API）](./API.md)：完整字段表、DOM 副作用与时序、UA 解析规则、版本工具语义。
- [项目根 README](../../README.md)：四个包的定位、安装与设计原则。