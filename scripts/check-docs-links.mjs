#!/usr/bin/env node
/**
 * 校验全仓 Markdown 文档的相对链接、锚点与围栏代码块配对。
 *
 * 用法：node scripts/check-docs-links.mjs
 * 退出码 0 表示全部通过；存在失效链接 / 锚点 / 围栏代码块时退出码 1。
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const skipDirs = new Set([
  "node_modules",
  "dist",
  "coverage",
  ".git",
  ".playwright-mcp",
  // 本地交接 / 记忆文档，不属于仓库发布文档
  ".agents",
]);
const cache = new Map();

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (skipDirs.has(entry)) continue;
    const full = path.join(dir, entry);
    const stats = statSync(full);
    if (stats.isDirectory()) walk(full, out);
    else if (stats.isFile() && entry.endsWith(".md")) out.push(full);
  }
  return out;
}

/** 近似 GitHub 的标题 slug：小写、去标点、空格转连字符、保留中文与下划线 */
function slugify(text) {
  return text
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]*>/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

function collectAnchors(file) {
  if (cache.has(file)) return cache.get(file);
  const content = readFileSync(file, "utf8");
  const anchors = new Set();
  const seen = new Map();
  const lines = content.split(/\r?\n/);
  let inFence = false;
  let fenceChar = "";
  for (const line of lines) {
    const fence = line.match(/^\s*(`{3,}|~{3,})/);
    if (fence) {
      if (!inFence) {
        inFence = true;
        fenceChar = fence[1][0];
      } else if (fence[1][0] === fenceChar) {
        inFence = false;
      }
      continue;
    }
    if (inFence) continue;
    const heading = line.match(/^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/);
    if (!heading) continue;
    const base = slugify(heading[1]);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    anchors.add(count === 0 ? base : `${base}-${count}`);
  }
  cache.set(file, { content, anchors });
  return { content, anchors };
}

const files = walk(root);
const errors = [];

for (const file of files) {
  const { content } = collectAnchors(file);
  const rel = path.relative(root, file);

  // 围栏代码块配对检查（忽略行内反引号）
  let openFence = null;
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*(`{3,}|~{3,})/m.test(line)) {
      const marker = line.match(/^\s*(`{3,}|~{3,})/)[1][0];
      if (!openFence) openFence = { char: marker, line: i + 1 };
      else if (openFence.char === marker) openFence = null;
    }
  }
  if (openFence) {
    errors.push(`${rel}:${openFence.line} 围栏代码块未闭合`);
  }

  // 去掉围栏代码块与行内代码后再扫描链接，避免把示例文本当真实链接
  const scanText = content
    .replace(/^\s*(`{3,}|~{3,})[\s\S]*?^\s*\1\s*$/gm, "")
    .replace(/`[^`\n]*`/g, "");
  // Markdown 链接 / 图片链接
  const linkPattern = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let match;
  while ((match = linkPattern.exec(scanText)) !== null) {
    const target = match[1].trim();
    if (
      !target ||
      /^(?:https?:|mailto:|tel:|data:|#?$)/i.test(target)
    ) {
      if (target.startsWith("#") && target.length > 1) {
        const anchor = decodeURIComponent(target.slice(1));
        const { anchors } = collectAnchors(file);
        if (!anchors.has(anchor)) {
          errors.push(`${rel}: 锚点不存在 ${target}`);
        }
      }
      continue;
    }
    if (/^(?:https?:|mailto:|tel:|data:)/i.test(target)) continue;
    if (target.startsWith("#")) {
      const anchor = decodeURIComponent(target.slice(1));
      const { anchors } = collectAnchors(file);
      if (!anchors.has(anchor)) {
        errors.push(`${rel}: 锚点不存在 ${target}`);
      }
      continue;
    }

    const [pathPart, anchorPart] = target.split("#");
    const decodedPath = decodeURIComponent(pathPart);
    const resolved = path.resolve(path.dirname(file), decodedPath);
    let exists = false;
    try {
      exists = statSync(resolved).isFile() || statSync(resolved).isDirectory();
    } catch {
      exists = false;
    }
    if (!exists) {
      errors.push(`${rel}: 相对链接目标不存在 ${target}`);
      continue;
    }
    if (anchorPart && resolved.endsWith(".md")) {
      const anchor = decodeURIComponent(anchorPart);
      const { anchors } = collectAnchors(resolved);
      if (!anchors.has(anchor)) {
        errors.push(`${rel}: 目标锚点不存在 ${target}`);
      }
    }
  }
}

if (errors.length > 0) {
  console.error(`Markdown 校验失败（${errors.length} 项）：`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`Markdown 校验通过：${files.length} 个文件，0 失效链接 / 锚点 / 围栏代码块。`);