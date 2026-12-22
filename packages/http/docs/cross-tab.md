# 跨 Tab 状态管理

← [VueBoot](../../../README.md) · [HTTP 使用指南（README）](../README.md) · [接口参考（API）](./API.md)

本文说明 `@vueboot/http` 的持久化策略、跨标签页状态同步、Web Locks 刷新互斥，以及 SSR / 隐私模式下的降级行为。

## 存储配置

`createHttp` 的 `storage` 接受 `false`（纯内存，不持久化）或 `SessionStorageOptions`：

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `key` | `string` | `"app.auth"` | 主 key，必须是非空字符串 |
| `refreshKey` | `string` | `` `${key}.rt` `` | `separate` 策略下 refreshToken 的 key，必须是非空字符串 |
| `storage` | `Storage` | `localStorage` | 底层 Web Storage 实例（原生 `localStorage` / `sessionStorage`）；必须实现 `getItem` / `setItem` / `removeItem`。取不到时静默降级为不持久化 |
| `maxAgeMs` | `number` | 30 天 | 持久化兜底有效期；`0` 表示不校验 |
| `strategy` | `"same" \| "omit" \| "separate"` | `"same"` | refreshToken 存放策略 |
| `serializer` | `TokenSerializer` | `jsonTokenSerializer` | 自定义序列化（如加密），必须**同步** |

> 命名注意：这里的 `storage.storage` 是原生 Web Storage 实例；`SessionOptions.storage` 是 `read` / `write` / `subscribe?` 组成的会话适配器，两者同名不同物。使用 `createHttp` 时只配置前者。

### 三种策略

一个 key 里存一个 JSON 快照对象；`accessToken` / `refreshToken` / `expiresAt` 等都是快照里的字段，不是各自独立的 key。

| 策略 | 落盘内容 | 说明 |
| --- | --- | --- |
| `same`（默认） | token 快照整体写入主 key | 简单直接，refreshToken 明文持久化 |
| `omit` | 只落 accessToken，剔除 `refreshToken` / `refreshExpiresAt` | refreshToken 走 httpOnly cookie；自动推导 `cookieMode`（进而 `withCredentials`）；匿名时可用 `probe()` 尝试刷新 |
| `separate` | 快照去掉 refreshToken 写主 key，refreshToken 单独写 `refreshKey` | 主 key 失效时仍可用遗留 refreshToken 恢复；写入 `null` 时两个 key 都删除 |

如何选：

- 默认 / 内部系统：`same`，简单可靠；
- 存在 XSS / 第三方脚本风险、后端支持 httpOnly cookie：`omit` + 后端设置 `httpOnly`、`Secure`、`SameSite` cookie；
- 需要让 refreshToken 生命周期长于 accessToken、又不想整体放在一个 key：`separate`；
- 纯内存（SSR 单次请求、测试、敏感后台）：`false`（此时跨 tab 同步与刷新锁默认关闭）。

```ts
storage: { key: "app.auth", strategy: "same" } // 默认
storage: { key: "app.auth", strategy: "omit" } // refreshToken 交给 httpOnly cookie
storage: { key: "app.auth", strategy: "separate" } // refreshToken 单独存 `${key}.rt`
storage: false // 纯内存
```

### `maxAgeMs` 与 `_savedAt`

- 每次写入附带 `_savedAt = Date.now()`；`_savedAt` 是存储内部元数据，`read()` 返回的快照里会被剔除；
- `maxAgeMs > 0` 时：缺少 `_savedAt`、`now - _savedAt > maxAgeMs`，或 `_savedAt` 比当前时间晚超过 60s（时钟偏移上界，防未来时间戳长期生效）的数据按无效处理；
- `maxAgeMs: 0` 表示完全不校验写入时间；
- 持久化快照必须当作**不可信输入**：同源脚本可以改写它，不能把 storage 内容当作可信会话来源。

### `serializer` 必须同步

`TokenSerializer` 是 `{ serialize(value): string; deserialize(raw: string): unknown }`。必须同步实现：跨 tab 的 `storage` 事件回调需要在回调内同步完成反序列化。加解密交给业务（`serialize` 加密、`deserialize` 解密），失败或格式损坏一律视为无数据。

