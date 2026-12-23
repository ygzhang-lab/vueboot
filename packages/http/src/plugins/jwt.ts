/**
 * JWT 认证：
 * - 请求阶段：注入 Authorization；临近过期时先主动刷新
 * - 响应阶段：默认 HTTP 401 / 业务码 401 触发刷新并重放（可用 refreshWhen 定制）
 *
 * 重放依赖 `_retry` 与 `_tokenVersion`：
 * - 并发 401 时，若其他请求已经刷新过 token，直接用新 token 重放
 * - 每个请求最多重放一次
 */
import type {
  AxiosError,
  AxiosInstance,
  InternalAxiosRequestConfig,
} from "axios";
import type {
  AuthFailure,
  RefreshWhen,
  RequestFulfilled,
  ResponseCode,
  ResponseRejected,
} from "../types";
import type { Session } from "../session";
import {
  isAbsoluteRequestUrl,
  isSameOriginRequest,
  type RequestOriginConfig,
} from "../request-origin";
import { warnDev } from "../dev-warning";
import { hasControlChars } from "../header-safety";
import { isResponseCode } from "./unwrap";

export interface JwtOptions {
  /** 被动刷新判定；默认 HTTP 401 或业务码 401 */
  refreshWhen?: RefreshWhen;
  /** 临近过期多少毫秒时主动刷新，默认 60s */
  refreshBeforeExpirationMs?: number;
  /** 允许向跨域绝对 URL 注入认证头，默认 false */
  allowCrossOriginAuth?: boolean;
  /** 允许非幂等请求在 401 后自动重放，默认 false */
  retryOnUnauthorized?: boolean;
  /** 内部：重放链完成最终结算后登记结果，供外层 logger / afterSettled 去重 */
  markReplayedResult?: (value: unknown) => void;
}

type BusinessFailure = Error & {
  __business__?: boolean;
  code?: unknown;
  raw?: unknown;
  config?: InternalAxiosRequestConfig;
};

const DEFAULT_STATUSES = [401] as const;
const DEFAULT_CODES: readonly ResponseCode[] = [401];

const IDEMPOTENT_METHODS: ReadonlySet<string> = new Set([
  "get",
  "head",
  "options",
]);

/** 流式 body 被传输层消费后无法再次发送，重放只会抛 "stream is locked" */
function isReplayableData(data: unknown): boolean {
  if (data === undefined || data === null) return true;
  if (typeof ReadableStream !== "undefined" && data instanceof ReadableStream) {
    return false;
  }
  const nodeStream = data as { pipe?: unknown; read?: unknown };
  return !(
    typeof nodeStream.pipe === "function" &&
    typeof nodeStream.read === "function"
  );
}

function isBusinessFailure(error: unknown): error is BusinessFailure {
  return (
    error !== null &&
    typeof error === "object" &&
    (error as BusinessFailure).__business__ === true
  );
}

function readBusinessCode(error: unknown): ResponseCode | undefined {
  if (!isBusinessFailure(error)) return undefined;
  return isResponseCode(error.code) ? error.code : undefined;
}

function toFailureContext(
  error: unknown,
  config: InternalAxiosRequestConfig,
): AuthFailure {
  const business = isBusinessFailure(error);
  const axiosError = error as AxiosError;
  return {
    status: axiosError.response?.status,
    code: business ? readBusinessCode(error) : undefined,
    message:
      error instanceof Error && error.message
        ? error.message
        : "Request failed",
    data: business ? error.raw : axiosError.response?.data,
    config,
  };
}

function defaultRefreshWhen(failure: AuthFailure): boolean {
  const matches = (value: ResponseCode | number | undefined, candidates: readonly (number | ResponseCode)[]) =>
    value !== undefined &&
    candidates.some((candidate) => String(candidate) === String(value));
  return (
    matches(failure.status, DEFAULT_STATUSES) ||
    matches(failure.code, DEFAULT_CODES)
  );
}

/** 删除 AxiosHeaders 上的 Authorization（重放时清理旧认证头） */
function deleteAuthorization(headers: InternalAxiosRequestConfig["headers"]): void {
  try {
    headers?.delete?.("Authorization");
  } catch {
    /* 自定义 headers 形状不支持 delete 时忽略 */
  }
}

