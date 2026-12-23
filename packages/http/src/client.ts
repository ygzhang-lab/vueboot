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
import type {
  AxiosAdapter,
  AxiosInstance,
  AxiosRequestConfig,
} from "axios";
import type {
  AuthFailure,
  HttpLogger,
  RefreshHandler,
  RefreshReason,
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
import {
  createRequestOriginChecker,
  isAbsoluteRequestUrl,
  referenceOriginOf,
} from "./request-origin";
import { warnDev } from "./dev-warning";
import { hasControlChars, isValidHeaderName } from "./header-safety";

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
  /**
   * invalid / refresh-failed 的 `recoverable` 判定；见 `SessionOptions.isRecoverableError`。
   * 默认：unauthorized 失败 → false；客户端主动刷新的 network / timeout / HTTP >= 500 → true。
   */
  isRecoverableError?: (
    error: unknown,
    reasons: readonly RefreshReason[],
  ) => boolean;
  /**
   * 跨 tab 刷新互斥的 Web Locks 名称；`false` 关闭。
   * 默认按 `storage.key` 派生为 `vueboot:http:refresh:<key>`；
   * `storage: false`（不持久化）时默认关闭。
   */
  refreshLockName?: string | false;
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 只做布尔判断，不用类型谓词，避免把已声明类型的配置对象收窄成 Record */
function isObjectLike(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 非负有限数；0 是合法值（例如 refreshTimeoutMs: 0 关闭超时定时器） */
function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}


/**
 * 拦截器插槽支持：函数、函数数组、`{ onFulfilled, onRejected }` 对象。
 * 非法条目必须在装配期以 TypeError 拒绝，不能等到请求 / 响应阶段才炸。
 */
function toSpecs<T extends RequestInterceptorSpec | ResponseInterceptorSpec>(
  interceptor: unknown,
  label: string,
): T[] {
  if (interceptor === undefined || interceptor === null) return [];
  const list = Array.isArray(interceptor) ? interceptor : [interceptor];
  return list.map((item, index) => {
    if (typeof item === "function") {
      return { onFulfilled: item } as T;
    }
    if (
      isRecord(item) &&
      (item.onFulfilled === undefined ||
        typeof item.onFulfilled === "function") &&
      (item.onRejected === undefined ||
        typeof item.onRejected === "function")
    ) {
      return item as T;
    }
    throw new TypeError(
      `[createHttp] ${label}[${index}] must be a function or { onFulfilled, onRejected } object`,
    );
  });
}

function toRequestSpecs(
  interceptor: RequestInterceptor | RequestInterceptor[] | undefined,
  label = "interceptors.request",
): RequestInterceptorSpec[] {
  return toSpecs<RequestInterceptorSpec>(interceptor, label);
}

function toResponseSpecs(
  interceptor: ResponseInterceptor | ResponseInterceptor[] | undefined,
  label = "interceptors.response",
): ResponseInterceptorSpec[] {
  return toSpecs<ResponseInterceptorSpec>(interceptor, label);
}

type SettledTracker = WeakSet<object>;

/** 可被 WeakSet 追踪的结算结果（AxiosResponse / Error 等对象） */
function isSettledTrackable(value: unknown): value is object {
  return (
    (typeof value === "object" && value !== null) ||
    typeof value === "function"
  );
}

function markSettledValue(tracker: SettledTracker, value: unknown): void {
  if (isSettledTrackable(value)) tracker.add(value);
}

function isSettledValue(tracker: SettledTracker, value: unknown): boolean {
  return isSettledTrackable(value) && tracker.has(value);
}

/**
 * 重放时内层链已经完成最终结算；外层的 logger / afterSettled 需要跳过，
 * 避免同一最终结果被回调两次。跳过时保持原有成功值 / 拒绝传递。
 */
function skipSettledResponseSpec(
  spec: ResponseInterceptorSpec,
  tracker: SettledTracker,
): ResponseInterceptorSpec {
  const wrapped: ResponseInterceptorSpec = {};
  if (spec.onFulfilled) {
    const onFulfilled = spec.onFulfilled;
    wrapped.onFulfilled = (response) =>
      isSettledValue(tracker, response) ? response : onFulfilled(response);
  }
  if (spec.onRejected) {
    const onRejected = spec.onRejected;
    wrapped.onRejected = (error) =>
      isSettledValue(tracker, error) ? Promise.reject(error) : onRejected(error);
  }
  return wrapped;
}

/**
 * 错误归一化保持幂等；若重放内层 afterSettled 抛出了新的原始错误，
 * 外层归一化会生成新对象，这里把「已结算」标记传递到归一化结果上。
 */
function createTrackedErrorNormalizerSpec(
  tracker: SettledTracker,
): ResponseInterceptorSpec {
  const normalizeError = createErrorNormalizer();
  return {
    onRejected: async (error) => {
      const alreadySettled = isSettledValue(tracker, error);
      try {
        return await normalizeError(error);
      } catch (normalized) {
        if (alreadySettled) markSettledValue(tracker, normalized);
        throw normalized;
      }
    },
  };
}

/** 执行形状断言；嵌套对象读取抛出的非文档化异常统一转成带路径的 TypeError */
function runAssertion(check: () => void, label: string): void {
  try {
    check();
  } catch (error) {
    if (
      error instanceof TypeError &&
      error.message.startsWith("[createHttp]")
    ) {
      throw error;
    }
    throw new TypeError(
      `[createHttp] failed to read ${label}; please pass a plain object`,
    );
  }
}

function assertAxiosInstance(value: unknown, label: string): void {
  const candidate = value as {
    defaults?: unknown;
    interceptors?: {
      request?: { use?: unknown };
      response?: { use?: unknown };
    };
  };
  if (
    (typeof value !== "function" && !isRecord(value)) ||
    !isRecord(candidate.defaults) ||
    typeof candidate.interceptors?.request?.use !== "function" ||
    typeof candidate.interceptors?.response?.use !== "function"
  ) {
    throw new TypeError(
      `[createHttp] ${label} must be an AxiosInstance (with defaults and interceptors)`,
    );
  }
}

/** 原生 Web Storage 形状：三个方法都是函数；属性读取异常按非法处理 */
function isStorageLike(value: unknown): value is Storage {
  if (value === null || typeof value !== "object") return false;
  try {
    const store = value as Partial<Storage>;
    return (
      typeof store.getItem === "function" &&
      typeof store.setItem === "function" &&
      typeof store.removeItem === "function"
    );
  } catch {
    return false;
  }
}

/** 信封适配选项：回调和字段形状在装配期校验，避免响应阶段才炸 */
function assertUnwrapOptions(value: unknown): void {
  if (!isObjectLike(value)) {
    throw new TypeError("[createHttp] unwrap must be an object");
  }
  const options = value as {
    isSuccess?: unknown;
    adapter?: unknown;
    fields?: unknown;
  };
  if (options.isSuccess !== undefined && typeof options.isSuccess !== "function") {
    throw new TypeError("[createHttp] unwrap.isSuccess must be a function");
  }
  if (options.adapter !== undefined && typeof options.adapter !== "function") {
    throw new TypeError("[createHttp] unwrap.adapter must be a function");
  }
  if (options.fields !== undefined) {
    if (!isRecord(options.fields)) {
      throw new TypeError("[createHttp] unwrap.fields must be an object");
    }
    for (const key of ["code", "message", "data"] as const) {
      const field = options.fields[key];
      if (field === undefined) continue;
      const valid =
        typeof field === "string" ||
        (Array.isArray(field) &&
          field.every((item) => typeof item === "string"));
      if (!valid) {
        throw new TypeError(
          `[createHttp] unwrap.fields.${key} must be a string or an array of strings`,
        );
      }
    }
  }
}

function assertStorageOptions(value: unknown): void {
  const options = value as {
    key?: unknown;
    refreshKey?: unknown;
    maxAgeMs?: unknown;
    strategy?: unknown;
    serializer?: unknown;
    storage?: unknown;
  };
  if (options.key !== undefined && typeof options.key !== "string") {
    throw new TypeError("[createHttp] storage.key must be a string");
  }
  if (typeof options.key === "string" && options.key.length === 0) {
    throw new TypeError("[createHttp] storage.key must be a non-empty string");
  }
  if (
    options.refreshKey !== undefined &&
    typeof options.refreshKey !== "string"
  ) {
    throw new TypeError("[createHttp] storage.refreshKey must be a string");
  }
  if (
    typeof options.refreshKey === "string" &&
    options.refreshKey.length === 0
  ) {
    throw new TypeError("[createHttp] storage.refreshKey must be a non-empty string");
  }
  if (options.storage !== undefined && !isStorageLike(options.storage)) {
    throw new TypeError(
      "[createHttp] storage.storage must implement getItem / setItem / removeItem",
    );
  }
  if (
    options.maxAgeMs !== undefined &&
    !isNonNegativeNumber(options.maxAgeMs)
  ) {
    throw new TypeError(
      "[createHttp] storage.maxAgeMs must be a non-negative finite number",
    );
  }
  if (
    options.strategy !== undefined &&
    options.strategy !== "same" &&
    options.strategy !== "omit" &&
    options.strategy !== "separate"
  ) {
    throw new TypeError(
      '[createHttp] storage.strategy must be "same" / "omit" / "separate"',
    );
  }
  if (options.serializer !== undefined) {
    const serializer = options.serializer as {
      serialize?: unknown;
      deserialize?: unknown;
    };
    if (
      !isRecord(serializer) ||
      typeof serializer.serialize !== "function" ||
      typeof serializer.deserialize !== "function"
    ) {
      throw new TypeError(
        "[createHttp] storage.serializer must implement serialize / deserialize",
      );
    }
  }
}

function assertApiKeyOptions(value: unknown): void {
  const options = value as {
    getApiKey?: unknown;
    transport?: unknown;
    headerName?: unknown;
    authorizationScheme?: unknown;
  };
  if (!isRecord(value) || typeof options.getApiKey !== "function") {
    throw new TypeError("[createHttp] apiKey.getApiKey must be a function");
  }
  if (
    options.transport !== undefined &&
    options.transport !== "header" &&
    options.transport !== "authorization"
  ) {
    throw new TypeError(
      '[createHttp] apiKey.transport must be "header" or "authorization"',
    );
  }
  if (
    options.headerName !== undefined &&
    (typeof options.headerName !== "string" || !options.headerName)
  ) {
    throw new TypeError("[createHttp] apiKey.headerName must be a non-empty string");
  }
  if (
    options.authorizationScheme !== undefined &&
    typeof options.authorizationScheme !== "string"
  ) {
    throw new TypeError("[createHttp] apiKey.authorizationScheme must be a string");
  }
  if (
    typeof options.headerName === "string" &&
    options.headerName &&
    !isValidHeaderName(options.headerName)
  ) {
    warnDev(
      "apiKey.headerName is not a valid HTTP header name (RFC 7230 token); the API key header will not be injected.",
    );
  }
  if (
    typeof options.authorizationScheme === "string" &&
    hasControlChars(options.authorizationScheme)
  ) {
    warnDev(
      "apiKey.authorizationScheme contains control characters; the Authorization header will not be injected.",
    );
  }
}

function assertLogger(value: unknown): void {
  const logger = value as Record<string, unknown>;
  if (
    !isRecord(value) ||
    typeof logger.debug !== "function" ||
    typeof logger.info !== "function" ||
    typeof logger.warn !== "function" ||
    typeof logger.error !== "function" ||
    (logger.child !== undefined && typeof logger.child !== "function")
  ) {
    throw new TypeError(
      "[createHttp] logger must implement debug / info / warn / error (optional child must be a function)",
    );
  }
}

function childLogger(
  logger: HttpLogger | undefined,
  scope: string,
): HttpLogger | undefined {
  if (!logger) return undefined;
  return logger.child ? logger.child(scope) : logger;
}

/** 已挂载拦截器的自定义实例：重复 createHttp 共用同一实例时给出开发期告警 */
const mountedInstances = new WeakSet<object>();

/** 跨源 HTTP 重定向默认必须剥离的认证类头（Node / SSR 下由 beforeRedirect 兜底） */
const DEFAULT_SENSITIVE_REDIRECT_HEADERS = [
  "authorization",
  "cookie",
  "proxy-authorization",
  "x-api-key",
] as const;

function originOfUrlText(value: unknown): string | undefined {
  if (typeof value !== "string" || !value) return undefined;
  try {
    const parsed = new URL(value);
    return parsed.origin !== "null" ? parsed.origin : undefined;
  } catch {
    return undefined;
  }
}

interface RedirectGuard {
  sensitiveHeaders: string[];
  beforeRedirect: NonNullable<AxiosRequestConfig["beforeRedirect"]>;
}

/**
 * 构造 Node/SSR 重定向防护：
 * - `sensitiveHeaders` 告知 axios（>= 1.18）跨源重定向剥离自定义认证头（如 X-Api-Key）
 * - `beforeRedirect` 在旧版 axios 下兜底，目标 origin 与当前请求不同（或无法判定）时
 *   清理 Authorization / Cookie / API Key 头及静态配置头，避免凭据随 3xx 跨域转发
 */
function createRedirectGuard(extraHeaderNames: Array<string | undefined>): RedirectGuard {
  const sensitive = new Set<string>(
    DEFAULT_SENSITIVE_REDIRECT_HEADERS.map((name) => name.toLowerCase()),
  );
  for (const name of extraHeaderNames) {
    if (typeof name === "string" && name) sensitive.add(name.toLowerCase());
  }
  const strip = (headers: unknown): void => {
    if (!headers || typeof headers !== "object") return;
    const target = headers as Record<string, unknown>;
    for (const key of Object.keys(target)) {
      if (sensitive.has(key.toLowerCase())) delete target[key];
    }
  };
  const beforeRedirect: NonNullable<AxiosRequestConfig["beforeRedirect"]> = (
    options,
    _responseDetails,
    requestDetails,
  ) => {
    const targetOrigin =
      originOfUrlText(
        typeof options.href === "string" ? options.href : undefined,
      ) ??
      originOfUrlText(
        typeof options.protocol === "string" &&
          typeof options.host === "string"
          ? `${options.protocol}//${options.host}`
          : undefined,
      );
    const currentOrigin = originOfUrlText(requestDetails?.url);
    if (!targetOrigin || !currentOrigin || targetOrigin !== currentOrigin) {
      strip(options.headers);
    }
  };
  return { sensitiveHeaders: [...sensitive], beforeRedirect };
}

/** 给自定义 axios 实例补齐重定向防护（不覆盖调用方已显式配置的值） */
function applyRedirectGuard(instance: AxiosInstance, guard: RedirectGuard): void {
  const defaults = instance.defaults as AxiosRequestConfig & {
    sensitiveHeaders?: unknown;
    beforeRedirect?: unknown;
  };
  if (defaults.sensitiveHeaders === undefined) {
    defaults.sensitiveHeaders = guard.sensitiveHeaders;
  }
  const existing = defaults.beforeRedirect;
  defaults.beforeRedirect = (options, responseDetails, requestDetails) => {
    guard.beforeRedirect(options, responseDetails, requestDetails);
    if (typeof existing === "function") {
      existing(options, responseDetails, requestDetails);
    }
  };
}

const CREATE_HTTP_OPTION_KEYS = [
  "baseURL",
  "timeout",
  "headers",
  "withCredentials",
  "cookieMode",
  "instance",
  "refreshInstance",
  "adapter",
  "storage",
  "jwt",
  "allowCrossOriginAuth",
  "retryOnUnauthorized",
  "refresh",
  "refreshWhen",
  "refreshBeforeExpirationMs",
  "refreshTimeoutMs",
  "refreshCooldownMs",
  "proactiveCooldownMs",
  "isRecoverableError",
  "refreshLockName",
  "apiKey",
  "unwrap",
  "logger",
  "interceptors",
  "refreshInterceptors",
] as const;

/**
 * 一次性读取并浅拷贝配置：Proxy / 抛错 getter 在这里统一转成文档化 TypeError，
 * 后续校验与装配不再直接触碰调用方对象。
 */
function readCreateHttpOptions(input: unknown): CreateHttpOptions {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("[createHttp] options must be an object");
  }
  try {
    const source = input as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    // 无条件读取每个已知键：既完成拷贝，也让 Proxy / 抛错 getter 在这里暴露。
    for (const key of CREATE_HTTP_OPTION_KEYS) {
      result[key] = source[key];
    }
    return result as CreateHttpOptions;
  } catch {
    throw new TypeError("[createHttp] failed to read options; please pass a plain object");
  }
}

