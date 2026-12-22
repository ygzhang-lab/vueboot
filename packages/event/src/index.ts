import type { App } from 'vue'
import {
  EventManager,
  hasOwnOption,
  isEventManagerLike,
} from './event-manager'
import type { EventLogger } from './event-manager'
import {
  EVENT_MANAGER_KEY,
  getActiveEventManager,
  normalizeEventManager,
  setActiveEventManager,
  warnDev,
} from './event-bus'

/** Vue 未暴露挂载状态，读取内部字段仅用于 dev 警告，读取失败按未挂载处理 */
function isAppMounted(app: App): boolean {
  try {
    return Boolean((app as App & { _instance?: unknown })._instance)
  } catch {
    // Proxy / 抛错 getter：按未挂载处理，不能让安装崩溃
    return false
  }
}

/**
 * 校验 app 是否具备安装插件所需的最小形态。
 * `app.use` 正常调用不会传错，但 install 是公开方法，允许被直接调用；
 * 直接在 null / 残缺对象上访问 provide、config 会抛意外 TypeError，这里先兜底。
 */
function isAppLike(app: unknown): app is App {
  if (app === null || typeof app !== 'object') return false
  try {
    const candidate = app as App
    return (
      typeof candidate.provide === 'function' &&
      candidate.config != null &&
      typeof candidate.config === 'object' &&
      candidate.config.globalProperties != null &&
      typeof candidate.config.globalProperties === 'object'
    )
  } catch {
    // Proxy / 抛错 getter：形状不可判定，按非法 app 处理
    return false
  }
}

/** 按需判断当前是否存在浏览器 window（SSR / Node 下为 false） */
function isBrowserEnvironment(): boolean {
  try {
    return typeof window !== 'undefined'
  } catch {
    return false
  }
}

export interface EventPluginOptions {
  /**
   * 显式指定 manager。
   * - 传入且未开启 `isolate`：provide 它，并设为全局活跃实例，
   *   `eventBus` 门面与组件注入使用同一个实例
   * - 不传或传 `null`：使用（或懒初始化）全局活跃 manager（单 app 便捷模式），不输出警告
   * - 传非 `null` 且缺少 on / once / off / emit 的非法对象：回退到活跃 manager，
   *   并在开发环境输出警告（不抛错）
   */
  manager?: EventManager<any>
  /**
   * 仅严格 `true` 生效。
   * `true`：不修改全局活跃指针，适合 SSR / 多 app 隔离，并抑制非浏览器环境的 SSR 提示；
   * 传入独立 `manager` 时不要使用 `eventBus` 门面（它仍指向原来的活跃实例）。
   * 不传 `manager` 时仍会调用 `getActiveEventManager()`（可能懒初始化 / 重建活跃实例），
   * provide 的就是活跃实例，唯一可见效果是抑制 SSR 提示。
   * 默认 `false`。
   */
  isolate?: boolean
  /**
   * 可选日志实例；仅在安装时调用一次 `manager.setLogger(logger)`。
   * manager 缺少 `setLogger`（或读取抛错）时忽略该选项并输出 dev 警告；
   * `logger` 自身非法时由 `setLogger` 静默忽略。
   */
  logger?: EventLogger
}

/**
 * Vue 插件：在 `app.mount()` 之前 `app.use(EventPlugin)` 安装。
 *
 * - 默认把 manager 设为全局活跃实例，`eventBus` 与组件注入共用；
 * - `{ manager, isolate: true }` 只 provide、不修改活跃指针，供 SSR / 多 app 隔离；
 * - 非法 app / 非 `null` 的非法 manager / manager 缺少 `setLogger` 时输出 dev 警告并回退；
 *   `options` 非对象或读取抛错、`logger` 非法或 `setLogger` 抛错则静默兜底，不抛原生 `TypeError`。
 *
 * @example
 * ```ts
 * app.use(EventPlugin, {
 *   manager: createEventManager<AppEvents>(),
 *   isolate: true,
 * });
 * ```
 */
