# AGENTS.md — @vueboot/mapper

`@vueboot/mapper — 零依赖纯函数取值与实体映射`。先读 [`README.md`](README.md)；本文件只列 agent 必须知道的内部契约、执行顺序、不变量与易错点，不复述用户教程。

## 文档地图

| 文档 | 面向 | 内容边界 |
| --- | --- | --- |
| `README.md` | 使用者 | 按 1 介绍 → 2 安装 → 3 使用（Vue 3 工作流程：3.1 链式 MapperQuery / 3.2 声明式 Mapper.define / 3.3 类型转换与精度 / 3.4 落地推荐、安全实践与边界提醒）→ 4 QA → 5 API 链接组织；保留行为速查与覆盖率 |
| `docs/design.md` | 使用者 / 协作者 | 设计取舍、约束、依赖、适用于 / 不适用场景、职责边界 |
| `docs/query.md` | 使用者 / 协作者 | 链式 `MapperQuery`：候选键、数组下标、`required`、`map`、`exists`、不可变性与边界 |
| `docs/schema.md` | 使用者 / 协作者 | 声明式 `Mapper.define` / `Schema`：字段表、修饰器、嵌套 `array` / `record`、错误聚合、原型安全 |
| `docs/conversions.md` | 使用者 / 协作者 | 类型转换规则：字符串 / 数字 / 布尔 / 枚举 / 数组 / 对象、`coerce`、`roundMode`、`precision`、默认值归一化 |
| `docs/API.md` | 使用者 | 完整导入导出、签名、选项、转换表、执行顺序、入参兜底、边界条件与版本标注 |
| `docs/CHANGELOG.md` | 使用者 / 协作者 | 版本变更记录 |

包根目录只保留 `README.md` 与 `AGENTS.md` 两份文档，其余文档（含 `API.md`、`CHANGELOG.md` 与专题）统一放在 `docs/` 下。

- `docs/` 目录需加入 `package.json` 的 `files`，随 npm 产物发布；新增文档必须同步加入。
- 公共 API / 选项 / 错误形状变化 → 同步 `docs/API.md`，并按影响面更新 `README.md` 对应章节与 `docs/*.md`；
- 用户可见用法或示例变化 → 同步 `README.md`（必要时 `docs/*.md`）；
- 仅内部实现 / 不变量变化 → 只更新本文件；
- 版本变更记录维护在 `docs/CHANGELOG.md`。Changesets 发布 PR 可能在包根重新生成标准 `CHANGELOG.md`，发布前需将其合并回 `docs/CHANGELOG.md` 并保持仅 `docs/` 一份。
- 文档中提到的版本号必须与已发布状态一致：当前包版本为 `1.1.2`（随 `fixed` 组同步版本）；`1.1.1`、`1.1.0` 与 `1.0.0` 均已发布，不得把已发布版本标成未发布；`int()` / `Mapper.int()` 原计划 `0.9.0` 移除但实际在 `1.0.0` 仍保留，文档必须如实说明。
- `1.0.0` 为文档与测试整理、形状异常兜底加固与运行时文案英文化（`MapperError.issues[].kind` 改为 `field missing` / `type mismatch`，错误 message 改为英文），不改公开 API 签名；新增的形状异常兜底在 `docs/API.md` 中统一标注为 `1.0.0`。

## 文件职责

- `internal.ts`：候选归一化、安全深取值、JSON 数字解析、宽松布尔、选项归一化、默认值归一化、舍入（两套入口共用，**不要绕过**）。
- `query.ts`：链式 `MapperQuery(source).keys(...).integer()` 与终结器。
- `field.ts`：字段描述符 `FieldImpl` 与基础类型 core（`stringCore` / `numberCore` / `integerCore` / `boolCore` / `oneOfCore` / `rawCore`）。
- `schema.ts`：字段表校验、解析执行、错误聚合、数组 / 对象核心、`Schema`。
- `types.ts`：公共类型、选项常量、`MapperError` 与 issues 归一化。
- `index.ts`：`Mapper` 入口与公共导出；包入口是 `@vueboot/mapper`。

## 解析与执行顺序

### 声明式 `Schema.parse(source, options?)`