- `serialize` 必须返回字符串；抛错或返回 `undefined` 都会让本次落盘静默降级（内置 `jsonTokenSerializer` 对 `undefined` / 函数 / Symbol / 循环引用显式抛 `TypeError`）；
- 存储层始终向 `deserialize` 传字符串；内置 `jsonTokenSerializer.deserialize` 额外接受任意值，非字符串返回 `undefined`。

## 跨 Tab 同步

### 触发方式

适配器监听 `window` 的 `storage` 事件（仅其他 tab 写入时触发）：

- 只处理同 key（主 key / `refreshKey`）与 `key === null`（其他 tab 调用 `storage.clear()`）的通知；
- 按 `event.storageArea` 过滤：只处理本适配器绑定的存储区域，`localStorage` / `sessionStorage` 同名 key 不会互相触发；`event.storageArea` 为 `null` 或与其他存储不一致时忽略事件（`1.1.0`）；
- `read()` 与跨 tab 订阅共用同一套读取逻辑（含 `separate` 的遗留 refresh key），因此其他 tab 看到的状态与本 tab 一致；
- **共享范围**：多标签页共享登录态必须使用 `localStorage`（默认）。`sessionStorage` 每个标签页独立，即使在配置里显式传入也不会在 tab 之间同步，只适合单 tab 内刷新保留状态；
- 当前 tab 自己写入不会触发自己的 `storage` 事件，事件只来自其他 tab；同 tab 的状态更新走 `session.on()` / `subscribeView()`。

### 状态合并规则

- 外部快照仅在 `version` **更大**时采纳，旧状态不会把新会话回退；
- 采纳时：之前有 accessToken → 派发 `refresh`；之前无 accessToken → 派发 `login`；`reason` 均为 `"external-sync"`，并清空失败冷却；
- 写入 `null`（外部登出；当前本地仍有 token 时）→ 清空状态并派发 `clear`（`reason: "external-sync"`）；本地本来就是空会话时忽略；
- 旧版本写出的快照可能没有 `sessionId`，本 tab 采纳时补发一个；
- 快照 `version` 取 `max(上一版本 + 1, Date.now())`；跨 tab 冲突检测依赖各端系统时间大致同步。读取到的 `version` 必须是 `< Number.MAX_SAFE_INTEGER` 的安全整数，否则回落为 `0`（`1.1.0` 加固），避免损坏 / 篡改的极大值让版本号饱和、跨 tab 同步永久失效。

```ts
// 两个 tab 共享同一 storage key：tab A 登录后，tab B 收到 login / refresh(external-sync)
session.on("login", (payload) => {
  if (payload.reason === "external-sync") {
    // 同步 Pinia 中的用户镜像或刷新页面数据
  }
});
```

### `sessionId` 与跨账号守卫

- `sessionId` 在 `login` 时生成；`refresh` 保留；`logout` 清除；cookieMode 下首次写入 token（bootstrap / refresh）也会补发；水合旧快照时补发；随快照持久化；
- 请求发送时绑定 `config._sessionId`，刷新返回后若 `sessionId` 变化（跨 tab 重新登录 / 切换账号）则放弃重放，避免拿新账号的 token 执行旧请求；
- 未绑定 `sessionId` 的冷启动请求（发送时没有任何 `Authorization` 头）才允许跟随刷新后的新会话重放；静态 / 请求级 `Authorization` 不算冷启动。

