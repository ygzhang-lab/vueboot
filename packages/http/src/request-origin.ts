/**
 * 请求目标 origin 判定。
 *
 * 认证头只应发往 baseURL 指向的源：
 * - 相对 URL 一定同源（会拼到 baseURL 上）
 * - 绝对 / 协议相对 URL 会绕过 baseURL，必须与 baseURL（或其缺失时的
 *   浏览器 location.origin）同源才允许注入
 * - SSR 且无法确定基准 origin 时按跨域处理，宁可少注入也不泄露 token
 */
import type { InternalAxiosRequestConfig } from "axios";

/** axios 认为的绝对 URL：`scheme://` 或 `//`（与 axios isAbsoluteURL 对齐） */
const ABSOLUTE_URL = /^([a-z][a-z\d+\-.]*:)?\/\//i;
/** 网络路径：`//` 或 `\\`（浏览器会把反斜杠当成斜杠） */
const NETWORK_PATH = /^[\\/]{2}/;
/** 带 scheme（含 `https:evil.com` / `users:lookup` 这类无 `//` 的写法） */
const SCHEME = /^[a-z][a-z\d+\-.]*:/i;

/**
 * 按 WHATWG URL 解析规则归一化：去掉所有 C0 控制字符（含内嵌 tab / 换行），
 * 再去除首尾空白。否则 `ht\ntps://evil.com` 这类写法会绕过绝对 URL 判定。
 */
function normalizeUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return value.replace(/[\u0000-\u001F\u007F]/g, "").trim();
}

function parseUrl(url: string, base?: string): URL | null {
  try {
    return base ? new URL(url, base) : new URL(url);
  } catch {
    return null;
  }
}

function originOf(url: string, base?: string): string | undefined {
  const parsed = parseUrl(url, base);
  // file: / data: / 非特殊 scheme 的 origin 是 "null"，不能当同源依据
  return parsed && parsed.origin !== "null" ? parsed.origin : undefined;
}

function currentOrigin(): string | undefined {
  try {
    return typeof location !== "undefined" && location.origin
      ? location.origin
      : undefined;
  } catch {
    return undefined;
  }
}

/** 计算 baseURL 对应的基准 origin；无法确定时返回 undefined（按跨域处理） */
export function referenceOriginOf(baseURL: string | undefined): string | undefined {
  const base = normalizeUrl(baseURL);
  const current = currentOrigin();
  if (!base) return current;
  // 相对 baseURL（如 "/api"）请求落在当前页源
  if (!ABSOLUTE_URL.test(base) && !NETWORK_PATH.test(base)) return current;
  // 绝对 / 协议相对 baseURL：协议相对需要 location 提供 scheme
  return originOf(base, current);
}

/** baseURL 是否按绝对地址处理（`scheme://`、协议相对 `//host`、反斜杠网络路径 `\\host`） */
export function isAbsoluteRequestUrl(value: unknown): boolean {
  const url = normalizeUrl(value);
  if (!url) return false;
  return ABSOLUTE_URL.test(url) || NETWORK_PATH.test(url);
}

/** 请求目标是否与 baseURL（或浏览器当前页）同源 */
export function isSameOriginRequest(
  config: Pick<InternalAxiosRequestConfig, "url" | "baseURL">,
): boolean {
  const url = normalizeUrl(config.url);
  // 交给 axios 处理空 URL；相对路径一定同源
  if (!url) return true;

  const networkPath = NETWORK_PATH.test(url);
  const hasScheme = SCHEME.test(url);
  if (!networkPath && !hasScheme) return true;

  const axiosAbsolute = ABSOLUTE_URL.test(url);
  const reference = referenceOriginOf(config.baseURL);

  if (hasScheme && !axiosAbsolute && !networkPath) {
    // `users:lookup` / `data:...` 这类无 `//` 的写法：axios 会拼到 baseURL 上，
    // URL 解析出的 origin 为 "null"，不能通过 HTTP 跨域请求，按相对路径处理。
    // 能独立解析出真实 origin 的（如 `https:evil.com`），只要与基准不同源就按
    // 绝对 URL 处理（不注入）；同源才放行，避免依赖不同运行时的相对解析差异。
    const standalone = originOf(url);
    if (standalone === undefined) {
      // 非特殊 scheme：无法跨域发起 HTTP 请求，按相对路径处理
      return true;
    }
    if (!reference) return false;
    if (standalone !== reference) return false;
    return originOf(url, reference) === reference;
  }

  // 绝对 / 协议相对 / 网络路径 URL：必须能与基准 origin 比较且一致
  if (!reference) return false;
  const target = originOf(url, reference);
  return target !== undefined && target === reference;
}
