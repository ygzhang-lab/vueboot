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
    subject: 'VueBoot 0.4.0 已发布',
    summary:
      '五个包统一升级到 0.4.0：新增零依赖的 @vueboot/helper；composables 改为懒初始化并补充子路径入口；HTTP 补全三种认证组合与装配期开发警告。',
    is_read: 0,
    create_time: '2026-12-01 09:30',
    notice_level: 'info',
    attachments: ['guide.pdf'],
    // 字符串数字：演示 Mapper.int(..., { coerce: true })
    view_count: '128',
  },
  {
    id: 'n-1002',
    title: '示例骨架已接入 mock 路由',
    content: '开发环境的 /api 请求由 vite-plugin-mock 拦截，无需启动后端服务。',
    read: true,
    createdAt: '2026-11-28 18:10',
    level: 'warning',
    // 候选键：attachments 的备选是 files
    files: ['release-notes.pdf'],
    view_count: 42,
  },
  {
    notice_id: 'n-1003',
    subject: '试试切换暗色主题',
    summary: '主题由 @vueboot/composables 写入 html，Vant 4 的 CSS 变量自动跟随。',
    is_read: 1,
    create_time: '2026-11-27 14:05',
    notice_level: 'critical',
    attachments: [],
    view_count: 7,
  },
  {
    id: 'n-1004',
    title: '事件总线自动清理',
    content: 'useEvent 注册的监听会跟随组件卸载，App 级事件还能汇总到启动台。',
    read: false,
    createdAt: '2026-11-26 11:48',
    level: 'info',
    attachments: [],
    // 候选键：views 是 view_count 的备选
    views: 256,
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
