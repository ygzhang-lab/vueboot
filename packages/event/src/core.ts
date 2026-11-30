/**
 * 事件核心的独立入口：只有 EventManager，不引入 Vue。
 *
 * 用于 Node 脚本 / Worker / SSR 纯逻辑层等不需要 Vue 的场景：
 * `import { createEventManager } from '@vueboot/event/core'`。
 *
 * 约束：本文件及其依赖 `event-manager.ts` 不得 import `vue` 或 `./event-bus`，
 * 否则 `dist/core.js` 会把 Vue 拖进依赖图，子路径就失去意义。
 */
export { EventManager, createEventManager } from './event-manager'
export type {
  EventHandler,
  EventLogger,
  EventKey,
  EventMap,
  EventManagerOptions,
} from './event-manager'
