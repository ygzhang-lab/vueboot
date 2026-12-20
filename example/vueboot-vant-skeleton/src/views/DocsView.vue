<script setup lang="ts">
import { useRouter } from 'vue-router'
import { packageDocs } from '@/docs/packages'

const router = useRouter()

const principles = [
  '包之间互不 import，可独立安装、独立 tree-shake',
  '不提供聚合包，不绑定 UI 与状态管理',
  'ESM only，DOM / SSR 安全，不含应用层代码',
  '中文文档 + 英文运行时文案，便于日志聚合与检索',
]
</script>

<template>
  <div class="vb-page docs-page">
    <van-nav-bar title="包介绍" left-arrow @click-left="router.push('/')" />

    <header class="docs-hero">
      <p class="docs-kicker">VueBoot 1.0.x · MIT</p>
      <h1>Vue 3 基础能力层</h1>
      <p class="docs-lead">
        把每个业务项目都会重写一遍的 HTTP 会话、事件总线、环境状态、接口字段适配和通用工具函数，
        收敛成五个边界清晰、可按需安装的 ESM 包。
      </p>
    </header>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>五个子包</h2>
        <span>点击查看详情</span>
      </header>
      <ul class="pkg-list">
        <li v-for="pkg in packageDocs" :key="pkg.id">
          <button class="pkg-card" type="button" @click="router.push(`/docs/${pkg.id}`)">
            <span class="pkg-head">
              <code class="pkg-name">{{ pkg.name }}</code>
              <span class="pkg-arrow" aria-hidden="true">›</span>
            </span>
            <span class="pkg-title">{{ pkg.title }}</span>
            <span class="pkg-tagline">{{ pkg.tagline }}</span>
          </button>
        </li>
      </ul>
    </section>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>设计原则</h2>
        <span>design principles</span>
      </header>
      <ul class="principle-list">
        <li v-for="item in principles" :key="item">{{ item }}</li>
      </ul>
    </section>

    <section class="vb-panel">
      <header class="panel-head">
        <h2>源码与文档</h2>
        <span>GitHub</span>
      </header>
      <div class="docs-links">
        <van-button
          block
          plain
          type="primary"
          url="https://github.com/ygzhang-lab/vueboot"
          target="_blank"
        >
          查看 GitHub 仓库
        </van-button>
        <van-button
          block
          plain
          type="primary"
          url="https://www.npmjs.com/search?q=scope%3Avueboot"
          target="_blank"
        >
          在 npm 查看全部包
        </van-button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.docs-hero {
  padding: 8px 4px 18px;
}

.docs-kicker {
  margin: 0 0 6px;
  color: var(--vb-primary);
  font-family: var(--vb-mono);
  font-size: 11.5px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.docs-hero h1 {
  margin: 0;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.docs-lead {
  margin: 10px 0 0;
  color: var(--vb-muted);
  font-size: 13.5px;
  line-height: 1.7;
}

.pkg-list,
.principle-list {
  display: grid;
  gap: 10px;
  padding: 0;
  margin: 0;
  list-style: none;
}

.pkg-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  padding: 14px;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  background: var(--vb-canvas);
  border: 1px solid var(--vb-line);
  border-radius: 14px;
  transition: border-color 0.15s ease, transform 0.15s ease;
}

.pkg-card:active {
  border-color: var(--vb-primary);
  transform: scale(0.99);
}

.pkg-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pkg-name {
  color: var(--vb-primary);
  font-size: 13px;
  font-weight: 600;
}

.pkg-arrow {
  color: var(--vb-muted);
  font-size: 20px;
  line-height: 1;
}

.pkg-title {
  font-size: 15px;
  font-weight: 600;
}

.pkg-tagline {
  color: var(--vb-muted);
  font-size: 12.5px;
  line-height: 1.6;
}

.principle-list li {
  position: relative;
  padding-left: 16px;
  color: var(--vb-muted);
  font-size: 13px;
  line-height: 1.6;
}

.principle-list li::before {
  position: absolute;
  top: 8px;
  left: 2px;
  width: 6px;
  height: 6px;
  content: "";
  background: var(--vb-primary);
  border-radius: 50%;
}

.docs-links {
  display: grid;
  gap: 10px;
}
</style>