```text
1. optionObject(options)：null / 非对象 / Proxy / 读取抛错 / revoked Proxy 按空选项；数组抛 TypeError
2. parseShape(fields, source, "")：
   - source 不是普通对象（含 Proxy getPrototypeOf 抛错 / revoked Proxy）
     → 仅记录一条 issue { path: "<root>", message: "not a plain object" }，返回 {}
   - 按 Object.keys(fields) 顺序逐字段：
     resolveField(field, key, source, parentPath, issues)
       - 候选路径：config.paths 为空时用 [[字段名]]
       - 依次 resolvePath(source, path)：只读自有属性；危险 key / 数组非下标 / getter 抛错 → undefined
       - raw 为 null / undefined → 继续下一候选
       - core.parse(raw, ctx) 返回 INVALID → 继续下一候选
       - 命中：按声明顺序执行 config.transforms，返回结果
       - 全部失败：
           required → 记录 { path: displayPath, message: "field missing / type mismatch (tried ...)" }
           optional → undefined
           default → config.defaultVal
       - 字段遍历完后用 Object.defineProperty 写入输出对象（含 "__proto__" 字段名）
3. issues 非空 → 抛 MapperError(api, issues)；否则返回输出对象
```

- 数组元素不经过 `resolvePath`，由 `parseDirect(field, entry, ctx)` 直接解析：`path = "${ctx.path}[${index}]"`；自 `1.1.0` 起 `arrayCore` 必须显式索引遍历 `0..length-1`（不得用 `raw.map`，会跳过稀疏空洞并可能被覆盖 `map` 属性劫持）：空洞按 `undefined` 走 `parseDirect`（缺失语义），元素读取抛错记录 `{ path, message: "type mismatch" }` 并继续聚合，`length` 读取抛错或非整数 / 负数返回 `INVALID`；元素字段的 `.keys()` 被忽略；缺失时 required 文案只有 `field missing` / `type mismatch`（无候选列表）；可选 / 默认 / map 规则与字段一致。
- 嵌套 `record(fields)` 内部调用 `parseShape(fields, raw, ctx.path, ctx.issues)`；`array(item)` 用 `parseDirect` 逐项解析。
- `Schema` 持有构造时的 `fields` 引用不复制；构造后修改原对象会绕开构造期校验，文档已提醒避免。自 `1.1.0` 起解析期 `parseShape` 会再次安全读取 `Object.keys(fields)` 与 `fields[key]` 并校验 `isField`：ownKeys 抛错记录 issue `{ path: parentPath || "<root>", message: "invalid field map" }`，字段读取抛错 / 非字段记录 `{ path: 字段路径, message: "invalid field descriptor" }`；并通过 `ParseContext.depth` / `activeFields` 做循环检测与最大嵌套深度（128）限制，循环记录 `circular schema reference`、过深记录 `schema nesting too deep`，均转为 `MapperError`；`activeFields` 必须在 `finally` 中删除。
- Symbol 键字段被 `Object.keys(fields)` 忽略；`parse(source, { api: "" })` 保留 `api === ""` 但不加 `[api:...]` 前缀。

### 链式 `MapperQuery`

```text
构造：MapperQuery(source) → paths = []
.keys(...)：normalizeKeys 单次显式索引遍历校验并复制路径段（不得 for...of / 展开二次迭代），返回新实例（追加到 paths 末尾）；长度 / 索引读取异常统一转 TypeError
.required()：返回 isRequired = true 的新实例
终结器（string / integer / float / number / abs / bool / array / record / oneOf / raw）：
  1. optionObject(options)（数组抛 TypeError；Proxy / 抛错 getter / revoked Proxy 按空选项）
  2. 立即校验 roundMode / precision / oneOf 白名单（map 合法性在 applyMap 时校验）
  3. resolve(parse, defaultVal, map)：
       依次对 paths 中每个路径 resolvePath(source, path)
       有非空且非空白字符串的 raw 时 sawValue = true
       parse(raw) !== INVALID → 立即 applyMap(result, map) 返回（此处才校验 map）
       全部失败：isRequired → 抛 MapperError（单条 issue，api=undefined，path 为首个候选路径或 "<query>"）
                 否则 applyMap(defaultVal, map)
.exists()：任一候选路径 resolvePath 结果非 null / 非 undefined 即 true，不受 required 影响
```

- `map` 在终结器解析（含 `abs` / `roundMode` / `precision`）之后执行，兜底值也执行；`required` 抛错时跳过（也不校验 map 合法性）；函数异常原样抛出。
- 链式未声明候选（paths 为空）时普通终结器仍对 `defaultVal` 执行 map；`required` 失败时 issue `path = "<query>"`、`message = "field missing (no candidate keys declared)"`。
- 失败归类：`sawValue` 仅用于 `required` 错误的 `field missing` / `type mismatch` 文案；空白字符串不算 `sawValue`。
- 链式 `path` 用 `path.join(".")`，数字下标路径因此是 `list.0.id`（与声明式 `list[0].id` 不同，已文档化）。

