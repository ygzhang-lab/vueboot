<script setup lang="ts">
import { useEnvironment, useUserAgent } from '@vueboot/composables'
import { isVersionAtLeast, isVersionKnown } from '@vueboot/composables/user-agent'
import { eventBus, useEventManager } from '@vueboot/event'
import {
  adjustLightness,
  assertRecord,
  colorToHex,
  colorToRgb,
  getContrastRatio,
  getDeltaE,
  invertColor,
  isHex,
  isValidColor,
  parseInteger,
  rgbToOklch,
} from '@vueboot/helper'
import { toErrorText, type SessionEventPayload } from '@vueboot/http'
import { showToast } from 'vant'
import 'vant/es/toast/style'
import { computed, onUnmounted, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { httpStats, session, setLabTransientFailure } from '@/api/http'
import {
  fetchBrokenNotice,
  fetchBusinessError,
  fetchHealth,
  fetchHealthRaw,
  fetchPublicHealth,
  fetchSecret,
  isMapperError,
  parseRequiredToken,
  probeCrossOriginAuth,
  type CrossOriginProbe,
} from '@/api/lab'
import { clearHttpLogs, httpLogs } from '@/api/logger'
import { sessionEvents, useAuthStore } from '@/stores/auth'

const router = useRouter()
const auth = useAuthStore()
const env = useEnvironment()
const ua = useUserAgent()
const manager = useEventManager()

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString('zh-CN', { hour12: false })
}

// ---------- 1) HTTP 流水与统计 ----------
const recentLogs = computed(() => httpLogs.value.slice(0, 8))

// ---------- 2) 信封与 skipUnwrap ----------
interface HealthView {
  code: string
  message: string
  timestamp: string
  traceId: string
  uptimeMs: number
}

const healthLoading = shallowRef(false)
const healthData = shallowRef<HealthView | null>(null)
const healthError = shallowRef('')

const rawLoading = shallowRef(false)
const rawBody = shallowRef('')
const rawHasEnvelope = shallowRef(false)
const rawError = shallowRef('')

const publicLoading = shallowRef(false)
const publicData = shallowRef<{ via: string; timestamp: string } | null>(null)
const publicError = shallowRef('')

async function loadHealth() {
  healthLoading.value = true
  healthError.value = ''
  try {
    const result = await fetchHealth()
    healthData.value = {
      code: String(result.envelope?.code ?? '—'),
      message: result.envelope?.message ?? '—',
      timestamp: result.data.timestamp,
      traceId: result.data.traceId || '—',
      uptimeMs: result.data.uptimeMs,
    }
  } catch (cause) {
    healthError.value = toErrorText(cause)
  } finally {
    healthLoading.value = false
  }
}

async function loadHealthRaw() {
  rawLoading.value = true
  rawError.value = ''
  try {
    const result = await fetchHealthRaw()
    rawBody.value = JSON.stringify(result.body, null, 2)
    rawHasEnvelope.value = result.hasEnvelope
  } catch (cause) {
    rawError.value = toErrorText(cause)
  } finally {
    rawLoading.value = false
  }
}

async function loadPublicHealth() {
  publicLoading.value = true
  publicError.value = ''
  try {
    const result = await fetchPublicHealth()
    publicData.value = { via: result.via, timestamp: result.data.timestamp }
  } catch (cause) {
    publicError.value = toErrorText(cause)
  } finally {
    publicLoading.value = false
  }
}

// ---------- 3) 认证请求与被动刷新 ----------
const secretLoading = shallowRef(false)
const secretPreview = shallowRef('')
const secretError = shallowRef('')

async function loadSecret() {
  secretLoading.value = true
  secretError.value = ''
  try {
    const { secret } = await fetchSecret()
    secretPreview.value = secret.slice(0, 16) + '…'
  } catch (cause) {
    secretError.value = toErrorText(cause)
  } finally {
    secretLoading.value = false
  }
}

async function simulateInvalidToken() {
  secretError.value = ''
  try {
    await auth.simulateInvalidToken()
  } catch (cause) {
    secretError.value = toErrorText(cause)
    return
  }
  showToast(auth.error ?? 'accessToken 已改为无效值，再请求 secret 触发刷新与重放')
}

// ---------- 4) 归一化错误 ----------
interface ErrorView {
  kind: string
  status: string
  code: string
  message: string
}

const businessLoading = shallowRef(false)
const businessError = shallowRef<ErrorView | null>(null)

function summarizeError(cause: unknown): ErrorView {
  if (typeof cause === 'object' && cause !== null) {
    const record = cause as {
      kind?: unknown
      status?: unknown
      code?: unknown
      message?: unknown
    }
    const text = (value: unknown) => (value === undefined ? '—' : String(value))
    return {
      kind: text(record.kind),
      status: text(record.status),
      code: text(record.code),
      message: text(record.message),
    }
  }
  return { kind: '—', status: '—', code: '—', message: toErrorText(cause) }
}