/** 记录自定义实例首次挂载；同一实例被多个 createHttp 复用时告警并返回 true */
function mountCustomInstance(instance: AxiosInstance): boolean {
  if (mountedInstances.has(instance)) {
    warnDev(
      "The provided AxiosInstance is already mounted by another createHttp client: interceptors will be installed again. Use a separate axios instance per client.",
    );
    return true;
  }
  mountedInstances.add(instance);
  return false;
}

/**
 * 装配状态化 HTTP 客户端。
 *
 * 一次创建会话核心、主实例、刷新实例，并按固定顺序注册插件与业务拦截器。
 *
 * @param options 客户端配置；必须是对象，非法字段在装配期抛带路径的 `TypeError`
 * @returns `{ http, refreshHttp, session, dispose }`
 * @throws {TypeError} options / headers 值 / 插槽 / unwrap / storage 等配置非法
 * @throws {Error} 未提供 `instance` 且缺少 `baseURL`，或认证插件组合冲突
 *
 * @example
 * ```ts
 * const client = createHttp({
 *   baseURL: "/api",
 *   refresh: async ({ http, refreshToken }) => {
 *     const { data } = await http.post("/auth/refresh", { refreshToken });
 *     return data;
 *   },
 * });
 * await client.session.restore();
 * ```
 */