export function createJwtRequestInterceptor(
  session: Session,
  refreshBeforeExpirationMs = 60_000,
  allowCrossOriginAuth = false,
  isSameOrigin: (config: RequestOriginConfig) => boolean = isSameOriginRequest,
): RequestFulfilled {
  return async (config) => {
    if (config.skipAuth === true) return config;
    // 绝对 URL 会绕过 baseURL；跨域时既不注入 token，也不记录版本
    // 请求级开关优先于实例级配置；只认严格 boolean，避免真值字符串误放行
    const allowCrossOrigin =
      (config.allowCrossOriginAuth ?? allowCrossOriginAuth) === true;
    if (!allowCrossOrigin && !isSameOrigin(config)) {
      // 只在实际会携带凭据时提示：匿名 / 公开请求被跳过是预期行为
      if (!isAbsoluteRequestUrl(config.baseURL) && session.getAccessToken()) {
        warnDev(
          "Cross-origin absolute URL did not receive auth headers: baseURL is not absolute, so the reference origin can only come from location. Set an absolute baseURL on the instance, or enable allowCrossOriginAuth once the target is trusted.",
        );
      }
      return config;
    }

    let token = session.getAccessToken();
    if (
      token &&
      session.isExpiringSoon(refreshBeforeExpirationMs) &&
      !session.isCoolingDown("proactive")
    ) {
      try {
        token = (await session.refresh("proactive")).accessToken;
      } catch {
        // 刷新失败时以当前状态为准；已被登出清空时不能继续用旧 token
        token = session.getAccessToken();
      }
    }

    if (token) {
      const tokenType = session.getTokenType();
      // 含 CR / LF 等控制字符的凭据拒绝写入请求头，避免旧版 axios / 自定义 adapter 下 CRLF 注入
      if (hasControlChars(token) || hasControlChars(tokenType)) {
        warnDev(
          "Session token or tokenType contains control characters; the Authorization header was not injected. Fix the token source and log in or refresh again.",
        );
        // 重放时保留旧头同样不安全：移除已有 Authorization，按匿名请求发送
        if (config._retry === true) deleteAuthorization(config.headers);
      } else {
        config.headers.set("Authorization", `${tokenType} ${token}`);
      }
    } else if (config._retry === true) {
      // 重放前会话已登出 / 清空：不保留上一次尝试残留的 Authorization
      deleteAuthorization(config.headers);
    }
    config._tokenVersion = session.getVersion();
    config._sessionId = session.getSessionId();
    // 未绑定 sessionId 的请求（如 cookieMode 冷启动）只有在发出时确实没有
    // 任何认证头的情况下，才允许跟随刷新后的新会话重放。
    // 静态 / 请求级 Authorization 也算"已认证"，避免被会话 token 替换。
    config._authedAtSend = Boolean(config.headers.get("Authorization"));
    return config;
  };
}

