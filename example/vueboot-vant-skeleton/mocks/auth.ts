import Mock from 'mockjs'
import type { MockMethod } from 'vite-plugin-mock'

const demoUser = {
  user_id: 'u_10086',
  nickname: '林一舟',
  role_name: '前端工程师',
  mobile: '138****8866',
  avatar_url: '',
}

function issueTokens() {
  return {
    access_token: `mock-access-${Mock.Random.guid()}`,
    refresh_token: `mock-refresh-${Mock.Random.guid()}`,
    expires_in: 7_200,
    refresh_expires_in: 2_592_000,
  }
}

export default [
  {
    url: '/api/auth/login',
    method: 'post',
    timeout: 300,
    response: ({ body }: { body: Record<string, unknown> }) => {
      const account = String(body.account ?? '')
      const password = String(body.password ?? '')

      if (account !== 'demo' || password !== 'vueboot') {
        return {
          code: 401,
          message: '账号或密码错误（演示账号 demo / vueboot）',
          data: null,
        }
      }

      return {
        code: 0,
        message: 'ok',
        data: {
          ...issueTokens(),
          user: demoUser,
        },
      }
    },
  },
  {
    url: '/api/auth/refresh',
    method: 'post',
    timeout: 200,
    response: ({ body }: { body: Record<string, unknown> }) => {
      if (!body.refresh_token) {
        return { code: 401, message: 'refresh_token 缺失', data: null }
      }
      return { code: 0, message: 'ok', data: issueTokens() }
    },
  },
  {
    url: '/api/auth/logout',
    method: 'post',
    response: () => ({ code: 0, message: 'ok', data: null }),
  },
] satisfies MockMethod[]
