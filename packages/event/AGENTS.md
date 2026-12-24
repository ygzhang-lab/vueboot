# AGENTS.md — @vueboot/event

`@vueboot/event` 是 Vue 3 类型安全事件总线。先读 [`README.md`](README.md)；本文件只列 agent 必须知道的内部契约、不变量与易错点，不复述用户教程。

## 文档地图

| 文档 | 面向 | 内容边界 |
| --- | --- | --- |
| `README.md` | 使用者 | 按 1 介绍 → 2 安装 → 3 使用（Vue 3 工作流程：3.1 安装插件 / 3.2 组件内监听 / 3.3 组件外监听 / 3.4 类型化事件 / 3.5 错误上报 / 3.6 多 App 与 SSR 隔离 / 3.7 core 子路径）→ 4 QA → 5 API 链接组织；保留行为速查与覆盖率 |
| `docs/design.md` | 使用者 / 协作者 | 设计取舍、约束、依赖、适用于 / 不适用场景 |
| `docs/events.md` | 使用者 / 协作者 | 事件核心：事件表与类型、注册 / 派发 / 卸载、`once`、错误上报链、原型安全、性能约定、已知边界 |
| `docs/lifecycle.md` | 使用者 / 协作者 | Vue 集成：`EventPlugin`、`useEvent`、EffectScope 生命周期、KeepAlive / bfcache、`eventBus` 门面、`$event`、开发期警告 |
| `docs/isolation.md` | 使用者 / 协作者 | 活跃 manager 模型、多 App / SSR 隔离、typed manager 跨模块共享、测试重置、`core` 子路径 |
| `docs/API.md` | 使用者 | 完整导出表、方法签名、选项、安装顺序、入参兜底、边界条件与版本标注 |
| `docs/CHANGELOG.md` | 使用者 / 协作者 | 版本变更记录与迁移提示 |

包根目录只保留 `README.md` 与 `AGENTS.md` 两份文档，其余文档（含 `API.md`、`CHANGELOG.md` 与专题）统一放在 `docs/` 下，避免根目录膨胀。

- `docs/` 目录已加入 `package.json` 的 `files`，随 npm 产物发布；新增文档必须同步加入。
- 公共 API / 选项 / 事件 / 错误形状变化 → 同步 `docs/API.md`，并按影响面更新 `README.md` 对应章节与 `docs/*.md`；
- 用户可见用法或示例变化 → 同步 `README.md`（必要时 `docs/*.md`）；
- 仅内部实现 / 不变量变化 → 只更新本文件；
- 版本变更记录维护在 `docs/CHANGELOG.md`。Changesets 发布 PR 可能在包根重新生成标准 `CHANGELOG.md`，发布前需将其合并回 `docs/CHANGELOG.md` 并保持仅 `docs/` 一份。
- 文档中提到的版本号必须与已发布状态一致：当前包版本为 `1.1.2`（随 `fixed` 组同步版本）；`1.1.1`、`1.1.0` 与 `1.0.0` 均已发布，不得把已发布版本标成未发布。

## 文件职责

- `event-manager.ts`：`EventManager` 核心。**零第三方依赖**，不得引入 Vue / DOM / logger 实现。
- `event-bus.ts`：Vue 集成（`inject` / EffectScope）与模块级活跃 manager、`eventBus` 门面、`isProductionEnv` / `warnDev`。
- `index.ts`：`EventPlugin`、类型导出、`$event` 全局属性声明。
- `core.ts`：核心子路径入口（`@vueboot/event/core`），只 re-export `event-manager`，
  不得 import Vue 或 `./event-bus`。

事件核心与 Vue 集成分层明确：往 `event-manager.ts` 加代码时不要 import `vue`。

## 接入方式

- 本包只导出 `EventPlugin` / manager，不自动安装；使用方需在 `app.mount` 之前
  `app.use(EventPlugin)`。mount 之后再安装会在 dev 环境告警（检测 `app._instance`）。
- 未安装时 `useEvent` 会回退到模块级活跃 manager（单 app 可用，多 app/SSR 不安全）。
- SSR / 多 app 使用 `{ manager, isolate: true }`，不要用 `eventBus` 门面。

