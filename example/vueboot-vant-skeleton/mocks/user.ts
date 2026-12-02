import type { MockMethod } from 'vite-plugin-mock'

export default [
  {
    url: '/api/user/profile',
    method: 'get',
    timeout: 200,
    response: () => ({
      code: 0,
      message: 'ok',
      // 字段名与登录响应保持一致，故意使用 snake_case 交给 Mapper 适配
      data: {
        user_id: 'u_10086',
        nickname: '林一舟',
        role_name: '前端工程师',
        mobile: '138****8866',
        avatar_url: '',
      },
    }),
  },
] satisfies MockMethod[]
