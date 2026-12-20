import { toErrorText } from '@vueboot/http'
import type { RefreshTokenStatus, SessionEventType, SessionView } from '@vueboot/http'
import { defineStore } from 'pinia'
import { computed, shallowRef } from 'vue'
import { fetchProfile, loginRequest, logoutRequest } from '@/api/auth'
import { session } from '@/api/http'
import type { User } from '@/api/schemas'
import { appEventManager } from '@/events'

export interface SessionEventEntry {
  id: number
  type: SessionEventType
  reason?: string
  time: string
  errorMessage?: string
  /** 0.7.0：invalid / refresh-failed 的失败是否可自愈 */
  recoverable?: boolean
}

/** 事件账本最多保留的条数 */
const MAX_SESSION_EVENTS = 20

const SESSION_EVENT_TYPES: readonly SessionEventType[] = [
  'hydrate',
  'login',
  'refresh',
  'expire',
  'invalid',
  'clear',
  'refresh-failed',
]

let sequence = 0
let unbindLedger: (() => void) | undefined

/** 会话事件账本：模块级 shallowRef，视图直接读取，写入一律整体替换 */
export const sessionEvents = shallowRef<SessionEventEntry[]>([])

/**
 * 把 session 的会话事件写入账本。
 * 幂等且不依赖 Pinia 实例，供 main.ts 在 session.restore() 之前直接调用；
 * 晚于 restore 绑定会丢掉启动时的首个 hydrate 事件。
 * 返回的清理函数用于 HMR / 应用卸载时取消订阅。
 */
export function bindSessionEvents(): () => void {
  if (unbindLedger) return unbindLedger
  const stops = SESSION_EVENT_TYPES.map((type) =>
    session.on(type, (payload) => {
      sequence += 1
      const entry: SessionEventEntry = {
        id: sequence,
        type,
        reason: payload.reason,
        time: new Date().toISOString(),
        errorMessage: payload.error ? toErrorText(payload.error) : undefined,
        recoverable: payload.recoverable,
      }
      sessionEvents.value = [entry, ...sessionEvents.value].slice(
        0,
        MAX_SESSION_EVENTS,
      )
    }),
  )
  unbindLedger = () => {
    for (const stop of stops) stop()
    stops.length = 0
    unbindLedger = undefined
  }
  return unbindLedger
}

