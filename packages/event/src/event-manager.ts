/**
 * 事件管理器
 * - 零运行时依赖
 * - 支持多参数 emit
 * - handler 异常隔离
 * - once 支持通过原始 handler 卸载
 */

const ORIGINAL_HANDLER = Symbol('original-handler')

/**
 * 安全地把事件名转成日志文案。事件名在运行时可能不是 string / symbol
 * （Map 接受任意 key），其 toString 也可能抛错；日志格式化绝不能反过来打断派发。
 */
function describeEvent(event: unknown): string {
  try {
    return typeof event === 'symbol' ? event.toString() : String(event)
  } catch {
    return '<unstringifiable>'
  }
}

/**
 * 日志文案里的事件名转义：普通事件名（如 demo）保持原样，
 * 仅转义控制字符（含换行 / ESC）、反斜杠、双引号与 `%`，
 * 防止事件名来自外部输入时造成日志注入或 console 格式化串替换。
 */
function describeEventForLog(event: unknown): string {
  const raw = describeEvent(event)
  let out = ''
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw.charCodeAt(i)
    const char = raw[i]
    if (char === '\\') out += '\\\\'
    else if (char === '"') out += '\\"'
    else if (char === '%') out += '%%'
    else if (ch === 0x09) out += '\\t'
    else if (ch === 0x0a) out += '\\n'
    else if (ch === 0x0d) out += '\\r'
    else if (ch < 0x20 || ch === 0x7f) {
      out += `\\u${ch.toString(16).padStart(4, '0')}`
    } else out += char
  }
  return out
}

/** 仅读取自有属性（原型污染时继承的 onError / logger 等不得生效） */
export function hasOwnOption(
  source: unknown,
  key: PropertyKey,
): boolean {
  if (source === null || source === undefined) return false
  try {
    return Object.prototype.hasOwnProperty.call(source, key)
  } catch {
    return false
  }
}

export type EventHandler = (...args: any[]) => void
export type EventKey = string | symbol
export type EventMap = Record<EventKey, any[]>

/** 公开入口（on / once / off / 构造选项）共用的 handler 类型守卫 */
function isEventHandler(value: unknown): value is EventHandler {
  return typeof value === 'function'
}

/**
 * 日志实例守卫：任意带 `error(message, data)` 方法的非空值。
 * 属性读取可能来自 Proxy / 抛错 getter，守卫本身不得抛错。
 */
function isEventLogger(value: unknown): value is EventLogger {
  if (value === null || value === undefined) return false
  try {
    return typeof (value as EventLogger).error === 'function'
  } catch {
    return false
  }
}

/**
 * 判断任意值是否具备 EventManager 的核心方法（on / once / off / emit）。
 * 用于 EventPlugin / useEvent / setActiveEventManager 等公开入口的入参兜底：
 * null、字符串或残缺对象在后续调用点会抛意外 TypeError，这里统一识别并回退。
 * 1.x 为兼容既有自定义适配器不在此收紧 clear / listenerCount / hasListeners 校验，
 * 缺失的辅助方法由 event-bus 的 normalizeEventManager 回落默认实现。
 * 仅供包内使用，不从包入口导出。
 */
export function isEventManagerLike(value: unknown): value is EventManager<any> {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) {
    return false
  }
  try {
    const manager = value as Partial<EventManager<any>>
    return (
      typeof manager.on === 'function' &&
      typeof manager.once === 'function' &&
      typeof manager.off === 'function' &&
      typeof manager.emit === 'function'
    )
  } catch {
    // Proxy / 抛错 getter：形状不可判定，按非法值处理
    return false
  }
}

/**
 * 结构化日志能力。任何带 error(message, data) 的对象都兼容，可直接传入；
 * 只声明 error 方法，避免 event 插件运行时依赖 logger 插件。
 */
export interface EventLogger {
  error(message: string, data?: unknown): void
}

/**
 * handler 的参数类型。
 * 用 `T[K] & any[]` 而不是直接用 `T[K]`：泛型约束放宽到 `object` 后（这样才能用
 * `interface` 声明事件表，interface 没有隐式索引签名，无法满足 `Record<EventKey, any[]>`），
 * TS 仍需确认 rest 参数是数组类型，交叉 `any[]` 即可，且不丢失参数类型的推导。
 */
type EventArgs<T, K extends keyof T> = T[K] & any[]

export interface EventManagerOptions {
  /**
   * handler 抛错时的回调，优先级高于 logger。
   * 未配置时：有 logger 走 logger.error，否则打印到 console.error。
   * 该回调自身抛错不会中断本次派发，会退化为 console.error。
   */
  onError?: (error: unknown, event: EventKey) => void
  /**
   * 可选日志实例（任何带 error(message, data) 的对象均可传入）。
   * 用于生产环境替换默认 console.error；未配置时保持 console.error 行为。
   */
  logger?: EventLogger
}

/**
 * @typeParam T 事件表：key 为事件名，value 为 handler 参数元组。
 * 可以是 `interface` 也可以是 `type` 字面量，不要求索引签名。
 */
