import type { App } from 'vue'
import { EventManager, isEventManagerLike } from './event-manager'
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

/**
 * 校验 app 是否具备安装插件所需的最小形态。
 * `app.use` 正常调用不会传错，但 install 是公开方法，允许被直接调用；
 * 直接在 null / 残缺对象上访问 provide、config 会抛意外 TypeError，这里先兜底。
 */
function isAppLike(app: unknown): app is App {
  if (app === null || typeof app !== 'object') return false
  const candidate = app as App
  return (
    typeof candidate.provide === 'function' &&
    candidate.config != null &&
    typeof candidate.config === 'object' &&
    candidate.config.globalProperties != null &&
    typeof candidate.config.globalProperties === 'object'
  )
}

/** 模块加载时判断一次即可：SSR / Node 下没有 window */
const isBrowser = typeof window !== 'undefined'

export interface EventPluginOptions {
  /**
   * 显式指定 manager。
   * - 传入且未开启 `isolate`：provide 它，并设为全局活跃实例，
   *   `eventBus` 门面与组件注入使用同一个实例
   * - 不传时：使用（或懒初始化）全局活跃 manager（单 app 便捷模式）
   * - 传 null 或缺少 on / once / off / emit 的非法对象：回退到活跃 manager，
   *   并在开发环境输出警告（不抛错）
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
    if (!isAppLike(app)) {
      warnDev('EventPlugin 安装失败：app 参数无效，已跳过安装。')
      return
    }

    // options 为 null / 非对象时按默认选项处理，避免读取属性抛 TypeError
    const opts = (options ?? {}) as EventPluginOptions

    let manager: EventManager<any>
    if (opts.manager === undefined || opts.manager === null) {
      manager = getActiveEventManager()
    } else if (isEventManagerLike(opts.manager)) {
      manager = opts.manager
    } else {
      // 非法 manager 若继续使用，会在 setLogger / provide 之后的调用点抛 TypeError
      warnDev(
        'EventPlugin 的 manager 选项无效（缺少 on / once / off / emit），已回退到当前活跃实例。',
      )
      manager = getActiveEventManager()
    }

    // setLogger 内部会忽略非法 logger，保持当前配置
    if (opts.logger != null) manager.setLogger(opts.logger)

    // 只把明确的 true 视为隔离，避免 "false" 之类非布尔真值造成误导
    const isolate = opts.isolate === true

    if (!isBrowser && !isolate) {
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
    if (!isolate) setActiveEventManager(manager)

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
