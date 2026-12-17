import type { AuthTokens, NormalizedError } from '@vueboot/http'
import { MapperQuery } from '@vueboot/mapper'

/**
 * HTTP 适配层的纯函数：与 axios / createHttp 解耦，便于单元测试。
 * 只依赖 @vueboot/mapper 与 @vueboot/http 的类型，不访问浏览器全局。
 */

/** 最近一次失败的归一化摘要，供 LabView 展示；不带 Authorization */
export interface HttpErrorSummary {
  kind: string
  status?: number
  code?: number | string
  message: string
}

/** 把任意错误收窄为可展示的摘要（createHttp 链路下通常是 NormalizedError） */
export function summarizeError(error: unknown): HttpErrorSummary {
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
 * 0.7.0 的 `recoverable` 判定：只有传输层瞬态失败可自愈。
 * 4xx / 业务码是服务端权威拒绝，保持 `false`，用户会被正常登出。
 */
export function isTransientRefreshFailure(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  try {
    const candidate = error as {
      kind?: unknown
      status?: unknown
      response?: { status?: unknown }
    }
    if (candidate.kind === 'network' || candidate.kind === 'timeout') {
      return true
    }
    if (candidate.kind === 'http') {
      return typeof candidate.status === 'number' && candidate.status >= 500
    }
    // 直接抛出的原生 AxiosError 没有归一化 kind，退回 HTTP 状态码
    const status = candidate.response?.status
    return typeof status === 'number' && status >= 500
  } catch {
    return false
  }
}

/**
 * 刷新响应 → AuthTokens。
 *
 * - 兼容 snake_case / camelCase 候选键
 * - `required()` 保证缺少 accessToken 时抛 MapperError
 * - `{ map }` 把负数有效期归一为 0，再由 `|| undefined` 交给会话兜底
 */
export function mapRefreshPayload(data: unknown): AuthTokens {
  const accessToken = MapperQuery(data)
    .keys('access_token', 'accessToken', 'token')
    .required()
    .string('', { emptyAsInvalid: true })
  const refreshToken = MapperQuery(data)
    .keys('refresh_token', 'refreshToken')
    .string('')
  const expiresIn = MapperQuery(data)
    .keys('expires_in', 'expiresIn')
    .integer(0, { coerce: true, map: (seconds) => Math.max(0, seconds) })
  const refreshExpiresIn = MapperQuery(data)
    .keys('refresh_expires_in', 'refreshExpiresIn')
    .integer(0, { coerce: true, map: (seconds) => Math.max(0, seconds) })

  return {
    accessToken,
    refreshToken: refreshToken || undefined,
    expiresIn: expiresIn || undefined,
    refreshExpiresIn: refreshExpiresIn || undefined,
  }
}