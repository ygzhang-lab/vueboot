import { createEventManager } from '@vueboot/event'
import type { User } from '@/api/schemas'

/** 全局事件表：key 为事件名，value 为 handler 参数元组 */
export interface AppEvents {
  'app:ready': []
  'auth:login': [user: User]
  'auth:logout': []
  'notice:refresh': [count: number]
}

/**
 * 显式创建类型化 manager，并在 main.ts 中交给 EventPlugin。
 * 组件侧使用 useEvent<AppEvents>() 可获得完整的事件名与参数推导。
 */
export const appEventManager = createEventManager<AppEvents>()