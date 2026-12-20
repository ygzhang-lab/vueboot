<script setup lang="ts">
import { useEnvironment, useUserAgent, type ThemeMode } from '@vueboot/composables'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useActivityStore } from '@/stores/activity'
import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const auth = useAuthStore()
const activity = useActivityStore()
const env = useEnvironment()
const ua = useUserAgent()

const themeOptions: Array<{ label: string; value: ThemeMode }> = [
  { label: '跟随系统', value: 'auto' },
  { label: '浅色', value: 'light' },
  { label: '深色', value: 'dark' },
]

const colorMode = computed<ThemeMode>({
  get: () => env.colorMode,
  set: (mode) => env.setThemeMode(mode),
})

const tokenLabels: Record<string, string> = {
  anonymous: '匿名',
  valid: '有效',
  expiring: '临近过期',
  expired: '已过期',
  unknown: '未知',
}

const sessionLabel = computed(() =>
  auth.authenticated ? `${auth.displayName} · 会话已就绪` : '尚未登录 · 登录后解锁通知与资料页',
)

const deviceShape = computed(() => {
  if (ua.isMobile) return '移动端'
  if (ua.isTablet) return '平板'
  if (ua.isDesktop) return '桌面'
  return '未知设备'
})

const deviceLabel = computed(() => {
  const parts: string[] = []
  if (ua.osName) parts.push(ua.osName)
  if (ua.browserName) parts.push(ua.browserName)
  if (ua.isWeChat) parts.push('微信')
  return parts.length ? parts.join(' / ') : '未知设备'
})

const checks = computed(() => [
  {
    pkg: '@vueboot/http',
    value: `${tokenLabels[auth.tokenStatus] ?? auth.tokenStatus} session`,
  },
  { pkg: '@vueboot/event', value: `${activity.entries.length} 条事件` },
  {
    pkg: '@vueboot/composables',
    value: `${env.colorTheme} · ${env.isPortrait ? '竖屏' : '横屏'}`,
  },
  { pkg: '@vueboot/mapper', value: '通知页实时映射' },
  { pkg: '@vueboot/helper', value: '脱敏 / 颜色 / 断言' },
])

function openAccount() {
  router.push(auth.authenticated ? '/profile' : '/login')
}
</script>

<template>
  <main class="vb-page home-page">
    <header class="home-hero">
      <div class="home-mark" aria-hidden="true">VB</div>
      <div class="home-heading">
        <p class="home-kicker">VueBoot × Vant 4</p>
        <h1 class="home-title">移动端启动台</h1>
        <p class="home-subtitle">{{ sessionLabel }}</p>
      </div>
      <van-button size="small" plain type="primary" @click="openAccount">
        {{ auth.authenticated ? '我的' : '登录' }}
      </van-button>
    </header>

    <section class="home-metrics" aria-label="运行环境">
      <div class="metric">
        <span class="metric-label">主题</span>
        <strong class="metric-value">{{ env.colorTheme === 'dark' ? '深色' : '浅色' }}</strong>
      </div>
      <div class="metric">
        <span class="metric-label">视口</span>
        <strong class="metric-value">{{ env.width }} × {{ env.height }}</strong>
      </div>
      <div class="metric">
        <span class="metric-label">形态</span>
        <strong class="metric-value">{{ deviceShape }}</strong>
      </div>
    </section>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>能力自检</h2>
        <span>npm 1.0.x</span>
      </header>
      <ul class="check-list">
        <li v-for="item in checks" :key="item.pkg" class="check-row">
          <span class="check-dot" aria-hidden="true" />
          <code class="check-name">{{ item.pkg }}</code>
          <span class="check-value">{{ item.value }}</span>
        </li>
      </ul>
    </section>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>主题</h2>
        <span>{{ env.colorMode }}</span>
      </header>
      <van-radio-group v-model="colorMode" direction="horizontal" class="theme-group">
        <van-radio v-for="option in themeOptions" :key="option.value" :name="option.value">
          {{ option.label }}
        </van-radio>
      </van-radio-group>
    </section>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>事件流</h2>
        <button class="panel-action" type="button" @click="activity.clear()">清空</button>
      </header>
      <ol v-if="activity.entries.length" class="event-list">
        <li v-for="entry in activity.entries" :key="entry.id" class="event-row">
          <time class="event-time">{{ entry.time }}</time>
          <code class="event-source">{{ entry.source }}</code>
          <span class="event-message">{{ entry.message }}</span>
        </li>
      </ol>
      <p v-else class="panel-empty">登录或刷新通知后，事件会出现在这里。</p>
    </section>

    <nav class="home-actions" aria-label="快捷入口">
      <van-button block type="primary" @click="router.push('/notices')">
        查看通知映射
      </van-button>
      <van-button block plain type="primary" @click="router.push('/docs')">
        查看包介绍
      </van-button>
      <van-button block plain type="primary" @click="router.push('/profile')">
        个人中心
      </van-button>
    </nav>

    <p class="home-footnote">{{ deviceLabel }}</p>
  </main>
</template>

<style scoped>
.home-hero {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 12px 4px 18px;
}

.home-mark {
  display: grid;
  flex: none;
  place-items: center;
  width: 48px;
  height: 48px;
  color: #fff;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.04em;
  background: var(--vb-primary-strong);
  border-radius: 14px;
  box-shadow: 0 14px 30px -20px var(--vb-primary);
}

.home-heading {
  flex: 1;
  min-width: 0;
}

.home-kicker {
  margin: 0 0 2px;
  color: var(--vb-muted);
  font-size: 12px;
}

.home-title {
  margin: 0;
  font-size: 26px;
  font-weight: 650;
  letter-spacing: -0.03em;
  line-height: 1.2;
}

.home-subtitle {
  margin: 5px 0 0;
  color: var(--vb-muted);
  font-size: 12.5px;
  line-height: 1.5;
}

.home-metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  padding: 12px 0;
  margin-bottom: 18px;
  border-top: 1px solid var(--vb-line);
  border-bottom: 1px solid var(--vb-line);
}

.metric {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.metric-label {
  color: var(--vb-muted);
  font-size: 11.5px;
}

.metric-value {
  overflow: hidden;
  font-family: var(--vb-mono);
  font-size: 12.5px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.check-list {
  padding: 0;
  margin: 0;
  list-style: none;
}

.check-row {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border-top: 1px solid var(--vb-line);
}

.check-row:first-child {
  padding-top: 0;
  border-top: 0;
}

.check-row:last-child {
  padding-bottom: 0;
}

.check-dot {
  width: 7px;
  height: 7px;
  background: var(--vb-primary);
  border-radius: 50%;
  box-shadow: 0 0 0 3px var(--vb-primary-soft);
}

.check-name {
  overflow: hidden;
  font-size: 12.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.check-value {
  color: var(--vb-muted);
  font-size: 11.5px;
  white-space: nowrap;
}

.theme-group {
  gap: 18px;
}

.event-list {
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding: 0;
  margin: 0;
  list-style: none;
}

.event-row {
  display: grid;
  grid-template-columns: 58px minmax(0, 1fr);
  gap: 2px 10px;
}

.event-time {
  grid-row: 1 / span 2;
  padding-top: 1px;
  color: var(--vb-muted);
  font-size: 11px;
}

.event-source {
  color: var(--vb-primary);
  font-size: 11px;
}

.event-message {
  font-size: 13px;
  line-height: 1.45;
}

.home-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 4px;
}

.home-footnote {
  margin: 18px 0 0;
  color: var(--vb-muted);
  font-family: var(--vb-mono);
  font-size: 11px;
  text-align: center;
}
</style>
