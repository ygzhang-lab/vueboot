/**
 * @vueboot/http 公开出口。
 *
 * 装配入口只有 createHttp；Session 类同样在此导出，允许单独实例化
 * （只要会话状态、不装配 axios，或用于测试）。其余模块（storage /
 * session 内部方法 / plugins）属于内部实现，不对外导出，避免业务层
 * 绕过会话核心直接操作 axios。
 */
export { createHttp } from "./client";
export type {
  CreateHttpOptions,
  HttpClient,
  HttpInterceptorsOptions,
  RefreshInterceptorsOptions,
} from "./client";

export { toErrorText } from "./errors";
export { jsonTokenSerializer } from "./storage";
export type {
  JsonTokenSerializer,
  RefreshTokenStrategy,
  SessionStorageOptions,
  TokenSerializer,
} from "./storage";

export { Session } from "./session";
export type {
  RefreshTokenStatus,
  SessionEventPayload,
  SessionEventType,
  SessionOptions,
  SessionRefresh,
  SessionView,
  RestoreOptions,
  RestoreRefresh,
  RestoreResult,
  RestoreStatus,
} from "./session";

export type {
  ApiEnvelope,
  ApiEnvelopeAdapter,
  ApiEnvelopeFields,
  EnvelopeFieldKeys,
  ResponseUnwrapOptions,
} from "./plugins/unwrap";
export type { ApiKeyOptions, ApiKeyTransport } from "./plugins/api-key";

export type {
  AuthFailure,
  AuthTokens,
  HttpLogData,
  HttpLogger,
  NormalizedError,
  RefreshContext,
  RefreshHandler,
  RefreshReason,
  RefreshWhen,
  RequestFulfilled,
  RequestInterceptor,
  RequestInterceptorSpec,
  RequestRejected,
  ResponseCode,
  ResponseEnvelopeMeta,
  ResponseFulfilled,
  ResponseInterceptor,
  ResponseInterceptorSpec,
  ResponseRejected,
  SessionStorage,
  TokenSnapshot,
  TokenStatus,
} from "./types";
