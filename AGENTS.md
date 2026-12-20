# AGENTS.md — VueBoot

pnpm workspace 多包仓库。五个包独立发布，必须保持包边界清晰。

## 结构

| 包                     | 目录                   | 依赖  | 文档                                                                                                                     |
| ---------------------- | ---------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------ |
| `@vueboot/http`        | `packages/http`        | axios | [README](packages/http/README.md) · [API](packages/http/docs/API.md) · [AGENTS](packages/http/AGENTS.md)                      |
| `@vueboot/event`       | `packages/event`       | vue   | [README](packages/event/README.md) · [API](packages/event/docs/API.md) · [AGENTS](packages/event/AGENTS.md)             |
| `@vueboot/composables` | `packages/composables` | vue（`use-http` 可选 axios 仅类型） | [README](packages/composables/README.md) · [API](packages/composables/docs/API.md) · [AGENTS](packages/composables/AGENTS.md) |
| `@vueboot/mapper`      | `packages/mapper`      | 无    | [README](packages/mapper/README.md) · [API](packages/mapper/docs/API.md) · [AGENTS](packages/mapper/AGENTS.md)            |
| `@vueboot/helper`      | `packages/helper`      | 无    | [README](packages/helper/README.md) · [API](packages/helper/docs/API.md) · [AGENTS](packages/helper/AGENTS.md)            |

每个包的源码在 `packages/<name>/src`，测试在同目录 `__tests__`。

## 文档分层

每个包三份文档，职责不同，不要互相搬运内容：

- 写文档或修改文档必须同步 `src` 源代码，表述用词统一准确无歧义，反之亦然。
- 根 `README.md`：项目总览 —— 包一览、安装、快速上手、子包介绍、设计原则；不写单个包的接口细节。
- `packages/<pkg>/README.md`：用户文档（给人看）—— 这个包解决什么问题、安装、快速开始示例、使用场景
  FAQ、边界提醒。顶部必须回链 `[VueBoot](../../README.md)`，并链到同包 `[API](./API.md)`。
  复杂技术特性的内部实现不写在这里：一句话说明 + 链接到 `API.md`。
- `packages/<pkg>/API.md`：接口文档 —— 完整选项表、函数签名、返回值、事件、执行顺序、错误形状、
  边界条件, API 文档中全部接口标明版本号（哪一个版本新增或变更或弃用）。顶部回链 `../../README.md` 与 `./README.md`。必须随 npm 产物发布，
  即该包 `package.json` 的 `files` 必须包含 `API.md`（已迁移的 `@vueboot/http` / `@vueboot/event` / `@vueboot/composables` / `@vueboot/mapper` / `@vueboot/helper` 文档统一放在 `packages/<pkg>/docs/` 下，包含 `API.md` 与 `CHANGELOG.md`，由 `files` 中的 `docs` 发布）。
- `packages/<pkg>/AGENTS.md`：智能体 / 协作者文档 —— 不变量、装配与执行顺序、易错点、测试方式、
  发布检查；不复述用户教程。

同步规则：

- 新增 / 修改公共导出、选项、事件、拦截器顺序 → 更新同包 `API.md`；
- 用户可见用法变化（新增常用场景、行为变化）→ 同时更新 `README.md` 的快速开始 / FAQ；
- 仅内部实现变化 → 只更新 `AGENTS.md`。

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

## 入参兜底与契约约定

本节是多次加固沉淀的通用规则，新增 / 修改公共导出时逐条对照：

1. **兜底矩阵**：至少覆盖 `null` / `undefined` / 非对象 / 数组冒充对象 / 空字符串 key /
   非有限数字（`NaN` / `Infinity`）/ 抛错 getter 或 Proxy / 自定义实例缺字段。
   只校验顶层 `typeof` 通常不够：数组是 `object`，字符串 `"5"` 参与 `>` 比较会隐式转换。
2. **错误契约**：非法输入要么回落到文档化的兜底值，要么抛包内既定的业务错误
   （`TypeError` / `RangeError` / `MapperError`）。不得把原生属性读取异常、`Object.assign`
   空值异常等透给调用方。每个包的错误策略以该包 `AGENTS.md` 为准
   （例如 `@vueboot/event` 约定静默兜底，不得改为抛错）。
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

```bash
pnpm typecheck
pnpm test
pnpm test:coverage   # 覆盖率报告输出到 coverage/，低于阈值会失败
pnpm build
```

## 版本 / 发布

- Changesets `fixed`：五包共用版本号，任一条 changeset 会把五包一起升到同一版本。
- 每次发布前按下述三份清单执行：
  - **A 版本与文档**：确认本次更新是 `minor` 还是 `patch` 并更新 `.changeset`；
    同步五个包的版本号（`pnpm version-packages`）；对照代码变更整理根 `README.md`
    与各包 `README.md` / `API.md` / `AGENTS.md`；运行 `pnpm test:coverage`，
    用最新输出更新根 `README.md` 的覆盖率汇总数据，和全部子包 `README.md` 的覆盖率数据。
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
