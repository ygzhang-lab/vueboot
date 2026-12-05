---
"@vueboot/http": patch
---

http 入参兜底与文档加固：`options` 安全浅拷贝，`headers` 名称/值、`storage.key`/`storage.storage`、`unwrap` 字段在装配期校验；自定义 `instance` 缺失 `defaults.headers` 时安全合并；`Session` 校验 `tokens`、事件类型、`tokenType`、负数有效期与严格 `cookieMode`，嵌套适配器读取统一转文档化 `TypeError`；`jsonTokenSerializer.serialize` 保证返回字符串，`JsonTokenSerializer` 类型从入口导出；补全 JSDoc 与 API 边界说明。
