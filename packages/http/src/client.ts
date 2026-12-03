/**
 * createHttp —— 唯一公开入口。
 *
 * 一次装配完成：
 *   - 会话核心（状态 / 事件 / 持久化 / 刷新 / 启动恢复）
 *   - 两个 axios 实例：http（带认证）与 refreshHttp（不带认证，供刷新回调使用）
 *   - 插件与业务拦截器按固定顺序注册
 *
 * 业务只需要提供三件事：接口配置、刷新回调、登录成功后的标准 token。
 * 拦截器插槽由插件统一注册，业务不需要直接操作 axios 实例：
 *
 *   静态 headers 作为实例 defaults 在拦截器前合并
 *   主实例请求：logger → beforeAuth → api-key → jwt → afterAuth
 *   主实例响应：beforeUnwrap → unwrap → jwt → error-normalizer → logger → afterSettled
 *   刷新实例请求：logger → refreshInterceptors.request
 *   刷新实例响应：beforeUnwrap → unwrap → error-normalizer → logger → afterSettled
 */
import axios from "axios";
import type { AxiosAdapter, AxiosInstance } from "axios";
import type {
  AuthFailure,
  HttpLogger,
  RefreshHandler,
  RefreshWhen,
  RequestInterceptor,
  RequestInterceptorSpec,
  ResponseInterceptor,
  ResponseInterceptorSpec,
} from "./types";
import { Session } from "./session";
import {
  createSessionStorage,
  type SessionStorageOptions,
} from "./storage";
import { createErrorNormalizer } from "./errors";
import { createApiKeyInterceptor, type ApiKeyOptions } from "./plugins/api-key";
import {
  createJwtRequestInterceptor,
  createJwtResponseInterceptor,
} from "./plugins/jwt";
import {
  createUnwrapInterceptor,
  type ResponseUnwrapOptions,
} from "./plugins/unwrap";
import { createLoggerInterceptors } from "./plugins/logger";
import { isAbsoluteRequestUrl, referenceOriginOf } from "./request-origin";
import { warnDev } from "./dev-warning";

export interface HttpInterceptorsOptions {
  request?: {
    /** 认证头写入之前执行 */
    beforeAuth?: RequestInterceptor | RequestInterceptor[];
    /** 认证头写入之后、发送之前执行；重放时 `config._retry === true` */
    afterAuth?: RequestInterceptor | RequestInterceptor[];
  };
  response?: {
    /** 原始响应，早于解包；会看到将被刷新的 401 */
    beforeUnwrap?: ResponseInterceptor | ResponseInterceptor[];
    /** 最终结果：解包后的数据或 NormalizedError */
    afterSettled?: ResponseInterceptor | ResponseInterceptor[];
  };
}

/** refreshHttp 的业务拦截器插槽；刷新实例不挂认证插件，故没有 beforeAuth / afterAuth */
export interface RefreshInterceptorsOptions {
  /** 请求发送前，在日志之后执行 */
  request?: RequestInterceptor | RequestInterceptor[];
  response?: {
    /** 原始响应，早于解包 */
    beforeUnwrap?: ResponseInterceptor | ResponseInterceptor[];
    /** 最终结果：解包后的数据或 NormalizedError */
    afterSettled?: ResponseInterceptor | ResponseInterceptor[];
  };
}