export const useAuthStore = defineStore('auth', () => {
  const user = shallowRef<User | null>(null)
  const pending = shallowRef(false)
  const error = shallowRef<string | null>(null)
  /** 0.7.0：本轮会话遇到可自愈的刷新失败，保留登录态等待恢复 */
  const degraded = shallowRef(false)

  /**
   * 1.0 只读会话视图：唯一镜像源，不含 token，按 7 个字段去重并覆盖时间边界。
   * 页面与 store 只读这里，不另存 accessToken / refreshToken。
   */
  const view = shallowRef<SessionView>(session.getViewState())

  let stopView: (() => void) | undefined
  let stopEvents: Array<() => void> = []

  function hasRenewableCredential(): boolean {
    return session.cookieMode || session.hasRefreshToken()
  }

  const tokenStatus = computed(() => view.value.tokenStatus)
  const tokenExpiresAt = computed(() => view.value.expiresAt)
  const sessionVersion = computed(() => view.value.version)
  const sessionId = computed(() => view.value.sessionId ?? '')
  const refreshTokenStatus = computed<RefreshTokenStatus>(
    () => view.value.refreshTokenStatus,
  )
  const refreshExpiresAt = computed(() => view.value.refreshExpiresAt)
  const isRefreshTokenExpired = computed(
    () => view.value.refreshTokenStatus === 'expired',
  )
  const authenticated = computed(
    () =>
      view.value.authenticated ||
      (degraded.value && hasRenewableCredential()),
  )

  const displayName = computed(() => user.value?.name ?? '访客')

  /**
   * 绑定只读视图与副作用事件（应用启动时在 restore 之前调用一次，卸载时解绑）。
   * - 展示状态走 subscribeView（含时间边界的 expiring / expired 变化）
   * - invalid / login / refresh / clear 等副作用走 session.on()
   */
  function bindSession(): void {
    unbindSession()
    view.value = session.getViewState()
    stopView = session.subscribeView((next) => {
      view.value = next
      if (next.tokenStatus === 'anonymous') degraded.value = false
      if (next.authenticated && next.tokenStatus === 'valid') degraded.value = false
      // 用户资料只在 clear 或非可自愈 invalid 时清理：
      // accessToken 过期 / 可自愈刷新失败期间保留登录镜像，等待恢复或重试
    })
    stopEvents = [
      session.on('invalid', (payload) => {
        // 0.7.0：可自愈的 invalid 不清 token、不清用户，只标记降级
        degraded.value = payload.recoverable === true
        if (payload.recoverable !== true) user.value = null
      }),
      session.on('login', (payload) => {
        degraded.value = false
        // 跨 tab 同步登录时重新拉取用户镜像（session 不同步业务 profile）
        if (payload.reason === 'external-sync') void loadProfile(true)
      }),
      session.on('refresh', (payload) => {
        degraded.value = false
        if (payload.reason === 'external-sync' && !user.value) {
          void loadProfile(true)
        }
      }),
      session.on('clear', () => {
        degraded.value = false
        user.value = null
      }),
    ]
  }

  function unbindSession(): void {
    stopView?.()
    stopView = undefined
    for (const stop of stopEvents) stop()
    stopEvents = []
  }

  async function login(account: string, password: string) {
    pending.value = true
    error.value = null
    try {
      const payload = await loginRequest(account, password)
      session.login({
        accessToken: payload.accessToken,
        refreshToken: payload.refreshToken || undefined,
        expiresIn: payload.expiresIn,
        refreshExpiresIn: payload.refreshExpiresIn,
      })
      user.value = payload.user
      appEventManager.emit('auth:login', payload.user)
    } catch (cause) {
      error.value = toErrorText(cause)
      throw cause
    } finally {
      pending.value = false
    }
  }

  /** 启动或进入个人中心时补齐用户资料；已有资料时默认不重复请求 */
  async function loadProfile(force = false) {
    if (!session.isAuthenticated()) return
    if (user.value && !force) return
    try {
      user.value = await fetchProfile()
    } catch (cause) {
      error.value = toErrorText(cause)
    }
  }

  async function logout() {
    try {
      await logoutRequest()
    } catch {
      // 退出接口失败不阻塞本地清理，避免用户卡在已登录状态
    }
    session.logout()
    user.value = null
    appEventManager.emit('auth:logout')
  }

  /** 手动刷新：复用 session 的单飞与代际守卫，失败只记录文案不抛出 */
  async function refreshSession(): Promise<boolean> {
    // 降级期间 accessToken 可能已过期但仍有可续期凭据，手动刷新应当允许
    if (!session.hasAccessToken() && !session.hasRefreshToken() && !session.cookieMode) {
      error.value = '当前没有可刷新的会话凭据'
      return false
    }
    try {
      await session.refresh('proactive')
      return true
    } catch (cause) {
      error.value = toErrorText(cause)
      return false
    }
  }

  /** 探测会话（cookie 模式下会尝试刷新），返回是否仍具备身份 */
  async function probeSession(): Promise<boolean> {
    try {
      const result = await session.probe()
      return result.authenticated
    } catch (cause) {
      error.value = toErrorText(cause)
      return false
    }
  }

  /** 把 accessToken 改成无效值，用于演示业务 401、被动刷新与 invalid 事件 */
  async function simulateInvalidToken(): Promise<void> {
    if (!session.getSnapshot().accessToken) {
      error.value = '登录后才能模拟 token 失效'
      return
    }
    try {
      session.updateTokens({ accessToken: 'invalid-token' }, 'lab-simulate')
    } catch (cause) {
      error.value = toErrorText(cause)
    }
  }

  return {
    user,
    pending,
    error,
    authenticated,
    /** 0.7.0：可自愈失败期间为 true；UI 可据此展示「网络异常，正在恢复」 */
    degraded,
    tokenStatus,
    tokenExpiresAt,
    sessionVersion,
    sessionId,
    refreshTokenStatus,
    refreshExpiresAt,
    isRefreshTokenExpired,
    displayName,
    bindSession,
    unbindSession,
    login,
    loadProfile,
    logout,
    refreshSession,
    probeSession,
    simulateInvalidToken,
  }
})
