import { createHttp, type NormalizedError } from '@vueboot/http'
import { MapperQuery } from '@vueboot/mapper'
import { shallowRef } from 'vue'
import { httpLogger } from './logger'

/** 最近一次失败的归一化摘要，供 LabView 展示；不带 Authorization */
export interface HttpErrorSummary {
  kind: string
  status?: number
  code?: number | string
  message: string
}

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

function summarizeError(error: unknown): HttpErrorSummary {
  if (typeof error === 'object' && error !== null) {
    const normalized = error as Partial<NormalizedError>
    return {
      kind: normalized.kind ?? 'unknown',
      status: normalized.status,
      code: normalized.code,
      message:
        normalized.message ?? (error instanceof Error ? error.message : '未知错误'),
    }
  }
  return { kind: 'unknown', message: String(error) }
}

/**
 * 全局唯一的 HTTP 客户端：
 * - 自动注入 JWT，并在 401 / 临期时调用 refresh 回调
 * - 响应 { code, message, data } 自动解包，业务代码直接拿 data
 * - 错误统一归一化为 NormalizedError（可直接用 toErrorText 取文案）
 */
export const { http, refreshHttp, session } = createHttp({
  baseURL: '/api',
  timeout: 10_000,
  storage: { key: 'vueboot-vant.auth', strategy: 'same' },
  headers: {
    Accept: 'application/json',
    'X-Client': 'vueboot-vant-skeleton',
  },
  unwrap: {
    isSuccess: (code) => code === 0 || code === '0' || code === 200 || code === '200',
  },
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
          httpStats.value = {
            ...httpStats.value,
            requests: httpStats.value.requests + 1,
          }
          return response
        },
        // 必须原样 reject：刷新链路依赖 NormalizedError 的形状
        onRejected: (error: unknown) => {
          httpStats.value = {
            ...httpStats.value,
            failures: httpStats.value.failures + 1,
            lastError: summarizeError(error),
          }
          return Promise.reject(error)
        },
      },
    },
  },
  refresh: async ({ http: refreshClient, refreshToken, signal }) => {
    const { data } = await refreshClient.post(
      '/auth/refresh',
      refreshToken ? { refresh_token: refreshToken } : {},
      { signal, skipAuth: true },
    )
    // 0.4.1+ 的链式 required：所有候选都缺失时终结器直接抛 MapperError，
    // 不需要再手写 `if (!accessToken) throw`。
    const accessToken = MapperQuery(data)
      .keys('access_token', 'accessToken', 'token')
      .required()
      .string('', { emptyAsInvalid: true })
    const nextRefreshToken = MapperQuery(data)
      .keys('refresh_token', 'refreshToken')
      .string('')
    // 0.4.1+ 的终结器 map：解析后统一把负数有效期归一为 0（兜底值也会经过 map）
    const expiresIn = MapperQuery(data)
      .keys('expires_in', 'expiresIn')
      .int(0, { coerce: true, map: (seconds) => Math.max(0, seconds) })
    const refreshExpiresIn = MapperQuery(data)
      .keys('refresh_expires_in', 'refreshExpiresIn')
      .int(0, { coerce: true, map: (seconds) => Math.max(0, seconds) })
    return {
      accessToken,
      refreshToken: nextRefreshToken || undefined,
      expiresIn: expiresIn || undefined,
      refreshExpiresIn: refreshExpiresIn || undefined,
    }
  },
})
