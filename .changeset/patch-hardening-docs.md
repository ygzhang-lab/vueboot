---
"@vueboot/http": patch
"@vueboot/event": patch
"@vueboot/mapper": patch
"@vueboot/composables": patch
---

补齐四个子包公共导出的入参兜底、JSDoc 与校验测试，并同步 README / API / AGENTS 文档。

- `@vueboot/mapper`：`options` 传数组显式拒绝；`Field.default()` 与构造器共用默认值归一化；`array` / `record` 补齐显式 `null` 的类型签名；`MapperError.issues` 归一化为合法形状。
- `@vueboot/event`：形状守卫对 Proxy / 抛错 getter 异常安全；`EventPlugin` 在 manager 缺少 `setLogger` 时忽略 `logger` 选项；补充 `once` 重复注册与 `undefined` 事件名边界说明。
- `@vueboot/http`：装配期校验 `headers` 值与名称、`storage.key` / `storage.storage`、`unwrap` 字段；自定义实例缺失 `defaults.headers` 时安全合并；`Session` 校验 tokens 对象、事件类型、`tokenType`、负数有效期与 `cookieMode` 严格布尔；`jsonTokenSerializer.serialize` 保证返回字符串。
- `@vueboot/composables`：`detectTouchSupport` 与能力探查共用 `maxTouchPoints` 归一化；`parseUserAgent` / `resolveOrientation` / `useColorMode` / `setupEnvironment` 类型签名与运行时兜底对齐；`useEventListener` 非法入参返回 noop；`readUserAgentSnapshot` 容错 UA getter；插件校验 app 形状。

`@vueboot/helper` 因 Changesets `fixed` 组同步升版，功能无变化。

对合法调用保持向后兼容；仅对绕过 TypeScript、传入非法值的 JS 调用收紧为文档化错误或兜底（如数组 options、空字符串 key、未知会话事件、非字符串 header 值），均已写入各包 `API.md`。
