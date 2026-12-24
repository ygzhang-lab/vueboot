# AGENTS.md — VueBoot

pnpm workspace 多包仓库。五个包独立发布，必须保持包边界清晰。

## 结构

当前五个包均为 `1.1.2`（Changesets `fixed` 锁步版本），本次发布说明见根 [CHANGELOG.md](./CHANGELOG.md)。

| 包                     | 目录                   | peer 依赖  | 子路径入口 | 测试（文件 / 用例） | 文档 |
| ---------------------- | ---------------------- | ---------- | ---------- | ------------------- | ---- |
| `@vueboot/http`        | `packages/http`        | axios      | 无         | 9 / 476             | [README](packages/http/README.md) · [API](packages/http/docs/API.md) · [AGENTS](packages/http/AGENTS.md) |
| `@vueboot/event`       | `packages/event`       | vue        | `./core`   | 4 / 155             | [README](packages/event/README.md) · [API](packages/event/docs/API.md) · [AGENTS](packages/event/AGENTS.md) |
| `@vueboot/composables` | `packages/composables` | vue（`use-http` 可选 axios 仅类型） | `./user-agent`、`./orientation`、`./environment`、`./use-user-agent`、`./use-http` | 36 / 467 | [README](packages/composables/README.md) · [API](packages/composables/docs/API.md) · [AGENTS](packages/composables/AGENTS.md) |
| `@vueboot/mapper`      | `packages/mapper`      | 无         | 无         | 7 / 223             | [README](packages/mapper/README.md) · [API](packages/mapper/docs/API.md) · [AGENTS](packages/mapper/AGENTS.md) |
| `@vueboot/helper`      | `packages/helper`      | 无         | 无         | 11 / 324            | [README](packages/helper/README.md) · [API](packages/helper/docs/API.md) · [AGENTS](packages/helper/AGENTS.md) |

合计 67 个测试文件 / 1645 条用例。每个包的源码在 `packages/<name>/src`，测试在同目录 `__tests__`；
包根只保留 `README.md` 与 `AGENTS.md`，其余文档统一在 `packages/<name>/docs/`（均随 npm 产物发布）：

- `packages/http/docs/`：`API.md`、`CHANGELOG.md`、`design.md`、`client.md`、`session.md`、`events.md`、`cross-tab.md`
- `packages/event/docs/`：`API.md`、`CHANGELOG.md`、`design.md`、`events.md`、`lifecycle.md`、`isolation.md`
- `packages/composables/docs/`：`API.md`、`CHANGELOG.md`、`design.md`、`environment.md`、`user-agent.md`、`http.md`、`utilities.md`
- `packages/mapper/docs/`：`API.md`、`CHANGELOG.md`、`design.md`、`query.md`、`schema.md`、`conversions.md`
- `packages/helper/docs/`：`API.md`、`CHANGELOG.md`、`design.md`、`validation.md`、`string.md`、`number-format.md`、`random.md`、`object-function.md`、`color.md`

## 当前版本与发布状态

- 五个包 `package.json` 版本已统一为 `1.1.2`，各包 `docs/CHANGELOG.md` 与根 `CHANGELOG.md` 的 `1.1.2` 条目已整理完成；
  `.changeset/` 中的待消费 changeset 已合并并清理（仅保留 `config.json` 与 `README.md`），包根不得保留 Changesets 生成的 `CHANGELOG.md`。
- `1.1.2` 为 `@vueboot/composables` 的功能补丁版本：Promise 风格 HTTP 入口更名为 `useHttpPromise`（`useSyncHttp` 保留 `@deprecated` 兼容别名）；`useUserAgent` 新增 `focus` / `visibilitychange` 按原始 UA 变化按需刷新；`isWeChat` 只认 UA 的 `MicroMessenger` 并异步复核微信桥接（3 秒超时未就绪置 `false`，UA-CH 与桥接补写按原始 UA 合并）。其余四包随 `fixed` 组同步版本、无功能变更（`helper` 仅内部整理 `maskSensitive` 守卫分支）。五包均不新增公开接口、不改函数签名、不收紧已接受入参；详细条目见各包 `docs/CHANGELOG.md` 与根 `CHANGELOG.md`。
- 推送 `main` 后 Release workflow 在无 changeset 时会直接按 `package.json` 当前版本执行 `scripts/publish.mjs` 发布并创建 tag / GitHub Release；
  推送前务必确认测试、类型检查、构建与文档校验全部通过。
