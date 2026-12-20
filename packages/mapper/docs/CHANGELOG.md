# @vueboot/mapper

← [VueBoot](../../../README.md) · [Mapper 使用指南（README）](../README.md) · [Mapper 接口参考（API）](./API.md)

## 0.9.0

No changes in this release.

## 0.8.0

### Minor Changes

- ba9700d: `int()` / `Mapper.int()` 更名为 `integer()` / `Mapper.integer()`，旧名保留为废弃别名。原计划在 `0.9.0` 移除，但为免破坏性变更，`0.9.0` 实际仍保留该别名，移除留待后续版本。`integer()` 新增 `roundMode` 选项（默认 `trunc`），把浮点数按策略转为整数；`float()` / `Mapper.float()` 新增 `precision` / `roundMode` 精度选项。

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

- a9ee0b3: mapper 入参兜底与文档加固：`options` 传数组显式抛 `TypeError`，Proxy / 抛错 getter 按缺省选项处理；`Field.default()` 与构造器共用默认值归一化（`.map()` 后清除）；`array` / `record` 补齐显式 `null` 的类型签名；`MapperError.issues` 归一化为合法 `{ path, message }`；`optionObject` 使用无原型副本并保留继承选项；补全 JSDoc、校验测试与 API 边界说明。

## 0.6.0

No changes in this release.

## 0.5.0

### Patch Changes

- 0fd5701: 加固全部公共导出函数的入参校验：`null`、`undefined`、错误类型、`Symbol`、畸形对象不再触发原生 `TypeError`，改为文档化的兜底值、显式 `TypeError` 或既有业务错误；补齐每个包对应测试。

## 0.4.2

No changes in this release.

## 0.4.1

### Patch Changes

- df5f444: `MapperQuery` 新增 `required()` 与各值终结器的 `map` 选项（单函数或函数数组）；
  `required` 在所有候选失败时抛 `MapperError`，`map` 在解析后按顺序转换。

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

### Patch Changes

- f54e70d: 关闭 esbuild / tsup 的 sourcemap 输出：四个包的 `dist` 不再附带 `*.js.map`，构建产物不包含任何源码映射或源码文本
  （此前仅去掉 `sourcesContent`，仍会发布行列映射文件）。包体积与发布内容随之收敛。
- f54e70d: 补齐 `main` 字段（指向 `./dist/index.js`）：让忽略 `exports` 的旧解析器（webpack 4、
  旧 Jest resolver）落到确定入口，而不是报 "Cannot find module"。

## 0.2.0

No changes in this release.