### `Field.map(fn)` 与默认值归一化

- 构造器通过 `createField(core, defaultVal, normalizeDefault?)` 传入默认值归一化器；`string` / 数字 / `bool` / `array` / `record` 注入 `normalize*Default`，`oneOf` 注入白名单断言，`raw` 不注入。
- `.default(v)` 调用当前 `normalizeDefault`（若有）后写入 `defaultVal`，并把 mode 设为 `default`。
- `.map(fn)` 校验 `fn` 为函数（否则 `TypeError`），立即执行 `fn(this.config.defaultVal)` 作为新默认值，追加到 `transforms`，并**清除** `normalizeDefault`（输出域已变）。
- 解析命中值时先 core 解析，再按 `transforms` 顺序执行；缺失时直接返回已转换过的 `config.defaultVal`，不重复执行 transforms。

## 不可破坏的契约

- **纯函数 / 零依赖**：不得 import Vue、axios、Node 内置模块、其他 `@vueboot/*` 包、业务代码或 `@/` 别名；同一输入永远同一输出。
- **入参兜底**：公开入口对非法 keys / options / defaultVal / map / oneOf / 字段表必须显式校验；
  非法输入抛文档化 `TypeError` / `RangeError` / `Error` / `MapperError` 或回退零值，不得延迟到 `parse` 才因原生 `TypeError` 崩溃。
  新增校验不得改变已文档化的候选语义、`required` 聚合与原型安全。
  - `null` / 原始值 options 按省略处理；**数组不是 options**，`optionObject` 抛 `TypeError`。
    `optionObject` 浅拷贝到无原型副本并跳过危险键，保留继承选项；Proxy / 抛错 getter 在拷贝阶段按「未传选项」处理，
    后续读取不得再触碰原对象；任一属性读取抛错整份选项按默认处理。注意：保留继承选项意味着全局 `Object.prototype`
    污染可被当作选项（如 `map`）执行；1.x 保持该文档化语义，只做文档警示，2.0 再评估仅读自有已知键。
  - `resolveStringList`（`trueStrings` / `falseStrings`）与 `normalizeMap` 必须显式索引遍历复制为安全快照，不依赖 `.includes` / `Symbol.iterator`；`resolveStringList` 长度读取抛错或异常形状回退默认集合、单索引抛错跳过该条目；`normalizeMap` 长度 / 索引抛错或非函数项统一抛 TypeError。
  - `assertOneOfAllowed` 必须显式索引校验并返回安全快照（`Mapper.oneOf` / `query.oneOf` 使用快照创建 `oneOfCore` 闭包，之后不再触碰调用方数组），不得使用 `.includes` 访问原数组；`MapperError.readIssues` 必须显式索引遍历（长度 / 索引读取 try/catch，非法条目归一为空串条目），不得调用 `issues.map`。
  - `normalizeKeys` 只接受 string / 非负整数路径段并对候选数组单次索引快照；`resolvePath` 对非 string / number 段与非法数字段直接返回 undefined（1.1.0）。
  - `.default(v)` 必须走与构造器 `defaultVal` 相同的归一化器（`FieldConfig.normalizeDefault`）；
    基础类型注入 `normalize*Default`，`oneOf` 注入白名单断言，`raw` 不注入。
    `.map()` 改变输出域时必须清除归一化器。
  - `FieldCore` / `FieldConfig` / `createField` 的扩展只能是可选参数，保持既有调用兼容。
  - **形状异常安全**（`1.0.0` 新增；抛错 getter 的 options 归一自 `0.6.1`）：`isArrayValue` 用 `try/catch` 包住 `Array.isArray`（revoked Proxy 按非数组）；`isPlainRecord`
    捕获 `Object.getPrototypeOf` 抛错（按非普通对象）；`resolvePath` 捕获 `hasOwnProperty` / 属性读取抛错（按不可达）；
    `assertFieldMap` 捕获 `Object.keys` / 字段读取抛错并抛文档化 `TypeError`；`isField` 捕获 `instanceof FieldImpl` 在 revoked Proxy / `getPrototypeOf` trap 抛错时的异常并按非字段描述符处理（调用方抛文档化 `TypeError`）；
    `MapperError` 对 issues 非数组 / 长度读取抛错归一为空列表，索引 / 条目属性读取抛错归一为空串条目；不得依赖 `issues.map`（1.1.0）。
  - **类型签名当前边界**：运行时接受 `null` options、非负整数路径段与 `MapperError` 脏入参，但 TypeScript 签名仍为对象 options / `string | string[]` / `api: string | undefined`；
    这是已记录的边界，留待后续 minor 统一放宽，不要为了传非法值改公共签名。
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
- **数组 / 对象**：`array(item)` 逐项解析且错误路径带 `[i]`（显式索引遍历，稀疏空洞按缺失处理，元素读取抛错记录 `type mismatch`）；`record(fields)` 递归解析字段表（循环 / 过深嵌套与字段表改写转为 `MapperError` issue）。
  缺失兜底 `[]` / `{}` 是构造时原值，**不会** 再按元素字段 / 字段表解析（`docs/API.md` 已注明）；
  多次解析缺失返回同一兜底引用；数组元素缺省同样共享元素字段的同一默认引用（跨次解析共享，1.1.0 文档补充，2.0 再评估改新引用）。不带元素字段 / 字段表的 `array()` / `record()` 返回源引用，不复制。
