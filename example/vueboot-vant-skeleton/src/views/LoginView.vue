<script setup lang="ts">
import { showToast } from 'vant'
import 'vant/es/toast/style'
import { computed, shallowRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const account = shallowRef('demo')
const password = shallowRef('vueboot')
const accountError = shallowRef('')
const passwordError = shallowRef('')

const submitting = computed(() => auth.pending)

/** 只接受站内路径：排除协议相对 // 与 /\ 变体，防开放重定向 */
function resolveRedirect(): string {
  const raw = route.query.redirect
  const target = typeof raw === 'string' ? raw : '/'
  return target.startsWith('/') && !target.startsWith('//') && !target.startsWith('/\\')
    ? target
    : '/'
}

async function onSubmit() {
  accountError.value = account.value.trim() ? '' : '请输入账号'
  passwordError.value = password.value ? '' : '请输入密码'
  if (accountError.value || passwordError.value) return

  try {
    await auth.login(account.value.trim(), password.value)
    showToast({ type: 'success', message: '登录成功' })
    await router.replace(resolveRedirect())
  } catch {
    showToast({ type: 'fail', message: auth.error ?? '登录失败' })
  }
}

function goHome() {
  void router.replace('/')
}
</script>

<template>
  <div class="login-page">
    <van-nav-bar title="登录" left-arrow @click-left="goHome" />

    <div class="login-body">
      <header class="login-heading">
        <h1>回到启动台</h1>
        <p>登录态由 @vueboot/http 接管：注入 token、刷新会话、跨 tab 同步都由它完成。</p>
      </header>

      <van-form class="login-form" @submit="onSubmit">
        <van-cell-group inset>
          <van-field
            v-model="account"
            name="account"
            label="账号"
            placeholder="demo"
            autocomplete="username"
            :error-message="accountError"
          />
          <van-field
            v-model="password"
            type="password"
            name="password"
            label="密码"
            placeholder="vueboot"
            autocomplete="current-password"
            :error-message="passwordError"
          />
        </van-cell-group>

        <div class="login-submit">
          <van-button
            block
            type="primary"
            native-type="submit"
            :loading="submitting"
            loading-text="登录中…"
          >
            登录
          </van-button>
        </div>
      </van-form>

      <p class="login-hint">
        演示账号 <code>demo</code>，密码 <code>vueboot</code>。接口由
        <code>mocks/</code> 下的 vite-plugin-mock 路由模拟：<code>pnpm dev</code> 由 Vite 中间件拦截，
        线上 demo 构建通过 <code>VITE_ENABLE_MOCK=1</code> 在浏览器端启用。
      </p>
    </div>
  </div>
</template>

<style scoped>
.login-body {
  padding: 24px 16px 40px;
}

.login-heading h1 {
  margin: 8px 0 8px;
  font-size: 28px;
  font-weight: 650;
  letter-spacing: -0.03em;
  line-height: 1.2;
}

.login-heading p {
  max-width: 34ch;
  margin: 0;
  color: var(--vb-muted);
  font-size: 13px;
  line-height: 1.65;
}

.login-form {
  margin-top: 22px;
}

.login-submit {
  padding: 20px 16px 0;
}

.login-hint {
  margin: 18px 4px 0;
  color: var(--vb-muted);
  font-size: 12px;
  line-height: 1.7;
}

.login-hint code {
  color: var(--vb-ink);
}
</style>
