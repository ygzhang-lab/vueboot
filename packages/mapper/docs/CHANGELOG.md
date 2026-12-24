# @vueboot/mapper

## 1.1.2

> 随 Changesets `fixed` 组与其他包同步升至 `1.1.2`；本包无功能变更。

## 1.1.1

> 随 Changesets `fixed` 组与 `@vueboot/http` 同步升至 `1.1.1`；本包无功能变更。

← [VueBoot](../../../README.md) · [Mapper 使用指南（README）](../README.md) · [Mapper 接口参考（API）](./API.md)

## 1.1.0

> `1.1.0` 预防性兜底加固（仅加固与文档，不新增公开接口、不改函数签名、不收紧已接受入参）。

### Patch Changes

- **路径段校验 TOCTOU 修复（MAP-01）**：`normalizeKeys` 改为单次显式索引遍历校验并复制路径段，不再依赖自定义 `Symbol.iterator` 的二次遍历；候选 / 路径数组的 `length`、索引读取抛错或路径段非字符串 / 非负整数时统一抛文档化 `TypeError`。`resolvePath` 拒绝非 `string` / `number` 段，非字符串段不再经 `ToPropertyKey` 绕过 `__proto__` / `constructor` / `prototype` 守卫。
- **`MapperError.issues` 归一化加固（MAP-02）**：`readIssues` 改为显式索引遍历并分别捕获 `length` 与索引读取异常，不再依赖可被覆盖的 `issues.map`；抛错索引 getter / Proxy trap 归一为空串条目，`length` 读取抛错归一为空列表，不再掩盖原始错误。
- **`array(item)` 稀疏与异常元素加固（MAP-03）**：`arrayCore.parse` 改为显式索引遍历 `0..length-1`，稀疏数组空洞按缺失处理（`required` 报 `field missing`，可选 / 默认取对应值）并输出稠密数组；元素读取抛错按 `type mismatch` 记录 issue 继续聚合，`length` 读取抛错按数组不匹配处理，不再被覆盖 `map` 属性或原生异常中断。
- **Schema 解析期复验与循环防护（MAP-04）**：解析期再次安全读取 `Object.keys(fields)` 与 `fields[key]` 并校验字段描述符，失败记录 `invalid field map` / `invalid field descriptor` issue；新增活动字段表集合与最大嵌套深度（128）检测，循环 schema 记录 `circular schema reference`、过深嵌套记录 `schema nesting too deep`，统一转为 `MapperError` 而非原生异常 / 栈溢出。
- **选项数组形状异常兜底（MAP-07）**：`resolveStringList` 按显式索引复制快照（`length` 读取抛错回退默认集合、单索引抛错跳过该条目），`normalizeMap` 按显式索引校验并复制新数组后执行（校验与执行不再二次遍历原数组，异常统一抛 `TypeError`）；`assertOneOfAllowed` 显式索引校验并返回安全快照，`Mapper.oneOf` / `MapperQuery.oneOf` 解析期使用快照且不依赖可被覆盖的 `includes` 属性。
- **文档警示（MAP-05 / MAP-06 与设计观察）**：补充数组元素缺省默认值同样共享同一引用（跨次解析共享，SSR 多请求复用 Schema 时需先拷贝，2.0 再评估改为新引用）；明确 `MapperError.message` / `issues[].path` 为纯文本不做 HTML 转义，渲染前按纯文本处理（勿交 `v-html` / `innerHTML`）；补充 `optionObject` 保留继承可枚举选项在全局 `Object.prototype` 污染下的安全影响说明（1.x 保持行为，2.0 再评估仅读自有键）。

## 1.0.0

> 本包随 Changesets `fixed` 组与其他四包同步升至 `1.0.0`。

### Major Changes

