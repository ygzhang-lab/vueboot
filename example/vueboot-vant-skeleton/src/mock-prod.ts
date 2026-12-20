import { createProdMockServer } from 'vite-plugin-mock/client'
import type { MockMethod } from 'vite-plugin-mock'

/**
 * 生产构建下的 mock 入口：仅在线上 demo 构建（VITE_ENABLE_MOCK=1）时由 main.ts 动态加载。
 * 通过 mockjs 拦截浏览器 XHR，将 mocks/ 下的路由表注入到静态站点中。
 */
export async function setupProdMockServer(): Promise<void> {
  const modules = import.meta.glob('../mocks/*.ts', { eager: true, import: 'default' })
  const mockList = Object.values(modules).flat() as MockMethod[]
  await createProdMockServer(mockList)
}