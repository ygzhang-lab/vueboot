/**
 * API Key 注入：默认写入自定义头（X-Api-Key），或写入 Authorization
 * （仅在未启用 JWT 时可用，由 createHttp 校验）。
 *
 * 请求级 `skipApiKey: true` 可跳过注入。
 */
import type { RequestFulfilled } from "../types";
import {
  isSameOriginRequest,
  type RequestOriginConfig,
} from "../request-origin";
import { hasControlChars, isValidHeaderName } from "../header-safety";
import { warnDev } from "../dev-warning";

export type ApiKeyTransport = "header" | "authorization";

export interface ApiKeyOptions {
  getApiKey: () => string | undefined | Promise<string | undefined>;
  /** 默认 'header' */
  transport?: ApiKeyTransport;
  /** transport = 'header' 时的头名称，默认 'X-Api-Key' */
  headerName?: string;
  /** transport = 'authorization' 时的前缀，默认空字符串 */
  authorizationScheme?: string;
}

export function createApiKeyInterceptor(
  options: ApiKeyOptions,
  allowCrossOriginAuth = false,
  isSameOrigin: (config: RequestOriginConfig) => boolean = isSameOriginRequest,
): RequestFulfilled {
  const {
    getApiKey,
    transport = "header",
    headerName = "X-Api-Key",
    authorizationScheme = "",
  } = options;

  return async (config) => {
    // 请求级开关按契约只认严格 boolean，避免 "false" 这类真值字符串误跳过注入
    if (config.skipApiKey === true) return config;
    // 跨域绝对 URL 不注入，避免把 API Key 发给第三方主机；
    // 请求级开关优先于实例级配置
    const allowCrossOrigin =
      (config.allowCrossOriginAuth ?? allowCrossOriginAuth) === true;
    if (!allowCrossOrigin && !isSameOrigin(config)) return config;
    const key = await getApiKey();
    // 契约是 string | undefined：数字 / 对象等脏值不注入，避免写出非法请求头
    if (typeof key !== "string" || !key) return config;
    if (hasControlChars(key)) {
      warnDev(
        "API key contains control characters; the auth header was not injected. Fix the API key source.",
      );
      return config;
    }
    if (transport === "authorization") {
      if (hasControlChars(authorizationScheme)) {
        warnDev(
          "apiKey.authorizationScheme contains control characters; the Authorization header was not injected.",
        );
        return config;
      }
      config.headers.set(
        "Authorization",
        authorizationScheme ? `${authorizationScheme} ${key}` : key,
      );
    } else {
      if (!isValidHeaderName(headerName)) {
        warnDev(
          "apiKey.headerName is not a valid HTTP header name (RFC 7230 token); the API key header was not injected.",
        );
        return config;
      }
      config.headers.set(headerName, key);
    }
    return config;
  };
}
