import { MapperError, MapperQuery, type Infer } from '@vueboot/mapper'
import { http, refreshHttp } from './http'
import { brokenNoticeSchema, healthSchema, secureSchema } from './schemas'

/**
 * Lab 专用请求：演示 mapper 的声明式解析、oneOf / raw / coerce、错误聚合，
 * 以及 http 的 envelope 元数据、skipUnwrap 与无认证实例。
 */

/** 解包后保留的信封元数据（code 可能是数字或字符串） */
export interface HealthEnvelope {
  code: number | string
  message?: string
}

/** 普通请求：data 已解包，envelope 里保留业务码与 message */
export async function fetchHealth(): Promise<{
  data: Infer<typeof healthSchema>
  envelope: HealthEnvelope | null
}> {
  const response = await http.get<unknown>('/meta/health')
  const data = healthSchema.parse(response.data, { api: 'meta/health' })
  return {
    data,
    envelope: response.envelope
      ? { code: response.envelope.code, message: response.envelope.message }
      : null,
  }
}

/** skipUnwrap：拿原始响应体，此时没有 envelope（解包层未执行） */
export async function fetchHealthRaw(): Promise<{ body: unknown; hasEnvelope: boolean }> {
  const response = await http.get<unknown>('/meta/health', { skipUnwrap: true })
  return {
    body: response.data,
    hasEnvelope: response.envelope !== undefined,
  }
}

/** 必填密钥：mock 在无 token 时返回 401，用 required 字段抛 MapperError */
export async function fetchSecret(): Promise<{ secret: string }> {
  const { data } = await http.get<unknown>('/secure/secret')
  return secureSchema.parse(data, { api: 'secure/secret' })
}

/** 故意缺 id 的列表项：解析失败时 MapperError 原样抛出（issues 已聚合） */
export async function fetchBrokenNotice(): Promise<{ id: string; title: string }> {
  const { data } = await http.get<unknown>('/notice-broken')
  const raw = MapperQuery(data).keys('list', 'items', 'records').array<unknown>()[0]
  return brokenNoticeSchema.parse(raw, { api: 'notice/broken' })
}

/** 业务码 500：由解包层抛成业务错误，函数本身永远到不了 return */
export async function fetchBusinessError(): Promise<never> {
  await http.get('/lab/error')
  throw new Error('unreachable')
}

/** 无认证实例：refreshHttp 不注入 JWT，公开接口也能拿到同样的解析结果 */
export async function fetchPublicHealth(): Promise<{
  data: Infer<typeof healthSchema>
  via: 'refreshHttp'
}> {
  const { data } = await refreshHttp.get<unknown>('/meta/health')
  return {
    data: healthSchema.parse(data, { api: 'meta/health' }),
    via: 'refreshHttp',
  }
}

/** 安全收窄：视图里据此读取 error.api 与 error.issues */
export function isMapperError(error: unknown): error is MapperError {
  return error instanceof MapperError
}
