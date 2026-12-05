<script setup lang="ts">
import { useEnvironment, useUserAgent } from '@vueboot/composables'
import { maskSensitive } from '@vueboot/helper'
import type { TokenStatus } from '@vueboot/http'
import { showConfirmDialog, showToast } from 'vant'
import 'vant/es/dialog/style'
import 'vant/es/toast/style'
import { computed, onMounted, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const auth = useAuthStore()
const env = useEnvironment()
const ua = useUserAgent()

const refreshing = shallowRef(false)

const statusLabels: Record<TokenStatus, string> = {
  anonymous: '匿名',
  valid: '有效',
  expiring: '临近过期',
  expired: '已过期',
  unknown: '未知',
}

const user = computed(() => auth.user)
const initial = computed(() => (user.value?.name ?? '访客').slice(0, 1))
// @vueboot/helper：手机号保留前 3 后 4，其余打码
const maskedPhone = computed(() =>
  user.value?.phone ? maskSensitive(user.value.phone) : '未绑定手机',
)
const tokenExpiry = computed(() => {
  if (!auth.tokenExpiresAt) return '—'
  return new Date(auth.tokenExpiresAt * 1000).toLocaleString('zh-CN', { hour12: false })
})
const deviceShape = computed(() => {
  if (ua.isMobile) return '移动端'
  if (ua.isTablet) return '平板'
  if (ua.isDesktop) return '桌面'
  return '未知设备'
})

async function refreshProfile() {
  refreshing.value = true
  try {
    await auth.loadProfile(true)
    showToast('资料已刷新')
  } finally {
    refreshing.value = false
  }
}

async function onLogout() {
  try {
    await showConfirmDialog({
      title: '退出登录',
      message: '本地 token 会被清理，确定退出吗？',
    })
  } catch {
    return
  }

  await auth.logout()
  showToast('已退出登录')
  await router.replace('/')
}

onMounted(() => auth.loadProfile())
</script>

<template>
  <div class="vb-page profile-page">
    <van-nav-bar title="我的" left-arrow @click-left="router.push('/')" />

    <header class="profile-head">
      <div class="profile-avatar" aria-hidden="true">{{ initial }}</div>
      <div class="profile-identity">
        <h1>{{ user?.name ?? '访客' }}</h1>
        <p>
          {{ user ? `${user.role} · ${maskedPhone}` : '登录后查看会话与设备信息' }}
        </p>
      </div>
    </header>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>会话</h2>
        <span>{{ statusLabels[auth.tokenStatus] }}</span>
      </header>
      <dl class="detail-list">
        <div>
          <dt>用户 ID</dt>
          <dd>{{ user?.id ?? '—' }}</dd>
        </div>
        <div>
          <dt>token 状态</dt>
          <dd>{{ auth.tokenStatus }}</dd>
        </div>
        <div>
          <dt>过期时间</dt>
          <dd>{{ tokenExpiry }}</dd>
        </div>
      </dl>
    </section>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>设备</h2>
        <span>{{ env.width }} × {{ env.height }}</span>
      </header>
      <dl class="detail-list">
        <div>
          <dt>形态</dt>
          <dd>{{ deviceShape }}</dd>
        </div>
        <div>
          <dt>系统</dt>
          <dd>{{ ua.osName ?? '未知' }} {{ ua.osVersion ?? '' }}</dd>
        </div>
        <div>
          <dt>浏览器</dt>
          <dd>{{ ua.browserName ?? '未知' }}</dd>
        </div>
        <div>
          <dt>方向</dt>
          <dd>{{ env.isPortrait ? '竖屏' : '横屏' }}</dd>
        </div>
      </dl>
    </section>

    <div class="profile-actions">
      <van-button block plain type="primary" :loading="refreshing" @click="refreshProfile">
        刷新资料
      </van-button>
      <van-button block plain type="danger" @click="onLogout">退出登录</van-button>
    </div>
  </div>
</template>

<style scoped>
.profile-head {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 4px 22px;
}

.profile-avatar {
  display: grid;
  flex: none;
  place-items: center;
  width: 56px;
  height: 56px;
  color: #fff;
  font-size: 20px;
  font-weight: 600;
  background: var(--vb-primary-strong);
  border-radius: 50%;
}

.profile-identity {
  min-width: 0;
}

.profile-identity h1 {
  margin: 0 0 4px;
  font-size: 21px;
  font-weight: 650;
  letter-spacing: -0.02em;
}

.profile-identity p {
  margin: 0;
  color: var(--vb-muted);
  font-size: 12.5px;
}

.detail-list {
  margin: 0;
}

.detail-list > div {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 0;
  border-top: 1px solid var(--vb-line);
}

.detail-list > div:first-child {
  padding-top: 0;
  border-top: 0;
}

.detail-list > div:last-child {
  padding-bottom: 0;
}

.detail-list dt {
  color: var(--vb-muted);
  font-size: 13px;
}

.detail-list dd {
  margin: 0;
  font-family: var(--vb-mono);
  font-size: 12.5px;
  text-align: right;
  word-break: break-all;
}

.profile-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 18px;
}
</style>
