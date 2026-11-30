import type { App } from 'vue'
import { EventManager } from './event-manager'
import type { EventLogger } from './event-manager'
import {
  EVENT_MANAGER_KEY,
  getActiveEventManager,
  setActiveEventManager,
  warnDev,
} from './event-bus'

/** Vue 未暴露挂载状态，读取内部字段仅用于 dev 警告，读取失败按未挂载处理 */
function isAppMounted(app: App): boolean {
  return Boolean((app as App & { _instance?: unknown })._instance)
}

/** 模块加载时判断一次即可：SSR / Node 下没有 window */
const isBrowser = typeof window !== 'undefined'

export interface EventPluginOptions {
  /**
   * 显式指定 manager。
   * - 传入且未开启 `isolate`：provide 它，并设为全局活跃实例，
   *   `eventBus` 门面与组件注入使用同一个实例
   * - 不传时：使用（或懒初始化）全局活跃 manager（单 app 便捷模式）
   */
  manager?: EventManager<any>
  /**
   * 仅在与 `manager` 同时传入时生效。
   * `true`：不设置全局活跃指针，适合 SSR / 多 app 隔离；
   * 此时不要使用 `eventBus` 门面（它仍指向原来的活跃实例）。
   * 默认 `false`。
   */
  isolate?: boolean
  /** 可选日志实例；传入后替换默认 console.error，事件管理器会实时感知 setLogger 变化 */
  logger?: EventLogger
}

export const EventPlugin = {
  install(app: App, options: EventPluginOptions = {}) {
    const manager = options.manager ?? getActiveEventManager()
    if (options.logger) manager.setLogger(options.logger)

    if (!isBrowser && !options.isolate) {
      warnDev(
        '检测到非浏览器环境：SSR / 多 app 请传入独立 manager 并设置 isolate: true，避免跨请求共享活跃实例。',
      )
    }

    if (isAppMounted(app)) {
      warnDev(
        'EventPlugin 在 app.mount() 之后安装：已创建组件的监听可能注册在旧实例上，事件会静默丢失；请在 mount 之前 app.use(EventPlugin)。',
      )
    }

    // 默认让门面与组件注入共用同一个实例；SSR / 多 app 通过 isolate 关闭
    if (!options.isolate) setActiveEventManager(manager)

    app.provide(EVENT_MANAGER_KEY, manager)
    app.config.globalProperties.$event = manager
  },
}

// 扩展组件实例类型，使模板 / 选项式 API 中的 $event 有类型
declare module 'vue' {
  interface ComponentCustomProperties {
    $event: EventManager<any>
  }
}

// 统一导出
export { EventManager, createEventManager } from './event-manager'
export type {
  EventHandler,
  EventLogger,
  EventKey,
  EventMap,
  EventManagerOptions,
} from './event-manager'
export {
  EVENT_MANAGER_KEY,
  eventBus,
  getActiveEventManager,
  setActiveEventManager,
  useEvent,
  useEventManager,
  useEventOnce,
} from './event-bus'
