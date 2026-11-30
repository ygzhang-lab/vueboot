# @vueboot/event — 类型安全事件总线
> 一个零依赖、支持组件生命周期自动清理与全局手动管理的 Vue 3 事件总线插件。

## 特性
- 零第三方依赖：核心 EventManager 完全自实现，不依赖 mitt / eventemitter3（仅 event-bus 门面依赖 Vue）
- 组件自动清理：useEvent 基于 EffectScope，组件卸载 / scope 销毁时自动 off
- 全局手动管理：eventBus.on / off 可随时手动注册与卸载，不受组件生命周期约束
- 异常隔离：单个 handler 抛错不影响其他监听器，可接入错误上报
- 多 App / SSR 隔离：支持每个 app 独立 manager，SSR 每请求隔离
- 类型安全：可选泛型 EventMap（interface / type 均可），事件名与参数全程类型推导
- 多参数 emit：emit(event, a, b, c) 正确透传所有参数
- 可观测：listenerCount / hasListeners 便于排查监听泄漏

## 要求
- Vue >= 3.2.0+（依赖 getCurrentScope, onScopeDispose ）
- ESM only：不提供 CommonJS 产物，请在支持 ESM 的构建工具中使用

## 核心概念
插件对外暴露三类 API，对应两种使用场景：
|API|场景|是否自动清理|
|---|---|---|
|useEvent / useEventOnce	|组件内（setup 同步阶段）|	组件卸载自动清理|
|eventBus.on / once	|组件外（工具函数、store、模块顶层）|	❌ 需手动 off|
|useEventManager()	|高级场景：拿到当前 manager 实例	|—|

## 快速开始
### 注册插件
``` ts
// main.ts
import { createApp } from 'vue'
import App from './App.vue'
import {EventPlugin} from '@vueboot/event'

createApp(App).use(EventPlugin).mount('#app')
```
> 必须在本 `app.mount()` 之前安装插件。mount 之后再 `app.use` 会在开发环境输出警告，
> 且已创建组件的监听可能注册在旧实例上，导致事件静默丢失。

### 组件内使用（自动清理）
```vue
<script setup lang="ts">
import { useEvent, useEventOnce } from '@vueboot/event'

// 组件卸载时自动移除监听，无需手动 off
useEvent('user:update', (user: { id: number; name: string }) => {
  console.log('用户更新：', user.name)
})

// 只触发一次，触发后自动移除（组件卸载时也不会残留）
useEventOnce('app:ready', () => {
  console.log('应用已就绪')
})
</script>
```

### 组件内使用（手动提前卸载）
```vue
<script setup lang="ts">
import { useEvent } from '@vueboot/event'

const off = useEvent('news:push', (news) => {
  console.log(news)
})

function stopListening() {
  off() // 提前卸载，卸载后组件销毁时的自动清理不会再重复执行
}
</script>

<template>
  <button @click="stopListening">停止接收推送</button>
</template>
```

### 组件内使用（销毁兜底清空）
```vue
<script setup lang="ts">
import { useEventManager } from '@vueboot/event'
import { onUnmounted } from 'vue'

const manager = useEventManager()

onUnmounted(() => {
  // 仅在极端场景使用（例如一个页面模块整体销毁时清理该模块专属事件）
  // 它会移除该 manager 上所有监听器，不要随意调用，会误伤其他组件
  manager.clear('module:sub-events')
})
</script>
```

### 全局非组件 JS/TS 代码使用
```ts
// 任意非组件 JS/TS 模块
import { eventBus } from '@vueboot/event'

// 手动注册：不受任何组件生命周期影响
const off = eventBus.on('auth:login', (token: string) => {
  localStorage.setItem('token', token)
})

// 在需要的地方手动卸载
off()

// 触发事件（支持多参数）
eventBus.emit('auth:login', 'abc123')
eventBus.emit('user:update', { id: 1, name: 'Tom' }, { from: 'edit-page' })
```
### 卸载某个事件的全部监听
```ts
import { eventBus } from '@vueboot/event'

// 卸载 'user:update' 上所有监听器
eventBus.off('user:update')
```

## 行为约定（生产必读）
以下行为是稳定契约，升级前请确认仍然成立。