export interface CreateHttpOptions {
  /** 传了 instance 时可省略，默认取实例的 baseURL */
  baseURL?: string;
  timeout?: number;
  headers?: Record<string, string>;
  /** 默认 cookieMode 时自动为 true */
  withCredentials?: boolean;
  /**
   * refreshToken 只存在于 httpOnly cookie。
   * 默认由 `storage.strategy === 'omit'` 推导；不落盘时也可以显式开启。
   */
  cookieMode?: boolean;
  /**
   * 自定义主实例；提供时插件只追加拦截器，不改它的 defaults
   * （显式传入 adapter / headers 时除外）。
   * 同一实例不要共享给 headers 不同的多个客户端，否则静态头会互相覆盖。
   */
  instance?: AxiosInstance;
  /** 自定义刷新实例；提供时插件只追加解包 / 归一化 / 日志拦截器 */
  refreshInstance?: AxiosInstance;
  /** 同时作用于主实例与刷新实例的 adapter（测试 / 特殊传输） */
  adapter?: AxiosAdapter;
  /** false = 不持久化（纯内存） */
  storage?: false | SessionStorageOptions;
  /** 默认启用 JWT 注入；false 可关闭（仅 API Key 场景需同时传 apiKey，否则不注入任何认证头） */
  jwt?: false;
  /**
   * 允许绝对 URL 指向与 baseURL 不同源时仍注入 JWT / API Key。
   * 默认 false：跨域请求不携带任何认证凭据。
   * 可按请求用 `config.allowCrossOriginAuth` 覆盖（优先于本项）。
   */
  allowCrossOriginAuth?: boolean;
  /**
   * 允许非幂等请求（POST / PUT / PATCH / DELETE）在 401 后自动重放。
   * 默认 false：这类请求只刷新 token、不重放，避免重复提交。
   */
  retryOnUnauthorized?: boolean;
  /** 刷新回调；不传则不注册刷新能力 */
  refresh?: RefreshHandler;
  /** 被动刷新判定；默认 HTTP 401 或业务码 401 */
  refreshWhen?: RefreshWhen;
  /** 临近过期主动刷新阈值，默认 60s */
  refreshBeforeExpirationMs?: number;
  /** 刷新超时，默认 10s */
  refreshTimeoutMs?: number;
  /** unauthorized / bootstrap 失败冷却，默认 10s */
  refreshCooldownMs?: number;
  /** proactive 失败冷却，默认 3s */
  proactiveCooldownMs?: number;
  /** API Key 注入；不传则不启用 */
  apiKey?: ApiKeyOptions;
  /** 响应信封适配 */
  unwrap?: ResponseUnwrapOptions;
  /** 请求日志；不传则不记录 */
  logger?: HttpLogger;
  /** 业务拦截器插槽，作用于 http 主实例 */
  interceptors?: HttpInterceptorsOptions;
  /** 业务拦截器插槽，作用于 refreshHttp 刷新实例；不要在此吞掉刷新请求的错误 */
  refreshInterceptors?: RefreshInterceptorsOptions;
}

export interface HttpClient {
  /** 业务请求实例（自动注入认证） */
  http: AxiosInstance;
  /** 无认证实例，刷新回调和特殊请求可直接使用 */
  refreshHttp: AxiosInstance;
  session: Session;
  /** 注销全部拦截器、停止定时器；测试与应用销毁时调用 */
  dispose(): void;
}

interface RequestStep {
  name: string;
  spec: RequestInterceptorSpec;
}

interface ResponseStep {
  name: string;
  spec: ResponseInterceptorSpec;
}

function toRequestSpecs(
  interceptor: RequestInterceptor | RequestInterceptor[] | undefined,
): RequestInterceptorSpec[] {
  if (!interceptor) return [];
  const list = Array.isArray(interceptor) ? interceptor : [interceptor];
  return list.map((item) =>
    typeof item === "function" ? { onFulfilled: item } : item,
  );
}

function toResponseSpecs(
  interceptor: ResponseInterceptor | ResponseInterceptor[] | undefined,
): ResponseInterceptorSpec[] {
  if (!interceptor) return [];
  const list = Array.isArray(interceptor) ? interceptor : [interceptor];
  return list.map((item) =>
    typeof item === "function" ? { onFulfilled: item } : item,
  );
}

function childLogger(
  logger: HttpLogger | undefined,
  scope: string,
): HttpLogger | undefined {
  if (!logger) return undefined;
  return logger.child ? logger.child(scope) : logger;
}

