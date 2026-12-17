# AGENTS.md — @vueboot/mapper

零依赖、纯函数的取值与实体映射。先读 [`README.md`](README.md)；本文件列不变量与扩展规则。

## 文件职责

- `internal.ts`：候选归一化、安全深取值、类型转换（两套入口共用，**不要绕过**）。
- `query.ts`：链式 `MapperQuery(source).keys(...).integer()`。
- `field.ts`：字段描述符与基础类型 core（内部实现）。
- `schema.ts`：字段表解析、错误聚合、`Schema`。
- `types.ts`：公共类型、选项常量、`MapperError`。
- `index.ts`：`Mapper` 入口与公共导出；包入口是 `@vueboot/mapper`。

## 不可破坏的契约

- **纯函数 / 零依赖**：不得 import Vue、axios、业务代码或 `@/` 别名；同一输入永远同一输出。
- **入参兜底**：公开入口对非法 keys / options / defaultVal / map / oneOf / 字段表必须显式校验；
  非法输入抛文档化 `TypeError` 或回退零值，不得延迟到 `parse` 才因原生 `TypeError` 崩溃。
  新增校验不得改变已文档化的候选语义、required 聚合与原型安全。
  - `null` / 原始值 options 按省略处理；**数组不是 options**，`optionObject` 抛 `TypeError`。
    `optionObject` 会把合法选项浅拷贝到普通对象，Proxy / 抛错 getter 在拷贝阶段按「未传」处理，
    后续读取不得再触碰原对象。
  - `.default(v)` 必须走与构造器 `defaultVal` 相同的归一化器（`FieldConfig.normalizeDefault`）；
    基础类型注入 `normalize*Default`，`oneOf` 注入白名单断言，`raw` 不注入。
    `.map()` 改变输出域时必须清除归一化器。
  - `FieldCore` / `FieldConfig` / `createField` 的扩展只能是可选参数，保持既有调用兼容。
- **不可变**：`.keys()` / `.required()` / `.optional()` / `.default()` / `.map()` 都返回新实例，
  不得原地修改；链式对象可安全缓存复用。
- **候选语义**：`string` 是一级键名，`string[]` 是多级路径；按声明顺序尝试，
  第一个「可达且类型匹配」的胜出；`null` / `undefined` 视为缺失继续下一个候选。
- **原型安全**：路径段命中 `__proto__` / `constructor` / `prototype` 一律判为不可达；
  输出对象必须用 `Object.defineProperty` 写入字段，禁止 `output[key] = value`
  （字段名为 `__proto__` 时会丢字段或改写原型）。
- **required / optional / default**：三者互斥，最后一个修饰生效；
  required 聚合错误而不是首错中断；optional 缺失为 `undefined`；default 缺失用兜底值。
- **链式 required / map**：`required()` 只作用于链式终结调用，失败时抛 `MapperError`
  （`api` 为 `undefined`、单条 issue、`path` 为首个候选路径、未声明候选取 `<query>`，
  候选列表只出现在 `message`），
  `exists()` 不受影响；`map` 是终结器 options，在解析后执行且兜底值也执行，
  required 抛错时跳过，转换函数异常原样抛出。
- **转换顺序**：先 core 解析，再按声明顺序执行 `map()` transforms。
  `map()` 会立即对 **当时的** 默认值执行一次转换（默认值属于当前输出域）；
  `.default(v)` 传入的是当前字段输出域的值，不会再被 transforms 处理。
- **数组 / 对象**：`array(item)` 逐项解析且错误路径带 `[i]`；`record(fields)` 递归解析字段表。
  缺失兜底 `[]` / `{}` 是构造时原值，**不会** 再按元素字段 / 字段表解析（API.md 已注明）。
- **oneOf**：`defaultVal` 必须在白名单内，否则构造时抛 `TypeError`。
- **错误**：`.parse()` 一次遍历聚合全部 issue 后抛 `MapperError`；`path` 用点号 + 数组下标。
  `MapperError` 不认识业务层 `ApiMappingError`，业务包装不要反向依赖。

## 职责边界（不得越界）

- base mapper 只负责**结构解析与类型转换**：字段表、候选路径、`required/optional/default`、
  `emptyAsInvalid`、`MapperError.issues`。
- **不得**在 base 内引入 `ApiMappingError`、`[api:...]` 前缀、中文/本地化文案、源字段标注、
  HTTP 状态或接口语义。这些都属于业务适配层。
- `parseEntity` / `parseList`、错误文案、顶层列表守卫属于使用方应用层桥接，
  不要为了“复用”把它们下沉到本包；也不要让本包依赖业务错误类型。
