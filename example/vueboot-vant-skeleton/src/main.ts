import { setupEnvironment } from '@vueboot/composables'
import { EventPlugin } from '@vueboot/event'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { dispose, session } from '@/api/http'
import App from '@/App.vue'
import { appEventManager } from '@/events'
import router from '@/router'
import { bindSessionEvents, useAuthStore } from '@/stores/auth'
import '@/styles/main.css'

// 必须在首次 useEnvironment() 之前调用：
// 让 @vueboot/composables 直接维护 Vant 4 的亮色 / 暗色 class。
setupEnvironment({
  storageKey: 'vueboot-vant-color-mode',
  lightClass: 'van-theme-light',
  darkClass: 'van-theme-dark',
})

async function bootstrap() {
  // 线上 demo：静态托管没有后端，构建时注入 VITE_ENABLE_MOCK=1 以浏览器端 mock 拦截 /api
  if (import.meta.env.VITE_ENABLE_MOCK === '1') {
    const { setupProdMockServer } = await import('@/mock-prod')
    await setupProdMockServer()
  }

  const app = createApp(App)
  const pinia = createPinia()
  app.use(pinia)

  // 必须在 restore 之前绑定只读视图与会话事件：
  // 否则启动时的首个 hydrate 事件会丢失，restore 期间的可自愈 invalid 也落不到 degraded。
  const auth = useAuthStore()
  auth.bindSession()
  const unbindSessionEvents = bindSessionEvents()

  // 先完成会话水合，再安装路由，避免守卫把已登录用户误判为匿名。
  await session.restore().catch((error: unknown) => {
    console.warn('[bootstrap] 会话恢复失败，按匿名状态启动', error)
  })

  app.use(EventPlugin, { manager: appEventManager })
  app.use(router)

  // 权威失效（recoverable 不为 true）：业务负责清理本地会话并回登录页。
  // 刷新失败库不会自动登出；这里异步执行，避免在 invalid 派发链中嵌套派发 clear。
  const offInvalid = session.on('invalid', (payload) => {
    if (payload.recoverable === true) return
    queueMicrotask(() => {
      session.logout('invalid')
      const current = router.currentRoute.value
      if (current.name !== 'login') {
        void router.replace({ name: 'login', query: { redirect: current.fullPath } })
      }
    })
  })

  await router.isReady()
  app.mount('#app')

  // 挂载完成后再广播，确保 App 内 useEventOnce 已注册
  appEventManager.emit('app:ready')

  // HMR / 微前端卸载时释放拦截器、定时器与订阅（dispose 是终态）
  const cleanup = () => {
    offInvalid()
    unbindSessionEvents()
    auth.unbindSession()
    dispose()
  }
  if (import.meta.hot) {
    import.meta.hot.dispose(cleanup)
  }
}

void bootstrap()
