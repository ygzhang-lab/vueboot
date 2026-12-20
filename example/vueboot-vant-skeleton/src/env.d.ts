/// <reference types="vite/client" />

export {}

declare global {
  interface ImportMetaEnv {
    /** 置为 `1` 时在生产构建中启用浏览器端 mock，用于线上 demo */
    readonly VITE_ENABLE_MOCK?: string
    /** 部署子路径（如 `/vueboot/`），未设置时为根路径 */
    readonly VITE_BASE_PATH?: string
  }
}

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
