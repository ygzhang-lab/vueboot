# @vueboot/event

## 0.10.0

### Patch Changes

- fd17f2a: 整理 `@vueboot/event` 文档与测试：`API.md` 与 `CHANGELOG.md` 迁入 `docs/`（`package.json` 的 `files` 改为发布 `docs`），新增设计说明、事件核心、Vue 生命周期、多 App / SSR 隔离专题文档并重构 README 与 AGENTS；补强入参兜底与边界测试（Proxy / 抛错 getter、数组冒充对象、活跃指针污染重建、空字符串事件名、`NaN` / `Infinity` 特殊 payload、`once` 与 `clear` 竞态、`console.warn` 缺失、`setLogger` 抛错等），`packages/event/src` 覆盖率提升至 100%；修正 `EventPluginOptions` JSDoc 对 `null` manager、`isolate` 未传 manager 时活跃指针懒初始化与 `logger` 非法值处理的描述，并补充入口元数据、开发期警告条件、错误对象不脱敏、`off(undefined)` / `clear(undefined)` 的 `undefined` 哨兵边界与带可选参数元组事件的既有类型限制说明。运行时行为与公开 API 签名不变。
