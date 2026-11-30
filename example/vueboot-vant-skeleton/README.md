# VueBoot Vant Skeleton

VueBoot 0.3.x 的移动端骨架示例：Vite 7 + Vue 3（Composition API）+ Vue Router + Pinia + Vant 4。
四个 `@vueboot/*` 包均从 npm 安装（`^0.3.0`），不使用 monorepo 内的 workspace 软链。

## 快速开始

```bash
cd example/vueboot-vant-skeleton
pnpm install
pnpm dev
```

- 开发地址：<http://localhost:5174>
- 演示账号：`demo` / `vueboot`
- 其他命令：`pnpm build`、`pnpm preview`、`pnpm typecheck`

> 本目录是独立项目，依赖与锁文件都在目录内。根目录的 `pnpm-workspace.yaml` 只包含
> `packages/*`，因此这里的 `@vueboot/*` 会解析到 npm 上的 0.3.x 版本。

## 这个示例演示了什么

| 能力 | 所在位置 | 说明 |
| --- | --- | --- |
| HTTP / 会话 | `src/api/http.ts` | `createHttp` 一次装配 `http`、`refreshHttp`、`session`；响应信封自动解包 |
| JWT 刷新 | `src/api/http.ts` | 视图传入 `refresh` 回调，插件负责 401 / 临期刷新、并发去重与重放 |
| 启动恢复 | `src/main.ts` | 挂载前 `session.restore()`，路由守卫读取已水合状态 |
| 事件总线 | `src/events.ts`、`src/App.vue` | 类型化 `AppEvents`，`useEvent` / `useEventOnce` 自动清理，事件汇总到启动台 |
| 主题 / 方向 / UA | `src/views/HomeView.vue`、`src/views/ProfileView.vue` | `setupEnvironment` 同步 Vant 暗色 class；`useUserAgent` 展示设备能力 |
| 实体映射 | `src/api/schemas.ts` | `Mapper.define` 用候选键兼容 snake_case / camelCase 的 mock 数据 |
| Mock 路由 | `mocks/` | `vite-plugin-mock` 在开发环境拦截 `/api/*` |

## 目录结构

```text
vueboot-vant-skeleton/
├─ mocks/                 # 开发环境 mock 路由（登录、刷新、资料、通知）
├─ src/
│  ├─ api/                # createHttp 装配 + 接口函数 + Mapper schema
│  ├─ router/             # 路由与登录守卫
│  ├─ stores/             # Pinia：auth 会话、activity 事件账本
│  ├─ views/              # 启动台 / 登录 / 通知 / 我的
│  ├─ App.vue             # 底部导航 + App 级事件监听
│  ├─ events.ts           # 类型化 EventManager
│  └─ main.ts             # 主题初始化、会话恢复、插件安装
├─ vite.config.ts         # Vue、Vant 按需导入、Mock 插件
└─ src/components.d.ts    # unplugin-vue-components 生成的组件类型
```

## Mock 说明

- Mock 仅在 `pnpm dev` 时由 Vite 中间件生效；`pnpm build` 的产物会请求真实 `/api`。
- 登录、刷新、登出、资料、通知分别位于 `mocks/` 下的独立文件，修改后自动重载。
- 通知接口故意返回两套字段命名，用来验证 `@vueboot/mapper` 的候选键与类型回退。

## 接入真实后端

1. 修改 `src/api/http.ts` 的 `baseURL`，或通过 Vite `server.proxy` 转发 `/api`。
2. 按后端信封调整 `unwrap` 的 `isSuccess` / `fields`。
3. 生产环境不再启用 mock；如需联调真实接口，直接 `pnpm build && pnpm preview` 并配置代理。
4. 登录响应字段若与 `src/api/schemas.ts` 不一致，补 `.keys()` 候选键即可，不需要改动视图。

## 版本对齐

示例锁定 `@vueboot/*` 为 `^0.3.0`。四个包通过 Changesets `fixed` 共用版本号，
升级时在 `package.json` 中统一改为同一版本即可。