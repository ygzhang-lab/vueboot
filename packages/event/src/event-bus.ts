import { getCurrentInstance, getCurrentScope, inject, onScopeDispose } from 'vue'
import type { InjectionKey } from 'vue'
import type { EventKey, EventMap } from './event-manager'
import {
  createEventManager,
  EventManager,
  isEventManagerLike,
} from './event-manager'

/**
 * 判断当前是否为生产构建。
 *
 * 不能写成 `typeof process !== 'undefined' && process.env.NODE_ENV === 'production'`：
 * 打包器（Vite / webpack 5）只把 `process.env.NODE_ENV` 这个字面量替换成 `"production"`，
 * 不会伪造 `process` 全局。浏览器里 `typeof process` 恒为 `"undefined"`，上面的与表达式
 * 就退化成 false，dev 警告会漏进生产包。
 *
 * 这里直接读 `process.env.NODE_ENV`，把替换交给打包器；只把「process 未定义」这一种情况
 * （浏览器直接加载未打包 ESM）交给 catch 兜底，此时按非生产处理。
 * 每次调用重新求值，便于测试用 vi.stubEnv 覆盖 NODE_ENV。
 */
export function isProductionEnv(): boolean {
  try {
    return process.env.NODE_ENV === 'production'
  } catch {
    return false
  }
}

/** 已输出过的提示文案：同一条警告只打印一次，避免一次误用在组件树里刷屏 */
const emittedWarnings = new Set<string>()

/** 清空警告去重记录。仅供单元测试使用，不通过包入口导出。 */
export function resetDevWarnings(): void {
  emittedWarnings.clear()
}

/**
 * 仅开发环境输出的提示，用于暴露静默失败。
 * - 生产构建不产生任何输出（判断见 isProductionEnv）
 * - 同一条文案只输出一次
 * - 不改变运行时行为：不抛错、不触发清理
 */
export function warnDev(message: string): void {
  if (isProductionEnv()) return
  // 运行时调用方可能绕过类型传入 symbol / 带抛错 toString 的对象；
  // 提示本身不能反过来打断业务流程（模板字符串插 symbol 会抛 TypeError）。
  let text: string
  try {
    text = typeof message === 'string' ? message : String(message)
  } catch {
    return
  }
  if (emittedWarnings.has(text)) return
  emittedWarnings.add(text)
  if (typeof console === 'undefined' || typeof console.warn !== 'function') return
  try {
    console.warn(`[@vueboot/event] ${text}`)
  } catch {
    // console.warn 被替换为抛错实现时同样不能冒泡
  }
}

/** 供 provide/inject 使用的键，便于高级用户和多 app 场景 */
export const EVENT_MANAGER_KEY: InjectionKey<EventManager<any>> =
  Symbol('EventManager')

/**
 * 模块级"活跃指针"，参考 Pinia 的 activePinia 设计。
 * EventPlugin 安装时会把 manager 同步到这里（isolate: true 除外），
 * 因此 eventBus 门面与组件注入默认使用同一个实例。
 * 注意：SSR 下这是模块级变量，并发请求会互相覆盖；
 * SSR 请使用 app.use(EventPlugin, { manager: createEventManager(), isolate: true })，
 * 并在组件内用 useEvent / inject，不要使用门面。
 */
let activeManager: EventManager<any> | undefined

/** 自定义适配器补全辅助方法后的包装缓存：同一实例复用同一个包装以保持身份稳定 */
const normalizedManagers = new WeakMap<object, EventManager<any>>()

function safeReadMethod(
  target: unknown,
  name: PropertyKey,
): ((...args: any[]) => any) | undefined {
  try {
    const value = (target as Record<PropertyKey, unknown>)[name]
    return typeof value === 'function'
      ? (value as (...args: any[]) => any)
      : undefined
  } catch {
    return undefined
  }
}

/**
 * 为只实现核心方法（on / once / off / emit）的自定义 manager 补齐辅助方法：
 * 缺失的 clear 退化为空操作、listenerCount 返回 0、hasListeners 返回 false。
 * 完整的 EventManager 直接原样返回，不改变实例身份。
 */
