# @vueboot/event

## 0.3.0

### Minor Changes

- 2ac6157: 新增 `@vueboot/event/core` 子路径与 `main` 字段：核心入口只导出 `EventManager` /
  `createEventManager` 与类型，不引入 Vue，便于 Node 脚本、Worker 与纯逻辑层复用；
  `main` 指向 `./dist/index.js`，让忽略 `exports` 的旧解析器也能落到确定入口。

### Patch Changes

- 2ac6157: 修复生产构建仍输出 dev 警告：生产判断改为 `isProductionEnv()`，直接读取 `process.env.NODE_ENV`
  交给打包器替换，不再被 `typeof process` 守卫在浏览器里判成非生产；同一条开发期警告只输出一次
  （`resetDevWarnings` 仅供测试重置）。
- f54e70d: 关闭 esbuild / tsup 的 sourcemap 输出：四个包的 `dist` 不再附带 `*.js.map`，构建产物不包含任何源码映射或源码文本
  （此前仅去掉 `sourcesContent`，仍会发布行列映射文件）。包体积与发布内容随之收敛。

## 0.2.0

### Minor Changes

- 4522306: 安全与行为修复：
  
  - `once` 自移除不再经过 `off` 的全表反查，批量 once 派发从 O(n²) 降为 O(n)
    （20 000 个 once 一次 emit 实测 1 708 ms → 约 10 ms）
  - 错误上报兜底链路（`describeEvent` / `logger.error` / `console.error`）整体容错，
    日志格式化或 `console.error` 抛错不再中断派发
  - 开发环境新增四类警告：`useEvent` / `useEventOnce` 在 EffectScope 外调用、
    组件内未 provide EventManager、`app.mount()` 之后安装插件、非浏览器环境未开启
    `isolate`；生产构建不输出
  - `on` / `eventBus.on` 返回的卸载函数只移除本次注册，不再连带同一 handler 的 once 注册
  - `EventManager` 公开方法绑定 `this`，支持安全解构与作为回调传递
  - peer 依赖从 `vue ^3.5.0` 放宽为 `^3.2.0`，与 README 及实际使用的 API 对齐
  - 发布前 `prepublishOnly` 增加 test / typecheck 校验
  
  ### 迁移提示
  
  - 若此前依赖 `on` 返回的卸载函数连带移除同一 handler 的 once 注册，请改用
    `off(event, handler)`。
  - EffectScope 之外的 dev 警告只做提示，不改变“退化为手动模式”的运行时行为。