## 装配与执行顺序

### `EventPlugin.install(app, options?)`（不可随意调整）

```text
0. 校验 app 形状（provide 为函数、config.globalProperties 为对象）→ 非法则告警并跳过
1. 读取 options（null / 非对象 / 数组 / 读取抛错按空选项）
   manager 未传 / null → 当前活跃实例；非 null 非法值（含数组 / 读取抛错）→ 告警并回退活跃实例
2. logger 非 null / undefined 且 manager 具备函数类型 setLogger 才调用（setLogger 自身抛错不中断安装）
   缺少 setLogger 或读取抛错 → 忽略 logger 选项并告警；logger 非法则由 setLogger 静默忽略
3. 非浏览器环境且未开 isolate → dev 警告
4. app._instance 存在（已 mount）→ dev 警告（读取抛错按未挂载处理）
5. app.provide(EVENT_MANAGER_KEY, manager)（抛错则告警并 return，不切换活跃指针）
6. 挂 app.config.globalProperties.$event = normalizeEventManager(manager)（抛错只告警）
7. 未开 isolate → setActiveEventManager(manager)
```

- `isolate` 只认严格 `true`；`logger` 只在安装时调用一次 `manager.setLogger(logger)`。
- 第 3 步的“非浏览器”判断在安装时按需执行 `typeof window !== 'undefined'`（`index.ts` 的 `isBrowserEnvironment()`，读取抛错按非浏览器处理），不再在模块加载时缓存。
- `isolate: true` 且未传独立 manager（`hasDedicatedManager === false`）时输出 dev 告警提示仍未隔离。
- app 侧写入后置、受保护：`app.provide` 抛错时告警并 `return`（不得先切换活跃指针）；`$event` 赋值抛错只告警，不得把异常抛给 `app.use`。
- 插件选项与构造选项只读取自有属性（`hasOwnOption`），禁止直接 `opts.x` 沿原型链读取。

### 错误上报顺序

```text
自定义 onError（若提供）
  └─ 抛错 → logger.error（若配置）
              └─ 抛错 → console.error
未提供 onError：
  logger.error（若配置）
    └─ 抛错 → console.error
```

- 整个链路（含 `describeEvent` 事件名格式化与 `console.error`）整体容错，任何环节抛错都不冒泡到 `emit`。
- 原始错误对象按引用透传给回调和 logger，本包不脱敏 / 不序列化（敏感信息由接入方处理）。
- `describeEvent`：`symbol` 输出 `Symbol(描述)`；普通值 `String()`；toString 抛错输出 `<unstringifiable>`。
- 日志文案使用 `describeEventForLog`：普通事件名（如 `demo`）保持原样；双引号 / 反斜杠 / 换行 / 制表 / 其他 C0 控制字符（含 ESC）转义、`%` 转成 `%%`，防止日志注入与 `console` 格式化串替换。改日志文案必须同步 `docs/API.md` / `docs/events.md` 与测试。

## 不可破坏的语义

- **同步派发**：`emit` 返回即派发结束；handler 返回的 Promise 不被 await、不进 `onError`。
- **快照遍历**：派发期间新增的监听器下次生效；派发期间 `off` / `clear` 的监听器本次仍可能执行。
- **Set 去重**：`on` 按 handler 引用去重；同一函数重复 `on` 只保留一份。
- **on 返回值**：只移除本次注册，不反查同一 handler 的 once 包装；`off(event, handler)`
  才按 handler 移除全部注册（含 once 包装）。
- **once 自移除**：直接 `set.delete(wrapped)`，不得改回 `this.off(event, wrapped)`——
  后者是 O(n) 全表反查，批量 once 一次触发会退化成 O(n²)。
- **once 卸载函数**：`once` 返回 `on` 的卸载函数（O(1) 定向删除），不得返回
  `() => this.off(event, wrapped)`——`off` 会全表反查，n 个 once 随 EffectScope 卸载
  会退化成 O(n²)。