- `1.x` 为维护版本：公开接口与函数签名已冻结，仅做维护和迭代优化（向后兼容的 `patch` / `minor`）；
  禁止在 `1.x` 内删除 / 改名公共导出、新增公开接口或改变函数签名、收紧已接受入参或改变默认行为，破坏性变更必须留待 `2.0.0` 并同步根 `CHANGELOG.md`。
- `1.0.0` 的破坏性变更：五包运行时错误与开发期告警文案英文、`mapper` 的 `MapperError.issues[].kind` 英文（`field missing` / `type mismatch`）、
  `helper` 数值断言收紧（有限数字 / `coerce` 默认关闭）与 `randomInt` / `randomFloat` 改名（不保留旧名）。

## 文档分层

每个包三份文档，职责不同，不要互相搬运内容：

- 写文档或修改文档必须同步 `src` 源代码，表述用词统一准确无歧义，反之亦然。
- 根 `README.md`：项目总览 —— 包一览、安装、快速上手、子包介绍、示例项目、设计原则、覆盖率汇总、版本与发布；
  不写单个包的接口细节。
- 根 `CHANGELOG.md`：面向使用者的版本发布说明与统一迁移指引（总览、破坏性变更、各包亮点、兼容性与验证）；
  单个包的详细逐条记录仍在各包 `docs/CHANGELOG.md`，不要把包内细节全部搬进根文件。
- `packages/<pkg>/README.md`：用户文档（给人看）—— 这个包解决什么问题、安装、按 Vue 3 项目工作流组织的
  使用示例、FAQ、边界提醒与覆盖率。顶部必须回链 `[VueBoot](../../README.md)`，并链到同包
  `[API](./docs/API.md)` 与各专题文档。复杂技术特性的内部实现不写在这里：一句话说明 + 链接到 `docs/API.md`。
- `packages/<pkg>/docs/API.md`：接口文档 —— 入口元数据、完整导出、选项表、函数签名、返回值、事件、
  执行顺序、错误形状、入参兜底与边界条件，全部接口标明版本号（哪一个版本新增 / 变更 / 弃用）。
  顶部回链 `../../../README.md` 与 `../README.md`。必须随 npm 产物发布，即该包 `package.json` 的
  `files` 包含 `dist`、`docs`、`README.md`，`docs/` 内同时包含 `API.md`、`CHANGELOG.md`、`design.md`
  与各主题专题文档。
- `packages/<pkg>/AGENTS.md`：智能体 / 协作者文档 —— 文档地图、不变量、装配与执行顺序、易错点、
  测试方式、改动检查清单；不复述用户教程。
- `packages/<pkg>/docs/*.md`：专题文档（设计说明与各功能域），面向使用者 / 协作者，顶部回链
  `../../../README.md` 与 `../README.md`，专题之间用 `./<name>.md` 互链。

同步规则：

- 新增 / 修改公共导出、选项、事件、拦截器顺序、运行时错误 / 告警文案 → 更新同包 `docs/API.md`；
- 用户可见用法变化（新增常用场景、行为变化）→ 更新同包 `README.md` 的快速开始 / FAQ（必要时同步对应专题文档）；
- 仅内部实现变化 → 只更新同包 `AGENTS.md`；
- 版本变更记录维护在 `docs/CHANGELOG.md`；Changesets 版本 PR 若在包根生成 `CHANGELOG.md`，发布前需合并回
  `docs/CHANGELOG.md` 并保持仅 `docs/` 一份；
- 包根不得出现 `API.md` / `CHANGELOG.md` 或新增专题文档。

FAQ 约定：用户高频定制问题（如「如何自定义请求 / 响应拦截器」「刷新实例可以自定义吗」）
写成 README 的 FAQ 条目，附可运行示例，细节指向 `API.md`。

禁止：把 `packages/*/API.md` 的内容复制回 `AGENTS.md` 或根 `README.md`；在 README 里堆叠实现细节表格。

## 硬约束

1. **包之间不互相 import**；每个包必须可独立安装、独立 tree-shake。
   因此**不提供** `@vueboot/core` 之类的聚合包：它只能靠跨包 re-export 实现，
   既破坏本条边界，也会让只用 http 的项目连带加载 `@vueboot/composables`
   的 Vue 响应式单例与主题偏好链（并失去按包独立安装的能力）。统一入口写在根 `README.md`
   的「安装」与「设计原则」。
