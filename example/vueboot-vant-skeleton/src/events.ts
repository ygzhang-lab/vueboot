import { createEventManager } from '@vueboot/event'
import { toErrorText } from '@vueboot/http'
import { eventLogger } from '@/api/logger'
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
 * 监听器抛错不中断派发：onError 优先，日志统一写进示例的日志面板。
 */
export const appEventManager = createEventManager<AppEvents>({
  logger: eventLogger,
  onError: (error, event) => {
    eventLogger.error(`[EventManager] ${String(event)} 的监听器抛错`, {
      event: String(event),
      error: toErrorText(error),
    })
  },
})