export const EventPlugin = {
  /**
   * 安装插件。
   *
   * @param app Vue 应用实例；缺少 `provide` / `config` 时跳过安装并告警
   * @param options 插件选项；`null` / 非对象按默认选项处理
   */
  install(app: App, options: EventPluginOptions = {}) {
    if (!isAppLike(app)) {
      warnDev('EventPlugin install failed: invalid app argument; installation skipped.')
      return
    }

    // options 为 null / 非对象时按默认选项处理；读取属性本身也可能来自
    // Proxy / 抛错 getter，整体兜底为「未提供选项」。
    let managerOption: unknown
    let loggerOption: unknown
    let isolateOption: unknown
    try {
      const opts = (options ?? {}) as EventPluginOptions
      // 仅接受自有属性，原型污染继承的 manager / logger / isolate 不得生效
      managerOption = hasOwnOption(opts, 'manager') ? opts.manager : undefined
      loggerOption = hasOwnOption(opts, 'logger') ? opts.logger : undefined
      isolateOption = hasOwnOption(opts, 'isolate') ? opts.isolate : undefined
    } catch {
      managerOption = undefined
      loggerOption = undefined
      isolateOption = undefined
    }

    let manager: EventManager<any>
    let hasDedicatedManager = false
    if (managerOption === undefined || managerOption === null) {
      manager = getActiveEventManager()
    } else if (isEventManagerLike(managerOption)) {
      manager = managerOption
      hasDedicatedManager = true
    } else {
      // 非法 manager 若继续使用，会在 setLogger / provide 之后的调用点抛 TypeError
      warnDev(
        'Invalid manager option for EventPlugin (missing on / once / off / emit); falling back to the active instance.',
      )
      manager = getActiveEventManager()
    }

    // 形状像 manager 的对象不一定有 setLogger（自定义适配器常见）；
    // 缺少时忽略 logger 选项，不要让插件安装抛原生 TypeError。
    if (loggerOption != null) {
      let canSetLogger = false
      try {
        canSetLogger =
          typeof (manager as { setLogger?: unknown }).setLogger === 'function'
      } catch {
        canSetLogger = false
      }
      if (canSetLogger) {
        try {
          manager.setLogger(loggerOption as EventLogger)
        } catch {
          // logger 适配器自身抛错也不能中断安装
        }
      } else {
        warnDev(
          'EventPlugin manager is missing the setLogger method; ignoring the logger option.',
        )
      }
    }

    // 只把明确的 true 视为隔离，避免 "false" 之类非布尔真值造成误导
    const isolate = isolateOption === true

    if (!isBrowserEnvironment() && !isolate) {
      warnDev(
        'Non-browser environment detected: for SSR / multi-app, pass a dedicated manager and set isolate: true to avoid sharing the active instance across requests.',
      )
    }
    if (isolate && !hasDedicatedManager) {
      warnDev(
        'isolate: true was set without a dedicated manager: the shared active instance is still provided, so SSR / multi-app requests are not isolated. Pass manager: createEventManager() per app.',
      )
    }

    if (isAppMounted(app)) {
      warnDev(
        'EventPlugin was installed after app.mount(): listeners registered by mounted components may attach to the old instance and silently miss events. Call app.use(EventPlugin) before mount.',
      )
    }

    // 先完成 app 侧写入再切换活跃指针：provide / 赋值失败时不得留下已切换的全局指针。
    // 非常规 app 适配器或冻结的 globalProperties 只能告警，不能把异常抛给 app.use。
    try {
      app.provide(EVENT_MANAGER_KEY, manager)
    } catch {
      warnDev(
        'EventPlugin install failed: app.provide threw an error; installation skipped and the active manager was not changed.',
      )
      return
    }
    try {
      // $event 与 useEventManager 暴露补齐辅助方法后的 manager，残缺自定义适配器
      // 调用 clear / listenerCount / hasListeners 不再抛原生 TypeError
      app.config.globalProperties.$event = normalizeEventManager(manager)
    } catch {
      warnDev(
        'EventPlugin install failed to attach $event to app.config.globalProperties; component $event will be unavailable.',
      )
    }

    // 默认让门面与组件注入共用同一个实例；SSR / 多 app 通过 isolate 关闭
    if (!isolate) setActiveEventManager(manager)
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