async function triggerBusinessError() {
  businessLoading.value = true
  businessError.value = null
  try {
    await fetchBusinessError()
  } catch (cause) {
    businessError.value = summarizeError(cause)
  } finally {
    businessLoading.value = false
  }
}

// ---------- 5) Mapper 错误聚合 ----------
interface MapperView {
  api: string
  issues: Array<{ path: string; message: string }>
}

const mapperLoading = shallowRef(false)
const mapperView = shallowRef<MapperView | null>(null)
const mapperError = shallowRef('')

async function parseBroken() {
  mapperLoading.value = true
  mapperView.value = null
  mapperError.value = ''
  try {
    await fetchBrokenNotice()
    mapperError.value = '解析意外成功：mock 数据应缺少 id'
  } catch (cause) {
    if (isMapperError(cause)) {
      mapperView.value = {
        api: cause.api ?? '—',
        issues: cause.issues.map((issue) => ({
          path: issue.path,
          message: issue.message,
        })),
      }
    } else {
      mapperError.value = toErrorText(cause)
    }
  } finally {
    mapperLoading.value = false
  }
}

// ---------- 5b) MapperQuery required / map ----------
const requiredLoading = shallowRef(false)
const requiredIssue = shallowRef<MapperView | null>(null)
const requiredError = shallowRef('')

async function parseRequired() {
  requiredLoading.value = true
  requiredIssue.value = null
  requiredError.value = ''
  try {
    const token = await parseRequiredToken()
    requiredError.value = `意外成功：${token}`
  } catch (cause) {
    if (isMapperError(cause)) {
      requiredIssue.value = {
        api: cause.api ?? '<query>',
        issues: cause.issues.map((issue) => ({
          path: issue.path,
          message: issue.message,
        })),
      }
    } else {
      requiredError.value = toErrorText(cause)
    }
  } finally {
    requiredLoading.value = false
  }
}

// ---------- 6) 会话面板 ----------
const sessionBusy = shallowRef(false)

const sessionIdPrefix = computed(() =>
  auth.sessionId ? auth.sessionId.slice(0, 8) : '—',
)
const refreshExpiry = computed(() =>
  auth.refreshExpiresAt
    ? new Date(auth.refreshExpiresAt * 1000).toLocaleString('zh-CN', { hour12: false })
    : '—',
)

async function refreshSession() {
  sessionBusy.value = true
  try {
    const ok = await auth.refreshSession()
    showToast(ok ? '会话已刷新' : auth.error ?? '刷新失败')
  } catch (cause) {
    showToast(toErrorText(cause))
  } finally {
    sessionBusy.value = false
  }
}

async function probeSession() {
  sessionBusy.value = true
  try {
    const ok = await auth.probeSession()
    showToast(ok ? '会话仍有效' : auth.error ?? '会话已失效')
  } catch (cause) {
    showToast(toErrorText(cause))
  } finally {
    sessionBusy.value = false
  }
}

// ---------- 7) 瞬态失败分级（0.7.0） ----------
interface RecoverableView {
  recoverable: boolean | undefined
  errorKind: string
  status: string
  bootstrapCooldown: boolean
  unauthorizedCooldown: boolean
  retryOk: boolean | null
}

const recoverableView = shallowRef<RecoverableView | null>(null)
const webLocksAvailable =
  typeof navigator !== 'undefined' && Boolean(navigator.locks)

/** 让 bootstrap 刷新以 network 错误失败，观察 invalid.recoverable 与冷却隔离 */
async function triggerRecoverableInvalid() {
  if (!session.getSnapshot().accessToken) {
    showToast('请先在登录页登录 demo/vueboot')
    return
  }
  sessionBusy.value = true
  try {
    // accessToken 不可用时，bootstrap 失败才会派发 invalid
    session.updateTokens({ expiresAt: Math.floor(Date.now() / 1000) - 1 })
    setLabTransientFailure(true)
    let payload: SessionEventPayload | undefined
    const off = session.on('invalid', (next) => {
      payload = next
    })
    try {
      await session.refresh('bootstrap')
    } catch {
      /* 预期失败：invalid / refresh-failed 已派发 */
    } finally {
      off()
      setLabTransientFailure(false)
    }
    const error = payload?.error as
      | { kind?: unknown; status?: unknown }
      | undefined
    recoverableView.value = {
      recoverable: payload?.recoverable,
      errorKind: String(error?.kind ?? '—'),
      status: String(error?.status ?? '—'),
      bootstrapCooldown: session.isCoolingDown('bootstrap'),
      unauthorizedCooldown: session.isCoolingDown('unauthorized'),
      retryOk: null,
    }
    showToast(
      payload ? '已触发可自愈 invalid' : '未收到 invalid，请查看下方事件账本',
    )
  } finally {
    sessionBusy.value = false
  }
}