export class EventManager<T extends object = EventMap> {
  private listeners = new Map<EventKey, Set<EventHandler>>()
  private readonly onError: (error: unknown, event: EventKey) => void
  private logger?: EventLogger

  /**
   * @param options 构造选项；传 null / undefined / 非对象时按默认选项处理，
   *   非法的 `onError` / `logger` 会被忽略并回落到默认上报链路。
   */
  constructor(options: EventManagerOptions = {}) {
    // null 在 JS 调用方很常见；直接读 options.logger 会抛意外 TypeError。
    // Proxy / 抛错 getter 同样按「未提供选项」处理，构造函数不得因此抛错。
    let logger: EventLogger | undefined
    let onError: ((error: unknown, event: EventKey) => void) | undefined
    try {
      if (options !== null && options !== undefined) {
        const opts = options as EventManagerOptions
        if (hasOwnOption(opts, 'logger') && isEventLogger(opts.logger)) {
          logger = opts.logger
        }
        if (hasOwnOption(opts, 'onError') && isEventHandler(opts.onError)) {
          onError = opts.onError
        }
      }
    } catch {
      // 非法选项整体忽略，回落到默认上报链路
    }
    this.logger = logger
    this.onError =
      onError ??
      ((err, event) => {
        if (this.logger) {
          try {
            this.logger.error(
              `[EventManager] Listener error for "${describeEventForLog(event)}":`,
              err,
            )
            return
          } catch {
            // logger 自身失败时退回 console.error，不能吞掉原始异常
          }
        }
        console.error(
          `[EventManager] Listener error for "${describeEventForLog(event)}":`,
          err,
        )
      })

    // 绑定公开方法，允许安全解构（const { emit } = manager）与作为回调传递
    this.on = this.on.bind(this)
    this.once = this.once.bind(this)
    this.off = this.off.bind(this)
    this.emit = this.emit.bind(this)
    this.clear = this.clear.bind(this)
    this.listenerCount = this.listenerCount.bind(this)
    this.hasListeners = this.hasListeners.bind(this)
    this.setLogger = this.setLogger.bind(this)
  }

  /**
   * 运行时替换 / 关闭日志实例；传 undefined 恢复 console.error 默认行为。
   * 传入缺少 `error` 方法的非法值（含 null）会被忽略，保持当前配置不变，
   * 避免非法 logger 在错误上报链路里抛意外 TypeError。
   *
   * @param logger 合法日志实例、`undefined`（恢复默认）或非法值（忽略）
   */
  setLogger(logger?: EventLogger): void {
    if (logger === undefined) {
      this.logger = undefined
      return
    }
    if (isEventLogger(logger)) this.logger = logger
  }

  /**
   * 注册监听器。同一 handler 引用只保留一份（Set 去重）。
   *
   * @param event 事件名（string / symbol；运行时也接受任意 key）
   * @param handler 监听函数；非函数不注册，直接返回空卸载函数
   * @returns 卸载函数，只移除本次注册（幂等，重复调用无害）
   *
   * @example
   * ```ts
   * const off = manager.on("refresh", () => console.log("refresh"));
   * off();
   * ```
   */
  on<K extends keyof T & EventKey>(
    event: K,
    handler: (...args: EventArgs<T, K>) => void,
  ): () => void {
    // 非法 handler（null / 字符串等）注册后在 emit 时会抛 TypeError；
    // 这里直接不注册并返回幂等空卸载函数，保持返回值契约。
    if (!isEventHandler(handler)) return () => {}
    let set = this.listeners.get(event)
    if (!set) {
      set = new Set()
      this.listeners.set(event, set)
    }
    set.add(handler as EventHandler)
    // 只卸载本次注册；不反查同一 handler 的 once 包装（那是 off 的语义）
    return () => {
      const current = this.listeners.get(event)
      if (!current) return
      current.delete(handler as EventHandler)
      if (current.size === 0) this.listeners.delete(event)
    }
  }

  /**
   * 注册一次性监听器：触发前先移除自身再执行，抛错也不残留。
   *
   * 注意：同一 handler 多次 `once()` 会注册多份包装，每次触发都执行；
   * 即使通过 `off(event, originalHandler)` 也能正确卸载。
   *
   * @param event 事件名
   * @param handler 监听函数；非函数不注册，直接返回空卸载函数
   * @returns 卸载函数，只移除本次注册
   */
  once<K extends keyof T & EventKey>(
    event: K,
    handler: (...args: EventArgs<T, K>) => void,
  ): () => void {
    if (!isEventHandler(handler)) return () => {}
    const original = handler as EventHandler
    const wrapped: EventHandler = (...args: any[]) => {
      // 先卸载自身，再执行：保证 handler 抛错时不会残留。
      // 直接删除而不是走 off：off 会 Array.from(set) 全表反查，n 个 once 同一次
      // emit 会退化成 O(n²)。这里 wrapped 一定在对应 Set 中，直接删即可。
      const set = this.listeners.get(event)
      if (set) {
        set.delete(wrapped)
        if (set.size === 0) this.listeners.delete(event)
      }
      original(...args)
    }
    // 用 Symbol 标记原始 handler，支持 off(event, originalHandler) 反查
    ;(wrapped as any)[ORIGINAL_HANDLER] = original
    // 直接返回 on 的卸载函数（O(1) 定向删除）。不能返回 () => this.off(event, wrapped)：
    // off 会 Array.from(set) 全表反查，n 个 once 随 EffectScope 卸载会退化成 O(n²)，
    // 与上面 once 自移除是同一个坑。wrapped 是内部包装、不外泄，不可能是其他包装的
    // ORIGINAL_HANDLER，所以直接删 wrapped 与 off(event, wrapped) 等价。
    return this.on(event, wrapped as (...args: EventArgs<T, K>) => void)
  }

