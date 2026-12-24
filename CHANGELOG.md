# VueBoot CHANGELOG

← [VueBoot README](./README.md)

五个 `@vueboot/*` 包通过 Changesets `fixed` 锁步发布。本文件记录面向使用者的版本发布说明，各包详细接口与实现变更见对应包的 `docs/CHANGELOG.md`。

## 1.1.2

VueBoot `1.1.2` 为 `@vueboot/composables` 的补丁版本：Promise 风格 HTTP 入口更名为 `useHttpPromise`（旧名保留为 `@deprecated` 兼容别名），并完善 `useUserAgent` 的自动刷新时机与微信容器识别。五个包通过 Changesets `fixed` 锁步升至 `1.1.2`；其余四包随组同步版本（`@vueboot/helper` 仅内部整理 `maskSensitive` 的参数守卫分支，行为不变）。本版本无破坏性变更、不新增公开接口、不改函数签名、不收紧已接受入参。

### 更新亮点

- **`@vueboot/composables` — `useHttpPromise` 更名**：Promise 风格入口由 `useSyncHttp` 更名为 `useHttpPromise`，原名易被误解为同步阻塞调用；响应式风格仍为 `useHttp`。按 `1.x` 约定，旧名 `useSyncHttp` 与类型 `UseSyncHttp` / `UseSyncHttpOptions` 保留为 `@deprecated` 兼容别名（行为完全一致），计划在 `2.0.0` 移除；SSR 默认实例告警文案同步更新。详见 [@vueboot/composables CHANGELOG](./packages/composables/docs/CHANGELOG.md)。
- **`@vueboot/composables` — UA 自动刷新补全**：`useUserAgent` 在 `pageshow` 之外新增 `window.focus` 与 `document.visibilitychange`（仅 `visible`）监听，先比较 `navigator.userAgent` 与快照原始 UA，仅在变化时重新解析并替换快照；读取失败安全跳过，不清空已有快照。
- **`@vueboot/composables` — 微信识别与异步复核**：`isWeChat` 只认 UA 中的 `MicroMessenger`，不含关键字符串直接为 `false`（空 UA 恒为 `false`，`hasWeixinBridge` 不再影响 `isWeChat`）；命中时先为 `true`，由 `useUserAgent` 后台复核桥接：已有 `WeixinJSBridge` / `__wxjs_environment` 保持 `true`，否则监听 `document` 的 `WeixinJSBridgeReady`，3 秒超时未就绪则置 `false`。`await refreshUserAgent()` 不等待这 3 秒；每次刷新会取消旧探测，UA-CH 与桥接补写按原始 UA 合并互不覆盖。
- **`@vueboot/http` / `@vueboot/event` / `@vueboot/mapper` / `@vueboot/helper`**：随 `fixed` 组同步版本，无功能变更（`helper` 仅内部整理 `maskSensitive` 守卫分支，行为不变）。

### 兼容性与迁移

- `1.x` 接口冻结策略保持不变：无破坏性变更；`useSyncHttp` 等旧名继续可用但已标记 `@deprecated`，新代码请使用 `useHttpPromise` / `UseHttpPromise` / `UseHttpPromiseOptions`。
- `isWeChat` 判定语义调整：不再因仅检测到 `WeixinJSBridge` / `__wxjs_environment` 而置 `true`；UA 命中后可能在解析后 3 秒内由桥接复核从 `true` 翻转 `false`，不要用首屏瞬时值做不可逆分支或安全决策。
- 纯函数 `parseUserAgent` 保持同步语义，不做异步桥接复核；`hasWeixinBridge` 入参字段保留兼容。

### 验证

- `pnpm typecheck`、`pnpm test`、`pnpm test:coverage`、`pnpm build` 全部通过：67 个测试文件 / 1645 条用例，覆盖率语句 98.68% / 分支 97.08% / 函数 99.14% / 行 99.39%。

## 1.1.1

VueBoot `1.1.1` 为 `@vueboot/http` 的维护性加固版本；五个包通过 Changesets `fixed` 锁步升至 `1.1.1`，其余四包无功能变更。本版本无破坏性变更、不新增公开接口、不改函数签名、不收紧已接受入参。

### 更新亮点