export function createHttp(
  optionsInput: CreateHttpOptions,
): HttpClient {
  // 公共入口在实现前校验入参：JS 调用方传 null / 非对象时给出明确 TypeError，
  // 而不是在读取 options.storage 时抛出难以定位的原生 TypeError。
  const options = readCreateHttpOptions(optionsInput);
  if (options.baseURL !== undefined && typeof options.baseURL !== "string") {
    throw new TypeError("[createHttp] baseURL must be a string");
  }
  if (options.timeout !== undefined && !isNonNegativeNumber(options.timeout)) {
    throw new TypeError("[createHttp] timeout must be a non-negative finite number");
  }
  for (const key of [
    "refreshBeforeExpirationMs",
    "refreshTimeoutMs",
    "refreshCooldownMs",
    "proactiveCooldownMs",
  ] as const) {
    if (options[key] !== undefined && !isNonNegativeNumber(options[key])) {
      throw new TypeError(`[createHttp] ${key} must be a non-negative finite number`);
    }
  }
  for (const key of [
    "withCredentials",
    "cookieMode",
    "jwt",
    "allowCrossOriginAuth",
    "retryOnUnauthorized",
  ] as const) {
    if (options[key] !== undefined && typeof options[key] !== "boolean") {
      throw new TypeError(`[createHttp] ${key} must be a boolean`);
    }
  }
  if (
    options.isRecoverableError !== undefined &&
    typeof options.isRecoverableError !== "function"
  ) {
    throw new TypeError("[createHttp] isRecoverableError must be a function");
  }
  if (
    options.refreshLockName !== undefined &&
    options.refreshLockName !== false &&
    (typeof options.refreshLockName !== "string" || !options.refreshLockName)
  ) {
    throw new TypeError(
      "[createHttp] refreshLockName must be a non-empty string or false",
    );
  }
  if (options.headers !== undefined) {
    if (!isRecord(options.headers)) {
      throw new TypeError("[createHttp] headers must be an object");
    }
    let entries: Array<[string, unknown]>;
    try {
      entries = Object.entries(options.headers);
    } catch {
      throw new TypeError("[createHttp] failed to read headers; please pass a plain object");
    }
    for (const [name, value] of entries) {
      if (!name) {
        throw new TypeError("[createHttp] headers name must not be empty");
      }
      if (typeof value !== "string") {
        throw new TypeError(
          `[createHttp] headers["${name}"] must be a string`,
        );
      }
      // 1.x 不收紧已接受入参：非法头名 / 含控制字符的值仅开发期告警，不抛错
      if (!isValidHeaderName(name)) {
        warnDev(
          "headers contains an invalid HTTP header name (RFC 7230 token); the transport may reject or drop it.",
        );
      }
      if (hasControlChars(value)) {
        warnDev(
          "headers contains a value with control characters; the transport may sanitize or reject it.",
        );
      }
    }
  }
  if (options.instance !== undefined) {
    runAssertion(
      () => assertAxiosInstance(options.instance, "instance"),
      "instance",
    );
  }
  if (options.refreshInstance !== undefined) {
    runAssertion(
      () => assertAxiosInstance(options.refreshInstance, "refreshInstance"),
      "refreshInstance",
    );
  }
  if (options.adapter !== undefined && typeof options.adapter !== "function") {
    throw new TypeError("[createHttp] adapter must be a function");
  }
  if (options.refresh !== undefined && typeof options.refresh !== "function") {
    throw new TypeError("[createHttp] refresh must be a function");
  }
  if (
    options.refreshWhen !== undefined &&
    typeof options.refreshWhen !== "function"
  ) {
    throw new TypeError("[createHttp] refreshWhen must be a function");
  }
  if (options.apiKey !== undefined) {
    runAssertion(() => assertApiKeyOptions(options.apiKey), "apiKey");
  }
  if (options.logger !== undefined) {
    runAssertion(() => assertLogger(options.logger), "logger");
  }
  if (options.interceptors !== undefined) {
    const interceptors = options.interceptors;
    runAssertion(() => {
      if (!isObjectLike(interceptors)) {
        throw new TypeError("[createHttp] interceptors must be an object");
      }
      const { request, response } =
        interceptors as HttpInterceptorsOptions;
      if (request !== undefined && !isObjectLike(request)) {
        throw new TypeError("[createHttp] interceptors.request must be an object");
      }
      if (response !== undefined && !isObjectLike(response)) {
        throw new TypeError("[createHttp] interceptors.response must be an object");
      }
    }, "interceptors");
  }
  if (options.refreshInterceptors !== undefined) {
    const refreshInterceptors = options.refreshInterceptors;
    runAssertion(() => {
      if (!isObjectLike(refreshInterceptors)) {
        throw new TypeError("[createHttp] refreshInterceptors must be an object");
      }
      const { response } = refreshInterceptors as RefreshInterceptorsOptions;
      if (response !== undefined && !isObjectLike(response)) {
        throw new TypeError(
          "[createHttp] refreshInterceptors.response must be an object",
        );
      }
    }, "refreshInterceptors");
  }
  if (options.unwrap !== undefined) {
    runAssertion(() => assertUnwrapOptions(options.unwrap), "unwrap");
  }
  if (options.storage !== undefined && options.storage !== false) {
    if (!isObjectLike(options.storage)) {
      throw new TypeError(
        "[createHttp] storage must be false or an options object",
      );
    }
    runAssertion(
      () => assertStorageOptions(options.storage),
      "storage",
    );
  }

  const storageOptions =
    options.storage === false ? null : (options.storage ?? {});
  const strategy = storageOptions?.strategy ?? "same";
  const cookieMode =
    options.cookieMode ??
    (storageOptions !== null && strategy === "omit");
  const withCredentials = options.withCredentials ?? cookieMode;

  if (!options.instance && !options.baseURL) {
    throw new Error("[createHttp] baseURL is required when instance is not provided");
  }
  if (
    options.apiKey?.transport === "authorization" &&
    options.jwt !== false
  ) {
    throw new Error(
      "[createHttp] apiKey.transport=\"authorization\" is only allowed with jwt: false",
    );
  }
  // 两个认证插件都没启用时不会注入任何认证头：多数情况是漏传 apiKey，提示一次
  if (options.jwt === false && !options.apiKey) {
    warnDev(
      "JWT is disabled with jwt: false but no apiKey was provided: the client will not inject any auth header and requests will be sent anonymously. For API-Key-only setups pass apiKey too; ignore this hint for public clients without auth.",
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
      "baseURL is an absolute / protocol-relative URL but its origin cannot be resolved (e.g. a protocol-relative URL without location in the current environment): absolute URL requests will be treated as cross-origin and skip auth header injection. Use an absolute baseURL with a scheme, or enable allowCrossOriginAuth once the target is trusted.",
    );
  }
  const timeout = options.timeout ?? options.instance?.defaults.timeout ?? 15_000;
  const adapter = options.adapter ?? options.instance?.defaults.adapter;
  const storage = storageOptions
    ? createSessionStorage({ ...storageOptions, strategy })
    : null;

  // 认证头 origin 判定基准在装配期固定为实例 baseURL，不随请求级 config.baseURL 漂移
  const isSameOrigin = createRequestOriginChecker(baseURL);
  const redirectGuard = createRedirectGuard([
    options.apiKey?.headerName,
    ...(options.headers ? Object.keys(options.headers) : []),
  ]);

  // 同一实例同时作为主实例与刷新实例：刷新链与主链拦截器会叠加，401 自动刷新失效
  if (
    options.instance &&
    options.refreshInstance &&
    options.instance === options.refreshInstance
  ) {
    warnDev(
      "instance and refreshInstance are the same AxiosInstance: refresh requests will pass through the main auth chain, interceptors are registered twice and 401 auto-refresh will not work as intended. Pass a separate axios instance for refreshInstance.",
    );
  }
  const refreshInstanceReused =
    options.refreshInstance !== undefined &&
    mountCustomInstance(options.refreshInstance);
  const mainInstanceReused =
    options.instance !== undefined && mountCustomInstance(options.instance);

  // ── 刷新实例：不挂认证插件，避免 401 递归 ──
  const refreshHttp =
    options.refreshInstance ??
    axios.create({
      baseURL,
      timeout,
      withCredentials,
      ...redirectGuard,
      ...(adapter ? { adapter } : {}),
    });
  if (options.refreshInstance && !refreshInstanceReused) {
    applyRedirectGuard(options.refreshInstance, redirectGuard);
  }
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

  for (const spec of toRequestSpecs(
    options.refreshInterceptors?.request,
    "refreshInterceptors.request",
  )) {
    refreshRequestSteps.push({ name: "business:refreshRequest", spec });
  }

  for (const spec of toResponseSpecs(
    options.refreshInterceptors?.response?.beforeUnwrap,
    "refreshInterceptors.response.beforeUnwrap",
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
    "refreshInterceptors.response.afterSettled",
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
  // 显式配置锁名但关闭持久化：没有跨 tab 共享状态，锁不会生效，提示一次配置误区
  if (
    options.refreshLockName !== undefined &&
    options.refreshLockName !== false &&
    storageOptions === null
  ) {
    warnDev(
      "refreshLockName was configured explicitly, but with storage: false there is no shared session state across tabs, so the cross-tab refresh lock will not take effect.",
    );
  }
  // 跨 tab 锁名与存储 key 绑定：同源下不同会话存储的客户端互不阻塞；
  // 不持久化时没有可共享的 token，默认关闭
  const refreshLockName =
    options.refreshLockName ??
    (storageOptions
      ? `vueboot:http:refresh:${storageOptions.key ?? "app.auth"}`
      : false);
  const session = new Session({
    storage,
    cookieMode,
    refreshTimeoutMs: options.refreshTimeoutMs,
    refreshCooldownMs: options.refreshCooldownMs,
    proactiveCooldownMs: options.proactiveCooldownMs,
    isRecoverableError: options.isRecoverableError,
    refreshLockName,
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
      ...redirectGuard,
      ...(options.headers ? { headers: options.headers } : {}),
      ...(adapter ? { adapter } : {}),
    });
  if (options.instance && !mainInstanceReused) {
    applyRedirectGuard(options.instance, redirectGuard);
  }
  // 自定义实例：显式传入的 adapter / 静态 headers 写入 defaults；
  // 请求级同名头会在 axios merge 时覆盖它们。
  if (options.instance) {
    if (options.adapter) options.instance.defaults.adapter = options.adapter;
    if (options.headers) {
      // 自定义实例可能没有 defaults.headers / headers.common；
      // 直接 Object.assign 会在装配期抛原生 TypeError。
      const defaults = options.instance.defaults as typeof options.instance.defaults & {
        headers?: unknown;
      };
      if (!isRecord(defaults.headers)) {
        (defaults as { headers: unknown }).headers = {};
      }
      const headers = defaults.headers as { common?: unknown };
      if (!isRecord(headers.common)) {
        (headers as { common: unknown }).common = {};
      }
      Object.assign(
        headers.common as Record<string, string>,
        options.headers,
      );
    }
  }

  const requestSteps: RequestStep[] = [];
  const responseSteps: ResponseStep[] = [];
  /** 重放最终结果去重：内层链结算后标记，外层 logger / afterSettled 跳过 */
  const settledResults: SettledTracker = new WeakSet<object>();
  const markReplayedResult = (value: unknown): void => {
    markSettledValue(settledResults, value);
  };

  const loggerInterceptors = options.logger
    ? createLoggerInterceptors(options.logger)
    : null;
  if (loggerInterceptors) {
    requestSteps.push({ name: "logger", spec: loggerInterceptors.request });
  }

  for (const spec of toRequestSpecs(
    options.interceptors?.request?.beforeAuth,
    "interceptors.request.beforeAuth",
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
          isSameOrigin,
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
          isSameOrigin,
        ),
      },
    });
  }

  for (const spec of toRequestSpecs(
    options.interceptors?.request?.afterAuth,
    "interceptors.request.afterAuth",
  )) {
    requestSteps.push({ name: "business:afterAuth", spec });
  }

  for (const spec of toResponseSpecs(
    options.interceptors?.response?.beforeUnwrap,
    "interceptors.response.beforeUnwrap",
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
        onRejected: createJwtResponseInterceptor(
          http,
          session,
          {
            refreshWhen: options.refreshWhen,
            allowCrossOriginAuth: options.allowCrossOriginAuth,
            retryOnUnauthorized: options.retryOnUnauthorized,
            markReplayedResult,
          },
          isSameOrigin,
        ),
      },
    });
  }

  responseSteps.push({
    name: "error-normalizer",
    spec: createTrackedErrorNormalizerSpec(settledResults),
  });

  if (loggerInterceptors) {
    responseSteps.push({
      name: "logger",
      spec: skipSettledResponseSpec(loggerInterceptors.response, settledResults),
    });
  }

  for (const spec of toResponseSpecs(
    options.interceptors?.response?.afterSettled,
    "interceptors.response.afterSettled",
  )) {
    responseSteps.push({
      name: "business:afterSettled",
      spec: skipSettledResponseSpec(spec, settledResults),
    });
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