export function createHttp(
  options: CreateHttpOptions,
): HttpClient {
  const storageOptions =
    options.storage === false ? null : (options.storage ?? {});
  const strategy = storageOptions?.strategy ?? "same";
  const cookieMode =
    options.cookieMode ??
    (storageOptions !== null && strategy === "omit");
  const withCredentials = options.withCredentials ?? cookieMode;

  if (!options.instance && !options.baseURL) {
    throw new Error("[createHttp] 未提供 instance 时必须传 baseURL");
  }
  if (
    options.apiKey?.transport === "authorization" &&
    options.jwt !== false
  ) {
    throw new Error(
      "[createHttp] apiKey.transport=\"authorization\" 仅在 jwt: false 时可用",
    );
  }
  // 两个认证插件都没启用时不会注入任何认证头：多数情况是漏传 apiKey，提示一次
  if (options.jwt === false && !options.apiKey) {
    warnDev(
      "已用 jwt: false 关闭 JWT，但没有传入 apiKey：客户端不会向请求注入任何认证头，请求将以匿名方式发出。仅 API Key 接入请同时传 apiKey；无需认证的公开客户端可忽略本提示。",
    );
  }

  const baseURL = options.baseURL ?? options.instance?.defaults.baseURL;
  // 装配期提示只针对配置缺陷：baseURL 本身是绝对 / 协议相对地址却解析不出 origin。
  // 相对 baseURL（如 "/api"）在 node / SSR / 测试环境没有 location 时请求落在当前页源，
  // 属正常配置，不提示；此时也不会发绝对 URL，真实风险由请求期警告兜底。
  // 只提示一次（同文案去重），生产构建不输出，不改变任何注入行为。
  if (
    options.jwt !== false &&
    !options.allowCrossOriginAuth &&
    isAbsoluteRequestUrl(baseURL) &&
    !referenceOriginOf(baseURL)
  ) {
    warnDev(
      "baseURL 是绝对 / 协议相对地址但无法解析出 origin（例如协议相对地址且当前环境没有 location）：绝对 URL 请求会被判定为跨域并跳过认证头注入。请改用带 scheme 的绝对 baseURL，或确认目标可信后开启 allowCrossOriginAuth。",
    );
  }
  const timeout = options.timeout ?? options.instance?.defaults.timeout ?? 15_000;
  const adapter = options.adapter ?? options.instance?.defaults.adapter;
  const storage = storageOptions
    ? createSessionStorage({ ...storageOptions, strategy })
    : null;

  // ── 刷新实例：不挂认证插件，避免 401 递归 ──
  const refreshHttp =
    options.refreshInstance ??
    axios.create({
      baseURL,
      timeout,
      withCredentials,
      ...(adapter ? { adapter } : {}),
    });
  const refreshRequestIds: number[] = [];
  const refreshResponseIds: number[] = [];

  const refreshRequestSteps: RequestStep[] = [];
  const refreshResponseSteps: ResponseStep[] = [];

  const refreshLogger = childLogger(options.logger, "refresh");
  const refreshLoggerInterceptors = refreshLogger
    ? createLoggerInterceptors(refreshLogger)
    : null;
  if (refreshLoggerInterceptors) {
    refreshRequestSteps.push({
      name: "logger",
      spec: refreshLoggerInterceptors.request,
    });
  }

  for (const spec of toRequestSpecs(options.refreshInterceptors?.request)) {
    refreshRequestSteps.push({ name: "business:refreshRequest", spec });
  }

  for (const spec of toResponseSpecs(
    options.refreshInterceptors?.response?.beforeUnwrap,
  )) {
    refreshResponseSteps.push({ name: "business:beforeUnwrap", spec });
  }

  refreshResponseSteps.push({
    name: "unwrap",
    spec: { onFulfilled: createUnwrapInterceptor(options.unwrap) },
  });
  refreshResponseSteps.push({
    name: "error-normalizer",
    spec: { onRejected: createErrorNormalizer() },
  });
  if (refreshLoggerInterceptors) {
    refreshResponseSteps.push({
      name: "logger",
      spec: refreshLoggerInterceptors.response,
    });
  }

  for (const spec of toResponseSpecs(
    options.refreshInterceptors?.response?.afterSettled,
  )) {
    refreshResponseSteps.push({ name: "business:afterSettled", spec });
  }

  // 请求拦截器 LIFO：按执行顺序倒序注册
  for (const step of [...refreshRequestSteps].reverse()) {
    refreshRequestIds.push(
      refreshHttp.interceptors.request.use(
        step.spec.onFulfilled,
        step.spec.onRejected,
      ),
    );
  }
  // 响应拦截器 FIFO：按执行顺序注册
  for (const step of refreshResponseSteps) {
    refreshResponseIds.push(
      refreshHttp.interceptors.response.use(
        step.spec.onFulfilled,
        step.spec.onRejected,
      ),
    );
  }

  // ── 会话核心 ──
  const refresh = options.refresh;
  const session = new Session({
    storage,
    cookieMode,
    refreshTimeoutMs: options.refreshTimeoutMs,
    refreshCooldownMs: options.refreshCooldownMs,
    proactiveCooldownMs: options.proactiveCooldownMs,
    refresh: refresh
      ? (refreshToken, signal, reason) =>
          refresh({ http: refreshHttp, refreshToken, signal, reason })
      : undefined,
  });

  // ── 主实例 ──
  const http =
    options.instance ??
    axios.create({
      baseURL,
      timeout,
      withCredentials,
      ...(options.headers ? { headers: options.headers } : {}),
      ...(adapter ? { adapter } : {}),
    });
  // 自定义实例：显式传入的 adapter / 静态 headers 写入 defaults；
  // 请求级同名头会在 axios merge 时覆盖它们。
  if (options.instance) {
    if (options.adapter) options.instance.defaults.adapter = options.adapter;
    if (options.headers) {
      Object.assign(
        options.instance.defaults.headers.common,
        options.headers,
      );
    }
  }

  const requestSteps: RequestStep[] = [];
  const responseSteps: ResponseStep[] = [];

  const loggerInterceptors = options.logger
    ? createLoggerInterceptors(options.logger)
    : null;
  if (loggerInterceptors) {
    requestSteps.push({ name: "logger", spec: loggerInterceptors.request });
  }

  for (const spec of toRequestSpecs(
    options.interceptors?.request?.beforeAuth,
  )) {
    requestSteps.push({ name: "business:beforeAuth", spec });
  }

  if (options.apiKey) {
    requestSteps.push({
      name: "api-key",
      spec: {
        onFulfilled: createApiKeyInterceptor(
          options.apiKey,
          options.allowCrossOriginAuth,
        ),
      },
    });
  }

  if (options.jwt !== false) {
    requestSteps.push({
      name: "jwt",
      spec: {
        onFulfilled: createJwtRequestInterceptor(
          session,
          options.refreshBeforeExpirationMs,
          options.allowCrossOriginAuth,
        ),
      },
    });
  }

  for (const spec of toRequestSpecs(
    options.interceptors?.request?.afterAuth,
  )) {
    requestSteps.push({ name: "business:afterAuth", spec });
  }

  for (const spec of toResponseSpecs(
    options.interceptors?.response?.beforeUnwrap,
  )) {
    responseSteps.push({ name: "business:beforeUnwrap", spec });
  }

  responseSteps.push({
    name: "unwrap",
    spec: { onFulfilled: createUnwrapInterceptor(options.unwrap) },
  });

  if (options.jwt !== false && refresh) {
    responseSteps.push({
      name: "jwt",
      spec: {
        onRejected: createJwtResponseInterceptor(http, session, {
          refreshWhen: options.refreshWhen,
          allowCrossOriginAuth: options.allowCrossOriginAuth,
          retryOnUnauthorized: options.retryOnUnauthorized,
        }),
      },
    });
  }

  responseSteps.push({
    name: "error-normalizer",
    spec: { onRejected: createErrorNormalizer() },
  });

  if (loggerInterceptors) {
    responseSteps.push({ name: "logger", spec: loggerInterceptors.response });
  }

  for (const spec of toResponseSpecs(
    options.interceptors?.response?.afterSettled,
  )) {
    responseSteps.push({ name: "business:afterSettled", spec });
  }

  // 请求拦截器 LIFO：按执行顺序倒序注册
  const requestIds: number[] = [];
  for (const step of [...requestSteps].reverse()) {
    requestIds.push(
      http.interceptors.request.use(
        step.spec.onFulfilled,
        step.spec.onRejected,
      ),
    );
  }
  // 响应拦截器 FIFO：按执行顺序注册
  const responseIds: number[] = [];
  for (const step of responseSteps) {
    responseIds.push(
      http.interceptors.response.use(
        step.spec.onFulfilled,
        step.spec.onRejected,
      ),
    );
  }

  return {
    http,
    refreshHttp,
    session,
    dispose() {
      for (const id of requestIds) http.interceptors.request.eject(id);
      for (const id of responseIds) http.interceptors.response.eject(id);
      for (const id of refreshRequestIds) {
        refreshHttp.interceptors.request.eject(id);
      }
      for (const id of refreshResponseIds) {
        refreshHttp.interceptors.response.eject(id);
      }
      session.dispose();
    },
  };
}

export type { AuthFailure };