- **once 重复注册**：同一原始 handler 多次 `once()` 注册多份包装，每次触发都执行；`off(event, 原始 handler)` 可全部移除。
- **off 遍历**：`off(event, handler)` 直接遍历 `Set` 边删，不用 `Array.from(set)` 造
  快照数组；删除当前项不影响后续迭代，删除结果与快照扫描一致；读取 `fn[ORIGINAL_HANDLER]`
  必须包 `try/catch`（Proxy 函数抛错按不匹配处理，不得中断遍历）。
- **off 非函数 handler**：`null` / 非函数被忽略，既不清空也不误删；只有省略或 `undefined` 才是清空语义。
- **派发快照**：`emit` 每轮都用 `Array.from(set)` 新建快照，不得用池化 / 复用缓冲免分配——
  复用的数组会滞留上一轮 handler 引用，造成泄漏。
- **方法绑定**：构造函数中绑定公开方法（`on` / `once` / `off` / `emit` / `clear` /
  `listenerCount` / `hasListeners` / `setLogger`），保证可安全解构。
- **useEvent 独立包装**：每次调用都注册新包装，多个组件复用同一个 handler 互不牵连；
  代价是 `manager.off(event, 原函数)` 卸不掉，必须使用返回值。
- **useEventOnce 独立包装**：同上，多个组件复用同一 handler 时每个实例各触发一次。
- **once**：触发前先移除自身再执行；抛错也不残留；`off(event, 原始 handler)` 可反查卸载。
- **EffectScope**：`useEvent` / `useEventOnce` 在 scope 内注册时随 scope 停止自动 off；
  无 scope 退化为手动模式并输出 dev 警告。`<KeepAlive>` 缓存 / bfcache 不会触发清理；
  `onActivated` / 异步回调中调用没有当前 scope，同样退化为手动模式。
- **错误隔离**：单个 handler 抛错不影响后续；上报优先级见上节；兜底链路任何环节抛错都不得冒泡到 `emit`。
- **开发期警告**：`warnDev` 仅在非生产构建输出，且**同一条文案只输出一次**（去重表是模块级
  状态，测试用 `resetDevWarnings()` 重置）；覆盖：`useEvent` / `useEventOnce`
  无 EffectScope、组件内未 provide、provide 值无效、mount 后安装插件、非浏览器环境未开启 `isolate`、
  非 app 形态安装插件、无效 manager（选项 / 参数）、manager 缺少 `setLogger`。
  警告不得改变运行时行为（不抛错、不自动清理）。
- **入参兜底**：公开入口对非法 handler / manager / options / app 做静默兜底
  （不注册、回退活跃实例或跳过安装），不得因未校验抛出原生 `TypeError`；
  `isolate` 只认严格 `true`。改动边界时同步 `docs/API.md` 的「入参兜底」。
  - 形状守卫（`isEventManagerLike` / `isEventLogger` / `isAppLike`）与 options 读取
    必须 `try/catch` 包住属性访问：Proxy / 抛错 getter 按非法值处理，不得穿透。
  - `isEventManagerLike` 保持只校验 `on` / `once` / `off` / `emit`（1.x 不收紧既有适配器接受范围）；
    `normalizeEventManager` 为缺失 `clear` / `listenerCount` / `hasListeners` 的适配器补齐默认实现
    （空操作 / `0` / `false`）并 `warnDev`，在 `getActiveEventManager`、`useEventManager`、`$event`
    消费点使用；完整 manager 原样返回保持身份。
  - `useEvent` / `useEventOnce` 校验 `m.on` / `m.once` 返回值，非函数回落幂等空函数并 `warnDev`。
  - 构造选项与插件选项只读自有属性（`hasOwnOption`），原型链上的 `onError` / `logger` /
    `manager` / `isolate` 必须忽略。
  - `EventPlugin.install` 先完成 `provide` / `$event` 再切换活跃指针；`provide` 抛错跳过安装并告警，
    `$event` 赋值抛错只告警。
  - `EventPlugin.install` 调用 `setLogger` 前先检查形状：manager 只有
    `on/once/off/emit`（或读取 `setLogger` 抛错）时忽略 `logger` 并告警，不得触发原生 `TypeError`；
    `logger` 选项非法时交给 `EventManager.setLogger` 静默忽略；`setLogger` 自身抛错也不能中断安装。
  - `EventPlugin.install` 仅在 `logger != null` 时检查 / 调用 `setLogger`；`logger` 为 `null` / `undefined`
    不调用 `setLogger`、不告警。
  - `EventManager` 构造选项为 `null` / 非对象 / 数组 / 基础类型 / 读取抛错时整体按默认选项处理。
  - `setLogger` 对非法值（含 `null`、缺少 `error`、读取 `error` 抛错）保持原配置；只有 `undefined` 恢复默认。
  - `getActiveEventManager` 在活跃指针被污染（形状残缺）时自动重建默认实例。
  - `undefined` 事件名与 `clear` 的缺省哨兵存在歧义（`clear()` / `clear(undefined)` 都清空全部；`off(undefined)` 只删除 `undefined` 键，`off(undefined, handler)` 可定向卸载）、
    `off` 无法只删直接注册、带可选参数的元组事件受 `EventArgs<T, K>` 限制需用 rest 解构，
    属于已文档化的边界，不要为了修复它们破坏现有签名。