- **oneOf**：`defaultVal` 必须在白名单内，否则构造时抛 `TypeError`；白名单只能含字符串 / 数字。
- **错误**：`.parse()` 一次遍历聚合全部 issue 后抛 `MapperError`；`path` 用点号 + 数组下标。
  顶层非普通对象源只报 `{ path: "<root>", message: "not a plain object" }`。
  `issues` 顺序按 `Object.keys(fields)`（整数键按数值升序）。
  `MapperError` 只做结构归一，不做业务错误类型映射或敏感信息脱敏：自动产生的 issue 不含原始字段值，调用方传入的 `api` / `issues` 原样进入 `message`；错误文本是纯文本，不做 HTML 转义，文档警示渲染前按纯文本转义（勿交 `v-html`）。
  `MapperError` 不认识业务层 `ApiMappingError`，业务包装不要反向依赖。
- **无事件 / 拦截器 / 存储 / 生命周期**：本包无事件、无拦截器、无存储、无全局状态 / 单例、无生命周期清理；
  纯函数无状态，不访问 DOM / `window` / 浏览器存储。
- **默认值归一化**：`string` 默认值不做 `trim` / `emptyAsInvalid`；`integer` / `float` 默认值参与取整 / 舍入；
  `bool` 默认值只接受布尔；非有限数字默认值回退 `0`；`array` / `record` 非数组 / 非普通对象回退 `[]` / `{}`（合法值保留引用）；
  缺失兜底引用在多次解析间共享。
- **自定义布尔集合**：输入先 `trim` + 小写，先判假集合再判真集合；空字符串（含纯空白）按 `false`；集合元素不做归一化（应传小写）；集合属性非数组（含 `null` / 字符串 / revoked Proxy）时回退默认集合。

## 职责边界（不得越界）

- base mapper 只负责**结构解析与类型转换**：字段表、候选路径、`required` / `optional` / `default`、
  `emptyAsInvalid`、`MapperError.issues`。
- **不得**在 base 内引入 `ApiMappingError`、业务级中文 / 本地化文案定制、源字段标注、HTTP 状态或接口语义。
  （`MapperError` 的 `[api:...]` 前缀与内置固定失败原因文案属于既有契约，保持不变。）
- **不得**要求业务错误类型或脱敏逻辑：本包不做敏感信息脱敏、日志、事件、拦截器或存储；业务包装与展示属于应用层。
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
  `int()` / `Mapper.int()` 是**废弃别名**（行为完全一致）；原计划在 `0.9.0` 移除但为避免
  破坏性变更仍保留在 `1.0.0`，文档统一表述为“后续版本移除”；修改 `integer` 契约时必须同步别名与测试，
  且不得再新增对 `int` 的依赖。
- 浮点精度：`precision` / `roundMode` 只作用于 `.float()` 与 `Mapper.float()`，
  由 `internal.ts` 的 `resolveFloatRounding` 统一校验、`roundToPrecision` 统一舍入；
  `.number()` / `Mapper.number()` / `.integer()` / `.abs()` 一律不参与精度处理。兜底值与解析值走同一
  舍入函数，`map` 在舍入之后执行；`precision` 省略时不做任何处理。舍入语义必须与
  `@vueboot/helper` 一致：安全整数快速路径、`10 ** precision` 因子、超出安全整数按方向钳制、
  `-0` 归一为 `0`。非法 `precision`（非数字 → `TypeError`，非 `0..100` 整数 → `RangeError`）
  与未知 `roundMode`（`TypeError`）在终结调用 / 构造字段时立即抛错，不得静默兜底。