2. **peer 依赖只声明本包需要的**：http → axios，event → vue，composables → vue（`use-http` 子路径可将 axios 声明为可选 peer，但仅限 `import type`、运行时零依赖），mapper → 无，helper → 无。
3. **不引入应用层代码**：不得 import 业务项目、API 层、配置、日志实现、视图或 store。
4. **ESM only**：不产出 CJS，不引入 Node 内置模块。
5. **DOM/SSR 安全**：访问 `window` / `document` / `navigator` / `localStorage` / `Blob` 前必须守卫。
6. **文档分层**：每个包的 README 面向使用者、API.md 面向接口参考、AGENTS 面向协作者；
   公共 API / 选项 / 事件 / 拦截器顺序变更必须同步同包 `API.md`，用户可见用法变化同步 `README.md`；
   两份文档都不得与 `src` 行为脱节，且顶部必须回链根 `README.md`。详见上一节「文档分层」。
7. **导出函数必须做入参兜底检查**：所有公共导出函数在实现前校验入参类型与关键取值，
   不得假定调用方一定传入合法值。非法输入必须按该函数的既定契约处理——返回兜底值 / `null` /
   `undefined`，或抛出文档化的业务错误（如 `TypeError` / `RangeError` / `MapperError`）；
   禁止因未校验而出现读取 `null` 属性、`Number(Symbol)` 之类的意外 `TypeError`，
   也不得让 `NaN` / `undefined` 等污染值静默流出。新增导出函数必须同时提供兜底路径的测试。

## 文案语言约定

- 代码注释、测试 `describe` / `it` 标题、文档正文与 README 使用简体中文。
- **运行时文本统一英文**：抛出的 `Error` / `TypeError` / `RangeError` / `MapperError` 的 `message`、
  `MapperError.issues` 的固定 `kind` 取值（`field missing` / `type mismatch` 等）与原因说明、
  开发期告警（`console.warn` / `warnDev` / `Console.warn` 覆盖逻辑）一律使用英文，
  不随文档语言变化；文档中引用这些原文时保留英文（例如 `` `Cross-origin absolute URL did not receive auth headers` ``）。
- 错误 `message` 保持各包既有前缀格式：`[createHttp]` / `[session]` / `[response-unwrap]` / `[http]`（http）、
  `[EventManager]` / `[@vueboot/event]`（event）、`[@vueboot/composables]`（composables）、
  `[mapper]`（mapper）、`[helper] <from>:`（helper）；同一条错误消息只在一处定义，不在调用点重复拼接。
- 中文只用于文档说明、代码注释、测试描述与业务夹具数据（如模拟后端返回的中文业务文案）；
  测试中断言运行时错误 / 告警文本必须匹配英文原文。
- 改动运行时文案时，必须同步 `__tests__` 断言、`docs/API.md`、`docs/*.md`、`README.md`、`AGENTS.md`
  中引用的原文，并检查文档中不再残留旧中文提示文本。

## 入参兜底与契约约定

本节是多次加固沉淀的通用规则，新增 / 修改公共导出时逐条对照：

1. **兜底矩阵**：至少覆盖 `null` / `undefined` / 非对象 / 数组冒充对象 / 空字符串 key /
   非有限数字（`NaN` / `Infinity`）/ 抛错 getter 或 Proxy / 自定义实例缺字段。
   只校验顶层 `typeof` 通常不够：数组是 `object`，字符串 `"5"` 参与 `>` 比较会隐式转换。
2. **错误契约**：非法输入要么回落到文档化的兜底值，要么抛包内既定的业务错误
   （`TypeError` / `RangeError` / `MapperError`）。不得把原生属性读取异常、`Object.assign`
   空值异常等透给调用方。每个包的错误策略以该包 `AGENTS.md` 为准
   （例如 `@vueboot/event` 约定静默兜底，不得改为抛错）。错误 `message` 与开发期告警
   按「文案语言约定」使用英文，测试断言与文档引用同步原文。
3. **类型签名与运行时一致**：新增 / 本次加固的入口，以及文档明确声明接受 `null` 的入口，
   类型签名必须同步放宽（`input?: T | null`、`Partial<T>`），不得要求调用方 `as` 强转。
   尚未对齐的既有入口应在对应 API 中如实标注当前签名，留待后续 minor 统一处理。
   放宽函数参数类型时注意
   参数逆变：直接改公共接口可能破坏自定义实现；优先新增更宽的同名类型 / 具体导出类型
   （参考 `@vueboot/http` 的 `TokenSerializer` 接口保持 `string`，用
   `typeof jsonTokenSerializer` 暴露更宽的调用签名）。