- **生产判断**：只用 `isProductionEnv()`。**禁止**写成
  `typeof process !== 'undefined' && process.env.NODE_ENV === 'production'`——打包器只替换
  `process.env.NODE_ENV` 字面量，不伪造 `process`，浏览器里整条表达式会退化成 false，
  把 dev 警告漏进生产包。改动后必须 `pnpm build` 并确认 `dist/index.js` 中不再出现
  `typeof process !== "undefined" &&`。
- **warnDev 健壮性**：消息非字符串（`symbol` / `toString` 抛错对象）、`console` 不存在、
  `console.warn` 非函数或抛错、`process.env` 读取抛错都必须兜底，不能反过来打断业务流程；
  输出统一带 `[@vueboot/event] ` 前缀，去重记录的是文案本身。
- **活跃 manager**：
  - `eventBus` 门面每次调用实时读取活跃实例；
  - `EventPlugin` 默认把 manager 同步为活跃实例；
  - `{ manager, isolate: true }` 只 provide、不修改活跃指针，供 SSR / 多 app 隔离；
  - `isolate: true` 但未传 `manager`（或 `manager` 非法回退）时仍调用 `getActiveEventManager()`：
    活跃指针为空或已污染会顺带懒初始化 / 重建，provide 的与门面用的是同一个活跃实例，
    `isolate: true` 的唯一可见效果是抑制 SSR 提示；
  - `setActiveEventManager` 忽略非法值（含数组与读取抛错的 Proxy）；
  - SSR 并发请求禁止使用 `eventBus` 门面。
- **原型安全**：事件名走 `Map`，不得改成普通对象属性存储；`__proto__` 等名称必须正常工作。
- **浏览器基线**：仅在 `EventPlugin.install` 时按需判断 `typeof window !== 'undefined'`（读取抛错按非浏览器处理，仅用于 SSR 提示），其余运行时不访问 DOM / window，不读写 window 属性；运行时只用 `Map` / `Set` / `Symbol` / `Array.from`。
- **SSR / 隔离与安全边界**：`isolate: true` 必须配合独立 `manager`；多副本 `EVENT_MANAGER_KEY` 不同 Symbol 的文档警示与「隔离不是安全边界」已写入 `docs/isolation.md` 与 `README.md`；`Symbol.for` 方案留待 2.0。

## 类型约定

- 事件表可用 `interface` 或 `type` 字面量，值必须是参数元组；
  `EventArgs<T, K> = T[K] & any[]` 是为了兼容没有索引签名的 interface。
- 数字字面量事件名不支持，请用 string / symbol。
- `EventManager<any>` 会丢失类型推导；业务需要类型时显式传 `createEventManager<AppEvents>()`
  或把 typed manager 作为 `useEvent` 第三个参数传入。
