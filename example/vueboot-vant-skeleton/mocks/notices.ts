import type { MockMethod } from 'vite-plugin-mock'

/**
 * 故意混用两套字段命名：
 * - snake_case + 0/1 布尔
 * - camelCase + 布尔
 * 由 src/api/schemas.ts 中的候选键规则统一成 Notice。
 */
const notices = [
  {
    notice_id: 'n-1001',
    subject: 'VueBoot 0.3.0 已发布',
    summary:
      '四个包统一升级到 0.3.0：新增 @vueboot/event/core 无 Vue 入口，构建移除 sourcemap，HTTP 补充跨域认证头开发期告警。',
    is_read: 0,
    create_time: '2026-11-30 09:30',
  },
  {
    id: 'n-1002',
    title: '示例骨架已接入 mock 路由',
    content: '开发环境的 /api 请求由 vite-plugin-mock 拦截，无需启动后端服务。',
    read: true,
    createdAt: '2026-11-28 18:10',
  },
  {
    notice_id: 'n-1003',
    subject: '试试切换暗色主题',
    summary: '主题由 @vueboot/composables 写入 html，Vant 4 的 CSS 变量自动跟随。',
    is_read: 1,
    create_time: '2026-11-27 14:05',
  },
  {
    id: 'n-1004',
    title: '事件总线自动清理',
    content: 'useEvent 注册的监听会跟随组件卸载，App 级事件还能汇总到启动台。',
    read: false,
    createdAt: '2026-11-26 11:48',
  },
]

export default [
  {
    url: '/api/notices',
    method: 'get',
    timeout: 400,
    response: () => ({
      code: 0,
      message: 'ok',
      data: { list: notices },
    }),
  },
] satisfies MockMethod[]