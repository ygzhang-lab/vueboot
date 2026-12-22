/**
 * 请求日志：把 method / url / 耗时 / 归一化错误交给业务注入的 HttpLogger。
 *
 * - 不内置 logger；createHttp 不传 logger 时不注册
 * - 只记录方法、URL、耗时和归一化错误，不记录请求体、Query 值、Authorization
 * - 响应段必须排在错误归一化之后，失败分支才能拿到 NormalizedError
 */
import type { InternalAxiosRequestConfig } from "axios";
import type {
  HttpLogData,
  HttpLogger,
  NormalizedError,
  RequestInterceptorSpec,
  ResponseInterceptorSpec,
} from "../types";

export interface HttpLoggerInterceptors {
  request: RequestInterceptorSpec;
  response: ResponseInterceptorSpec;
}

const KINDS: ReadonlySet<string> = new Set([
  "network",
  "timeout",
  "http",
  "business",
  "canceled",
  "unknown",
]);

function toKind(value: unknown): NormalizedError["kind"] {
  return typeof value === "string" && KINDS.has(value)
    ? (value as NormalizedError["kind"])
    : "unknown";
}

/** 业务码可能为字符串；非数字统一记为 null */
function toNumberOrNull(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** C0 控制字符与 DEL：日志注入防护（换行 / 制表等一律不进入日志） */
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;
/** 多行控制字符折叠为空格，其余控制字符移除 */
const LINE_BREAK_CHARS = /[\r\n\t]+/g;

/** 去掉 query / hash，保留路径，避免把 URL 里的敏感值写进日志 */
function stripQueryAndHash(value: string): string {
  const index = value.search(/[?#]/);
  return index === -1 ? value : value.slice(0, index);
}

/** 剥离绝对 / 协议相对 URL 中的 userinfo（user:pass@） */
function stripUserInfo(value: string): string {
  return value.replace(/^((?:[a-z][a-z\d+\-.]*:)?\/\/)([^/?#]*)@/i, "$1");
}

/** 日志用 URL 路径：去 userinfo、query / hash 与控制字符 */
function requestPath(config?: InternalAxiosRequestConfig): string {
  const url = config?.url;
  if (typeof url !== "string") return "";
  const cleaned = url.replace(CONTROL_CHARS, "");
  return stripUserInfo(stripQueryAndHash(cleaned));
}

/** 日志用 baseURL：去 userinfo、query / hash 与控制字符 */
function sanitizeBaseURL(value: unknown): string {
  if (typeof value !== "string") return "";
  const cleaned = value.replace(CONTROL_CHARS, "");
  return stripUserInfo(stripQueryAndHash(cleaned));
}

/** 日志文案清洗：换行 / 制表折叠为空格，其余控制字符移除，防止日志注入伪造行 */
function sanitizeLogMessage(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(LINE_BREAK_CHARS, " ").replace(CONTROL_CHARS, "");
}

function requestMethod(config?: InternalAxiosRequestConfig): string {
  const method = config?.method;
  return typeof method === "string" ? method.toUpperCase() : "";
}

function requestLabel(config: InternalAxiosRequestConfig): string {
  return `${requestMethod(config) || "GET"} ${requestPath(config)}`;
}

function requestContext(
  config?: InternalAxiosRequestConfig,
): Pick<HttpLogData, "apiPath" | "apiMethod" | "baseURL"> {
  return {
    apiPath: requestPath(config),
    apiMethod: requestMethod(config),
    baseURL: sanitizeBaseURL(config?.baseURL),
  };
}

// 参数名必须是 console：vite-console 按 `console.xxx` 的调用形态做构建期删除
export function createLoggerInterceptors(
  console: HttpLogger,
): HttpLoggerInterceptors {
  const startedAt = new WeakMap<InternalAxiosRequestConfig, number>();

  const elapsed = (config: InternalAxiosRequestConfig): number | null => {
    const start = startedAt.get(config);
    return start === undefined ? null : Date.now() - start;
  };

  /** 日志实现（业务注入）抛错时不能中断请求链路 */
  const safeLog = (run: () => void): void => {
    try {
      run();
    } catch {
      /* 忽略日志异常 */
    }
  };

  return {
    request: {
      onFulfilled: (config) => {
        startedAt.set(config, Date.now());
        safeLog(() =>
          console.info(`→ ${requestLabel(config)}`, {
            ...requestContext(config),
            apiStatus: null,
            apiCode: null,
            apiMsg: "",
            durationMs: null,
            // 字符串 / URLSearchParams 等非普通对象不拆键，避免把字符下标写进日志
            paramKeys:
              config.params && typeof config.params === "object"
                ? Object.keys(config.params)
                : [],
            skipAuth: config.skipAuth === true,
            timeout: config.timeout ?? null,
          }),
        );
        return config;
      },
    },

    response: {
      onFulfilled: (response) => {
        safeLog(() =>
          console.info(`← ${response.status} ${requestLabel(response.config)}`, {
            ...requestContext(response.config),
            apiStatus: toNumberOrNull(response.status),
            apiCode: null,
            apiMsg: sanitizeLogMessage(response.statusText),
            durationMs: elapsed(response.config),
            hasData: response.data !== undefined && response.data !== null,
          }),
        );
        return response;
      },
      onRejected: (error) => {
        // 全部读取与归一化都在 safeLog 内：Proxy / 抛错 getter 不得覆盖原始错误
        safeLog(() => {
          const normalized = error as Partial<NormalizedError> | null;
          let config: InternalAxiosRequestConfig | undefined;
          try {
            config =
              normalized?.config ??
              (
                normalized?.raw as
                  | { config?: InternalAxiosRequestConfig }
                  | undefined
              )?.config;
          } catch {
            config = undefined;
          }
          const label = config ? requestLabel(config) : "request";
          const kind = toKind(normalized?.kind);
          let message = "";
          try {
            message = normalized?.message ?? "";
          } catch {
            message = "";
          }
          const data: HttpLogData = {
            ...requestContext(config),
            apiStatus: toNumberOrNull(normalized?.status),
            apiCode: toNumberOrNull(normalized?.code),
            apiMsg: sanitizeLogMessage(message),
            durationMs: config ? elapsed(config) : null,
            kind,
          };
          // 取消是预期行为，不打 warn 噪音
          if (kind === "canceled") {
            console.debug(`✕ ${label} canceled`, data);
          } else {
            console.warn(`✕ ${label}`, data);
          }
        });
        return Promise.reject(error);
      },
    },
  };
}