- 修改 `event/index.ts` 的 `ComponentCustomProperties` 时确认 `pnpm typecheck` 仍通过。

## 构建兼容

- 本包由 tsup 构建为 ESM，目标 ES2020；使用方的 Vite / 构建工具自行决定兼容目标。
- 事件核心只用 `Map` / `Set` / `Symbol` / `Array.from` 与 ES2020 语法（`??` / `?.`），
  不得引入 DOM API 或更高版本语法；如需新 API 先确认构建基线。
- 使用方生产构建可能删除 `console.*`；错误上报必须走 `logger` / `onError`，
  不能依赖 console 兜底。
- 双入口（`src/index.ts` + `src/core.ts`）必须开 `splitting: true`：否则两个产物各带一份
  `EventManager`，跨入口 `instanceof` 会失败。
- `./core` 子路径产出 `dist/core.js` / `dist/core.d.ts`，其中 **`dist/core.js` 不得出现
  `from "vue"`**；改完 `pnpm build` 后自查一次。
- 入口元数据：`main` 为 `./dist/index.js`，`exports` 的 `.` 与 `./core` 均同时给 `types` / `import` / `default`，
  `files` 为 `dist`、`docs`、`README.md`；新增子路径或文档目录时同步 `package.json` 与 `core-entry.test.ts`。

## 测试

- 测试在 `src/__tests__/`，node 环境，无 jsdom；组件生命周期用 `createRenderer` 自定义渲染器驱动。
- 活跃 manager 是模块级单例：涉及活跃 manager / 插件的测试文件（`event-bus.test.ts`、`input-validation.test.ts`）在 `beforeEach` 中
  必须 `setActiveEventManager(createEventManager())`，否则用例互相串；同时 `resetDevWarnings()` 重置告警去重表。
- `event-manager.test.ts`：派发 / 快照 / once / 卸载 / 错误隔离 / 原型安全 / 性能回归 / 类型断言、空字符串事件名、特殊 payload、symbol 日志文案、rejected Promise 不进 onError。
- `event-bus.test.ts`：门面、EffectScope、组件卸载、多 app、isolate、插件 logger / setLogger 抛错、开发期警告与生产判断、console.warn 缺失兜底。
- `input-validation.test.ts`：非法 options / handler / manager / app 的兜底与 dev 告警；
  含 Proxy / 抛错 getter、缺少 `setLogger` 的适配器、数组冒充对象、活跃指针污染重建、
  once 重复注册与 `undefined` 哨兵边界、warnDev 健壮性。
- `core-entry.test.ts`：`./core` 子路径的导出边界（不含 Vue / 门面）与 `package.json` 入口元数据。
- 新增 once/off/scope 相关逻辑时，必须同时覆盖「抛错」「提前 off」「重复注册」三种路径。
- 错误期望用 `await expect(promise).rejects...` 或 `expect(() => ...).toThrow(...)`，禁止用空 `catch` / `try/catch` 吞掉测试异常；`try/finally` 只用于还原全局 stub 与 `defineProperty`。
- 当前 4 个测试文件共 155 条用例，`packages/event/src` 语句 / 分支 / 函数 / 行覆盖率均为 100%（`pnpm test:coverage` 全量输出为准）。

```bash
pnpm --filter @vueboot/event typecheck
pnpm exec vitest run packages/event
pnpm test:coverage
```

## 改动检查清单

1. 是否把 Vue / DOM / 日志实现带进了 `event-manager.ts`？
2. 是否改变了派发快照、Set 去重、once 自移除或错误上报链语义？同步更新 `docs/API.md`，用户可见用法变化再更新 `README.md` 与 `docs/*.md`。
3. 新增的全局状态是否会影响多 app / SSR？是否需要 `isolate`？
4. 错误上报链路是否仍保证「不中断派发」？
5. 单例是否在测试中被重置？全局 stub / `defineProperty` 是否在 `finally` / `afterEach` 还原？
6. 文档链接与路径是否指向 `docs/` 下的新位置，有没有旧路径（`API.md` / 包根 `CHANGELOG.md`）残留？