### 同步派发
- `emit` 同步执行全部监听器，返回即表示本次派发结束；handler 返回的 Promise 不会被 await，也不会进 `onError`，异步错误请自行 `try/catch`。
- 派发使用注册时刻的快照：派发期间新增的监听器下次生效，派发期间 `off` 掉的监听器本次仍可能执行。
- 嵌套 `emit` 会立即执行内层派发。

### 监听器去重（Set 语义）
- `manager.on` / `eventBus.on` 按 handler 引用去重：同一个函数在同一事件上重复注册只保留一份，`off(event, handler)` 一次移除该 handler 的全部注册。
- `useEvent` / `useEventOnce` **每次调用都以独立包装注册**，不做去重：多个组件或 composable 复用同一个模块级 handler 时互不影响，一方卸载不会带走另一方。
- 因此共享 handler 时优先用 `useEvent`；用 `eventBus.on` 手动注册时，请确保每个使用方有自己的 handler。
- 同一组件内重复调用同一个 `useEvent`（或重复调用封装它的 composable）会注册多份，handler 收到多次；composable 请只在 setup 里调用一次。
- 代价：`manager.off(event, 原 handler)` 卸载不到 `useEvent` 包装过的监听，请使用 `useEvent` 的返回值 `off()`。
- `on` / `eventBus.on` 返回的卸载函数只移除**本次注册**，不会连带同一 handler 的 once 注册；
  需要按 handler 移除全部注册（含 once 包装）时用 `off(event, handler)`。

### 组件生命周期
- 监听绑定在 **EffectScope**：setup 内注册 → 组件卸载自动 off；`<KeepAlive>` 缓存期间组件未卸载，监听会一直保留（deactivated 不会触发清理）。
- 页面切后台 / bfcache（微信 H5 返回、iOS 侧滑返回）也不会触发清理，此时监听仍会在收到 `emit` 时执行；如需按页面可见性暂停，请在 `onDeactivated` / `pagehide` 里手动 `off()` 并重新注册。
- 在 EffectScope 之外（如 `setTimeout` / `await` 之后）调用 `useEvent` / `useEventOnce` 不会自动清理，
  开发环境会输出 `[@vueboot/event]` 警告；组件外请改用 `eventBus.on`，或手动调用返回的 `off()`。

### once
- `once` 在触发前先移除自身，handler 抛错也不会残留。
- `once` 未触发时，用原始 handler（而非包装函数）通过 `off(event, handler)` 卸载。

### 错误隔离
- 单个 handler 抛错不会中断后续 handler，错误按优先级交给 `onError` → `logger.error` → `console.error`。
- 传入 `logger` 后生产环境可用项目日志替代原生 `console.error`。
- `onError` / `logger.error` 自身抛错同样不会中断派发，会继续向下回落。

### 浏览器与微信 H5
- 运行时只依赖 ES2015 API，不访问 DOM / window，因此 PC 浏览器、移动端 H5、微信内置浏览器的行为一致。
- 本包构建目标为 ES2020；兼容目标由使用方的 Vite / 构建配置决定。
- 事件名建议用常量对象集中声明，避免多页面拼写漂移（拼错的 emit 没有监听器，静默不报错）。
- 使用方生产构建可能删除 `console.*`；上线前请通过 `createEventManager({ logger })` 或 `onError` 接入项目日志 / 上报平台。

### 调试与兜底
- `listenerCount(event)` / `hasListeners(event)`：排查泄漏，返回监听器数量 / 是否存在。
- 开发期提示只在非生产构建输出，同一条提示只打印一次；生产构建不产生任何控制台输出。
- `clear(event)` 清空单个事件，`clear()` 清空全部（App 销毁、SSR 请求结束兜底）。

### 活跃实例
- `EventManager` 的公开方法已在实例上绑定 `this`，可安全解构（`const { emit } = manager`）或作为回调传递。
- `eventBus` 门面每次调用实时读取活跃 manager，`setActiveEventManager()` 切换后立即生效。
- `EventPlugin` 安装时默认把 manager 同步为活跃实例，因此门面与组件注入使用同一个 manager。
- SSR / 多 app 需要隔离时传 `{ manager, isolate: true }`：只 provide，不修改活跃指针；
  此时门面仍指向原实例，不要使用门面。