4. **装配边界校验**：自定义 `axios` 实例、`Storage`、`EventManager`、`App` 等外部形状，
   在装配 / 安装阶段校验必需方法；合并 `defaults.headers` 之类可能缺失的容器前先安全初始化。
   形状守卫读取属性必须 `try/catch`，Proxy / 抛错 getter 按非法值处理。
5. **数值归一化复用**：同一语义的数值（如 `maxTouchPoints`、超时、有效期）必须共用同一
   归一化函数；禁止一处用 `Number.isFinite`、另一处依赖隐式转换导致结论矛盾。
6. **JSDoc 最低要求**：公共导出至少写清 `@param`（类型、默认值、非法值行为）、`@returns`、
   `@throws`（文档化错误类型）；常用入口给可运行 `@example`。注释与实际行为不一致时，
   以源码为准同步修正，不得保留旧描述。
7. **测试要求**：每条兜底 / 非法输入路径都要有测试；Proxy、抛错 getter、自定义实例缺字段
   这类“形状异常”也要覆盖。模块级单例（session / UA / environment / active EventManager）
   必须在 `finally` / `afterAll` 尽量还原，DOM stub 同期还原。模块内部没有公共 reset
   入口，`--no-isolate` 不作为验收条件（见「测试」一节）。
8. **文档同步**：公共签名、选项、事件、拦截器顺序变化 → 同包 `API.md`；
   用户可见用法变化 → 同包 `README.md`；实现不变量 → 同包 `AGENTS.md`。
   需要改签名或破坏行为才能修的问题，本次不擅自改：先用文档在 `API.md` 的「边界条件」
   准确记录当前语义，留给后续 minor 版本处理。
9. **版本标注**：API 文档新增 / 变更条目必须标注引入版本；patch 加固标注统一的补丁版本，
   不得只写到旧版本导致读者误以为一直如此。

## 测试

- 根目录执行 `pnpm test`；Vitest node 环境，无 jsdom。
- 测试使用相对导入（`../index` / `../user-agent`），不要依赖 `@` 别名。
- event 测试使用自定义渲染器；composables 的模块级单例需在 `finally` 还原。
- 单例（session / UA / environment / active EventManager）在 `--no-isolate` 下会串用。
  这些单例没有公共 reset 入口，`--no-isolate` **不是受支持的验收模式**；CI 与本地验收
  一律使用默认的逐文件隔离。测试仍应在 `finally` / `afterAll` 尽量还原主题、DOM stub
  与可写的全局状态，减少同文件内的污染。
- 异常断言规范：期望拒绝用 `await expect(promise).rejects...` 或各包 `rejectionOf` 辅助；
  断言抛错用 `expect(() => ...).toThrow(...)`；禁止空 `catch` / 忽略 `.catch` / 用 `try/catch`
  吞测试异常（`try/finally` 仅用于还原 stub / 作用域）；断言运行时错误文本使用英文原文。
- 当前基线（`pnpm test:coverage` 实测，67 个测试文件 / 1645 条用例）：

| 包 | 语句 | 分支 | 函数 | 行 | 阈值要求 |
| --- | --- | --- | --- | --- | --- |
| `@vueboot/composables` | 97.35% | 96.97% | 98.73% | 98.29% | 全局阈值 |
| `@vueboot/mapper` | 99.25% | 98.16% | 99.09% | 99.37% | 全局阈值 |
| `@vueboot/event` | 100% | 100% | 100% | 100% | 全局阈值 |
| `@vueboot/helper` | 99.44% | 99.32% | 100% | 100% | 全局阈值 |
| `@vueboot/http` | 98.71% | 95.31% | 98.91% | 99.64% | 全局阈值 |
| **全部** | **98.68%** | **97.08%** | **99.14%** | **99.39%** | 语句 94 / 分支 90 / 函数 93 / 行 95 |

覆盖率变化后按「版本 / 发布」清单同步本表、根 `README.md` 与各包 `README.md`。

```bash
pnpm typecheck
pnpm test
pnpm test:coverage   # 覆盖率报告输出到 coverage/，低于阈值会失败
pnpm build
```

