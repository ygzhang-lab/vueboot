import Mock from 'mockjs'
import type { MockMethod } from 'vite-plugin-mock'

/**
 * 实验室路由：给 Mapper / http 的错误与异常演示提供可控的响应。
 * vite-plugin-mock 的 statusCode 是方法级静态值，所以业务失败统一用
 * HTTP 200 + 非 0 的 code 表达。
 */
type MockHeaders = Record<string, any>

function headerValue(headers: MockHeaders, name: string): string {
  const raw = headers[name]
  if (Array.isArray(raw)) return String(raw[0] ?? '')
  return raw === undefined || raw === null ? '' : String(raw)
}

export default [
  {
    url: '/api/meta/health',
    method: 'get',
    timeout: 150,
    response: ({ headers }: { headers: MockHeaders }) => ({
      code: 0,
      message: 'ok',
      data: {
        timestamp: new Date().toISOString(),
        trace_id: headerValue(headers, 'x-trace-id') || 'no-trace',
        // 故意返回字符串，用于演示 Mapper.integer(..., { coerce: true })
        uptime_ms: '1234',
      },
    }),
  },
  {
    url: '/api/secure/secret',
    method: 'get',
    timeout: 120,
    response: ({ headers }: { headers: MockHeaders }) => {
      const authorization = headerValue(headers, 'authorization')

      if (!/^Bearer mock-access-/.test(authorization)) {
        return {
          code: 401,
          message: '未认证或 token 已失效（示例：mock-access- 前缀才有效）',
          data: null,
        }
      }

      return {
        code: 0,
        message: 'ok',
        data: { secret: 'lab-secret-' + Mock.Random.guid() },
      }
    },
  },
  {
    url: '/api/notice-broken',
    method: 'get',
    timeout: 120,
    response: () => ({
      code: 0,
      message: 'ok',
      data: { list: [{ title: '缺少 id 的通知（用于演示 MapperError.issues）' }] },
    }),
  },
  {
    url: '/api/lab/error',
    method: 'get',
    timeout: 120,
    response: () => ({
      code: 500,
      message: '模拟业务码失败：下游服务不可用',
      data: null,
    }),
  },
] satisfies MockMethod[]
