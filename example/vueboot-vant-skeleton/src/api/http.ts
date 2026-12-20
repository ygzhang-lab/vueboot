import { createHttp } from '@vueboot/http'
import { shallowRef } from 'vue'
import {
  isTransientRefreshFailure,
  mapRefreshPayload,
  summarizeError,
  type HttpErrorSummary,
} from './http-helpers'
import { httpLogger } from './logger'

export type { HttpErrorSummary } from './http-helpers'

export interface HttpStats {
  requests: number
  failures: number
  authHeaders: number
  lastError: HttpErrorSummary | null
}

/** 请求统计：模块级 shallowRef，写入一律整体替换以触发视图更新 */
export const httpStats = shallowRef<HttpStats>({
  requests: 0,
  failures: 0,
  authHeaders: 0,
  lastError: null,
})

/**
 * 1.0 实现边界：刷新重放会重跑内层请求链并由外层链继续传播，
 * `response.afterSettled` 对同一最终结果会回调两次（同一个 config 对象）。
 * 统计面板按 config 去重，保证一次逻辑请求只计一次最终结果。
 */
const settledConfigs = new WeakSet<object>()

function isFirstSettlement(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return true
  let config: unknown
  try {
    config = (value as { config?: unknown }).config
  } catch {
    return true
  }
  if (typeof config !== 'object' || config === null) return true
  if (settledConfigs.has(config)) return false
  settledConfigs.add(config)
  return true
}

/**
 * 实验台开关：让刷新回调抛出 network 形状错误。
 * 用于演示 0.7.0 的 `recoverable` 分级与冷却隔离；关闭后立刻可重试。
 */
let labTransientFailure = false

export function setLabTransientFailure(enabled: boolean): void {
  labTransientFailure = enabled
}

/**
 * 全局唯一的 HTTP 客户端：
 * - 自动注入 JWT，并在 401 / 临期时调用 refresh 回调
 * - 响应 { code, message, data } 自动解包，业务代码直接拿 data
 * - 错误统一归一化为 NormalizedError（可直接用 toErrorText 取文案）
 */
export const { http, refreshHttp, session, dispose } = createHttp({
  baseURL: '/api',
  timeout: 10_000,
  storage: { key: 'vueboot-vant.auth', strategy: 'same' },
  headers: {
    Accept: 'application/json',
    'X-Client': 'vueboot-vant-skeleton',
  },
  // 0.7.0：默认只把 bootstrap / proactive 的瞬态失败判为可自愈；
  // 这里显式放宽，让「401 后刷新超时」也不会被误判为权威失效。
  isRecoverableError: (error) => isTransientRefreshFailure(error),
  logger: httpLogger,
  interceptors: {
    request: {
      // 认证头写入之前：每条请求带一个可追踪的 X-Trace-Id
      beforeAuth: (config) => {
        const traceId =
          'vb-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
        config.headers.set('X-Trace-Id', traceId)
        return config
      },
      // 认证头写入之后：统计真正带上 Authorization 的请求数
      afterAuth: (config) => {
        if (config.headers.get('Authorization')) {
          httpStats.value = {
            ...httpStats.value,
            authHeaders: httpStats.value.authHeaders + 1,
          }
        }
        return config
      },
    },
    response: {
      afterSettled: {
        onFulfilled: (response) => {
          if (isFirstSettlement(response)) {
            httpStats.value = {
              ...httpStats.value,
              requests: httpStats.value.requests + 1,
            }
          }
          return response
        },
        // 必须原样 reject：刷新链路依赖 NormalizedError 的形状
        onRejected: (error: unknown) => {
          if (isFirstSettlement(error)) {
            httpStats.value = {
              ...httpStats.value,
              failures: httpStats.value.failures + 1,
              lastError: summarizeError(error),
            }
          }
          return Promise.reject(error)
        },
      },
    },
  },
  refresh: async ({ http: refreshClient, refreshToken, signal }) => {
    // 实验台：在发出请求前抛出一个 network 形状的错误，模拟断网 / 超时。
    // 0.7.0 会据此把 invalid 标为 recoverable，且不阻塞随后的 401 刷新。
    if (labTransientFailure) {
      const error = new Error('[lab] 模拟刷新网络失败')
      Object.assign(error, { kind: 'network' })
      throw error
    }
    const { data } = await refreshClient.post(
      '/auth/refresh',
      refreshToken ? { refresh_token: refreshToken } : {},
      { signal },
    )
    // 响应映射是纯函数（src/api/http-helpers.ts），并有对应单测：
    // required() 缺 accessToken 抛 MapperError；{ map } 把负数有效期归一为 0。
    return mapRefreshPayload(data)
  },
})
