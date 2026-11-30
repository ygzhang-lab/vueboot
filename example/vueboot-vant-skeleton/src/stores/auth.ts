import { toErrorText } from '@vueboot/http'
import { defineStore } from 'pinia'
import { computed, shallowRef } from 'vue'
import { fetchProfile, loginRequest, logoutRequest } from '@/api/auth'
import { session } from '@/api/http'
import type { User } from '@/api/schemas'
import { appEventManager } from '@/events'

export const useAuthStore = defineStore('auth', () => {
  const user = shallowRef<User | null>(null)
  const pending = shallowRef(false)
  const error = shallowRef<string | null>(null)
  const authenticated = shallowRef(session.isAuthenticated())
  const tokenStatus = shallowRef(session.getStatus())
  const tokenExpiresAt = shallowRef(session.getSnapshot().expiresAt)

  const displayName = computed(() => user.value?.name ?? '访客')

  // session 是模块级单例；store 创建时订阅一次，后续登录 / 刷新 / 清理都同步到这里
  session.on('change', () => {
    authenticated.value = session.isAuthenticated()
    tokenStatus.value = session.getStatus()
    tokenExpiresAt.value = session.getSnapshot().expiresAt
    if (!authenticated.value) user.value = null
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

  return {
    user,
    pending,
    error,
    authenticated,
    tokenStatus,
    tokenExpiresAt,
    displayName,
    login,
    loadProfile,
    logout,
  }
})