  /**
   * 卸载监听器。
   * - 不传 handler：卸载该事件所有监听器
   * - 传普通 handler：卸载直接注册的，以及原始 handler 匹配的 once 包装
   * - `null` / 非函数：忽略，不清空、不误删
   *
   * @param event 事件名；`event` 为 `undefined` 且省略 handler 时只删除键为
   *   `undefined` 的监听器（而 `clear(undefined)` 会清空全部，见 API.md 边界条件）
   * @param handler 可选的监听函数
   */
  off<K extends keyof T & EventKey>(
    event: K,
    handler?: (...args: EventArgs<T, K>) => void,
  ): void {
    if (handler === undefined) {
      this.listeners.delete(event)
      return
    }
    // null / 非函数不是「清空」语义，也不是可匹配的 handler，直接忽略
    if (!isEventHandler(handler)) return
    const set = this.listeners.get(event)
    if (!set) return

    const target = handler as EventHandler
    // 直接遍历 Set 边删：省掉 Array.from 的 O(n) 数组分配。
    // 删除当前项不会让迭代器跳过后续元素，删除结果与快照扫描一致。
    for (const fn of set) {
      if (fn === target) {
        set.delete(fn)
        continue
      }
      // Proxy 函数读取 Symbol 属性可能抛错：按不匹配处理，不得中断遍历
      let original: unknown
      try {
        original = (fn as any)[ORIGINAL_HANDLER]
      } catch {
        original = undefined
      }
      if (original === target) set.delete(fn)
    }

    if (set.size === 0) this.listeners.delete(event)
  }

  /**
   * 触发事件。
   * - 同步派发
   * - 快照遍历，handler 内增删监听器不影响本次派发
   * - 单个 handler 抛错不影响其他 handler
   *
   * @param event 事件名
   * @param args 透传给 handler 的参数
   */
  emit<K extends keyof T & EventKey>(event: K, ...args: EventArgs<T, K>): void {
    const set = this.listeners.get(event)
    if (!set || set.size === 0) return

    for (const handler of Array.from(set)) {
      try {
        handler(...args)
      } catch (err) {
        this.notifyError(err, event)
      }
    }
  }

  /** onError 自身失败时优先用 logger 兜底，最后才回落 console.error */
  private notifyError(error: unknown, event: EventKey): void {
    try {
      this.onError(error, event)
    } catch (reportError) {
      // 兜底链路自身（日志格式化 / logger / console）任何一环抛错都不能
      // 冒泡到 emit，否则会打断剩余 handler 的派发。
      try {
        if (this.logger) {
          try {
            this.logger.error(
              `[EventManager] onError callback failed for "${describeEventForLog(event)}":`,
              reportError,
            )
            return
          } catch {
            // logger 也失败时继续走 console 兜底
          }
        }
        console.error(
          `[EventManager] onError callback failed for "${describeEventForLog(event)}":`,
          reportError,
        )
      } catch {
        // 上报链路全部失败：吞掉，保证本次派发继续
      }
    }
  }

  /**
   * 清空全部或指定事件的监听器。用于 App 销毁 / SSR 请求结束兜底。
   *
   * @param event 省略或传 `undefined` 时清空全部；传具体事件名只清空该事件
   *   （因此无法定向清空 `undefined` 事件名的监听器，见 API.md 边界条件）
   */
  clear(event?: EventKey): void {
    if (event === undefined) this.listeners.clear()
    else this.listeners.delete(event)
  }

  /**
   * 调试用：当前事件的监听器数量。
   *
   * @param event 事件名
   * @returns 监听器数量；无监听时为 `0`
   */
  listenerCount(event: EventKey): number {
    return this.listeners.get(event)?.size ?? 0
  }

  /**
   * 调试用：是否有监听器。
   *
   * @param event 事件名
   * @returns 至少一个监听器时为 `true`
   */
  hasListeners(event: EventKey): boolean {
    return this.listenerCount(event) > 0
  }
}

/**
 * 创建 {@link EventManager} 的便捷函数。
 *
 * @typeParam T 事件表；省略时为 `EventMap`
 * @param options 构造选项；`null` / 非对象按默认选项处理
 * @returns 新的事件管理器实例
 *
 * @example
 * ```ts
 * interface AppEvents {
 *   refresh: [];
 *   notice: [text: string];
 * }
 * const manager = createEventManager<AppEvents>();
 * ```
 */
export function createEventManager<T extends object = EventMap>(
  options?: EventManagerOptions,
): EventManager<T> {
  return new EventManager<T>(options)
}