- **错误文案与 `issues.kind` 统一改为英文**：`MapperError.issues[].kind` 取值由 `字段缺失` / `类型不符` 改为 `field missing` / `type mismatch`，issue 的 `message` 与 `[mapper]` 前缀错误 message 同步改为英文（如 `keys() candidates must be a string or an array of strings`、`field "x" of fields must be created by a Mapper field builder`、`field missing (tried ...)`）。若业务按 `kind` 或错误文本做分支判断，请同步更新；公开 API 签名不变。`int()` / `Mapper.int()` 原计划在 `0.9.0` 移除但 `1.0.0` 仍作为废弃别名保留，后续版本再移除。

### Patch Changes

- 文档与测试整理：
  - 重构 README 为 Vue 3 项目工作流（链式 `MapperQuery` 与声明式 `Mapper.define` 两套入口），新增 `docs/` 专题文档（`design.md`、`query.md`、`schema.md`、`conversions.md`），`API.md` 与 `CHANGELOG.md` 迁入 `docs/`（`package.json` 的 `files` 改为发布 `dist`、`docs`、`README.md`）。
  - `docs/API.md` 补全入口元数据、值导出 / 类型导出清单、执行顺序、入参校验与错误契约、无事件 / 无拦截器 / 无存储 / 无生命周期说明与本次版本标注。
  - 补强入参兜底与边界测试（源对象 getter 抛错、revoked Proxy 作为 options / 字段表 / 候选 / 白名单 / issues、字段表 getter 与 `ownKeys` 抛错、指数溢出数字字符串拒绝、`valueOf` 返回 `null` / `undefined`、自定义布尔集合大小写与真假集合优先级、数组元素 `.map()`、字段默认值立即求值与兜底引用共享等）；7 个测试文件 / 208 条用例，覆盖率语句 99.52% / 分支 98.66% / 函数 99.12% / 行 99.73%。
  - 修正 `int()` / `Mapper.int()` 的过时版本描述，补充字符串默认值不 trim、自定义布尔集合元素不归一化与空串按 false、`Schema` 持有字段表引用、数组元素忽略 `.keys()`、数字下标链式 issue path 以点号连接、空字符串 `api`、`MapperError` 只做结构归一不做脱敏等边界说明。
- 入参兜底与异常安全加固（不改变合法输入的默认行为）：
  - `isPlainRecord`、`resolvePath`、`assertFieldMap`、`isField` 与 `MapperError` 对 Proxy / 抛错 getter / revoked Proxy 按非法值、不可达或空串归一，不再透出原生属性读取或 `instanceof` 异常；`isArrayValue` 统一异常安全的数组判断。
  - 字段表对象为 revoked Proxy / `getPrototypeOf` trap 抛错 / `Object.keys` 或字段属性读取抛错时统一抛文档化 `TypeError`；`MapperError` 的 `issues` 为 revoked Proxy 时按 `[]` 处理，条目属性读取抛错按空串归一。

## 0.9.0

No changes in this release.

## 0.8.0

### Minor Changes

- ba9700d: `int()` / `Mapper.int()` 更名为 `integer()` / `Mapper.integer()`，旧名保留为废弃别名。原计划在 `0.9.0` 移除，但为免破坏性变更，`0.9.0` 实际仍保留该别名，移除留待后续版本。`integer()` 新增 `roundMode` 选项（默认 `trunc`），把浮点数按策略转为整数；`float()` / `Mapper.float()` 新增 `precision` / `roundMode` 精度选项。

## 0.7.0

### Minor Changes

