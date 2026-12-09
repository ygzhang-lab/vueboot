import { setupEnvironment } from '@vueboot/composables'
import { EventPlugin } from '@vueboot/event'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { session } from '@/api/http'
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
  const app = createApp(App)
  const pinia = createPinia()
  app.use(pinia)

  // 必须在 restore 之前绑定事件并创建 store：
  // 否则启动时的首个 hydrate 事件会丢失，restore 期间的可自愈 invalid 也落不到 degraded。
  bindSessionEvents()
  useAuthStore()

  // 先完成会话水合，再安装路由，避免守卫把已登录用户误判为匿名。
  await session.restore().catch((error: unknown) => {
    console.warn('[bootstrap] 会话恢复失败，按匿名状态启动', error)
  })

  app.use(EventPlugin, { manager: appEventManager })
  app.use(router)

  await router.isReady()
  app.mount('#app')

  // 挂载完成后再广播，确保 App 内 useEventOnce 已注册
  appEventManager.emit('app:ready')
}

void bootstrap()
