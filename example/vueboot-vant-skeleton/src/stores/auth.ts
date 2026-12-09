import { toErrorText } from '@vueboot/http'
import type { RefreshTokenStatus, SessionEventType } from '@vueboot/http'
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
let bound = false

/** 会话事件账本：模块级 shallowRef，视图直接读取，写入一律整体替换 */
export const sessionEvents = shallowRef<SessionEventEntry[]>([])

/**
 * 把 session 的会话事件写入账本。
 * 幂等且不依赖 Pinia 实例，供 main.ts 在 session.restore() 之前直接调用；
 * 晚于 restore 绑定会丢掉启动时的首个 hydrate 事件。
 */
export function bindSessionEvents(): void {
  if (bound) return
  bound = true
  for (const type of SESSION_EVENT_TYPES) {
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
    })
  }
}

export const useAuthStore = defineStore('auth', () => {
  const user = shallowRef<User | null>(null)
  const pending = shallowRef(false)
  const error = shallowRef<string | null>(null)
  /** 0.7.0：本轮会话遇到可自愈的刷新失败，保留登录态等待恢复 */
  const degraded = shallowRef(false)

  function hasRenewableCredential(): boolean {
    return session.cookieMode || session.hasRefreshToken()
  }

  function computeAuthenticated(): boolean {
    return (
      session.isAuthenticated() ||
      (degraded.value && hasRenewableCredential())
    )
  }

  const authenticated = shallowRef(computeAuthenticated())
  const tokenStatus = shallowRef(session.getStatus())
  const tokenExpiresAt = shallowRef(session.getSnapshot().expiresAt)
  const sessionVersion = shallowRef(session.getVersion())
  const sessionId = shallowRef(session.getSessionId() ?? '')
  const refreshTokenStatus = shallowRef<RefreshTokenStatus>(
    session.getRefreshTokenStatus(),
  )
  const refreshExpiresAt = shallowRef(session.getSnapshot().refreshExpiresAt)
  const isRefreshTokenExpired = shallowRef(session.isRefreshTokenExpired())

  const displayName = computed(() => user.value?.name ?? '访客')

  // session 是模块级单例；store 创建时订阅一次，后续登录 / 刷新 / 清理都同步到这里
  session.on('invalid', (payload) => {
    // 0.7.0：可自愈的 invalid 不清 token、不清用户，只标记降级
    degraded.value = payload.recoverable === true
  })
  session.on('change', () => {
    authenticated.value = computeAuthenticated()
    tokenStatus.value = session.getStatus()
    tokenExpiresAt.value = session.getSnapshot().expiresAt
    sessionVersion.value = session.getVersion()
    sessionId.value = session.getSessionId() ?? ''
    refreshTokenStatus.value = session.getRefreshTokenStatus()
    refreshExpiresAt.value = session.getSnapshot().refreshExpiresAt
    isRefreshTokenExpired.value = session.isRefreshTokenExpired()
    if (!authenticated.value) user.value = null
  })
  // 登录 / 刷新成功 / 清理后退出降级态
  session.on('login', () => {
    degraded.value = false
  })
  session.on('refresh', () => {
    degraded.value = false
  })
  session.on('clear', () => {
    degraded.value = false
  })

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
      authenticated.value = true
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
    authenticated.value = false
    appEventManager.emit('auth:logout')
  }

  /** 手动刷新：复用 session 的单飞与代际守卫，失败只记录文案不抛出 */
  async function refreshSession(): Promise<boolean> {
    if (!session.isAuthenticated()) {
      error.value = '未登录，手动刷新已跳过'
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
    login,
    loadProfile,
    logout,
    refreshSession,
    probeSession,
    simulateInvalidToken,
  }
})
