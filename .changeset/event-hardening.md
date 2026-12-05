---
"@vueboot/event": patch
---

event 入参兜底与文档加固：`isEventManagerLike` / `isEventLogger` / `isAppLike` 与 options 读取对 Proxy / 抛错 getter 异常安全；`EventPlugin` 在 manager 缺少 `setLogger` 时忽略 `logger` 选项并输出 dev 告警；`isAppMounted` 读取失败按未挂载处理；补全公共方法 JSDoc，并明确 `once` 重复注册、`undefined` 事件名哨兵等边界语义。