export function normalizeEventManager<T extends EventManager<any>>(
  manager: T,
): T {
  const hasAuxiliary =
    safeReadMethod(manager, 'clear') !== undefined &&
    safeReadMethod(manager, 'listenerCount') !== undefined &&
    safeReadMethod(manager, 'hasListeners') !== undefined
  if (hasAuxiliary) return manager
  const cached = normalizedManagers.get(manager as unknown as object)
  if (cached) return cached as T
  const on = safeReadMethod(manager, 'on')
  const once = safeReadMethod(manager, 'once')
  const off = safeReadMethod(manager, 'off')
  const emit = safeReadMethod(manager, 'emit')
  const clear = safeReadMethod(manager, 'clear')
  const listenerCount = safeReadMethod(manager, 'listenerCount')
  const hasListeners = safeReadMethod(manager, 'hasListeners')
  const setLogger = safeReadMethod(manager, 'setLogger')
  const wrapper: Record<string, unknown> = {
    on: (...args: any[]) => on?.apply(manager, args),
    once: (...args: any[]) => once?.apply(manager, args),
    off: (...args: any[]) => off?.apply(manager, args),
    emit: (...args: any[]) => emit?.apply(manager, args),
    clear: (...args: any[]) => {
      if (clear) clear.apply(manager, args)
    },
    listenerCount: (event: EventKey) => {
      if (!listenerCount) return 0
      try {
        const count = listenerCount.call(manager, event)
        return typeof count === 'number' ? count : 0
      } catch {
        return 0
      }
    },
    hasListeners: (event: EventKey) => {
      if (!hasListeners) return false
      try {
        return Boolean(hasListeners.call(manager, event))
      } catch {
        return false
      }
    },
  }
  if (setLogger) {
    wrapper.setLogger = (...args: any[]) => setLogger.apply(manager, args)
  }
  warnDev(
    'Custom EventManager is missing clear / listenerCount / hasListeners; fallback defaults (no-op clear, 0 listeners) will be used.',
  )
  const normalized = wrapper as unknown as EventManager<any>
  normalizedManagers.set(manager as unknown as object, normalized)
  return normalized as T
}

/**
 * 获取当前活跃 manager（懒初始化，未 install 也不会报错）。
 *
 * @returns 活跃实例；指针被污染时自动重建；残缺自定义适配器会补齐辅助方法
 */
export function getActiveEventManager(): EventManager<any> {
  // 正常路径下 activeManager 只由 setActiveEventManager 写入且已校验；
  // 这里再兜底一次，防止运行时被外部意外污染后 eventBus 调用点抛 TypeError。
  if (!isEventManagerLike(activeManager)) {
    activeManager = createEventManager()
  }
  return normalizeEventManager(activeManager)
}

/**
 * 手动设置活跃 manager（测试 / 多 app 主实例场景）。
 * 传入 null / 字符串 / 缺少 on、once、off、emit 的对象会被忽略，保持原活跃实例，
 * 避免后续 eventBus 门面调用因方法缺失抛 TypeError。
 *
 * @param manager 具备 on / once / off / emit 的 manager；非法值静默忽略
 */
export function setActiveEventManager(manager: EventManager<any>): void {
  if (isEventManagerLike(manager)) activeManager = manager
}

/**
 * 门面：每次调用实时取活跃实例，避免 ES Module 绑定快照问题。
 * 多 app / SSR 场景不要使用门面，请在组件内用 useEvent（inject 优先）。
 */
export const eventBus = {
  on: (event: EventKey, handler: (...args: any[]) => void) =>
    getActiveEventManager().on(event, handler),
  once: (event: EventKey, handler: (...args: any[]) => void) =>
    getActiveEventManager().once(event, handler),
  off: (event: EventKey, handler?: (...args: any[]) => void) =>
    getActiveEventManager().off(event, handler),
  emit: (event: EventKey, ...args: any[]) =>
    getActiveEventManager().emit(event, ...args),
  clear: (event?: EventKey) => getActiveEventManager().clear(event),
  listenerCount: (event: EventKey) =>
    getActiveEventManager().listenerCount(event),
  hasListeners: (event: EventKey) =>
    getActiveEventManager().hasListeners(event),
}

/**
 * 组件内获取 manager：优先 inject（多 app 安全），回退活跃实例。
 * 必须在 setup 同步阶段调用，否则 inject 失效、自动清理失效。
 *
 * @returns 注入的合法 manager，或当前活跃 manager
 */
export function useEventManager(): EventManager<any> {
  if (getCurrentInstance()) {
    const injected = inject(EVENT_MANAGER_KEY, null)
    if (isEventManagerLike(injected)) return normalizeEventManager(injected)
    if (injected) {
      // provide 了但值残缺：直接返回会在调用点抛 TypeError，回退并提示
      warnDev(
        'Invalid EventManager provide value (missing on / once / off / emit); falling back to the global instance. Check app.provide(EVENT_MANAGER_KEY, manager).',
      )
    } else {
      warnDev(
        'EventManager was not provided; falling back to the global instance. For multi-app / SSR, call app.use(EventPlugin) before mount.',
      )
    }
  }
  return getActiveEventManager()
}

