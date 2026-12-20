---
"@vueboot/helper": minor
---

新增 9 个断言返回包装函数：`assertToString` / `assertToNumber` / `assertToInteger` / `assertToScope` / `assertToRangeNumber` / `assertToPrecision` / `assertToArray` / `assertToRecord` / `assertToRecordArray`。它们在内部复用对应断言函数的校验逻辑，断言失败按约定抛出 `TypeError` / `RangeError`（消息与选项处理完全一致），断言成功返回断言目标类型的数据（非数值断言返回原值 / 原引用；数值包装在 `coerce: true` 时返回转换后的 `number`）。其中 `assertToRangeNumber(value, min, max, options?)` 为「校验值在 `[min, max]` 闭区间内并返回」语义：先校验区间合法与 `value` 为有限数字，再校验 `min <= value <= max`（非有限抛 `RangeError`，消息 `[helper] 必须是有限数字`；越界抛 `RangeError`，消息 `[helper] value 必须在 min 和 max 之间`）。同步更新 `docs/API.md`、`README.md`、`docs/validation.md`、`docs/design.md` 与 `AGENTS.md` 并补充对应测试。