/** bootstrap 失败后立即用 unauthorized 刷新，验证冷却没有互相污染 */
async function retryAfterRecoverable() {
  sessionBusy.value = true
  try {
    await session.refresh('unauthorized')
    if (recoverableView.value) {
      recoverableView.value = {
        ...recoverableView.value,
        retryOk: true,
        unauthorizedCooldown: session.isCoolingDown('unauthorized'),
      }
    }
    showToast('bootstrap 失败后 unauthorized 刷新成功')
  } catch (cause) {
    if (recoverableView.value) {
      recoverableView.value = { ...recoverableView.value, retryOk: false }
    }
    showToast(toErrorText(cause))
  } finally {
    sessionBusy.value = false
  }
}

// ---------- 8) 事件调试 ----------
const labFeedback = shallowRef<string[]>([])
const listenerInfo = shallowRef('')

function pushLab(message: string) {
  labFeedback.value = [message, ...labFeedback.value].slice(0, 6)
}

function refreshListenerInfo() {
  const count = manager.listenerCount('lab:demo')
  const has = manager.hasListeners('lab:demo')
  listenerInfo.value = `lab:demo 监听数 ${count}，hasListeners ${has ? 'true' : 'false'}`
}

function emitDemo() {
  eventBus.emit('lab:demo', new Date().toLocaleTimeString('zh-CN', { hour12: false }))
}

function listenDemoOnce() {
  manager.once('lab:demo', (payload: string) => {
    pushLab('once 监听收到 ' + payload + '（触发后已自动移除）')
  })
  emitDemo()
  refreshListenerInfo()
}

function offDemoAll() {
  manager.off('lab:demo')
  pushLab('已 off lab:demo 的全部监听器')
  refreshListenerInfo()
}

function clearDemo() {
  manager.clear('lab:demo')
  pushLab('已 clear lab:demo（无参 clear 会清空 App 级监听，这里不用）')
  refreshListenerInfo()
}

function emitBoom() {
  eventBus.emit('lab:demo:boom')
  pushLab('已触发 lab:demo:boom，查看 HTTP 流水里 scope 为 event 的日志')
}

// 演示监听器在 setup 中注册，组件卸载时再摘掉
const offDemo = manager.on('lab:demo', (payload: string) => {
  pushLab('on 监听收到 ' + payload)
})
const offBoom = manager.on('lab:demo:boom', () => {
  throw new Error('lab boom（故意的）')
})
const offBoomSecond = manager.on('lab:demo:boom', () => {
  pushLab('第二个监听器仍被执行：错误已被隔离')
})

onUnmounted(() => {
  offDemo()
  offBoom()
  offBoomSecond()
})

// ---------- 9) 环境与设备 ----------
const uaRefreshing = shallowRef(false)

const versionKnown = computed(() => isVersionKnown(ua.browserVersion))
const versionAtLeast110 = computed(
  () => versionKnown.value && isVersionAtLeast(ua.browserVersion, '110'),
)

async function refreshUserAgent() {
  uaRefreshing.value = true
  try {
    await ua.refreshUserAgent()
    showToast('UA 已重新解析')
  } catch (cause) {
    showToast(toErrorText(cause))
  } finally {
    uaRefreshing.value = false
  }
}

// ---------- 10) 跨域认证放行 ----------
const crossOriginLoading = shallowRef(false)
const crossOriginResult = shallowRef<CrossOriginProbe | null>(null)
const crossOriginError = shallowRef('')

async function probeCrossOrigin(allowCrossOriginAuth: boolean) {
  crossOriginLoading.value = true
  crossOriginError.value = ''
  try {
    crossOriginResult.value = await probeCrossOriginAuth(allowCrossOriginAuth)
  } catch (cause) {
    crossOriginError.value = toErrorText(cause)
  } finally {
    crossOriginLoading.value = false
  }
}

// ---------- 11) Helper 工具与颜色 ----------
const helperColor = shallowRef('#3b82f6')
const assertOutput = shallowRef('')

interface ColorView {
  hex: string
  rgb: string
  oklch: string
  lighter: string
  darker: string
  inverted: string
  contrastWhite: string
  contrastBlack: string
  deltaE: string
}

const colorView = computed<ColorView | null>(() => {
  const input = helperColor.value.trim()
  if (!isValidColor(input)) return null
  const rgb = colorToRgb(input)
  const oklch = rgbToOklch(rgb)
  const darker = adjustLightness(input, -20)
  return {
    hex: colorToHex(input),
    rgb: `${rgb.r}, ${rgb.g}, ${rgb.b}`,
    oklch: `${oklch.l.toFixed(3)} / ${oklch.c.toFixed(3)} / ${oklch.h.toFixed(1)}`,
    lighter: adjustLightness(input, 20),
    darker,
    inverted: invertColor(input),
    contrastWhite: (getContrastRatio(input, '#ffffff') ?? 0).toFixed(2),
    contrastBlack: (getContrastRatio(input, '#000000') ?? 0).toFixed(2),
    deltaE: (getDeltaE(input, darker) ?? 0).toFixed(2),
  }
})

