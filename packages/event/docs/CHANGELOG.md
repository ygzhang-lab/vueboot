# @vueboot/event

## 1.0.0

> 本包随 Changesets `fixed` 组与其他四包同步升至 `1.0.0`。

### Major Changes

- **开发期告警文案统一改为英文**：`warnDev` 输出的 12 条开发期提示（非法 manager / EventManager provide 残缺 / 未 provide 回退全局实例 / 在 EffectScope 外调用 `useEvent` / `useEventOnce` / 非法 app 参数 / 非法 manager 选项 / manager 缺少 `setLogger` / 非浏览器环境未隔离 / mount 后安装插件等）全部改为英文；`console.error` 日志前缀保持英文。开发期提示的触发条件与静默兜底策略不变，文档与测试断言已同步。

### Patch Changes

- 文档与测试整理：
  - `API.md` 与 `CHANGELOG.md` 迁入 `docs/`（`package.json` 的 `files` 改为发布 `dist`、`docs`、`README.md`），新增 `design.md`、`events.md`、`lifecycle.md`、`isolation.md` 专题文档，并重构 README 与 AGENTS。
  - 补强入参兜底与边界测试（Proxy / 抛错 getter、数组冒充对象、活跃指针污染重建、空字符串事件名、`NaN` / `Infinity` 特殊 payload、`once` 与 `clear` 竞态、`console.warn` 缺失、`setLogger` 抛错等），4 个测试文件 / 139 个用例，覆盖率 100%。
  - 修正 `EventPluginOptions` JSDoc 对 `null` manager、`isolate` 未传 manager 时活跃指针懒初始化与 `logger` 非法值处理的描述，补充入口元数据、开发期警告条件、错误对象不脱敏、`off(undefined)` / `clear(undefined)` 的 `undefined` 哨兵边界与带可选参数元组事件的既有类型限制说明。
  - 运行时行为与公开 API 签名不变。

## 0.9.0

No changes in this release.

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

- a9ee0b3: event 入参兜底与文档加固：`isEventManagerLike` / `isEventLogger` / `isAppLike` 与 options 读取对 Proxy / 抛错 getter 异常安全；`EventPlugin` 在 manager 缺少 `setLogger` 时忽略 `logger` 选项并输出 dev 告警；`isAppMounted` 读取失败按未挂载处理；补全公共方法 JSDoc，并明确 `once` 重复注册、`undefined` 事件名哨兵等边界语义。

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

No changes in this release.

## 0.3.3

### Patch Changes

- 8a6824d: `@vueboot/event`：`once` 返回的卸载函数改为复用 `on` 的 O(1) 定向删除，`off(event, handler)` 改为直接遍历 `Set` 边删，去掉快照数组分配；公开 API、派发快照与错误上报语义不变。
- 1457728: 文档分层：每个包的 README 聚焦用户用法与 FAQ，实现级接口细节拆到同目录 API.md，README/API 顶部回链项目根 README；API.md 一并加入各包发布产物（`files`）。

## 0.3.2

No changes in this release.

## 0.3.1

### Patch Changes

- 补齐 `Session` 的运行时导出：`@vueboot/http` 的入口现在把 `Session` 作为值导出，并补 `SessionOptions` / `SessionRefresh` 类型导出，与 `index.d.ts` 保持一致；`createHttp` 产出的 `session` 与 `new Session(options)` 是同一个类，构造参数类型为 `SessionOptions`。
- 收窄 `@vueboot/http` 的装配期 origin 警告：只有 `baseURL` 本身是绝对 / 协议相对地址却解析不出 origin（属配置缺陷）时才提示；相对 `baseURL`（如 `/api`）在没有 `location` 的 node / SSR / 测试环境属正常配置，不再告警。生产构建不输出，且不改变认证头注入行为。

## 0.3.0

### Minor Changes

- 2ac6157: 新增 `@vueboot/event/core` 子路径与 `main` 字段：核心入口只导出 `EventManager` /
  `createEventManager` 与类型，不引入 Vue，便于 Node 脚本、Worker 与纯逻辑层复用；
  `main` 指向 `./dist/index.js`，让忽略 `exports` 的旧解析器也能落到确定入口。

### Patch Changes

- 2ac6157: 修复生产构建仍输出 dev 警告：生产判断改为 `isProductionEnv()`，直接读取 `process.env.NODE_ENV`
  交给打包器替换，不再被 `typeof process` 守卫在浏览器里判成非生产；同一条开发期警告只输出一次
  （`resetDevWarnings` 仅供测试重置）。
- f54e70d: 关闭 esbuild / tsup 的 sourcemap 输出：四个包的 `dist` 不再附带 `*.js.map`，构建产物不包含任何源码映射或源码文本
  （此前仅去掉 `sourcesContent`，仍会发布行列映射文件）。包体积与发布内容随之收敛。

## 0.2.0

### Minor Changes

- 4522306: 安全与行为修复：
  
  - `once` 自移除不再经过 `off` 的全表反查，批量 once 派发从 O(n²) 降为 O(n)
    （20 000 个 once 一次 emit 实测 1 708 ms → 约 10 ms）
  - 错误上报兜底链路（`describeEvent` / `logger.error` / `console.error`）整体容错，
    日志格式化或 `console.error` 抛错不再中断派发
  - 开发环境新增四类警告：`useEvent` / `useEventOnce` 在 EffectScope 外调用、
    组件内未 provide EventManager、`app.mount()` 之后安装插件、非浏览器环境未开启
    `isolate`；生产构建不输出
  - `on` / `eventBus.on` 返回的卸载函数只移除本次注册，不再连带同一 handler 的 once 注册
  - `EventManager` 公开方法绑定 `this`，支持安全解构与作为回调传递
  - peer 依赖从 `vue ^3.5.0` 放宽为 `^3.2.0`，与 README 及实际使用的 API 对齐
  - 发布前 `prepublishOnly` 增加 test / typecheck 校验
  
  ### 迁移提示
  
  - 若此前依赖 `on` 返回的卸载函数连带移除同一 handler 的 once 注册，请改用
    `off(event, handler)`。
  - EffectScope 之外的 dev 警告只做提示，不改变“退化为手动模式”的运行时行为。
