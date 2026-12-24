<p align="center">
  <img src="assets/logo.svg" width="112" height="112" alt="VueBoot logo" />
</p>

<h1 align="center">VueBoot</h1>

<p align="center">
  <a href="https://github.com/ygzhang-lab/vueboot/actions/workflows/ci.yml"><img src="https://github.com/ygzhang-lab/vueboot/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/ygzhang-lab/vueboot" alt="License" /></a>
  <img src="https://img.shields.io/badge/module-ESM%20only-f9a03c" alt="ESM only" />
  <img src="https://img.shields.io/badge/Vue-3-42b883" alt="Vue 3" />
  <a href="https://ygzhang-lab.github.io/vueboot/"><img src="https://img.shields.io/badge/demo-online-42b883" alt="Online Demo" /></a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@vueboot/http"><img src="https://img.shields.io/npm/v/@vueboot/http?label=%40vueboot%2Fhttp" alt="@vueboot/http" /></a>
  <a href="https://www.npmjs.com/package/@vueboot/event"><img src="https://img.shields.io/npm/v/@vueboot/event?label=%40vueboot%2Fevent" alt="@vueboot/event" /></a>
  <a href="https://www.npmjs.com/package/@vueboot/composables"><img src="https://img.shields.io/npm/v/@vueboot/composables?label=%40vueboot%2Fcomposables" alt="@vueboot/composables" /></a>
  <a href="https://www.npmjs.com/package/@vueboot/mapper"><img src="https://img.shields.io/npm/v/@vueboot/mapper?label=%40vueboot%2Fmapper" alt="@vueboot/mapper" /></a>
  <a href="https://www.npmjs.com/package/@vueboot/helper"><img src="https://img.shields.io/npm/v/@vueboot/helper?label=%40vueboot%2Fhelper" alt="@vueboot/helper" /></a>
</p>

VueBoot 是面向 Vue 3 **项目搭建的基础能力层**：把每个业务项目都会重写一遍的 HTTP 会话、事件总线、环境状态、接口字段适配和通用工具函数，收敛成五个边界清晰、可按需安装的 ESM 包。

VueBoot 不提供 UI，不绑定状态管理，也不包含任何业务代码——只解决跨项目重复出现的基础设施问题。

## 目录

