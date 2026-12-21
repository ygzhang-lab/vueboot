# @vueboot/mapper — 零依赖纯函数取值与实体映射（设计说明）

← [VueBoot](../../../README.md) · [Mapper 使用指南（README）](../README.md) · [Mapper 接口参考（API）](./API.md)

本文说明 `@vueboot/mapper` 的设计取舍、内部约束、依赖边界，以及适用于 / 不适用哪些项目。

## 定位

`@vueboot/mapper` 是一个**零依赖、纯函数**的取值与实体映射工具，面向 Vue 3 项目的 API 适配层与配置取值场景，提供两套共享同一套解析规则的入口：

```text
@vueboot/mapper（src/index.ts）
  ├─ Mapper / Schema / Field               声明式实体映射（field.ts + schema.ts）
  ├─ MapperQuery                           链式取值（query.ts）
  ├─ MapperError / 公共类型与选项常量        types.ts
  └─ internal.ts                           候选归一化、安全深取值、类型转换（两套入口共用）
```

- **链式入口 `MapperQuery(source)`**：从任意结构里按候选路径取单个值，遇到第一个匹配立即返回，适合 token、配置、局部字段。
- **声明式入口 `Mapper.define(fields)`**：一次定义整个对象形状，调用 `parse()` 单次遍历聚合全部字段错误后抛 `MapperError`，适合实体、列表项与嵌套结构。

两套入口共用 `src/internal.ts`：候选键归一化（`normalizeKeys`）、安全深取值（`resolvePath`）、JSON 数字解析（`toFiniteNumber`）、宽松布尔（`toBoolLoose`）、选项归一化（`optionObject`）、默认值归一化与数字舍入（`roundToPrecision` / `roundToInteger`）都在这里实现，保证行为完全一致，不要在某套入口单独复制规则。

## 核心设计取舍

### 候选键回退而不是抛出首个错误

接口字段名不稳定（`nickname` / `name` / `user.displayName`）时，业务代码通常写成 `a ?? b ?? c` 外加类型判断。本包把「候选路径 + 类型匹配」作为一等概念：

- `string` 是一级**字面键**，`string[]` 是多级路径；按声明顺序依次尝试；
- `null` / `undefined` 视为缺失继续下一个候选，类型不符也继续；
- 全部候选失败时：链式返回 `defaultVal`（或在 `required()` 时抛 `MapperError`）；声明式按 `required` / `optional` / `default` 处理。

### 严格类型 + 显式 `coerce`

数字解析默认只接受 JS 有限数字，不隐式转换字符串，避免 `"18"`、`""`、`"0x10"` 被宽松解析污染数据。确认后端给 JSON 数字字符串时显式开启 `coerce`，并且只认 JSON 数字文法（拒绝 `0x10` / `0b101` / `1_000` / `+1` / `.5` / `5.` / 空串 / 非有限结果），不引入 `parseInt` / `Number` 的宽松语义。

整数取整（`roundMode`）与浮点精度（`precision` / `roundMode`）统一走 `internal.ts` 的 `resolveIntegerRoundMode` / `resolveFloatRounding` / `roundToInteger` / `roundToPrecision`，语义与 `@vueboot/helper` 的数字函数一致：安全整数快速路径、`10 ** precision` 因子、超出安全整数按方向钳制、`-0` 归一为 `0`。非法选项在终结调用 / 构造字段时立即抛错，不静默兜底。

### 字段描述符不可变

`Field` 的 `.keys()` / `.required()` / `.optional()` / `.default()` / `.map()` 全部返回新实例，不原地修改。这样同一份字段定义可以在多个 Schema 中复用，也可以缓存查询对象，不会因为某次修饰顺序不同互相污染。

`required` / `optional` / `default` 三者互斥，**最后一个修饰生效**；`.default(v)` 与构造器 `defaultVal` 共用字段构造器注入的 `normalizeDefault`，`.map()` 改变输出域后清除旧归一化器，避免把旧域规则套到新域默认值上。

### 默认值归一化与转换时机

- 基础类型构造器（`string` / `integer` / `float` / `number` / `bool` / `array` / `record`）在构造时归一化 `defaultVal`；`.default(v)` 走同一归一化器；`oneOf` 注入白名单断言；`raw` 不注入（显式 `null` 会原样作为兜底值返回）。
- `string` 默认值只做类型兜底（非字符串 → `""`），**不做** `trim`、`emptyAsInvalid` 或布尔字符串转换；`integer` / `float` 默认值会参与取整 / 精度舍入；`bool` 默认值只接受布尔（其余 → `false`）；`array` / `record` 非数组 / 非普通对象回退 `[]` / `{}`，合法值保留原引用。
- 字段 `.map(fn)` 在调用时就立即对**当时的**默认值执行一次（默认值属于当前输出域），之后解析命中值时按声明顺序执行 transforms，缺失时直接返回已转换过的 `config.defaultVal`，不会重复执行；转换函数抛错会在 `.map()` 调用或解析时原样抛出。
- 链式终结器的 `map` 是 options 的一部分，在终结器解析（含 `abs` / `roundMode` / `precision`）之后执行，兜底值也执行；`required` 抛错时跳过（也不校验 `map` 合法性）；转换函数异常原样抛出。

