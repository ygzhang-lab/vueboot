# AGENTS.md — @vueboot/event

类型安全的事件总线与 Vue 插件。先读 [`README.md`](README.md)；本文件列硬约束与易错语义。

## 文件职责

- `event-manager.ts`：`EventManager` 核心。**零第三方依赖**，不得引入 Vue / DOM / logger 实现。
- `event-bus.ts`：Vue 集成（`inject` / EffectScope）与模块级活跃 manager、`eventBus` 门面。
- `index.ts`：`EventPlugin`、类型导出、`$event` 全局属性声明。
- `core.ts`：核心子路径入口（`@vueboot/event/core`），只 re-export `event-manager`，
  不得 import Vue 或 `./event-bus`。

事件核心与 Vue 集成分层明确：往 `event-manager.ts` 加代码时不要 import `vue`。

## 接入方式

- 本包只导出 `EventPlugin` / manager，不自动安装；使用方需在 `app.mount` 之前
  `app.use(EventPlugin)`。mount 之后再安装会在 dev 环境告警（检测 `app._instance`）。
- 未安装时 `useEvent` 会回退到模块级活跃 manager（单 app 可用，多 app/SSR 不安全）。
- SSR / 多 app 使用 `{ manager, isolate: true }`，不要用 `eventBus` 门面。

## 不可破坏的语义

- **同步派发**：`emit` 返回即派发结束；handler 返回的 Promise 不被 await、不进 `onError`。
- **快照遍历**：派发期间新增的监听器下次生效；派发期间 `off` 的监听器本次仍可能执行。
- **Set 去重**：`on` 按 handler 引用去重；同一函数重复 `on` 只保留一份。
- **on 返回值**：只移除本次注册，不反查同一 handler 的 once 包装；`off(event, handler)`
  才按 handler 移除全部注册（含 once 包装）。
- **once 自移除**：直接 `set.delete(wrapped)`，不得改回 `this.off(event, wrapped)`——
  后者是 O(n) 全表反查，批量 once 一次触发会退化成 O(n²)。
- **once 卸载函数**：`once` 返回 `on` 的卸载函数（O(1) 定向删除），不得返回
  `() => this.off(event, wrapped)`——`off` 会全表反查，n 个 once 随 EffectScope 卸载
  会退化成 O(n²)。
- **off 遍历**：`off(event, handler)` 直接遍历 `Set` 边删，不用 `Array.from(set)` 造
  快照数组；删除当前项不影响后续迭代，删除结果与快照扫描一致。
- **派发快照**：`emit` 每轮都用 `Array.from(set)` 新建快照，不得用池化 / 复用缓冲免分配——
  复用的数组会滞留上一轮 handler 引用，造成泄漏。
- **方法绑定**：构造函数中绑定公开方法（`on` / `once` / `off` / `emit` / `clear` /
  `listenerCount` / `hasListeners` / `setLogger`），保证可安全解构。
- **useEvent 独立包装**：每次调用都注册新包装，多个组件复用同一个 handler 互不牵连；
  代价是 `manager.off(event, 原函数)` 卸不掉，必须使用返回值。
- **once**：触发前先移除自身再执行；抛错也不残留；`off(event, 原始 handler)` 可反查卸载。
- **EffectScope**：`useEvent` / `useEventOnce` 在 scope 内注册时随 scope 停止自动 off；
  无 scope 退化为手动模式。`<KeepAlive>` 缓存 / bfcache 不会触发清理。
- **错误隔离**：单个 handler 抛错不影响后续；上报优先级
  `onError` → `logger.error` → `console.error`；上报器自身抛错继续向下回落。
  兜底链路（含日志格式化 `describeEvent` 与 `console.error`）整体包在 `try` 中，
  任何环节抛错都不得冒泡到 `emit`。
- **开发期警告**：`warnDev` 仅在非生产构建输出，且**同一条文案只输出一次**（去重表是模块级
  状态，测试用 `resetDevWarnings()` 重置）；覆盖：`useEvent` / `useEventOnce`
  无 EffectScope、组件内未 provide、mount 后安装插件、非浏览器环境未开启 `isolate`、
  非 app 形态安装插件、无效 manager（选项 / 参数）、无效 provide 值。
  警告不得改变运行时行为（不抛错、不自动清理）。
- **入参兜底**：公开入口对非法 handler / manager / options / app 做静默兜底
  （不注册、回退活跃实例或跳过安装），不得因未校验抛出原生 `TypeError`；
  `isolate` 只认严格 `true`。改动边界时同步 `API.md` 的「入参兜底」。
  - 形状守卫（`isEventManagerLike` / `isEventLogger` / `isAppLike`）与 options 读取
    必须 `try/catch` 包住属性访问：Proxy / 抛错 getter 按非法值处理，不得穿透。
  - `EventPlugin.install` 调用 `setLogger` 前先检查形状：manager 只有
    `on/once/off/emit` 时忽略 `logger` 并告警，不得触发原生 `TypeError`。
  - `undefined` 事件名与 `clear/off` 的缺省哨兵存在歧义、`off` 无法只删直接注册，
    属于已文档化的边界，不要为了修复它们破坏现有签名。
- **生产判断**：只用 `isProductionEnv()`。**禁止**写成
  `typeof process !== 'undefined' && process.env.NODE_ENV === 'production'`——打包器只替换
  `process.env.NODE_ENV` 字面量，不伪造 `process`，浏览器里整条表达式会退化成 false，
  把 dev 警告漏进生产包。改动后必须 `pnpm build` 并确认 `dist/index.js` 中不再出现
  `typeof process !== "undefined" &&`。
- **活跃 manager**：
  - `eventBus` 门面每次调用实时读取活跃实例；
  - `EventPlugin` 默认把 manager 同步为活跃实例；
  - `{ manager, isolate: true }` 只 provide、不修改活跃指针，供 SSR / 多 app 隔离；
  - SSR 并发请求禁止使用 `eventBus` 门面。
- **原型安全**：事件名走 `Map`，不得改成普通对象属性存储；`__proto__` 等名称必须正常工作。
- **浏览器基线**：不访问 DOM / window；运行时只用 `Map` / `Set` / `Symbol` / `Array.from`。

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

## 测试

- 测试在 `__tests__/`，node 环境，无 jsdom；组件生命周期用 `createRenderer` 自定义渲染器驱动。
- 活跃 manager 是模块级单例：`beforeEach` 必须
  `setActiveEventManager(createEventManager())`，否则用例互相串。
- `event-manager.test.ts`：派发 / once / 卸载 / 错误隔离 / 边界 / 类型断言。
- `event-bus.test.ts`：门面、EffectScope、组件卸载、多 app、isolate、插件 logger。
- `input-validation.test.ts`：非法 options / handler / manager / app 的兜底与 dev 告警；
  含 Proxy / 抛错 getter、缺少 `setLogger` 的适配器、once 重复注册与 `undefined` 哨兵边界。
- `core-entry.test.ts`：`./core` 子路径的导出边界（不含 Vue / 门面）。
- 新增 once/off/scope 相关逻辑时，必须同时覆盖「抛错」「提前 off」「重复注册」三种路径。

```bash
pnpm test
pnpm typecheck
```

## 改动检查清单

1. 是否把 Vue / DOM / 日志实现带进了 `event-manager.ts`？
2. 是否改变了派发快照、Set 去重或 once 自移除语义？同步更新 `API.md`，用户可见用法变化再更新 `README.md`。
3. 新增的全局状态是否会影响多 app / SSR？是否需要 `isolate`？
4. 错误上报链路是否仍保证「不中断派发」？
5. 单例是否在测试中被重置？
