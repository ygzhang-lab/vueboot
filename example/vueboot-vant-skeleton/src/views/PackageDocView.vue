<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { findPackageDoc, packageDocs } from '@/docs/packages'

const route = useRoute()
const router = useRouter()

const doc = computed(() => findPackageDoc(route.params.id))

const title = computed(() => doc.value?.name ?? '未找到包')

watch(
  doc,
  (value) => {
    document.title = value ? `${value.name} · VueBoot 包介绍` : '未找到包 · VueBoot'
  },
  { immediate: true },
)

function goBack() {
  if (window.history.length > 1) router.back()
  else void router.push('/docs')
}

function openPackage(id: string) {
  void router.push(`/docs/${id}`)
}
</script>

<template>
  <div class="vb-page package-doc-page">
    <van-nav-bar :title="title" left-arrow @click-left="goBack" />

    <template v-if="doc">
      <header class="doc-head">
        <p class="doc-title">{{ doc.title }}</p>
        <code class="doc-name">{{ doc.name }}</code>
        <p class="doc-tagline">{{ doc.tagline }}</p>
        <div class="doc-chips">
          <span class="doc-chip">version 1.0.x</span>
          <span class="doc-chip">peer: {{ doc.peer }}</span>
          <span class="doc-chip">ESM only</span>
        </div>
      </header>

      <section class="vb-panel">
        <header class="panel-head">
          <h2>简介</h2>
          <span>overview</span>
        </header>
        <p class="doc-text">{{ doc.description }}</p>
      </section>

      <section class="vb-panel">
        <header class="panel-head">
          <h2>安装</h2>
          <span>install</span>
        </header>
        <pre class="code-block"><code>{{ doc.install }}</code></pre>
      </section>

      <section class="vb-panel">
        <header class="panel-head">
          <h2>核心能力</h2>
          <span>features</span>
        </header>
        <ul class="doc-features">
          <li v-for="item in doc.highlights" :key="item">{{ item }}</li>
        </ul>
      </section>

      <section class="vb-panel">
        <header class="panel-head">
          <h2>{{ doc.example.label }}</h2>
          <span>example</span>
        </header>
        <pre class="code-block"><code>{{ doc.example.code }}</code></pre>
      </section>

      <section class="vb-panel">
        <header class="panel-head">
          <h2>更多文档</h2>
          <span>links</span>
        </header>
        <div class="doc-links">
          <van-button
            v-for="link in doc.links"
            :key="link.url"
            block
            plain
            type="primary"
            :url="link.url"
            target="_blank"
          >
            {{ link.label }}
          </van-button>
        </div>
      </section>
    </template>

    <section v-else class="vb-panel doc-missing">
      <h2>没有找到该包</h2>
      <p class="doc-text">可返回包介绍页选择已有子包。</p>
      <div class="doc-links">
        <van-button block type="primary" @click="router.push('/docs')">返回包介绍</van-button>
      </div>
    </section>

    <section class="vb-panel doc-switcher">
      <header class="panel-head">
        <h2>切换其他包</h2>
        <span>packages</span>
      </header>
      <div class="doc-chips">
        <button
          v-for="item in packageDocs"
          :key="item.id"
          class="doc-switch"
          :class="{ active: item.id === doc?.id }"
          type="button"
          @click="openPackage(item.id)"
        >
          {{ item.name.replace('@vueboot/', '') }}
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.doc-head {
  padding: 6px 4px 18px;
}

.doc-title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.doc-name {
  display: inline-block;
  margin-top: 6px;
  color: var(--vb-primary);
  font-size: 13px;
  font-weight: 600;
}

.doc-tagline {
  margin: 10px 0 0;
  color: var(--vb-muted);
  font-size: 13.5px;
  line-height: 1.65;
}

.doc-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 12px;
}

.doc-chip {
  padding: 3px 9px;
  color: var(--vb-primary);
  font-family: var(--vb-mono);
  font-size: 11px;
  background: var(--vb-primary-soft);
  border-radius: 999px;
}

.doc-text {
  margin: 0;
  color: var(--vb-muted);
  font-size: 13px;
  line-height: 1.75;
}

.code-block {
  padding: 12px;
  margin: 0;
  overflow-x: auto;
  color: var(--vb-ink);
  font-family: var(--vb-mono);
  font-size: 12px;
  line-height: 1.65;
  white-space: pre;
  background: var(--vb-canvas);
  border: 1px solid var(--vb-line);
  border-radius: 12px;
}

.doc-features {
  display: grid;
  gap: 8px;
  padding: 0;
  margin: 0;
  list-style: none;
}

.doc-features li {
  position: relative;
  padding-left: 16px;
  color: var(--vb-muted);
  font-size: 13px;
  line-height: 1.6;
}

.doc-features li::before {
  position: absolute;
  top: 8px;
  left: 2px;
  width: 6px;
  height: 6px;
  content: "";
  background: var(--vb-primary);
  border-radius: 50%;
}

.doc-links {
  display: grid;
  gap: 10px;
}

.doc-missing h2 {
  margin: 0 0 8px;
  font-size: 16px;
}

.doc-missing .doc-text {
  margin-bottom: 14px;
}

.doc-switch {
  padding: 5px 11px;
  color: var(--vb-muted);
  font-family: var(--vb-mono);
  font-size: 12px;
  cursor: pointer;
  background: var(--vb-canvas);
  border: 1px solid var(--vb-line);
  border-radius: 999px;
}

.doc-switch.active {
  color: var(--vb-primary);
  background: var(--vb-primary-soft);
  border-color: var(--vb-primary);
}
</style>