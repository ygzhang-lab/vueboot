---
"@vueboot/helper": minor
---

将 `@vueboot/helper` 的 `randomInt` 改名为 `randomIntegerWith`、`randomFloat` 改名为 `randomFloatWith`：签名、校验逻辑与随机行为不变，错误消息前缀同步改为 `[helper] randomIntegerWith:` / `[helper] randomFloatWith:`；不保留旧名称导出（`randomInt` / `randomFloat` 已移除），迁移时请按新名称导入。同步更新 `docs/API.md`、`README.md`、`docs/random.md`、`docs/design.md`、`AGENTS.md` 与测试。