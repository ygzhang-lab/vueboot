/// <reference types="vite/client" />

export {}

declare module 'vue-router' {
  interface RouteMeta {
    /** 浏览器标题 */
    title?: string
    /** 是否需要登录后访问 */
    requiresAuth?: boolean
    /** 是否隐藏底部导航 */
    hideTabbar?: boolean
  }
}