/**
 * 解析显式传入的 manager：undefined / null 走默认 inject / 活跃实例；
 * 非 null 但类型不合法时回退到活跃实例并输出 dev 警告。
 */
function resolveManager<T extends object>(
  manager: EventManager<T> | undefined,
): EventManager<T> {
  if (manager === undefined || manager === null) {
    return useEventManager() as EventManager<T>
  }
  if (isEventManagerLike(manager)) return normalizeEventManager(manager)
  warnDev(
    'Invalid manager argument for useEvent / useEventOnce (missing on / once / off / emit); falling back to the active instance.',
  )
  return useEventManager() as EventManager<T>
}

/** 校验自定义 manager.on / once 的返回值：非函数时回退幂等空卸载函数并告警 */
function normalizeOff(value: unknown, method: 'on' | 'once'): () => void {
  if (typeof value === 'function') return value as () => void
  warnDev(
    `Custom EventManager ${method}() returned an invalid unsubscribe value; falling back to a no-op unsubscribe function.`,
  )
  return () => {}
}

/**
 * 组件内注册事件，随 EffectScope 自动清理。
 * 必须在 setup 同步阶段调用（或 effectScope 内），异步回调中调用将退化为手动模式。
 *
 * 每次调用都以独立包装注册：多个组件 / composable 复用同一个 handler 引用时互不影响，
 * 一方卸载不会带走另一方的监听（`manager.on` 按引用去重，直接传原函数会有这个坑）。
 * 代价是 `manager.off(event, 原 handler)` 无法卸载 useEvent 注册的监听，请使用返回值。
 *
 * @param event 事件名
 * @param handler 必须为函数；非法值不注册，返回幂等空卸载函数。
 * @param manager 可选，显式指定（测试 / 局部覆盖）；传入类型化 manager 时 handler 参数自动推导。
 *   `undefined` / `null` 走默认 inject / 活跃实例；其余非法值回退活跃实例并输出 dev 警告。
 * @returns 卸载函数，支持手动提前卸载
 */
export function useEvent<
  T extends object = EventMap,
  K extends keyof T & EventKey = keyof T & EventKey,
>(
  event: K,
  handler: (...args: T[K] & any[]) => void,
  manager?: EventManager<T>,
): () => void {
  // 非法 handler 无法在派发时安全调用；不注册并返回幂等空卸载函数
  if (typeof handler !== 'function') return () => {}
  const m = resolveManager(manager)
  // 独立包装：避免 Set 去重把多个使用方的注册合并成一份
  const wrapped = (...args: T[K] & any[]) => {
    handler(...args)
  }
  const rawOff = m.on(event, wrapped)
  const off = normalizeOff(rawOff, 'on')
  if (getCurrentScope()) {
    onScopeDispose(off)
  } else {
    warnDev(
      'useEvent was called outside an EffectScope, so the listener will not be cleaned up on component unmount. Call it synchronously in setup, or use eventBus.on / call the returned off() manually outside components.',
    )
  }
  return off
}

/**
 * 同 useEvent，但只触发一次；同样是独立包装，多个使用方各自触发一次。
 * handler / manager 的非法入参兜底与 useEvent 一致。
 *
 * @param event 事件名
 * @param handler 必须为函数；非法值不注册，返回幂等空卸载函数
 * @param manager 可选，显式指定；非法值回退活跃实例并输出 dev 警告
 * @returns 卸载函数，支持手动提前卸载
 */
export function useEventOnce<
  T extends object = EventMap,
  K extends keyof T & EventKey = keyof T & EventKey,
>(
  event: K,
  handler: (...args: T[K] & any[]) => void,
  manager?: EventManager<T>,
): () => void {
  if (typeof handler !== 'function') return () => {}
  const m = resolveManager(manager)
  const wrapped = (...args: T[K] & any[]) => {
    handler(...args)
  }
  const rawOff = m.once(event, wrapped)
  const off = normalizeOff(rawOff, 'once')
  if (getCurrentScope()) {
    onScopeDispose(off)
  } else {
    warnDev(
      'useEventOnce was called outside an EffectScope, so the listener will not be cleaned up on component unmount. Call it synchronously in setup, or use eventBus.once / call the returned off() manually outside components.',
    )
  }
  return off
}
