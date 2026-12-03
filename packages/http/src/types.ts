/**
 * 公共契约。
 *
 * - AuthTokens 是业务与插件之间唯一的 token 信封（expiresAt / expiresIn 单位为秒）
 * - TokenSnapshot 是持久化与跨 tab 同步的最小单位
 * - NormalizedError 是业务层唯一需要识别的错误形状
 * - 拦截器插槽类型只描述「业务能注入什么」，注册顺序由插件负责
 */
import type {
  AxiosInstance,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from "axios";

declare module "axios" {
  interface AxiosRequestConfig {
    /** 不注入 JWT，也不触发刷新重放 */
    skipAuth?: boolean;
    /** 不注入 API Key */
    skipApiKey?: boolean;
    /** 仍注入 JWT，但失败时不触发刷新重放 */
    skipRefresh?: boolean;
    /** 允许非幂等请求在 401 后重放；默认只对 GET / HEAD / OPTIONS 生效 */
    retryUnauthorized?: boolean;
    /**
     * 允许向与 baseURL 不同源的绝对 URL 注入 JWT / API Key，并允许其 401 触发刷新。
     * 优先于实例级 `allowCrossOriginAuth`；显式 `false` 可收紧单个请求。
     */
    allowCrossOriginAuth?: boolean;
    /** 跳过响应信封解包，按原始响应透出 */
    skipUnwrap?: boolean;
    _retry?: boolean;
    _tokenVersion?: number;
    /** 发起请求时的登录会话标识；变化说明已切换账号，不能重放 */
    _sessionId?: string;
    /** 发起请求时是否携带了 token；用于未绑定 sessionId 的冷启动重放判定 */
    _authedAtSend?: boolean;
  }

  interface AxiosResponse<T = any, D = any> {
    /**
     * 解包前的信封元数据；仅在内置 unwrap 成功解包时存在。
     * 不可枚举，不会改变 response.data 的结构。
     */
    envelope?: ResponseEnvelopeMeta;
  }
}

/** 成功响应被解包时保留的信封元数据 */
export interface ResponseEnvelopeMeta {
  code: ResponseCode;
  message?: string;
}

/** 刷新原因：启动恢复 / 临近过期主动刷新 / 失败被动刷新 */
export type RefreshReason = "bootstrap" | "proactive" | "unauthorized";

/** 业务层交给插件的标准 token 信封 */
export interface AuthTokens {
  accessToken: string;
  refreshToken?: string;
  tokenType?: string;
  /** accessToken 有效期，单位秒 */
  expiresIn?: number;
  /** accessToken 绝对过期时间，秒级时间戳；优先级高于 expiresIn */
  expiresAt?: number;
  /**
   * refreshToken 有效期，单位秒。
   * 仅在本次响应提供了新的 refreshToken（轮换）时生效；
   * 后端不轮换时可以不传，插件会保留已有的 refresh 过期时间。
   */
  refreshExpiresIn?: number;
  /** refreshToken 绝对过期时间，秒级时间戳；优先级高于 refreshExpiresIn */
  refreshExpiresAt?: number;
}

/** token 状态快照；version 单调递增，用于并发刷新与跨 tab 冲突检测 */
export interface TokenSnapshot {
  accessToken?: string;
  refreshToken?: string;
  tokenType: string;
  expiresAt?: number;
  /** refreshToken 绝对过期时间，秒级时间戳 */
  refreshExpiresAt?: number;
  /** 登录会话标识：login 时生成，refresh 保留，用于阻止跨账号重放 */
  sessionId?: string;
  version: number;
}

export type TokenStatus =
  | "anonymous"
  | "valid"
  | "expiring"
  | "expired"
  | "unknown";

/**
 * 会话持久化适配器，由 `SessionOptions.storage` 使用；与会话状态机解耦。
 * `read` 支持同步 / 异步；`subscribe` 可选，用于外部（如其他 tab）变更通知。
 * 它不是浏览器的 `localStorage` / `sessionStorage`，名字只表示「会话存储」。
 */
export interface SessionStorage {
  read(): TokenSnapshot | null | Promise<TokenSnapshot | null>;
  write(snapshot: TokenSnapshot | null): void | Promise<void>;
  subscribe?(listener: (snapshot: TokenSnapshot | null) => void): () => void;
}

/** 后端业务码：数字或字符串 */
export type ResponseCode = number | string;

export interface NormalizedError {
  kind: "network" | "timeout" | "http" | "business" | "canceled" | "unknown";
  status?: number;
  code?: ResponseCode;
  message: string;
  /** 原始请求配置；不可枚举，避免整体序列化时带出 Authorization */
  config?: InternalAxiosRequestConfig;
  raw: unknown;
}

/** 结构化 HTTP 日志数据 */
export interface HttpLogData {
  apiPath: string;
  apiMethod: string;
  apiStatus: number | null;
  apiCode: number | null;
  apiMsg: string;
  durationMs: number | null;
  kind?: NormalizedError["kind"];
  baseURL?: string;
  paramKeys?: string[];
  skipAuth?: boolean;
  timeout?: number | null;
  hasData?: boolean;
}

export interface HttpLogger {
  debug(message: string, data?: HttpLogData): void;
  info(message: string, data?: HttpLogData): void;
  warn(message: string, data?: HttpLogData): void;
  error(message: string, data?: HttpLogData): void;
  /** 可选：派生日志作用域；任何提供 child(scope) 的项目日志实现均可兼容 */
  child?(scope: string): HttpLogger;
}

/** 失败响应的判定上下文：HTTP 错误与解包抛出的业务错误都会填充 */
export interface AuthFailure {
  /** HTTP 状态码；业务码失败时为 undefined */
  status?: number;
  /** 解包后的业务码；HTTP 错误时为 undefined */
  code?: ResponseCode;
  message: string;
  /** 原始响应体（HTTP 错误）或信封（业务错误） */
  data?: unknown;
  config: InternalAxiosRequestConfig;
}

/** 被动刷新判定：返回 true 时插件刷新并重放原请求 */
export type RefreshWhen = (failure: AuthFailure) => boolean | Promise<boolean>;

/** 刷新回调的上下文 */
export interface RefreshContext {
  /** 独立的无认证实例，调用方无需担心刷新请求再次触发 401 递归 */
  http: AxiosInstance;
  /** cookie 模式下为 undefined */
  refreshToken?: string;
  /** 超时时由插件 abort */
  signal: AbortSignal;
  /** 本次刷新的原因，便于业务日志 / 分流 */
  reason: RefreshReason;
}

export type RefreshHandler = (context: RefreshContext) => Promise<AuthTokens>;

// ───────────────────────── 业务拦截器插槽 ─────────────────────────

export type RequestFulfilled = (
  config: InternalAxiosRequestConfig,
) => InternalAxiosRequestConfig | Promise<InternalAxiosRequestConfig>;

export type RequestRejected = (error: unknown) => unknown;

export type ResponseFulfilled = (
  response: AxiosResponse,
) => AxiosResponse | Promise<AxiosResponse>;

export type ResponseRejected = (error: unknown) => unknown;

export interface RequestInterceptorSpec {
  onFulfilled?: RequestFulfilled;
  onRejected?: RequestRejected;
}

export interface ResponseInterceptorSpec {
  onFulfilled?: ResponseFulfilled;
  onRejected?: ResponseRejected;
}

/** 单个拦截器：直接给函数，或给 onFulfilled / onRejected 对象 */
export type RequestInterceptor = RequestFulfilled | RequestInterceptorSpec;
export type ResponseInterceptor = ResponseFulfilled | ResponseInterceptorSpec;