const helperSamples = computed(() => ({
  isHex: isHex('0x1f'),
  parseInteger: parseInteger('0x1F', 16),
}))

function runAssertDemo() {
  const attempts = [
    () => assertRecord([], { from: 'lab.assertRecord' }),
    () => assertRecord({}, { from: 'lab.assertRecord', allowEmpty: false }),
  ]
  assertOutput.value = attempts
    .map((attempt) => {
      try {
        attempt()
        return '意外通过'
      } catch (cause) {
        const name = cause instanceof Error ? cause.name : 'UnknownError'
        const message = cause instanceof Error ? cause.message : String(cause)
        return `${name}: ${message}`
      }
    })
    .join('\n')
}
</script>

<template>
  <main class="vb-page lab-page">
    <van-nav-bar title="实验台" left-arrow @click-left="router.push('/')" />

    <section class="vb-panel">
      <header class="panel-head">
        <h2>HTTP 流水与统计</h2>
        <button class="panel-action" type="button" @click="clearHttpLogs()">清空日志</button>
      </header>
      <dl class="lab-fields">
        <div>
          <dt>requests</dt>
          <dd>{{ httpStats.requests }}</dd>
        </div>
        <div>
          <dt>failures</dt>
          <dd>{{ httpStats.failures }}</dd>
        </div>
        <div>
          <dt>authHeaders</dt>
          <dd>{{ httpStats.authHeaders }}</dd>
        </div>
      </dl>
      <dl v-if="httpStats.lastError" class="lab-fields lab-last-error">
        <div>
          <dt>lastError.kind</dt>
          <dd>{{ httpStats.lastError.kind }}</dd>
        </div>
        <div>
          <dt>status</dt>
          <dd>{{ httpStats.lastError.status ?? '—' }}</dd>
        </div>
        <div>
          <dt>code</dt>
          <dd>{{ httpStats.lastError.code ?? '—' }}</dd>
        </div>
        <div>
          <dt>message</dt>
          <dd>{{ httpStats.lastError.message }}</dd>
        </div>
      </dl>
      <ul v-if="recentLogs.length" class="log-list">
        <li v-for="log in recentLogs" :key="log.id" class="log-row">
          <div class="log-head">
            <code>{{ log.scope }}</code>
            <code>{{ log.level }}</code>
            <time>{{ clock(log.time) }}</time>
          </div>
          <span class="log-message">{{ log.message }}</span>
        </li>
      </ul>
      <p v-else class="panel-empty">还没有日志：触发任意请求后，拦截器与刷新链路的记录会出现。</p>
    </section>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>信封与 skipUnwrap</h2>
        <span>envelope / raw / refreshHttp</span>
      </header>
      <div class="lab-actions">
        <van-button size="small" type="primary" :loading="healthLoading" @click="loadHealth">
          fetchHealth
        </van-button>
        <van-button size="small" plain type="primary" :loading="rawLoading" @click="loadHealthRaw">
          fetchHealthRaw
        </van-button>
        <van-button size="small" plain type="primary" :loading="publicLoading" @click="loadPublicHealth">
          fetchPublicHealth
        </van-button>
      </div>
      <dl v-if="healthData" class="lab-fields">
        <div>
          <dt>envelope.code</dt>
          <dd>{{ healthData.code }}</dd>
        </div>
        <div>
          <dt>envelope.message</dt>
          <dd>{{ healthData.message }}</dd>
        </div>
        <div>
          <dt>data.timestamp</dt>
          <dd>{{ healthData.timestamp }}</dd>
        </div>
        <div>
          <dt>data.traceId</dt>
          <dd>{{ healthData.traceId }}</dd>
        </div>
        <div>
          <dt>data.uptimeMs</dt>
          <dd>{{ healthData.uptimeMs }}</dd>
        </div>
      </dl>
      <p v-if="healthError" class="lab-error">{{ healthError }}</p>

      <template v-if="rawBody">
        <p class="lab-note">
          原始响应体（hasEnvelope：{{ rawHasEnvelope ? 'true' : 'false' }}）。skipUnwrap
          跳过了 <code>{ code, message, data }</code> 解包层，所以此时没有 envelope。
        </p>
        <pre class="lab-result">{{ rawBody }}</pre>
      </template>
      <p v-if="rawError" class="lab-error">{{ rawError }}</p>

      <dl v-if="publicData" class="lab-fields">
        <div>
          <dt>via</dt>
          <dd>{{ publicData.via }}</dd>
        </div>
        <div>
          <dt>data.timestamp</dt>
          <dd>{{ publicData.timestamp }}</dd>
        </div>
      </dl>
      <p v-if="publicError" class="lab-error">{{ publicError }}</p>
    </section>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>认证请求与被动刷新</h2>
        <span>{{ auth.authenticated ? '已登录' : '匿名' }}</span>
      </header>
      <template v-if="auth.authenticated">
        <div class="lab-actions">
          <van-button size="small" type="primary" :loading="secretLoading" @click="loadSecret">
            GET /secure/secret
          </van-button>
          <van-button size="small" plain type="danger" @click="simulateInvalidToken">
            模拟 token 失效
          </van-button>
        </div>
        <p v-if="secretPreview" class="lab-note">
          secret 前缀：<code>{{ secretPreview }}</code>（只展示前 16 位）
        </p>
        <p v-if="secretError" class="lab-error">{{ secretError }}</p>
        <p class="lab-note">
          先点「模拟 token 失效」，再点 secret：被消费的 401 不会进入日志；流水里会出现 http.refresh
          的刷新记录与随后的重放成功，会话面板会多出 refresh 事件。只有刷新本身失败时，
          才会看到 invalid / refresh-failed（0.7.0 起 payload 带 recoverable）。
        </p>
      </template>
      <p v-else class="panel-empty">请先在登录页登录 demo/vueboot。</p>
    </section>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>归一化错误</h2>
        <span>HTTP 200 + code 500</span>
      </header>
      <div class="lab-actions">
        <van-button size="small" type="primary" :loading="businessLoading" @click="triggerBusinessError">
          触发业务 500
        </van-button>
      </div>
      <dl v-if="businessError" class="lab-fields">
        <div>
          <dt>kind</dt>
          <dd>{{ businessError.kind }}</dd>
        </div>
        <div>
          <dt>status</dt>
          <dd>{{ businessError.status }}</dd>
        </div>
        <div>
          <dt>code</dt>
          <dd>{{ businessError.code }}</dd>
        </div>
        <div>
          <dt>message</dt>
          <dd>{{ businessError.message }}</dd>
        </div>
      </dl>
    </section>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>Mapper 错误聚合</h2>
        <span>issues</span>
      </header>
      <div class="lab-actions">
        <van-button size="small" type="primary" :loading="mapperLoading" @click="parseBroken">
          解析缺失 id 的数据
        </van-button>
      </div>
      <template v-if="mapperView">
        <dl class="lab-fields">
          <div>
            <dt>api</dt>
            <dd>{{ mapperView.api }}</dd>
          </div>
        </dl>
        <ul class="log-list">
          <li v-for="issue in mapperView.issues" :key="issue.path" class="log-row">
            <code>{{ issue.path }}</code>
            <span class="log-message">{{ issue.message }}</span>
          </li>
        </ul>
      </template>
      <p v-if="mapperError" class="lab-error">{{ mapperError }}</p>
    </section>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>MapperQuery required / map</h2>
        <span>0.4.1+</span>
      </header>
      <div class="lab-actions">
        <van-button
          size="small"
          type="primary"
          :loading="requiredLoading"
          @click="parseRequired"
        >
          解析必填缺失的 token
        </van-button>
      </div>
      <p class="lab-note">
        刷新链路已改用 <code>MapperQuery(...).required()</code>：所有候选缺失时终结器直接抛
        <code>MapperError</code>，不需要手写非空判断；有效期再用 <code>{ map }</code>
        把负数归一为 0。
      </p>
      <template v-if="requiredIssue">
        <dl class="lab-fields">
          <div>
            <dt>api</dt>
            <dd>{{ requiredIssue.api }}</dd>
          </div>
        </dl>
        <ul class="log-list">
          <li v-for="issue in requiredIssue.issues" :key="issue.path" class="log-row">
            <code>{{ issue.path }}</code>
            <span class="log-message">{{ issue.message }}</span>
          </li>
        </ul>
      </template>
      <p v-if="requiredError" class="lab-error">{{ requiredError }}</p>
    </section>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>会话面板</h2>
        <span>{{ auth.tokenStatus }}</span>
      </header>
      <dl class="lab-fields">
        <div>
          <dt>tokenStatus</dt>
          <dd>{{ auth.tokenStatus }}</dd>
        </div>
        <div>
          <dt>sessionVersion</dt>
          <dd>{{ auth.sessionVersion }}</dd>
        </div>
        <div>
          <dt>sessionId</dt>
          <dd>{{ sessionIdPrefix }}</dd>
        </div>
        <div>
          <dt>refreshTokenStatus</dt>
          <dd>{{ auth.refreshTokenStatus }}</dd>
        </div>
        <div>
          <dt>refreshExpiresAt</dt>
          <dd>{{ refreshExpiry }}</dd>
        </div>
        <div>
          <dt>isRefreshTokenExpired</dt>
          <dd>{{ auth.isRefreshTokenExpired ? 'true' : 'false' }}</dd>
        </div>
        <div>
          <dt>degraded（0.7.0）</dt>
          <dd>{{ auth.degraded ? 'true' : 'false' }}</dd>
        </div>
      </dl>
      <div class="lab-actions">
        <van-button size="small" plain type="primary" :loading="sessionBusy" @click="refreshSession">
          refreshSession
        </van-button>
        <van-button size="small" plain type="primary" :loading="sessionBusy" @click="probeSession">
          probeSession
        </van-button>
        <van-button size="small" plain type="danger" :loading="sessionBusy" @click="simulateInvalidToken">
          simulateInvalidToken
        </van-button>
      </div>
      <ol v-if="sessionEvents.length" class="log-list">
        <li v-for="entry in sessionEvents" :key="entry.id" class="log-row">
          <div class="log-head">
            <code>{{ entry.type }}</code>
            <span>{{ entry.reason ?? '—' }}</span>
            <span v-if="entry.recoverable !== undefined">
              {{ entry.recoverable ? 'recoverable' : 'authoritative' }}
            </span>
            <time>{{ clock(entry.time) }}</time>
          </div>
          <span v-if="entry.errorMessage" class="log-message">{{ entry.errorMessage }}</span>
        </li>
      </ol>
      <p v-else class="panel-empty">登录、刷新或模拟失效后，会话事件会出现在这里（最多 20 条）。</p>
      <p v-if="auth.error" class="lab-error">{{ auth.error }}</p>
    </section>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>瞬态失败分级</h2>
        <span>0.7.0 · invalid.recoverable</span>
      </header>
      <div class="lab-actions">
        <van-button
          size="small"
          type="primary"
          :loading="sessionBusy"
          @click="triggerRecoverableInvalid"
        >
          模拟刷新网络失败
        </van-button>
        <van-button
          size="small"
          plain
          type="primary"
          :loading="sessionBusy"
          :disabled="!recoverableView"
          @click="retryAfterRecoverable"
        >
          立即 unauthorized 重试
        </van-button>
      </div>
      <dl v-if="recoverableView" class="lab-fields">
        <div>
          <dt>invalid.recoverable</dt>
          <dd>{{ String(recoverableView.recoverable) }}</dd>
        </div>
        <div>
          <dt>error.kind</dt>
          <dd>{{ recoverableView.errorKind }}</dd>
        </div>
        <div>
          <dt>error.status</dt>
          <dd>{{ recoverableView.status }}</dd>
        </div>
        <div>
          <dt>isCoolingDown('bootstrap')</dt>
          <dd>{{ String(recoverableView.bootstrapCooldown) }}</dd>
        </div>
        <div>
          <dt>isCoolingDown('unauthorized')</dt>
          <dd>{{ String(recoverableView.unauthorizedCooldown) }}</dd>
        </div>
        <div>
          <dt>unauthorized 重试</dt>
          <dd>
            {{
              recoverableView.retryOk === null
                ? '—'
                : recoverableView.retryOk
                  ? '成功'
                  : '失败'
            }}
          </dd>
        </div>
      </dl>
      <p class="lab-note">
        实验台开关注入 network 形状的刷新错误：<code>invalid.recoverable</code> 为
        <code>true</code>，业务可据此保留登录态；bootstrap 失败不写 unauthorized 冷却，
        因此「立即重试」会直接发起请求。
      </p>
      <p class="lab-note">
        跨 Tab 单飞：当前环境
        {{ webLocksAvailable ? '支持' : '不支持' }} Web Locks。
        支持时，同一 <code>storage.key</code> 的多个 Tab 串行刷新，等待方在锁内重读存储后直接采纳；
        不支持时自动回退为各 Tab 独立刷新，无需配置。
      </p>
    </section>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>事件调试</h2>
        <span>eventBus / manager</span>
      </header>
      <div class="lab-actions">
        <van-button size="small" type="primary" @click="emitDemo">eventBus.emit lab:demo</van-button>
        <van-button size="small" plain type="primary" @click="listenDemoOnce">
          once 监听一次
        </van-button>
        <van-button size="small" plain type="primary" @click="refreshListenerInfo">
          刷新监听数
        </van-button>
        <van-button size="small" plain type="danger" @click="offDemoAll">off lab:demo 全部</van-button>
        <van-button size="small" plain type="danger" @click="clearDemo">clear lab:demo</van-button>
        <van-button size="small" plain type="danger" @click="emitBoom">触发监听器异常</van-button>
      </div>
      <p class="lab-note">
        eventBus 走的是 <code>EventManager&lt;any&gt;</code>，没有泛型推导；类型化入口仍是显式
        manager / useEvent。clear 只传事件名，避免清空 App 级监听（也会移除本页演示监听器，刷新后恢复）。
      </p>
      <p v-if="listenerInfo" class="lab-note">{{ listenerInfo }}</p>
      <ol v-if="labFeedback.length" class="log-list">
        <li v-for="(item, index) in labFeedback" :key="index" class="log-row">
          <span class="log-message">{{ item }}</span>
        </li>
      </ol>
      <p v-else class="panel-empty">触发事件后，on / once / 隔离反馈会出现在这里。</p>
    </section>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>环境与设备</h2>
        <span>{{ env.width }} × {{ env.height }}</span>
      </header>
      <dl class="lab-fields">
        <div>
          <dt>resolvedOrientation</dt>
          <dd>{{ env.resolvedOrientation }}</dd>
        </div>
        <div>
          <dt>orientationSource</dt>
          <dd>{{ env.orientationSource }}</dd>
        </div>
        <div>
          <dt>orientation</dt>
          <dd>{{ env.orientation ?? '—' }}</dd>
        </div>
        <div>
          <dt>orientationSupported</dt>
          <dd>{{ env.orientationSupported ? 'true' : 'false' }}</dd>
        </div>
        <div>
          <dt>angle</dt>
          <dd>{{ env.angle }}</dd>
        </div>
        <div>
          <dt>isPortrait</dt>
          <dd>{{ env.isPortrait ? 'true' : 'false' }}</dd>
        </div>
        <div>
          <dt>width / height</dt>
          <dd>{{ env.width }} × {{ env.height }}</dd>
        </div>
        <div>
          <dt>deviceBrand</dt>
          <dd>{{ ua.deviceBrand ?? '—' }}</dd>
        </div>
        <div>
          <dt>kernelName</dt>
          <dd>{{ ua.kernelName ?? '—' }}</dd>
        </div>
        <div>
          <dt>browserName</dt>
          <dd>{{ ua.browserName ?? '—' }}</dd>
        </div>
        <div>
          <dt>browserVersion</dt>
          <dd>{{ ua.browserVersion ?? '—' }}</dd>
        </div>
        <div>
          <dt>isTouch</dt>
          <dd>{{ ua.isTouch ? 'true' : 'false' }}</dd>
        </div>
      </dl>
      <div class="lab-actions">
        <van-button size="small" plain type="primary" :loading="uaRefreshing" @click="refreshUserAgent">
          refreshUserAgent()
        </van-button>
      </div>
      <dl class="lab-fields">
        <div>
          <dt>isVersionKnown</dt>
          <dd>{{ versionKnown ? '浏览器版本已知' : '浏览器版本未知' }}</dd>
        </div>
        <div>
          <dt>isVersionAtLeast(…, '110')</dt>
          <dd>{{ versionAtLeast110 ? '≥110' : '未知或低于 110' }}</dd>
        </div>
      </dl>
      <p class="lab-note">
        版本工具从子路径 <code>@vueboot/composables/user-agent</code> 导入，避免整包求值。
      </p>
    </section>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>跨域认证放行</h2>
        <span>allowCrossOriginAuth</span>
      </header>
      <div class="lab-actions">
        <van-button
          size="small"
          type="primary"
          :loading="crossOriginLoading"
          @click="probeCrossOrigin(false)"
        >
          默认（不放行）
        </van-button>
        <van-button
          size="small"
          plain
          type="primary"
          :loading="crossOriginLoading"
          @click="probeCrossOrigin(true)"
        >
          请求级放行
        </van-button>
      </div>
      <dl v-if="crossOriginResult" class="lab-fields">
        <div>
          <dt>url</dt>
          <dd>{{ crossOriginResult.url }}</dd>
        </div>
        <div>
          <dt>allowCrossOriginAuth</dt>
          <dd>{{ crossOriginResult.allowCrossOriginAuth ? 'true' : 'false' }}</dd>
        </div>
        <div>
          <dt>Authorization</dt>
          <dd>{{ crossOriginResult.authorization ?? '（未注入）' }}</dd>
        </div>
        <div>
          <dt>X-Trace-Id</dt>
          <dd>{{ crossOriginResult.traceId ?? '（未注入）' }}</dd>
        </div>
      </dl>
      <p v-if="crossOriginError" class="lab-error">{{ crossOriginError }}</p>
      <p class="lab-note">
        请求经请求级 adapter 在本地捕获请求头，不访问网络。登录后对比两个按钮：
        跨域绝对 URL 默认不注入 <code>Authorization</code>，请求级
        <code>allowCrossOriginAuth: true</code> 才会放行；<code>X-Trace-Id</code>
        来自 <code>beforeAuth</code> 插槽，两种情况下都存在。
      </p>
    </section>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>Helper 工具与颜色</h2>
        <span>@vueboot/helper</span>
      </header>
      <van-field
        v-model="helperColor"
        label="颜色"
        placeholder="#3b82f6 / rgb(59, 130, 246)"
      />
      <template v-if="colorView">
        <div class="color-swatches">
          <div class="color-chip" :style="{ background: colorView.lighter }">
            <span>+20 亮度</span>
          </div>
          <div class="color-chip" :style="{ background: colorView.hex }">
            <span>原色</span>
          </div>
          <div class="color-chip" :style="{ background: colorView.darker }">
            <span>-20 亮度</span>
          </div>
          <div class="color-chip" :style="{ background: colorView.inverted }">
            <span>反色</span>
          </div>
        </div>
        <dl class="lab-fields">
          <div>
            <dt>colorToHex</dt>
            <dd>{{ colorView.hex }}</dd>
          </div>
          <div>
            <dt>colorToRgb</dt>
            <dd>{{ colorView.rgb }}</dd>
          </div>
          <div>
            <dt>rgbToOklch</dt>
            <dd>{{ colorView.oklch }}</dd>
          </div>
          <div>
            <dt>对比度 / 白</dt>
            <dd>{{ colorView.contrastWhite }}</dd>
          </div>
          <div>
            <dt>对比度 / 黑</dt>
            <dd>{{ colorView.contrastBlack }}</dd>
          </div>
          <div>
            <dt>ΔE00（原色 vs -20）</dt>
            <dd>{{ colorView.deltaE }}</dd>
          </div>
        </dl>
      </template>
      <p v-else class="lab-error">无法解析该颜色（支持 HEX 与 rgb()/rgba()）。</p>

      <div class="lab-actions helper-actions">
        <van-button size="small" plain type="primary" @click="runAssertDemo">
          运行断言演示
        </van-button>
        <span class="lab-note">
          isHex(0x1f) = {{ helperSamples.isHex ? 'true' : 'false' }} ·
          parseInteger(0x1F, 16) = {{ helperSamples.parseInteger }}
        </span>
      </div>
      <pre v-if="assertOutput" class="lab-result">{{ assertOutput }}</pre>
      <p class="lab-note">
        断言选项自 0.6.0 起统一为 <code>{ from, message, allowEmpty }</code>：类型不符抛
        <code>TypeError</code>，空值约束抛 <code>RangeError</code>。颜色函数自 0.5.0
        提供，非法输入按文档兜底、不抛错。
      </p>
    </section>
  </main>