- 判断口径：**“结构与类型对不对”** → 本包；**“这个接口怎么报错/怎么展示”** → 应用层。
  多项目重复时优先抽 `@team/api-kit` 业务工具包；只有跨业务通用的结构能力才评估进 base。

## 扩展指引

- 新终止类型：在 `types.ts` 加选项、`query.ts` 加终结器、`field.ts` 加 core、
  `index.ts` 加 `Mapper.xxx`。基础类型保持 `defaultVal` 在前、`options` 在后；
  `array` / `record` / `oneOf` 按各自语义定义参数。声明式构造器必须给
  `createField` 传入对应的默认值归一化器；链式终结器还要接受 `MapperMapOption<T>`
  并走 `resolve(..., map)`。
- 数字解析：链式走 `query.ts` 的 `parseFiniteNumber`，声明式走 `field.ts` 的 `numberCore` /
  `integerCore`，两者都基于 `internal.ts` 的 `toFiniteNumber`；不要引入 `parseInt` 的宽松语义
  （`0x10` / `1_000` / `+1` / `.5` / `5.` 都必须拒绝）。
- 整数取整：`integer()` / `Mapper.integer()` 接受任意有限数字，由 `internal.ts` 的
  `resolveIntegerRoundMode` 统一校验（默认 `trunc`，未知值 → `TypeError`）、`roundToInteger`
  统一取整。`roundMode` 同时作用于解析值与兜底值，`map` 在取整之后执行；字符串小数在
  `coerce` 开启后同样先转数字再取整。结果不做安全整数范围钳制，`-0` 归一为 `0`。
  `int()` / `Mapper.int()` 是**废弃别名**（行为完全一致），计划在 `0.9.0` 移除；
  修改 `integer` 契约时必须同步别名与测试，且删除前不得再新增对 `int` 的依赖。
- 浮点精度：`precision` / `roundMode` 只作用于 `.float()` 与 `Mapper.float()`，
  由 `internal.ts` 的 `resolveFloatRounding` 统一校验、`roundToPrecision` 统一舍入；
  `.number()` / `Mapper.number()` / `.integer()` / `.abs()` 一律不参与精度处理。兜底值与解析值走同一
  舍入函数，`map` 在舍入之后执行；`precision` 省略时不做任何处理。舍入语义必须与
  `@vueboot/helper` 一致：安全整数快速路径、`10 ** precision` 因子、超出安全整数按方向钳制、
  `-0` 归一为 `0`。非法 `precision`（非数字 → `TypeError`，非 `0..100` 整数 → `RangeError`）
  与未知 `roundMode`（`TypeError`）在终结调用 / 构造字段时立即抛错，不得静默兜底。
- **TODO（0.9.0）**：移除 `int()` / `Mapper.int()` 别名及 `MapperIntegerOptions` 文档中的
  过渡说明，同时更新 `API.md` / `README.md` / 本文件的废弃标记与测试。
- 新路径能力只改 `internal.ts`，保证链式与声明式行为一致。
- 新增公共导出时同步 `API.md` 的“类型转换规则”与 `README.md` 示例。

## 测试

| 文件 | 覆盖 |
| --- | --- |
| `mapper-path.test.ts` | 链式候选、数组下标、原型链安全、不可变性 |
| `mapper-terminals.test.ts` | 各终结器、零值兜底、oneOf、raw/exists、abs、`integer` 的 roundMode 与 int 别名、`float` 的 precision / roundMode |
| `mapper-coerce.test.ts` | JSON 数字字面量、bool 宽松转换、string 选项、整数小数取整 |
| `mapper-define.test.ts` | 字段表、required 聚合、默认值/optional/map、嵌套、`__proto__` 字段名 |
| `mapper-index.test.ts` | `Mapper` 构造器（float/number/integer 的 coerce 简写、`integer` 的 roundMode 与 int 别名、`float` 的 precision / roundMode、oneOf 默认值校验）、raw、string 选项、array 元素的 required/optional/default |
| `mapper-query-required-map.test.ts` | 链式 required 抛错与 issue 形状、终结器 map 选项 |
| `mapper-validation.test.ts` | keys / options / defaultVal / map / oneOf / 字段表 / Schema 选项 / MapperError 的入参兜底 |

新增能力至少覆盖：正常值、缺失、类型不符、候选回退、默认值、错误路径。

```bash
pnpm test
pnpm typecheck
```

## 改动检查清单

1. 是否绕过了 `internal.ts` 造成两套入口行为不一致？
2. 是否引入了可变状态或原地修改？
3. 是否仍拒绝危险路径段，并用 defineProperty 输出字段？
4. 新数字 / 布尔规则是否有边界用例？
5. 是否把业务错误文案 / 错误类型 / 接口契约塞进了 base？
6. `README.md` / `API.md` 与 JSDoc 是否同步？