- **`@vueboot/http`**：`restore()` / `probe()` 并发调用共享内部恢复事务（语义由意图集合而非到达顺序决定，`same` 与 `cookieMode` 规则一致）；`hydrate` 慢存储读取期间版本已前进（含登出 / 跨 tab 清空）时旧快照不再覆盖当前状态；自定义 `storage.subscribe` 首次抛错后可重试安装；重放完成最终结算后登记结果，`response.afterSettled` 每个逻辑请求只触发一次，`logger` 请求日志按每次尝试输出、最终响应日志只输出一次。详见 [@vueboot/http CHANGELOG](./packages/http/docs/CHANGELOG.md)。
- **`@vueboot/event` / `@vueboot/composables` / `@vueboot/mapper` / `@vueboot/helper`**：随 Changesets `fixed` 组同步版本，无功能变更。

### 兼容性与验证

- `1.x` 接口冻结策略保持不变：无破坏性变更与迁移步骤；`@vueboot/http` 并发恢复、重放 `afterSettled` 单次回调等可观察行为变化见包内 CHANGELOG。
- `pnpm typecheck`、`pnpm test`、`pnpm test:coverage`、`pnpm build` 全部通过：65 个测试文件 / 1629 条用例，覆盖率语句 98.87% / 分支 97.36% / 函数 99.25% / 行 99.45%。

## 1.1.0

VueBoot `1.1.0` 是一次面向极端输入、异常运行时环境与边界条件的预防性兜底加固版本：补齐参数、浏览器 / SSR 环境、并发时序与生命周期上的检查与降级处理，降低潜在隐患出现的概率。本次加固属于预防性完善，并非针对已确认缺陷的修复。五个包保持锁步发布；**无破坏性变更、不改函数签名、不收紧已接受入参、不改变合法输入的默认行为**，升级可直接替换。

### 边界与健壮性加固概览

| 包 | 版本 | 本版本重点 | 详细记录 |
| --- | --- | --- | --- |
| `@vueboot/http` | 1.1.0 | 认证头注入的基准 origin 在装配期固定（请求级 `baseURL` 覆盖时按跨域跳过注入）；Node/SSR 跨源重定向剥离认证头；401 重放去掉 `Authorization` 预写；日志 URL 脱敏与控制字符清洗；`version` 上界防饱和；控制字符头与凭据跳过写入；异常对象兜底补齐；`isProductionEnv` 打包器兼容调整；同实例误用告警 | [CHANGELOG](./packages/http/docs/CHANGELOG.md) |
| `@vueboot/event` | 1.1.0 | 残缺自定义 manager 辅助方法兜底；`useEvent` / `useEventOnce` 校验卸载返回值；`off` 读取 Symbol 标记容错；选项仅读自有属性；`EventPlugin` 安装顺序与异常保护；SSR `isolate: true` 未传独立 manager 告警；日志事件名转义 | [CHANGELOG](./packages/event/docs/CHANGELOG.md) |
| `@vueboot/composables` | 1.1.0 | 服务端 `setupHttp` 共享实例告警；无作用域重复调用 `useColorMode` / `usePreferredDark` 告警；主题 class 失败降级与受限 DOM / rAF / HMR 容错；初始化回滚不再误删其他标签页写入；`isPlainObject` / 错误上报 / 探测信息等边界文档 | [CHANGELOG](./packages/composables/docs/CHANGELOG.md) |
| `@vueboot/mapper` | 1.1.0 | 路径候选单次索引校验（避免二次遍历差异与非字符串段绕过 key 守卫）；`MapperError.issues` 显式索引归一；`array(item)` 稀疏空洞与抛错元素处理；解析期字段表复验与循环 / 深度防护；选项数组（`map` / `oneOf` / 真假集合）固定快照；纯文本错误与共享默认引用警示 | [CHANGELOG](./packages/mapper/docs/CHANGELOG.md) |
| `@vueboot/helper` | 1.1.0 | `stripHtml` 单遍线性扫描避免 O(n²)；随机源读取容错与 `randomFloatWith` 极大区间舍入处理；`deepClone` 显式任务栈迭代实现；断言数组 `length` 形状异常统一校验；颜色转换溢出返回 fallback；`isPlainObject` / `stripHtml` / 随机函数边界警示 | [CHANGELOG](./packages/helper/docs/CHANGELOG.md) |

### 兼容性与验证

