import { createRouter, createWebHashHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const router = createRouter({
  // GitHub Pages 等纯静态托管没有服务端回退，使用 hash 路由保证任意页面可直接刷新
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('@/views/HomeView.vue'),
      meta: { title: '启动台' },
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/LoginView.vue'),
      meta: { title: '登录', hideTabbar: true },
    },
    {
      path: '/notices',
      name: 'notices',
      component: () => import('@/views/NoticesView.vue'),
      meta: { title: '通知', requiresAuth: true },
    },
    {
      path: '/profile',
      name: 'profile',
      component: () => import('@/views/ProfileView.vue'),
      meta: { title: '我的', requiresAuth: true },
    },
    {
      path: '/lab',
      name: 'lab',
      component: () => import('@/views/LabView.vue'),
      meta: { title: '实验台' },
    },
    {
      path: '/docs',
      component: () => import('@/views/DocsLayout.vue'),
      children: [
        {
          path: '',
          name: 'docs',
          component: () => import('@/views/DocsView.vue'),
          meta: { title: '包介绍' },
        },
        {
          path: ':id',
          name: 'package-doc',
          component: () => import('@/views/PackageDocView.vue'),
          meta: { title: '包介绍' },
        },
      ],
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

router.beforeEach((to) => {
  // 0.7.0：degraded（可自愈失败）期间仍视为已登录，避免路由守卫把用户踢回登录页
  const auth = useAuthStore()
  if (to.meta.requiresAuth && !auth.authenticated) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }
  if (to.name === 'login' && auth.authenticated) {
    return { name: 'home' }
  }
})

router.afterEach((to) => {
  const title = to.meta.title
  document.title = title ? `${title} · VueBoot Vant` : 'VueBoot Vant'
})

export default router