- **TODO（后续版本）**：移除 `int()` / `Mapper.int()` 别名及 `MapperIntegerOptions` 文档中的
  过渡说明，同时更新 `docs/API.md` / `README.md` / 本文件的废弃标记与测试；移除属于破坏性变更，
  需在对应 minor / major 中明确记录。
- 新路径能力只改 `internal.ts`，保证链式与声明式行为一致。
- 新增公共导出时同步 `docs/API.md` 的“类型转换规则”与 `README.md` 示例。
- 构建产物 `dist/index.d.ts` 会带出 `arrayCore` / `recordCore`（`export * from "./schema"`），
  已在文档标注为内部实现；如需清理，留待后续非破坏性重构。

## 测试

| 文件 | 覆盖 |
| --- | --- |
| `helpers.ts` | `mapperErrorOf`（同步 MapperError 捕获，成功 / 其他异常显式失败）、`revokedProxy` 工厂 |
| `mapper-path.test.ts` | 链式候选、字面键 / 多级路径、数组下标硬化、原型链安全、源 getter 抛错、不可变性、路径数组复制 |
| `mapper-terminals.test.ts` | 各终结器、零值兜底、oneOf、raw/exists、abs（含 boolean 简写）、`integer` 的 roundMode 与 int 别名、`float` 的 precision / roundMode、边界与溢出钳制 |
| `mapper-coerce.test.ts` | JSON 数字字面量（含指数溢出拒绝）、bool 宽松转换（含 valueOf 返回 null/undefined、真假集合优先与大小写边界）、string 选项 |
| `mapper-define.test.ts` | 字段表、required 聚合、默认值 / optional / map（含默认值立即求值、数组元素 map）、嵌套、`__proto__` 字段名、兜底引用共享、字符串默认值不 trim |
| `mapper-index.test.ts` | `Mapper` 构造器（float / number / integer 的 coerce 简写、`integer` roundMode 与 int 别名、`float` precision / roundMode、bool 字段转换、oneOf 默认值校验）、raw、string 选项、array 元素 required / optional / default |
| `mapper-query-required-map.test.ts` | 链式 required 抛错与 issue 形状（空白归类、数字下标路径）、终结器 map 选项（单函数 / 数组 / 空数组 / 兜底 / required 跳过 / 异常透传 / abs 顺序） |
| `mapper-validation.test.ts` | keys / options / defaultVal / map / oneOf / 字段表 / Schema 选项 / MapperError 入参兜底；Proxy / 抛错 getter / revoked Proxy 形状异常（含字段描述符判定 `isField`）；Field.default 归一化；array/record 显式 null；raw null 暂缓项 |

新增能力至少覆盖：正常值、缺失、类型不符、候选回退、默认值、错误路径、非法入参兜底。
错误期望用 `expect(() => ...).toThrow(...)` 或 `mapperErrorOf`（成功 / 其他异常显式失败），禁止空 `catch` 吞掉测试异常。

当前 7 个测试文件共 223 条用例，`packages/mapper/src` 覆盖率：语句 99.25% / 分支 98.16% / 函数 99.09% / 行 99.37%
（`pnpm test:coverage` 全量输出为准）。剩余未覆盖点为不可达防御分支（`oneOfCore` 重复的非数组校验、`toFiniteNumber` 的有限数字分支、`clampToSafeRange` 的 NaN 分支、`rawCore`/`boolCore` 在公共路径已被跳过的 nullish 分支）与 `Mapper` 私有构造器。

```bash
pnpm --filter @vueboot/mapper typecheck
pnpm exec vitest run packages/mapper
pnpm test:coverage
```

## 改动检查清单

1. 是否绕过了 `internal.ts` 造成两套入口行为不一致？
2. 是否引入了可变状态或原地修改？
3. 是否仍拒绝危险路径段，并用 `defineProperty` 输出字段？
4. 新数字 / 布尔规则是否有边界用例（`NaN` / `Infinity` / `-0` / 溢出 / 字符串字面量）？
5. 是否把业务错误文案 / 错误类型 / 接口契约塞进了 base？
6. 新公共入参是否覆盖 `null` / 数组 / Proxy / 抛错 getter / revoked Proxy 兜底？
7. `README.md` / `docs/*.md` / `docs/API.md` 与 JSDoc 是否同步？文档链接是否指向 `docs/` 下位置，有无旧路径（包根 `API.md` / `CHANGELOG.md`）残留？