- `1.x` 接口冻结策略保持不变：`1.1.0` 仅包含兜底加固、边界完善与文档更新，无破坏性变更与迁移步骤；建议阅读各包 `docs/CHANGELOG.md` 了解行为细节（如 `stripHtml` 改线性实现、`deepClone` 改迭代实现、事件名日志转义、`setupHttp` 服务端 dev 告警等）。
- `pnpm typecheck`、`pnpm test`、`pnpm test:coverage`、`pnpm build` 全部通过：65 个测试文件 / 1603 条用例，覆盖率语句 98.86% / 分支 97.34% / 函数 99.36% / 行 99.45%。
- 保留的既有边界（均已在文档明确）：冷启动匿名请求重放、事件 payload 含完整 token（2.0 再评估脱敏视图）、`event` 多副本 `EVENT_MANAGER_KEY` 去重、`mapper` 共享默认引用与 `optionObject` 继承选项、`helper` 随机函数无 Web Crypto 时静默回退 `Math.random` 且 `randomString` 无内置长度上限。

## 1.0.0

VueBoot 首个稳定版本。历经 `0.2.0` 至 `1.0.0` 十余个版本的持续迭代，整合多个业务应用的实践反馈与改进意见，核心能力已在生产环境落地验证，达到生产环境落地标准。自 `1.0.0` 起冻结公开接口与函数签名，进入 `1.x` 维护状态：后续 `1.x` 版本仅提供向后兼容的问题修复、文档与测试完善及非破坏性内部优化，不引入破坏性变更；破坏性调整留待下一个主版本 `2.0.0`。

五个包统一升至 `1.0.0`，公开 API 与包边界稳定；`1.0.0` 相对 `0.9.0` 的核心变更包括：`@vueboot/helper` 断言能力扩充与随机函数改名、五包运行时错误与开发期告警文案统一英文、`@vueboot/mapper` 错误原因值改英文，以及全部五个包的文档、测试与入参兜底加固。

### 版本定位与维护策略

- **生产可用**：核心路径（会话刷新与跨 Tab 单飞、事件派发与自动清理、环境与 UA 状态、响应式 HTTP 句柄、字段映射与兜底、断言与通用工具）均经过多业务应用验证，满足生产环境接入要求。
- **接口冻结**：`1.0.0` 起公开导出、函数签名、选项与事件契约冻结；`1.x` 内不删除导出、不改名、不收紧已接受入参、不改变默认行为。
- **维护模式**：`1.x` 仅做维护和迭代优化——缺陷修复、安全与可靠性加固、性能优化、文档与测试完善；不新增公开接口与函数签名，不引入破坏性变更，破坏性调整只在 `2.0.0` 规划。
- **锁步发布**：五个包继续通过 Changesets `fixed` 保持同一版本号，`1.x` 期间保持同步发布与一致的兼容性承诺。

### 变更概览

| 包 | 版本 | peer 依赖 | 子路径入口 | 详细记录 |
| --- | --- | --- | --- | --- |
| `@vueboot/http` | 1.0.0 | `axios` ^1.7 | 无 | [CHANGELOG](./packages/http/docs/CHANGELOG.md) |
| `@vueboot/event` | 1.0.0 | `vue` ^3.2 | `./core` | [CHANGELOG](./packages/event/docs/CHANGELOG.md) |
| `@vueboot/composables` | 1.0.0 | `vue` ^3.5（`use-http` 可选 `axios` ^1.7 仅类型） | `./user-agent`、`./orientation`、`./environment`、`./use-user-agent`、`./use-http` | [CHANGELOG](./packages/composables/docs/CHANGELOG.md) |
| `@vueboot/mapper` | 1.0.0 | 无 | 无 | [CHANGELOG](./packages/mapper/docs/CHANGELOG.md) |
| `@vueboot/helper` | 1.0.0 | 无 | 无 | [CHANGELOG](./packages/helper/docs/CHANGELOG.md) |

### 破坏性变更与迁移

1. **运行时文案统一改为英文**
   - 五个包抛出的全部运行时错误 `message`（`Error` / `TypeError` / `RangeError` / `MapperError`）与开发期告警（`console.warn` / `warnDev`）统一使用英文，错误前缀保持各包既有格式（如 `[createHttp]`、`[session]`、`[EventManager]`、`[@vueboot/event]`、`[@vueboot/composables]`、`[mapper]`、`[helper] <from>:`）。
   - `@vueboot/http` 的 `NormalizedError.message` 兜底文案改为英文（`Business request failed`、`Request failed`、`Timed out`、`Request canceled`、`Unknown error` 等）。
   - 升级建议：业务逻辑不要匹配错误 `message` 文本，改用 `NormalizedError.kind` / `code`、`MapperError.issues[].path` 等结构化字段；已有基于中文文案的日志检索 / 提示映射需按新英文文案更新。
