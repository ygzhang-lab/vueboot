import { createHttp } from '@vueboot/http'
import { refreshSchema } from './schemas'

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
  unwrap: {
    isSuccess: (code) => code === 0 || code === '0' || code === 200 || code === '200',
  },
  refresh: async ({ http: refreshClient, refreshToken, signal }) => {
    const { data } = await refreshClient.post(
      '/auth/refresh',
      refreshToken ? { refresh_token: refreshToken } : {},
      { signal, skipAuth: true },
    )
    const parsed = refreshSchema.parse(data, { api: 'auth/refresh' })
    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken || undefined,
      expiresIn: parsed.expiresIn,
      refreshExpiresIn: parsed.refreshExpiresIn,
    }
  },
})