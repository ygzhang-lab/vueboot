# VueBoot CHANGELOG

← [VueBoot README](./README.md)

五个 `@vueboot/*` 包通过 Changesets `fixed` 锁步发布。本文件记录面向使用者的版本发布说明，各包详细接口与实现变更见对应包的 `docs/CHANGELOG.md`。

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