`sessionId` 与 `version` 的完整生成时机、持久化规则与业务使用场景（识别切换账号、丢弃旧身份异步操作结果）见 [Session 状态恢复与管理](./session.md#sessionid-与-version-工作机制)。

## 跨 Tab 刷新单飞（0.7.0 起）

多个 tab 同时过期时，默认启用 Web Locks 做同源同存储的刷新互斥：一个 tab 刷新成功后，其他 tab 在锁内重读到更新的快照，直接采纳、不再发请求。

### 启用条件与锁名

- `Session` 传入了 `storage` 适配器、`refreshLockName !== false`，且环境支持 `navigator.locks`；
- `createHttp` 按 `storage.key` 派生锁名：`vueboot:http:refresh:<key>`（例如 `vueboot:http:refresh:app.auth`），同源下不同 key 的客户端互不阻塞；
- `storage: false` 时默认关闭；显式配置 `refreshLockName` 字符串也不会生效，开发期给出一条提示；
- 单独使用 `Session` 时默认锁名为 `"vueboot:http:refresh"`，可用 `refreshLockName` 覆盖或传 `false` 关闭。

```ts
createHttp({
  baseURL: "/api",
  storage: { key: "tenant-a", strategy: "same" },
  // 锁名派生为 vueboot:http:refresh:tenant-a
  refresh,
});

// 关闭跨 tab 锁（各 tab 各自刷新）
createHttp({ baseURL: "/api", storage: { key: "app.auth" }, refreshLockName: false, refresh });
```

### 执行流程

1. 刷新外层获取同名 Web Lock；等待受 `refreshTimeoutMs` 约束；
2. 锁内先重读存储：若快照 `version > versionBefore` 且含**可用** accessToken（无 `expiresAt` 视为可用，已过期不采纳），按 `hydrateFromExternal` 语义采纳（派发 `refresh` / `login`，`reason: "external-sync"`，清空冷却），不再发起请求；
3. 锁内发现本实例 `version` 已变化（登录 / 登出 / 同步）时直接返回当前快照，不请求；
4. 刷新成功后必须 `await` 持久化写入（含异步 `write`）再释放锁，其他 tab 才能读到新快照；
5. 锁等待超时或获取失败时先重读一次存储，仍未命中则**降级为无锁执行**（可用性优先）；
6. `dispose()` 会中止仍在等待的锁。

### 环境降级

- 无 `navigator.locks`（SSR / 非安全上下文 / 旧浏览器）时行为与旧版一致（各 tab 各自刷新，不重读存储）；
- `navigator.locks` 仅在安全上下文（https / localhost）可用；
- 无需为降级做额外处理，不会报错。

## 存储安全与降级

- 存储不可用（SSR、隐私模式）、配额满、序列化失败、存储不可读都静默降级，不影响内存态；
- 读取与跨 tab 同步共用同一套逻辑，因此其他 tab 看到的状态与本 tab 一致；
- 策略选择与 XSS 风险见 [README](../README.md) 的「安全落地建议」与「边界提醒」；
- 仅 API-KEY 且不手动 `setTokens` / `clear` 时不写盘（主 key 不会被创建）；写盘只由 `setTokens` / `clear` 触发；
- `strategy: "omit"` 仍会推导 `cookieMode: true` 与 `withCredentials: true`，仅 API-KEY 模式下该策略没有意义。

## 常见问题排查

| 现象 | 排查方向 |
| --- | --- |
| 多 tab 同时 401 各刷新一次 | 是否 `storage: false` / `refreshLockName: false`；是否非安全上下文（无 `navigator.locks`）；各 tab 是否使用同一 `storage.key` |
| tab B 没收到登录 / 登出同步 | 是否同一 `storageArea` 与 key；是否误传了 `sessionStorage`（每 tab 独立）；浏览器是否禁用了 storage 事件；是否在 iframe 中跨域 |
| 持久化后刷新页面仍是未登录 | `_savedAt` 是否缺失或超过 `maxAgeMs`；时钟是否明显偏移；`serializer` 是否抛错被静默忽略 |
| 切换账号后旧请求被重放 | 检查是否自定义了 `instance` 或直接改写了快照；`sessionId` 变化应阻止重放 |
| 登录后其他 tab 拿到的还是旧 token | 快照 `version` 是否比其他 tab 当前版本小（本包只采纳更大版本）；各端系统时间是否大致同步 |
| tab B 登录态已更新但页面用户信息还是旧的 | `session` 只同步 token 与视图，不包含业务 `profile`；在 `login` / `refresh` 的 `external-sync` 或 `sessionId` 变化时重新加载用户信息，`clear` 时清空镜像（见 [事件订阅管理](./events.md)） |
| 同一 tab 内手动改 storage 后 session 没变化 | `storage` 事件只在其他 tab 写入时触发；同 tab 应通过 `session.login` / `refresh` / `logout` 等公开方法更新状态 |
| cookieMode 下没有 refreshToken 可读 | 正常现象：`strategy: "omit"` 不落盘 refreshToken（且刷新不向回调传 `refreshToken`），`getRefreshTokenStatus()` 返回 `missing`；仅当业务手动传入 refreshToken 时才有本地值 |

## 相关文档

- [会话管理](./session.md)：刷新编排与冷却；
- [事件订阅管理](./events.md)：`external-sync` 事件处理；
- [接口参考（API）](./API.md)：存储与跨 tab 刷新协调的完整契约。