2. **`@vueboot/mapper` 错误原因值改为英文**
   - `MapperError.issues[].kind` 由 `字段缺失` / `类型不符` 改为 `"field missing"` / `"type mismatch"`，issue `message` 同步改为英文（如 `field missing (tried ...)`）。
   - `int()` / `Mapper.int()` 仍保留为废弃别名，行为与 `integer()` / `Mapper.integer()` 一致；原计划 `0.9.0` 移除，实际在 `1.0.0` 继续保留，移除留待后续版本。
3. **`@vueboot/helper` 随机函数改名（不保留旧名导出）**
   - `randomInt` → `randomIntegerWith`，`randomFloat` → `randomFloatWith`；签名、校验逻辑与随机行为不变，错误消息前缀同步更新为 `[helper] randomIntegerWith:` / `[helper] randomFloatWith:`。
4. **`@vueboot/helper` 数值断言收紧**
   - `assertNumber` / `assertToNumber` / `assertRangeNumber` / `assertToRangeNumber` / `assertPrecision` / `assertToPrecision` 及对应包装只接受有限数字，`NaN` / `±Infinity` 抛 `RangeError`。
   - `assertInteger` / `assertToInteger` 要求 `Number.isInteger` 为 `true`（非数字抛 `TypeError`，有限非整数抛 `RangeError`，不要求安全整数范围）。
   - 默认严格模式（`coerce: false`）下字符串数值抛 `TypeError`；需要接受严格 JSON 数字字面量字符串时显式传 `{ coerce: true }`（拒绝 `0x10` / `0b101` / `Infinity` / `NaN` / `1_000` / `+1` / `.5` / `5.` / 空串与前后空白，「`1e999`」等溢出仍抛 `RangeError`）。

### 各包更新亮点

- **`@vueboot/http`**：完整文档与专题（`client` / `session` / `events` / `cross-tab` / `design`）；错误归一化与事件 payload 脱敏对属性读取抛错的异常对象按兜底处理，不再中断刷新失败事件派发；`0.9.0` 提供的只读会话视图 `getViewState()` / `subscribeView()` 与 `SessionView` 成为 1.0 稳定 API；9 个测试文件 / 415 个用例，覆盖率 98.26% / 95.37% / 98.72% / 99.29%。
- **`@vueboot/event`**：文档迁移至 `docs/` 并补齐设计、派发、生命周期与隔离专题；补强 Proxy / 抛错 getter / 竞态 / 哨兵边界测试，4 个测试文件 / 139 个用例，覆盖率 100%；本次仅开发期告警文案改英文，公开 API 与派发语义不变。
- **`@vueboot/composables`**：文档重构为 Vue 3 项目工作流并新增环境 / UA / HTTP / 工具专题；公开入口逐字段安全读取（单个字段 getter 抛错只丢弃该字段），形状守卫内 `Array.isArray` 异常安全，`useEnvironment` / `useMediaQuery` 读取异常按不可用降级；34 个测试文件 / 440 个用例，覆盖率 98.39% / 98.20% / 99.09% / 98.82%。
- **`@vueboot/mapper`**：文档重构并新增链式 / 声明式 / 转换专题；`isPlainRecord` / `resolvePath` / `assertFieldMap` / `isField` / `MapperError` 对 Proxy / 抛错 getter / revoked Proxy 按非法值、不可达或空串归一；7 个测试文件 / 208 个用例，覆盖率 99.52% / 98.66% / 99.12% / 99.73%。
- **`@vueboot/helper`**：新增 9 个 `assertTo*` 返回包装、`assertInteger` / `assertToInteger`、`assertScope` / `assertToScope` 与 `NumberAssertOptions.coerce`；文档重构并拆分断言 / 字符串 / 数字 / 随机 / 对象函数 / 颜色专题；`deepClone` 修复自有 `__proto__` 键与跨 realm `DataView`，`toBool` 修复 `valueOf()` 返回 `null`，`throttle` 修复时间戳小于延迟时首次调用不立即执行；11 个测试文件 / 313 个用例，覆盖率 99.36% / 99.28% / 100% / 100%。

### 兼容性与验证

- Node 18+，ESM only，不产出 CJS、不引入 Node 内置模块；五包互不 import，可独立安装与 tree-shake。
- `pnpm typecheck`、`pnpm test`（65 个测试文件 / 1515 条用例）、`pnpm build` 全部通过；全仓覆盖率语句 98.85% / 分支 97.3% / 函数 99.31% / 行 99.45%；`node scripts/check-docs-links.mjs` 校验 58 个 Markdown 文件通过。
