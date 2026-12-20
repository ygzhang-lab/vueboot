<script setup lang="ts">
import { useEvent, useEventOnce } from '@vueboot/event'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { appEventManager } from '@/events'
import { useActivityStore } from '@/stores/activity'

const route = useRoute()
const activity = useActivityStore()

const hideTabbar = computed(() => route.meta.hideTabbar === true)

// 显式传入类型化 manager，事件名与参数由 AppEvents 推导；
// useEvent / useEventOnce 注册的监听随组件卸载自动清理。
useEvent(
  'auth:login',
  (user) => {
    activity.push('auth:login', `${user.name} 已登录`)
  },
  appEventManager,
)
useEvent(
  'auth:logout',
  () => {
    activity.push('auth:logout', '本地会话已清理')
  },
  appEventManager,
)
useEvent(
  'notice:refresh',
  (count) => {
    activity.push('notice:refresh', `已同步 ${count} 条通知`)
  },
  appEventManager,
)
useEventOnce(
  'app:ready',
  () => {
    activity.push('app:ready', '应用挂载完成')
  },
  appEventManager,
)
</script>

<template>
  <router-view />
  <van-tabbar v-if="!hideTabbar" route safe-area-inset-bottom>
    <van-tabbar-item replace to="/" icon="home-o">启动台</van-tabbar-item>
    <van-tabbar-item replace to="/notices" icon="orders-o">通知</van-tabbar-item>
    <van-tabbar-item replace to="/lab" icon="apps-o">实验台</van-tabbar-item>
    <van-tabbar-item replace to="/docs" icon="notes-o">文档</van-tabbar-item>
    <van-tabbar-item replace to="/profile" icon="user-o">我的</van-tabbar-item>
  </van-tabbar>
</template>