### 错误聚合与职责边界

声明式 `parse()` 单次遍历字段表，每个 `required` 字段失败只记录 issue 不中断，最后一次性抛 `MapperError`；`issues` 带完整路径（点号 + 数组下标如 `notices[0].id`）。链式 `required()` 一次只取一个值，失败立即抛只含一条 issue 的 `MapperError`。

本包只回答**「结构与类型对不对」**：字段表、候选路径、`required` / `optional` / `default`、`emptyAsInvalid`、`MapperError.issues`。**「这个接口怎么报错 / 怎么展示」** 属于应用层：`ApiMappingError`、业务级文案定制、源字段标注、HTTP 状态、顶层列表守卫与 `parseEntity` / `parseList` 桥接都不在本包内，也不应下沉进来。`MapperError` 已提供 `api` 前缀能力与内置的固定英文失败原因（`field missing` / `type mismatch` / `not a plain object` 等，供结构排错，不做业务文案定制），业务包装不要反向依赖本包之外的业务错误类型。

`MapperError` 只做**结构化归一**（脏 `api` / `issues` 归一为 `undefined` / `[]` / 合法条目），不做业务错误类型映射，也不做敏感信息脱敏：本包自动产生的 issue 仅含字段路径与固定英文原因，不包含原始字段值；调用方自行构造时传入的 `api` / `issues` 会原样进入 `message`。

本包**无事件、无拦截器、无存储、无生命周期清理**：纯函数、无全局状态 / 单例，不需要 `dispose` 或清理，也不访问 DOM / `window` / 浏览器存储。

### 原型安全

- 路径段命中 `__proto__` / `constructor` / `prototype` 一律判为不可达（返回 `undefined`，继续下一候选或回退默认值）。
- 深取值只读**自有属性**（`Object.prototype.hasOwnProperty`），不触碰原型链；只有对象与数组可作为容器下钻，函数与原始值不参与下钻；数组只接受非负整数或纯数字字符串下标（无前导零，`"length"` 不是 JSON 数据）。
- 声明式输出对象用 `Object.defineProperty` 写入字段，因此字段名本身是 `__proto__` 时仍作为普通自有属性保存，不会改写原型；但源数据里的 `__proto__` 路径不可读，该字段按缺失回退默认值。
- 选项对象浅拷贝到无原型副本并跳过危险键，保留继承来的可枚举选项；Proxy / 抛错 getter 在拷贝阶段按「未传选项」处理，后续读取不再穿透。

### 入参兜底与异常安全

公开入口对非法 keys / options / defaultVal / map / oneOf 白名单 / 字段表显式校验：

- 非法输入要么回退文档化兜底值，要么抛文档化 `TypeError` / `RangeError` / `Error` / `MapperError`；
- `null` / 原始值 options 按省略处理；**数组不是 options**，`optionObject` 抛 `TypeError`；选项浅拷贝到无原型副本并跳过危险键；
- 形状异常（Proxy / 抛错 getter / revoked Proxy）在选项读取、字段表校验、路径取值、字段描述符判定（`isField`）与 `MapperError` issues 归一化时均做了异常安全处理：按非法值 / 不可达 / 空串字段处理，不把原生异常透给调用方（其中 revoked Proxy 的异常安全兜底为 `1.0.0` 新增；抛错 getter options 自 `0.6.1` 起）；
- 类型签名暂未放宽到 `null` options、非负整数路径段与 `MapperError` 脏入参（运行时支持），属于已文档化的当前边界，留待后续 minor 统一处理。

## 约束

1. **纯函数 / 零依赖**：不得 import Vue、axios、Node 内置模块、其他 `@vueboot/*` 包、业务代码或 `@/` 别名；同一输入永远同一输出。
2. **ESM only**：不产出 CJS，构建目标 ES2020。
3. **DOM / SSR 安全**：不访问 `window` / `document` / `navigator` / `localStorage` / `Blob`，Node / SSR 可直接使用。
4. **包边界**：不引入应用层代码、业务错误类型、日志实现、store 或接口语义；不与其他包互相 import。
5. **两套入口共享 internal.ts**：候选解析、类型转换、舍入、默认值归一化不要绕过 `internal.ts` 各写一份。
6. **不可变**：`MapperQuery` 与 `Field` 的修饰方法都返回新实例，不得原地修改。
7. **原型安全**：路径段守卫、自有属性读取、`Object.defineProperty` 输出字段不得回退成普通赋值或原型链查找。
8. **入参兜底**：新增公共导出必须校验入参类型与关键取值，并覆盖兜底路径测试；错误契约见 [AGENTS.md](../AGENTS.md)。
9. **文档同步**：公共 API / 选项 / 行为变化同步 `docs/API.md`；用户用法变化同步 `README.md`；内部不变量更新 `AGENTS.md`；专题细节更新 `docs/*.md`。
10. **无事件 / 拦截器 / 存储 / 生命周期**：不派发事件、不提供拦截器或持久化存储、无全局状态 / 单例与清理要求；纯函数无状态，不访问 DOM / `window` / `localStorage`。