## 版本 / 发布

- Changesets `fixed`：五包共用版本号，任一条 changeset 会把五包一起升到同一版本。
- 提交信息按实际改动描述兜底加固内容，避免夸大为漏洞修复或审计发现：本仓库的加固面向极端情况下的潜在隐患，属于预防性完善。
- 每次发布前按下述三份清单执行：
  - **A 版本与文档**：确认本次更新是 `minor` 还是 `patch` 并更新 `.changeset`；
    同步五个包的版本号（`pnpm version-packages`）；对照代码变更整理根 `README.md`、根 `AGENTS.md`、根 `CHANGELOG.md`
    与各包 `README.md` / `docs/API.md` / `AGENTS.md` / 专题文档；把 Changesets 生成的
    `CHANGELOG.md` 合并回各包 `docs/CHANGELOG.md` 并清理包根；运行 `pnpm test:coverage`，
    用最新输出更新根 `README.md` 与根 `AGENTS.md` 的覆盖率汇总数据，和全部子包 `README.md` 的覆盖率数据。
  - **B 提交与推送**：检查文件结构与 `git status`，确保临时交接文档、临时测试文件
    不在提交清单；用本次发布版本号作为提交标签（如 `v0.4.1`）；推送到远程仓库（含标签）。
  - **C 分支合并**：若当前工作分支或推送分支不是主分支（`main`），完成后必须主动告知
    用户将分支合并到主分支；不要假设用户已知，也不要在未合并时就宣称发布完成。
- 改动后 `pnpm changeset`。自动发布采用 Changesets PR 模式
  （`.github/workflows/release.yml`）：
  1. 提交 changeset 并 push `main`；
  2. Release workflow 运行 `test:coverage` / `typecheck` / `build`，由 changesets/action
     创建或更新「Version Packages」PR（写入版本号与 CHANGELOG）；
  3. review 版本级别与 CHANGELOG 后合并该 PR；
  4. 合并后的 push 再次运行 workflow，`scripts/publish.mjs` 逐包发布并自动打 tag（如 `v0.5.0`）。
- 认证使用 npm Trusted Publishing（OIDC），**不使用 `NPM_TOKEN`**。五个包需分别配置：
  npm 包 Settings → Trusted Publishers → GitHub Actions，
  Organization/User `ygzhang-lab`、Repository `vueboot`、Workflow `release.yml`；
  workflow 已声明 `id-token: write`；pnpm 11.1.3+ 原生完成 OIDC 交换（仓库锁定 12.16.1），
  无需额外升级 npm CLI。
- `scripts/publish.mjs` 在 CI 中使用
  `pnpm publish --provenance --ignore-scripts --no-git-checks`：
  workflow 已在发布前统一跑过完整验证，`--ignore-scripts` 避免五包各重复执行
  `prepublishOnly`；`--no-git-checks` 跳过 pnpm 默认的发布分支 / 工作区检查；
  脚本会校验五包版本一致并跳过已发布版本，便于失败重跑。
- 本地手动兜底：`npm login --registry https://registry.npmjs.org/` 后执行
  `pnpm version-packages`、提交版本变更，再 `pnpm release`
  （仍走 pnpm publish 与各包 `prepublishOnly`）。
- `.github/workflows/ci.yml` 在 PR / push `main` 时跑覆盖率、类型检查与构建。
- 五个包的 `prepublishOnly` 统一为 `pnpm -w test && pnpm typecheck && pnpm build`，
  即使误用单包 `pnpm publish` 也会先跑测试与类型检查。
- 发布目标是 npmjs（五个包的 `publishConfig.registry` 已固定）。
- 许可证 `MIT`，与仓库根目录 `LICENSE` 保持一致；修改时同步五个包的 `package.json`,
  以及 `packages/*/LICENSE`（npm 只收集包目录内的许可证文件）。
- 五个包的入口元数据保持一致：`main` 统一指向 `./dist/index.js`（供忽略 `exports` 的旧解析器
  落到确定入口），`exports` 里每个子路径都要同时给 `types` 与 `import` / `default`。
  `@vueboot/event` 另有 `./core` 无 Vue 入口；`@vueboot/composables` 另有 `./user-agent`、
  `./orientation`、`./environment`、`./use-user-agent`、`./use-http`。新增或调整子路径后必须 `pnpm build`
  并确认对应 `dist/*.js` 与 `dist/*.d.ts` 都已产出。
