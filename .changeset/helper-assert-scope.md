---
"@vueboot/helper": minor
---

新增成员范围断言 `assertScope` / `assertToScope`：`assertScope(val: unknown, scope: readonly (number | string)[], options?: NumberAssertOptions): asserts val is number | string` 校验 `val` 是否属于 `scope` 允许值数组，`assertToScope` 在通过后返回原值（严格模式，泛型保持 `T`）或归一化值（`coerce: true` 时有限 JSON 数字字符串转数字）。选项复用 `NumberAssertOptions`（`from` / `message` / `coerce`，默认 `false` 严格模式）：严格模式按原始类型与值匹配（`1` 只匹配数字 `1`，`"1"` 只匹配字符串 `"1"`）；`coerce: true` 时 `val` 与 `scope` 中符合严格 JSON 数字文法且转换后有限的字符串先归一化为数字再比较，非 JSON 字符串保持字符串，溢出字符串（如 `"1e999"`）抛 `RangeError`。`val` / `scope` 元素仅接受有限数字或字符串，`scope` 非数组（含已撤销 Proxy / 数组代理读取抛错）抛文档化 `TypeError`，不在 `scope` 中抛 `RangeError`（`[helper] value 必须在 scope 中`）。同步更新 `docs/API.md`、`README.md`、`docs/validation.md`、`docs/design.md`、`AGENTS.md` 与测试。