## 依赖

| 依赖 | 声明方式 | 说明 |
| --- | --- | --- |
| 第三方运行时库 | 无 | 只用标准 JS 语言能力（对象 / 数组 / `Object.defineProperty` 等） |
| `vue` / `axios` | 无 | 不依赖框架，可用于 Node / SSR / 任意现代打包器 |
| 构建工具 | `tsup`（dev） | 输出 `dist/index.js` 与 `dist/index.d.ts`，ESM，目标 ES2020 |
| 测试 | `vitest`（dev） | node 环境，无 jsdom |

## 适用于 / 不适用于

**适用**：

- Vue 3 SPA / 后台项目的 API 适配层：统一字段别名、可选字段、嵌套实体与错误聚合；
- 接口字段结构不稳定、后端数字给成字符串或小数需要取整 / 保留精度的项目；
- 只需从响应里取少量字段（token、昵称、配置）的轻量场景；
- Node 脚本、SSR / Nuxt 类应用、纯逻辑层需要一个零依赖、无 DOM 访问的结构解析工具；
- 需要原型安全与严格入参兜底的公共基础包场景。

**不适用或需要额外考虑**：

- 需要运行时 JSON Schema / 表单校验 / 类型生成：本包只做结构映射与类型转换，不做任意校验规则引擎；
- 需要深拷贝、不可变数据隔离或冻结：`array()` / `record()` 返回源引用或构造时兜底引用，需要隔离时由使用方自行拷贝；
- 需要业务错误类型、接口状态码、日志、列表守卫、国际化文案：这些属于应用层或上层包，本包不提供；
- 需要把 `undefined` 作为合法字段值并区分「缺失」与「显式 undefined」：本包把 `undefined` / `null` 都视为缺失（`raw` 也不例外）；
- 需要解析非普通对象（`Date` / `Map` / `Set` / class 实例 / 数组）为 `record`：`record` 只认原型为 `Object.prototype` 或 `null` 的普通对象；
- 需要用 `null` 作为 `raw` 的「无默认值」哨兵：当前显式传 `null` 会原样返回（已知限制）。

## 文档地图

| 文档 | 面向 | 内容 |
| --- | --- | --- |
| [README](../README.md) | 使用者 | 介绍、安装、Vue 3 两套入口工作流程、QA、API 链接、覆盖率与速查 |
| [query.md](./query.md) | 使用者 / 协作者 | 链式 `MapperQuery`：候选键、数组下标、`required`、`map`、`exists`、不可变性与边界 |
| [schema.md](./schema.md) | 使用者 / 协作者 | 声明式 `Mapper.define` / `Schema`：字段表、修饰器、嵌套 `array` / `record`、错误聚合、原型安全 |
| [conversions.md](./conversions.md) | 使用者 / 协作者 | 类型转换规则：字符串 / 数字 / 布尔 / 枚举 / 数组 / 对象、`coerce`、`roundMode`、`precision`、默认值 |
| [API.md](./API.md) | 使用者 | 完整导出、签名、选项、转换表、执行顺序、入参兜底、边界条件与版本标注 |
| [AGENTS.md](../AGENTS.md) | 协作者 | 内部契约、解析执行顺序、不变量、易错点、测试方式 |
| [CHANGELOG.md](./CHANGELOG.md) | 使用者 / 协作者 | 版本变更记录 |
## 安全边界（1.1.0 补充）

- **只读取值与原型安全**：`resolvePath` 只读源对象自有属性、拒绝 `__proto__` / `constructor` / `prototype` 与非 `string` / `number` 路径段；输出字段用 `Object.defineProperty` 写入。本包不写回源对象，也不做深拷贝。
- **形状异常兜底**：候选路径数组、`map` 数组、`oneOf` 白名单、`trueStrings` / `falseStrings` 集合均按显式索引单次遍历并快照，避免自定义 iterator / 覆盖 `includes` / 二次遍历；`MapperError.issues` 逐索引安全归一；字段表解析期复验并检测循环 / 过深嵌套。
- **错误文本是纯文本**：`MapperError.message` / `issues[].path` 不做 HTML 转义，消费方渲染前按纯文本处理。
- **共享默认引用**：缺失兜底 `[]` / `{}`、数组元素默认值、`.default(v)` 传入的合法数组 / 对象保留引用并在多次解析间共享；SSR / 跨请求复用 Schema 时消费方原地修改会污染后续请求（2.0 再评估改为新引用）。
- **继承选项**：`optionObject` 使用 `for...in` 保留原型式选项，若应用存在 `Object.prototype` 污染可能被当作选项；应用层需防原型污染（2.0 再评估仅读自有属性）。
