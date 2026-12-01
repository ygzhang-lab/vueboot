# Changesets

运行 `pnpm changeset` 记录本次改动；发布时：

```bash
pnpm version-packages
pnpm build
pnpm release
```

五个包通过 `fixed` 配置保持同一版本号。