- 0b2735f: `@vueboot/http` 会话刷新可靠性加固（0.7.0）：
  
  - `invalid` / `refresh-failed` 事件的 payload 新增脱敏 `error` 与 `recoverable`，
    业务可区分客户端主动刷新的瞬态失败（network / timeout / HTTP >= 500）与服务端权威失效，
    避免网络抖动把用户踢回登录页。
  - `SessionOptions` / `CreateHttpOptions` 新增可选 `isRecoverableError(error, reasons)`，
    可覆盖默认瞬态判定；只认严格 `true`，回调抛错按 `false` 处理。
  - `markInvalid` 支持携带 `error`（`markInvalid(reason, error?)`），统一脱敏后写入 payload；
    事件派发顺序保持 `invalid` → `change` → `refresh-failed` 不变。
  - 修复 `bootstrap` 刷新失败污染认证冷却的问题：失败不再写入 `unauthorized` 冷却，
    `isCoolingDown("bootstrap")` 恒为 `false`，同一 tab 的 401 刷新可立即重试。
  - 新增跨 tab 刷新单飞：启用 Web Locks 时同一存储的多个 tab 串行刷新，
    锁内重读存储并直接采纳更新的快照；无 `navigator.locks` 时保持原有行为。
    新增可选 `refreshLockName`（`string | false`），`createHttp` 按 `storage.key` 派生；
    显式配置锁名但 `storage: false` 时锁不会生效，开发期给出提示。

## 0.6.1

### Patch Changes

- a9ee0b3: mapper 入参兜底与文档加固：`options` 传数组显式抛 `TypeError`，Proxy / 抛错 getter 按缺省选项处理；`Field.default()` 与构造器共用默认值归一化（`.map()` 后清除）；`array` / `record` 补齐显式 `null` 的类型签名；`MapperError.issues` 归一化为合法 `{ path, message }`；`optionObject` 使用无原型副本并保留继承选项；补全 JSDoc、校验测试与 API 边界说明。

## 0.6.0

No changes in this release.

## 0.5.0

### Patch Changes

- 0fd5701: 加固全部公共导出函数的入参校验：`null`、`undefined`、错误类型、`Symbol`、畸形对象不再触发原生 `TypeError`，改为文档化的兜底值、显式 `TypeError` 或既有业务错误；补齐每个包对应测试。

## 0.4.2

No changes in this release.

## 0.4.1

### Patch Changes

- df5f444: `MapperQuery` 新增 `required()` 与各值终结器的 `map` 选项（单函数或函数数组）；
  `required` 在所有候选失败时抛 `MapperError`，`map` 在解析后按顺序转换。

## 0.4.0

No changes in this release.

## 0.3.3

### Patch Changes

- 8a6824d: `@vueboot/event`：`once` 返回的卸载函数改为复用 `on` 的 O(1) 定向删除，`off(event, handler)` 改为直接遍历 `Set` 边删，去掉快照数组分配；公开 API、派发快照与错误上报语义不变。
- 1457728: 文档分层：每个包的 README 聚焦用户用法与 FAQ，实现级接口细节拆到同目录 API.md，README/API 顶部回链项目根 README；API.md 一并加入各包发布产物（`files`）。

## 0.3.2

No changes in this release.

## 0.3.1

### Patch Changes

- 补齐 `Session` 的运行时导出：`@vueboot/http` 的入口现在把 `Session` 作为值导出，并补 `SessionOptions` / `SessionRefresh` 类型导出，与 `index.d.ts` 保持一致；`createHttp` 产出的 `session` 与 `new Session(options)` 是同一个类，构造参数类型为 `SessionOptions`。
- 收窄 `@vueboot/http` 的装配期 origin 警告：只有 `baseURL` 本身是绝对 / 协议相对地址却解析不出 origin（属配置缺陷）时才提示；相对 `baseURL`（如 `/api`）在没有 `location` 的 node / SSR / 测试环境属正常配置，不再告警。生产构建不输出，且不改变认证头注入行为。

## 0.3.0

### Patch Changes

- f54e70d: 关闭 esbuild / tsup 的 sourcemap 输出：四个包的 `dist` 不再附带 `*.js.map`，构建产物不包含任何源码映射或源码文本
  （此前仅去掉 `sourcesContent`，仍会发布行列映射文件）。包体积与发布内容随之收敛。
- f54e70d: 补齐 `main` 字段（指向 `./dist/index.js`）：让忽略 `exports` 的旧解析器（webpack 4、
  旧 Jest resolver）落到确定入口，而不是报 "Cannot find module"。

## 0.2.0

No changes in this release.
