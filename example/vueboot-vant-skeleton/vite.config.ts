import { fileURLToPath, URL } from 'node:url'
import { VantResolver } from '@vant/auto-import-resolver'
import vue from '@vitejs/plugin-vue'
import Components from 'unplugin-vue-components/vite'
import { defineConfig } from 'vite'
import { viteMockServe } from 'vite-plugin-mock'

export default defineConfig(({ command }) => ({
  plugins: [
    vue(),
    // Vant 组件按需注册并自动引入对应样式
    Components({
      dts: 'src/components.d.ts',
      resolvers: [VantResolver()],
    }),
    // 仅开发环境启用：请求由 Vite 中间件拦截，生产构建不会携带 mock
    viteMockServe({
      mockPath: 'mocks',
      enable: command === 'serve',
      logger: true,
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5174,
    host: true,
  },
}))
