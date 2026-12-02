<script setup lang="ts">
import { toErrorText } from '@vueboot/http'
import { showToast } from 'vant'
import 'vant/es/toast/style'
import { computed, onMounted, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { fetchNotices } from '@/api/notices'
import type { Notice } from '@/api/schemas'
import { appEventManager } from '@/events'

const router = useRouter()

const notices = shallowRef<Notice[]>([])
const pending = shallowRef(false)
const refreshing = shallowRef(false)
const error = shallowRef<string | null>(null)

const unreadCount = computed(() => notices.value.filter((item) => !item.read).length)
const mapperSummary = computed(
  () => `Mapper 已将 ${notices.value.length} 条形状不一的原始数据适配为统一实体`,
)

async function loadNotices() {
  pending.value = true
  error.value = null
  try {
    notices.value = await fetchNotices()
    appEventManager.emit('notice:refresh', notices.value.length)
  } catch (cause) {
    error.value = toErrorText(cause)
  } finally {
    pending.value = false
    refreshing.value = false
  }
}

async function onRefresh() {
  refreshing.value = true
  await loadNotices()
  if (!error.value) showToast(`已同步 ${notices.value.length} 条通知`)
}

onMounted(loadNotices)
</script>

<template>
  <div class="vb-page notices-page">
    <van-nav-bar title="通知" left-arrow @click-left="router.push('/')" />

    <header class="page-heading">
      <h1>通知</h1>
      <p>{{ unreadCount }} 条未读 · {{ mapperSummary }}</p>
    </header>

    <van-pull-refresh v-model="refreshing" @refresh="onRefresh">
      <div v-if="error" class="state-block">
        <p>{{ error }}</p>
        <van-button size="small" type="primary" @click="loadNotices">重新加载</van-button>
      </div>

      <van-skeleton v-else-if="pending && !notices.length" title :row="4" class="notice-skeleton" />

      <p v-else-if="!notices.length" class="state-block">暂时没有通知，下拉试试。</p>

      <van-cell-group v-else inset class="notice-list">
        <van-cell v-for="notice in notices" :key="notice.id" clickable>
          <template #title>
            <span class="notice-title">{{ notice.title }}</span>
            <van-tag
              class="notice-tag"
              :type="notice.read ? 'default' : 'primary'"
              plain
            >
              {{ notice.read ? '已读' : '未读' }}
            </van-tag>
          </template>
          <template #label>
            <span class="notice-content">{{ notice.content }}</span>
            <time class="notice-time">{{ notice.createdAt }}</time>
          </template>
        </van-cell>
      </van-cell-group>
    </van-pull-refresh>
  </div>
</template>

<style scoped>
.page-heading {
  padding: 16px 4px 14px;
}

.page-heading h1 {
  margin: 0 0 6px;
  font-size: 24px;
  font-weight: 650;
  letter-spacing: -0.03em;
}

.page-heading p {
  max-width: 38ch;
  margin: 0;
  color: var(--vb-muted);
  font-size: 12.5px;
  line-height: 1.6;
}

.notices-page :deep(.van-pull-refresh) {
  min-height: 320px;
}

.notice-list {
  overflow: hidden;
  border: 1px solid var(--vb-line);
}

.notice-title {
  font-size: 14px;
  font-weight: 550;
}

.notice-tag {
  margin-left: 8px;
  vertical-align: 2px;
}

.notice-content {
  display: block;
  font-size: 12.5px;
  line-height: 1.55;
}

.notice-time {
  display: block;
  margin-top: 4px;
  color: var(--vb-muted);
  font-size: 11px;
}

.notice-skeleton {
  padding: 18px 4px;
}

.state-block {
  display: grid;
  place-content: center;
  gap: 12px;
  min-height: 220px;
  color: var(--vb-muted);
  font-size: 13px;
  text-align: center;
}
</style>
