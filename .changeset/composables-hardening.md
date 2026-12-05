---
"@vueboot/composables": patch
---

composables 入参兜底与文档加固：`parseUserAgent` / `resolveOrientation` / `useColorMode` / `setupEnvironment` 签名与运行时兜底对齐；`detectTouchSupport` 与能力探查共用 `maxTouchPoints` 归一化，navigator / screen / UA-CH 读取异常安全；`useEventListener` 对非法 event/listener/抛错 target 返回 noop；`ComposablesPlugin` 校验 app 形状；布尔选项只认严格 `boolean`；补全 JSDoc 与示例/API 说明。