- [解决什么问题](#解决什么问题)
- [包一览](#包一览)
- [安装](#安装)
- [快速上手](#快速上手)
- [子包介绍](#子包介绍)
  - [@vueboot/http — 状态化 HTTP 客户端（会话事件、状态、持久化与刷新管理）](packages/http/README.md)
  - [@vueboot/event — 类型安全事件总线](packages/event/README.md)
  - [@vueboot/composables — Vue 3 主题 / 横竖屏 / User-Agent 与 HTTP 请求封装](packages/composables/README.md)
  - [@vueboot/mapper — 零依赖纯函数取值与实体映射](packages/mapper/README.md)
  - [@vueboot/helper — 验证 / 字符串 / 数字 / 对象 / 颜色等通用工具函数](packages/helper/README.md)
- [示例项目](#示例项目)
- [设计原则](#设计原则)
- [开发](#开发)
  - [测试覆盖率](#测试覆盖率)
- [版本与发布](#版本与发布)

## 解决什么问题

| 常见痛点                                                                       | VueBoot 的做法                                                        |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| 每个项目重写 JWT 适配 token 状态管理：并发重复刷新、刷新失败递归 401、登出竞态、循环依赖 | `@vueboot/http` 内置单飞刷新、版本守卫、冷却与重放上限                |
| 事件管理分散、卸载忘记 `off`，监听器泄漏、重复触发                             | `@vueboot/event` 基于 `EffectScope` 自动清理，并支持多 App / SSR 隔离 |
| 主题、横竖屏、UA 判断散落在各页面，SSR 下访问 `window` 报错                    | `@vueboot/composables` 提供模块级单例和 DOM 安全降级                  |
| 后端字段名不稳定，到处写 `a ?? b ?? c` 和类型判断                              | `@vueboot/mapper` 用候选键 + 类型回退 + 错误聚合统一适配              |
| 到处手写 `isEmpty` / 格式校验 / 断言 / 命名转换 / 深拷贝合并 / 区间判断 / 颜色计算 | `@vueboot/helper` 提供零依赖纯函数，具名导入可 tree-shake             |

## 包一览

| 包                                                       | 能力                                                                  | 必需 peer | 说明                  | Tree-shaking |
| -------------------------------------------------------- | --------------------------------------------------------------------- | --------- | --------------------- | ------------ |
| [`@vueboot/http`](packages/http/README.md)               | 基于 Axios 的状态化 HTTP 客户端：JWT / API-KEY 认证、会话事件、持久化、跨 Tab 与刷新管理 | `axios`   | 不依赖 Vue            | 支持         |
| [`@vueboot/event`](packages/event/README.md)             | 类型安全事件总线 + Vue 插件 + EffectScope 自动清理 + 多 App / SSR 隔离 | `vue`     | 核心零第三方依赖      | 支持         |
| `@vueboot/event/core`                                    | 纯事件管理器（无 Vue 依赖）                                           | 无        | 从子路径导入          | 支持         |
| [`@vueboot/composables`](packages/composables/README.md) | Vue 3 主题 / 横竖屏 / User-Agent 与 HTTP 请求封装                     | `vue`     | 模块级只读单例        | 支持         |
| `@vueboot/composables/user-agent`                        | 纯 UA 解析 / 版本工具（无 Vue 依赖，DOM 访问有守卫）                   | 无        | 从子路径导入          | 支持         |
| `@vueboot/composables/orientation`                       | 纯方向判定（无 Vue / DOM 依赖）                                       | 无        | 从子路径导入          | 支持         |
| `@vueboot/composables/environment`                       | 主题 / 横竖屏 / 视口状态的窄入口                                      | `vue`     | 从子路径导入          | 支持         |
| `@vueboot/composables/use-user-agent`                    | UA 响应式状态的窄入口                                                 | `vue`     | 从子路径导入          | 支持         |
| `@vueboot/composables/use-http`                          | Axios 请求封装（`useHttp` / `useHttpPromise`，`useSyncHttp` 为 1.x 弃用别名） | `vue`、可选 `axios` | 从子路径导入 | 支持    |
| [`@vueboot/mapper`](packages/mapper/README.md)           | 零依赖纯函数取值与实体映射                                            | 无        | 可独立用于 Node / SSR | 支持         |
| [`@vueboot/helper`](packages/helper/README.md)           | 零依赖断言 / 验证 / 字符串 / 数字与格式化 / 随机 / 对象 / 函数 / 颜色工具 | 无        | 可独立用于 Node / SSR | 支持         |

五个包互不 import，可单独安装、单独 tree-shake。版本号通过 Changesets `fixed` 保持同步，不提供聚合包（原因见[设计原则](#设计原则)）。

## 安装

按需安装，互不牵连：

```bash
# HTTP 会话
pnpm add @vueboot/http axios

# 事件总线
pnpm add @vueboot/event vue

# 环境 / UA 响应式状态（同时包含纯函数子路径）
pnpm add @vueboot/composables vue

# 字段映射
pnpm add @vueboot/mapper

# 通用工具函数
pnpm add @vueboot/helper
```

也可以一次装齐五个包，版本由 Changesets `fixed` 保持同步：

```bash
pnpm add @vueboot/http @vueboot/event @vueboot/composables @vueboot/mapper @vueboot/helper axios vue
```

装齐后仍从各自的包导入：没有 `@vueboot/core` 之类的聚合入口，原因见[设计原则](#设计原则)。

```ts
import { createHttp } from "@vueboot/http";
import { useEvent } from "@vueboot/event";
import { useEnvironment } from "@vueboot/composables";
import { Mapper } from "@vueboot/mapper";
import { isEmpty, camelCase } from "@vueboot/helper";
```

> `@vueboot/composables/user-agent` / `orientation` / `environment` / `use-user-agent` / `use-http` 是
> `@vueboot/composables` 的子路径入口，安装主包后按子路径导入即可，不要再单独安装：
>
> ```ts
> import { parseUserAgent } from "@vueboot/composables/user-agent";
> import { resolveOrientation } from "@vueboot/composables/orientation";
> import { useUserAgent } from "@vueboot/composables/use-user-agent";
> import { setupHttp, useHttp } from "@vueboot/composables/use-http";
> ```

## 快速上手

```ts
// HTTP：一次装配，得到请求实例与会话
import { createHttp } from "@vueboot/http";

const { http, session } = createHttp({
  baseURL: "/api",
  storage: { key: "app.auth", strategy: "same" },
  refresh: async ({ http, refreshToken, signal }) => {
    const { data } = await http.post(
      "/auth/refresh",
      { refreshToken },
      { signal, skipAuth: true },
    );
    return { accessToken: data.access_token, refreshToken: data.refresh_token };
  },
});

await session.restore();
// tokens 来自登录接口的字段适配，形如 { accessToken: "..." }
session.login(tokens);
```

```ts
// 事件：组件内自动清理，组件外手动管理
import { EventPlugin, useEvent, eventBus } from "@vueboot/event";

// app 为已创建的 Vue 应用实例
app.use(EventPlugin);

// useEvent 必须在组件 setup 同步阶段调用，卸载时才自动 off
useEvent("user:update", (user) => console.log(user));
// user 为事件 payload
eventBus.emit("user:update", user);
```

```ts
// 环境
import { useEnvironment, useUserAgent } from "@vueboot/composables";

const env = useEnvironment();
const ua = useUserAgent();

env.isPortrait; // boolean，已解包，不要写 .value
ua.isWeChat;
```

```ts
// 映射
import { MapperQuery, Mapper } from "@vueboot/mapper";

// api 为接口返回的原始对象
const name = MapperQuery(api)
  .keys("nickname", "name", ["user", "displayName"])
  .string("匿名");

const card = Mapper.define({
  cardId: Mapper.integer().required(),
  isLimit: Mapper.bool(),
});
```

```ts
// 通用工具函数
import { isEmpty, isEmail, camelCase, rangeClamp, assertToInteger } from "@vueboot/helper";

isEmpty("  "); // false —— 空白字符串不算空
isEmail("dev@example.com"); // true
camelCase("user_profile-name"); // "userProfileName"
rangeClamp(120, 0, 100); // 100
assertToInteger("42", { coerce: true }); // 42，断言失败按约定抛 TypeError / RangeError
```

各包完整 API、选项和边界条件见对应子包的接口文档（五个包统一位于
`packages/<name>/docs/API.md`，并附带 `docs/design.md` 与各主题专题文档、`docs/CHANGELOG.md`，
随 npm 产物发布）；用户用法与快速开始看各包 `README.md`。

## 子包介绍

| 包                     | 一句话介绍                                                                                                                                                                                                         | 文档                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `@vueboot/http`        | 以 `createHttp` 单入口装配 Axios：JWT / JWT + API-KEY / API-KEY 三种认证组合、单飞刷新与重放安全、三种持久化策略、跨 Tab 同步与 Web Locks 刷新单飞、响应解包、错误归一化、只读会话视图（`0.9.0`）；`refresh` 可省略，未配置时仅做注入与持久化。 | [用法](packages/http/README.md) · [API](packages/http/docs/API.md)               |
| `@vueboot/event`       | 零第三方依赖的核心 + Vue 插件：`useEvent` / `useEventOnce` 随组件卸载自动清理，`eventBus` 支持组件外手动管理，多 App / SSR 可隔离，`@vueboot/event/core` 可在非 Vue 环境使用。 | [用法](packages/event/README.md) · [API](packages/event/docs/API.md)         |
| `@vueboot/composables` | 模块级只读响应式环境状态：`useEnvironment` 管理主题（含跨标签页同步）与横竖屏，`useUserAgent` 解析系统 / 浏览器 / App 容器；另提供 `use-http` 子路径的 `useHttp` / `useHttpPromise` 请求封装，并附无 Vue 依赖的纯函数入口。 | [用法](packages/composables/README.md) · [API](packages/composables/docs/API.md) |
| `@vueboot/mapper`      | 零依赖纯函数取值与实体映射：候选键按序回退、类型不符自动兜底、原型链安全、`MapperError` 聚合全部问题，链式与声明式两套入口行为一致。                                                                               | [用法](packages/mapper/README.md) · [API](packages/mapper/docs/API.md)       |
| `@vueboot/helper`      | 零依赖工具函数：断言（带类型收窄与 `assertTo*` 返回包装，支持严格 JSON 数字 `coerce`）、空值与格式校验（含邮箱、URL、手机号、身份证、信用代码）、ASCII 命名转换、文本清理脱敏、数字区间与精度、金额 / 字节 / K·W 格式化、随机字符串 / 随机整数与浮点（`randomIntegerWith` / `randomFloatWith`）、深拷贝合并、防抖节流、布尔转换、MIME 映射与颜色工具（HEX / rgb 解析、OKLCH 调整、对比度与色差）。 | [用法](packages/helper/README.md) · [API](packages/helper/docs/API.md)     |

## 示例项目

- [Vant 移动端骨架](example/vueboot-vant-skeleton/README.md)：Vite 7 + Vue 3 + Vue Router + Pinia + Vant 4，
  接入全部五个 `@vueboot/*` 包（`^1.0.0`）：会话恢复、`invalid.recoverable` 分级与降级登录态、
  JWT 刷新与跨 Tab 单飞、类型化事件、Mapper 适配、Helper 工具、`vite-plugin-mock` 路由，
  以及 Node 环境下的 HTTP 适配层单测。
  **在线 Demo**：<https://ygzhang-lab.github.io/vueboot/>（演示账号 `demo` / `vueboot`，接口由浏览器端 mock 模拟，
  内置包介绍页与五个子包介绍页）。

## 设计原则

- **包边界独立**：包之间不互相 import；peer 依赖只声明本包真正需要的。
- **不提供聚合包**：聚合包只能靠跨包 re-export 实现，会直接违反「包之间不互相 import」；
  而且会让只用 `@vueboot/http` 的项目连带引入 Vue 与 `@vueboot/composables` 的单例状态。
  统一入口放在本 README：按包导入；需要无框架依赖的能力或更窄的入口时走
  `@vueboot/event/core`、`@vueboot/composables/user-agent`、`@vueboot/composables/orientation`、
  `@vueboot/composables/environment`、`@vueboot/composables/use-user-agent`、
  `@vueboot/composables/use-http` 子路径。
- **ESM only**：不产出 CJS，不引入 Node 内置模块。
- **SSR / DOM 安全**：访问 `window` / `document` / `navigator` / `localStorage` 前必须守卫。
- **不含应用层代码**：不依赖业务项目、API 层、配置、日志实现、视图或 store。
- **行为可预期**：刷新、派发、映射等核心路径都有明确的不变量与测试覆盖。
- **中文文档 + 英文运行时文案**：文档、注释与测试描述使用简体中文；运行时抛出的错误 `message`、`MapperError.issues` 文案与开发期告警统一使用英文，便于跨语言日志聚合与检索。

## 开发

```bash
pnpm install
pnpm typecheck     # 所有包
pnpm test          # 所有包（Vitest，node 环境）
pnpm build         # 所有包（tsup → dist）
```

### 测试覆盖率

```bash
pnpm test:coverage  # 报告输出到 coverage/，低于阈值（见 vitest.config.ts）会失败
```

最近一次全量结果（67 个测试文件 / 1645 条用例）：

| 包 | 语句 | 分支 | 函数 | 行 |
| --- | --- | --- | --- | --- |
| [`@vueboot/composables`](packages/composables/README.md) | 97.35% | 96.97% | 98.73% | 98.29% |
| [`@vueboot/mapper`](packages/mapper/README.md) | 99.25% | 98.16% | 99.09% | 99.37% |
| [`@vueboot/event`](packages/event/README.md) | 100% | 100% | 100% | 100% |
| [`@vueboot/helper`](packages/helper/README.md) | 99.44% | 99.32% | 100% | 100% |
| [`@vueboot/http`](packages/http/README.md) | 98.71% | 95.31% | 98.91% | 99.64% |
| **全部** | **98.68%** | **97.08%** | **99.14%** | **99.39%** |

数字会随测试变化，以命令输出为准。

## 版本与发布

- 五个包通过 Changesets `fixed` 配置保持**同一版本号**（lockstep）。
- 当前版本为 `1.1.2`：`@vueboot/composables` 将 Promise 风格 HTTP 入口更名为 `useHttpPromise`（`useSyncHttp` 保留为 `@deprecated` 兼容别名），并完善 `useUserAgent` 的 `focus` / `visibilitychange` 自动刷新与微信桥接异步复核（`isWeChat` 只认 UA 的 `MicroMessenger`，3 秒超时未检测到桥接置 `false`）；其余四包随 `fixed` 组同步版本，无功能变更（`helper` 仅内部整理）。五个包均无破坏性变更、不新增公开接口、不改函数签名、不收紧已接受入参；详见 [CHANGELOG.md](./CHANGELOG.md) 与各包 `docs/CHANGELOG.md`。
- 自 `1.0.0` 起公开接口与函数签名冻结，进入 `1.x` 维护状态：仅做维护和迭代优化（向后兼容的修复、文档与测试完善及非破坏性优化）；详见 [CHANGELOG.md](./CHANGELOG.md)。
- 自动发布（Changesets PR 模式）：
  1. 改动后执行 `pnpm changeset`，提交并 push `main`；
  2. [Release workflow](.github/workflows/release.yml) 创建 / 更新「Version Packages」PR；
  3. review 版本与 CHANGELOG 后合并（发布说明同步更新到根 [CHANGELOG.md](./CHANGELOG.md) 与各包 `docs/CHANGELOG.md`）；
  4. workflow 自动发布五个包并打版本 tag。
- 认证使用 npm Trusted Publishing（OIDC），五个包分别在 npm 包设置中绑定
  `ygzhang-lab/vueboot` 与 `release.yml`；CI 不需要 `NPM_TOKEN`。
- 本地手动兜底：

```bash
pnpm changeset
pnpm version-packages
pnpm build
npm login --registry https://registry.npmjs.org/
pnpm release       # pnpm -r publish --access public
```

- 发布目标固定为 npmjs（`publishConfig.registry`）。
- 发布说明见 [CHANGELOG.md](./CHANGELOG.md)。
- 消费者需 Node 18+ / 现代浏览器 / Vite 等 ESM 构建环境。
- 许可证为 [MIT](LICENSE)。