export function createJwtResponseInterceptor(
  instance: AxiosInstance,
  session: Session,
  options: JwtOptions = {},
  isSameOrigin: (config: RequestOriginConfig) => boolean = isSameOriginRequest,
): ResponseRejected {
  const refreshWhen = options.refreshWhen ?? defaultRefreshWhen;
  const markReplayedResult = options.markReplayedResult ?? (() => {});

  /** 重放完整链路；等内层链（含 logger / afterSettled）结算完成后再标记结果 */
  const replay = (config: InternalAxiosRequestConfig) =>
    instance(config).then(
      (response) => {
        markReplayedResult(response);
        return response;
      },
      (error) => {
        markReplayedResult(error);
        return Promise.reject(error);
      },
    );

  return async (rawError: unknown) => {
    const error = rawError as AxiosError & { config?: InternalAxiosRequestConfig };
    let config: InternalAxiosRequestConfig | undefined;
    try {
      config = error.config;
    } catch {
      // 错误对象是 Proxy / 抛错 getter：无法读取配置，保留原始错误交给归一化兜底
      return Promise.reject(rawError);
    }
    if (
      !config ||
      config.skipAuth === true ||
      config.skipRefresh === true ||
      config._retry === true
    ) {
      return Promise.reject(rawError);
    }
    // 跨域失败与本地会话无关：不刷新、不重放
    // 请求级开关优先于实例级配置
    if (
      (config.allowCrossOriginAuth ?? options.allowCrossOriginAuth ?? false) !==
        true &&
      !isSameOrigin(config)
    ) {
      return Promise.reject(rawError);
    }

    // 只有「拿到了响应」的失败才可能是认证失效：
    // 网络错误 / 超时 / 取消不进入 refreshWhen，避免自定义判定误触发刷新。
    let business = false;
    let hasResponse = false;
    try {
      business = isBusinessFailure(rawError);
      hasResponse = Boolean(error.response);
    } catch {
      return Promise.reject(rawError);
    }
    if (!business && !hasResponse) {
      return Promise.reject(rawError);
    }

    let context: AuthFailure;
    try {
      context = toFailureContext(rawError, config);
    } catch {
      return Promise.reject(rawError);
    }
    let shouldRefresh = false;
    try {
      // 契约是 boolean | Promise<boolean>：只认严格的 true，
      // 避免回调返回真值字符串（如 "false"）时误触发刷新。
      shouldRefresh = (await refreshWhen(context)) === true;
    } catch {
      // 判定回调异常不覆盖原始错误
      shouldRefresh = false;
    }
    if (!shouldRefresh) return Promise.reject(rawError);

    config._retry = true;

    const method = (config.method ?? "get").toLowerCase();
    const canReplay =
      IDEMPOTENT_METHODS.has(method) ||
      (config.retryUnauthorized ?? options.retryOnUnauthorized ?? false) ===
        true;
    const bodyReplayable =
      isReplayableData(config.data) && !config.signal?.aborted;
    const sameSession = (): boolean => {
      if (config._sessionId !== undefined) {
        return session.getSessionId() === config._sessionId;
      }
      // 冷启动请求发出时没有绑定会话：只有确实未携带 token 的请求才能
      // 跟随刷新后的新会话重放；旧快照带 token 的请求保守放弃重放。
      return !config._authedAtSend;
    };

    // 会话代际已变化（登出 / 重新登录 / 其他请求已刷新）：
    // 这里不能再发起刷新，否则可能把刚登出的会话恢复，或重复刷新。
    if (
      config._tokenVersion !== undefined &&
      config._tokenVersion !== session.getVersion()
    ) {
      if (!canReplay) return Promise.reject(rawError);
      const latest = session.getAccessToken();
      // 版本变化但没有可用 token：说明会话已被登出 / 外部清空。
      // 会话标识变化说明换了一次登录，旧请求不能再带着新账号的 token 重放。
      if (!latest || !sameSession() || !bodyReplayable) {
        return Promise.reject(rawError);
      }
      // 不在此预写 Authorization：重放会重新经过请求拦截器，
      // 由请求段在真正发送前按最新会话注入，避免登出 / 切号竞态期间残留旧头
      return replay(config);
    }

    if (!canReplay) {
      // 版本未变化，说明仍是请求发出时的会话。
      // 默认规则命中的业务码 401 更像业务拒绝，不据此刷新会话；
      // HTTP 401 或业务显式配置的 refreshWhen 仍刷新 token，只是不重放，
      // 避免非幂等请求重复提交。
      if (!isBusinessFailure(rawError) || options.refreshWhen !== undefined) {
        try {
          await session.refresh("unauthorized");
        } catch {
          /* 保留原始错误 */
        }
      }
      return Promise.reject(rawError);
    }

    try {
      const snapshot = await session.refresh("unauthorized");
      // 刷新期间会话被登出 / 跨 tab 清空时，refresh 会返回空快照；
      // 此时不能用 "Bearer undefined" 重放。
      if (!snapshot.accessToken) return Promise.reject(rawError);
      // 刷新期间切换了账号或 body 不可二次发送：保留原始错误
      if (!sameSession() || !bodyReplayable) return Promise.reject(rawError);
      // 同上：由请求段统一注入，避免登出 / 切号竞态期间发出预写 token
      return replay(config);
    } catch {
      // 保留原始错误，交给错误归一化
      return Promise.reject(rawError);
    }
  };
}