## 进阶用法
### 一次性监听（手动场景）
```ts
import { eventBus } from '@vueboot/event'

// 触发一次后自动移除
eventBus.once('app:ready', () => {
  console.log('ready')
})

// 即使注册时用的是 once，也能通过原始 handler 卸载
const handler = () => console.log('hi')
eventBus.once('demo', handler)
eventBus.off('demo', handler) // 正确移除
```

### 错误处理与上报
```ts
// main.ts
import { createApp } from 'vue'
import App from './App.vue'
import { EventPlugin, createEventManager } from '@vueboot/event'

const manager = createEventManager({
  // 任意实现 error(message, data) 的项目日志都可以直接接入
  logger: {
    error: (message, data) => reportError(message, data),
  },
  // 需要完全自定义时用 onError，优先级高于 logger
  // onError: (error, event) => Sentry.captureException(error, { tags: { event: String(event) } }),
})
// 通过插件传入
createApp(App).use(EventPlugin, { manager }).mount('#app')
```

### 类型安全（推荐）
```ts
// src/events.ts
import { createEventManager } from '@vueboot/event'

export interface AppEvents {
  'user:update': [{ id: number; name: string }]
  'auth:login': [token: string]
  'notify': [message: string, level?: 'info' | 'error']
}

export const typedManager = createEventManager<AppEvents>()
```
> 事件表既可以用 `interface`，也可以用 `type` 字面量（不要求索引签名）；数字字面量事件名不受支持，请用 string / symbol。
> 使用类型化 manager 时，通过 useEvent 的第三个参数显式传入，或通过插件 options.manager 传入。
```ts
<script setup lang="ts">
import { useEvent } from '@vueboot/event'
import { typedManager } from './events'

useEvent(
  'user:update',
  (user) => {
    // user 自动推导为 { id: number; name: string }
    console.log(user.name)
  },
  typedManager,
)
</script>
```

### 仅事件核心（不引入 Vue）
> Node 脚本 / Worker / 纯逻辑层里复用事件管理器、又不希望在依赖图里带上 Vue 时，用子路径入口：

```ts
import { createEventManager } from '@vueboot/event/core'

const manager = createEventManager()
manager.on('tick', () => {})
manager.emit('tick')
```

> 该入口只包含 `EventManager` / `createEventManager` 及相关类型，不含 `EventPlugin` / `useEvent` / `eventBus` 门面；构建产物 `dist/core.js` 不引用 `vue`。

### 多 App 实例隔离
> 当同一页面挂载多个 Vue app（如微前端）时，每个 app 使用独立 manager：
```ts
import { createApp } from 'vue'
import { EventPlugin, createEventManager } from '@vueboot/event'

const appA = createApp(AppA)
appA.use(EventPlugin, { manager: createEventManager(), isolate: true })

const appB = createApp(AppB)
appB.use(EventPlugin, { manager: createEventManager(), isolate: true })
// 组件内 useEvent 通过 inject 拿到各自 manager，互不干扰；
// isolate 避免后安装的 app 覆盖全局活跃指针
```

### SSR（服务端渲染）
> 每个请求创建独立 manager，并在组件内只使用 useEvent，禁止使用 eventBus 门面。
> 非浏览器环境安装插件时若未设置 `isolate: true`，开发环境会输出隔离提示。
```ts
// server.ts
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { EventPlugin, createEventManager } from '@vueboot/event'

export async function render(url: string) {
  const app = createSSRApp(App)
  // 每请求独立 manager，isolate 确保不污染模块级活跃指针
  app.use(EventPlugin, { manager: createEventManager(), isolate: true })

  const html = await renderToString(app)
  return html
}
```
> 组件内 SSR 环境
```vue
<script setup lang="ts">
import { useEvent } from '@vueboot/event'
// ✅ 正确：通过 inject 使用请求级 manager
useEvent('user:update', (user) => console.log(user))
</script>
```
```vue
<script setup lang="ts">
// ❌ 错误：SSR 中不要使用门面，会跨请求串数据
import { eventBus } from '@vueboot/event'
eventBus.on('user:update', handler) // 请求 A 的监听器可能被请求 B 触发
</script>
```