</template>

<style scoped>
.lab-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}

.helper-actions {
  align-items: center;
  margin-top: 14px;
}

.color-swatches {
  display: flex;
  gap: 8px;
  margin: 12px 0;
}

.color-chip {
  display: flex;
  flex: 1;
  align-items: flex-end;
  justify-content: center;
  min-width: 0;
  height: 58px;
  padding-bottom: 5px;
  color: var(--vb-muted);
  font-size: 10.5px;
  background: var(--vb-primary-soft);
  border: 1px solid var(--vb-line);
  border-radius: 10px;
}

.color-chip span {
  padding: 1px 5px;
  color: var(--vb-ink);
  background: rgb(255 255 255 / 72%);
  border-radius: 5px;
}

.lab-fields {
  margin: 0;
}

.lab-fields > div {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  padding: 7px 0;
  border-top: 1px solid var(--vb-line);
}

.lab-fields > div:first-child {
  padding-top: 0;
  border-top: 0;
}

.lab-fields dt {
  color: var(--vb-muted);
  font-size: 12.5px;
}

.lab-fields dd {
  margin: 0;
  font-family: var(--vb-mono);
  font-size: 12px;
  text-align: right;
  word-break: break-all;
}

.lab-last-error {
  padding-top: 10px;
  margin-top: 10px;
  border-top: 1px solid var(--vb-line);
}

.lab-note {
  margin: 10px 0 0;
  color: var(--vb-muted);
  font-size: 12px;
  line-height: 1.6;
}

.lab-note code {
  color: var(--vb-ink);
}

.lab-error {
  margin: 10px 0 0;
  color: var(--van-danger-color);
  font-size: 12.5px;
  line-height: 1.5;
  word-break: break-all;
}

.lab-result {
  max-height: 220px;
  padding: 10px 12px;
  margin: 10px 0 0;
  overflow: auto;
  font-family: var(--vb-mono);
  font-size: 11.5px;
  line-height: 1.55;
  background: var(--vb-primary-soft);
  border-radius: 12px;
}

.log-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 0;
  margin: 10px 0 0;
  list-style: none;
}

.log-row {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding-top: 8px;
  border-top: 1px solid var(--vb-line);
}

.log-row:first-child {
  padding-top: 0;
  border-top: 0;
}

.log-head {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  color: var(--vb-muted);
  font-size: 11px;
}

.log-head code {
  color: var(--vb-primary);
}

.log-message {
  font-size: 12.5px;
  line-height: 1.5;
  word-break: break-all;
}
</style>
