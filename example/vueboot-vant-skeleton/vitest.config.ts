import { defineConfig } from 'vitest/config'

/**
 * 示例的适配层单测：只测与 Vue / axios 解耦的纯函数，
 * 使用 node 环境，不加载 Vite 插件与 mock。
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
  },
})