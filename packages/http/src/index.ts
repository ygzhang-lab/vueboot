/**
 * @vueboot/http 公开出口。
 *
 * 只有一个入口：createHttp。其余模块（storage / session / plugins）
 * 属于内部实现，不对外导出，避免业务层绕过会话核心直接操作 axios。
 */
export { createHttp } from "./client";
export type {
  CreateHttpOptions,
  HttpClient,
  HttpInterceptorsOptions,
} from "./client";

export { toErrorText } from "./errors";
export { jsonTokenSerializer } from "./storage";
export type {
  RefreshTokenStrategy,
  SessionStorageOptions,
  TokenSerializer,
} from "./storage";

export type {
  RefreshTokenStatus,
  Session,
  SessionEventPayload,
  SessionEventType,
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