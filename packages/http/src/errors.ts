/**
 * 错误归一化：把所有失败统一成 NormalizedError。
 *
 * 响应链上必须排在解包之后，解包抛出的业务错误才会落到这里的 rejected 分支。
 * 分类：business / canceled / timeout / network / http / unknown。
 */
import type { AxiosError, InternalAxiosRequestConfig } from "axios";
import type { NormalizedError, ResponseRejected } from "./types";

export function createErrorNormalizer(): ResponseRejected {
  return async (error) => {
    const normalized = await normalize(error);
    return Promise.reject(hideConfig(normalized));
  };
}

/**
 * config 里可能带 Authorization，只供代码读取，不参与 JSON / console 序列化。
 */
function hideConfig(error: NormalizedError): NormalizedError {
  let config: NormalizedError["config"];
  try {
    config = error.config;
  } catch {
    // config 读取抛错（Proxy / 抛错 getter）：跳过隐藏，保留原始错误
    return error;
  }
  if (!config) return error;
  try {
    Object.defineProperty(error, "config", {
      value: config,
      enumerable: false,
      configurable: true,
      writable: true,
    });
  } catch {
    // 外部传入的对象可能已有不可配置的 config 属性；
    // 重定义失败不应覆盖原始错误。
  }
  return error;
}

/**
 * 脱敏后的原始错误：只保留诊断需要的字段。
 *
 * 不能直接把 AxiosError 挂在 `raw` 上——axios 的 `toJSON()` 会主动读取
 * `config` 并序列化，把 Authorization 带进任何 JSON.stringify / 错误上报。
 * 注意 README 承诺 `raw.response.data` 可读，这里必须保留。
 */
function safeAxiosRaw(error: AxiosError): Record<string, unknown> {
  try {
    const raw: Record<string, unknown> = {
      isAxiosError: true,
      name: error.name,
      message: error.message,
    };
    if (error.code !== undefined) raw.code = error.code;
    if (error.status !== undefined) raw.status = error.status;
    if (error.response) {
      raw.response = {
        status: error.response.status,
        statusText: error.response.statusText,
        data: error.response.data,
      };
    }
    return raw;
  } catch {
    // 属性读取抛错（Proxy / 抛错 getter）：只保留最小标识
    return { isAxiosError: true };
  }
}

/**
 * 事件 / 日志等对外暴露的错误统一脱敏。
 * 业务直接用 refreshHttp 以外的渠道抛出的 AxiosError 也不会泄露认证头。
 * 属性读取抛错的外部对象按普通错误透传，不中断事件派发。
 */
export function sanitizeErrorForPayload(error: unknown): unknown {
  try {
    if (
      error &&
      typeof error === "object" &&
      (error as AxiosError).isAxiosError === true
    ) {
      return safeAxiosRaw(error as AxiosError);
    }
  } catch {
    /* Proxy / 抛错 getter：按普通错误透传 */
  }
  return error;
}

const KINDS: ReadonlySet<string> = new Set([
  "network",
  "timeout",
  "http",
  "business",
  "canceled",
  "unknown",
]);

/** 重放产生的新请求会再次经过本拦截器，需保证归一化幂等 */
function isNormalized(error: unknown): error is NormalizedError {
  try {
    if (!error || typeof error !== "object") return false;
    const candidate = error as Partial<NormalizedError>;
    return (
      typeof candidate.message === "string" &&
      KINDS.has(candidate.kind as string)
    );
  } catch {
    // Proxy / 抛错 getter 无法判定，按普通未知错误继续归一化
    return false;
  }
}

/** 非 axios 错误的可读文案：Error.message / 直接抛出的字符串 */
function readableMessage(error: unknown): string {
  try {
    if (error instanceof Error && error.message.trim()) return error.message;
    if (typeof error === "string" && error.trim()) return error.trim();
  } catch {
    /* Proxy / 抛错 getter：返回兜底文案 */
  }
  return "Unknown error";
}

/** 安全读取 error.config（属性读取抛错时视为没有） */
function readConfig(error: unknown): InternalAxiosRequestConfig | undefined {
  try {
    const config = (error as { config?: InternalAxiosRequestConfig })?.config;
    return config;
  } catch {
    return undefined;
  }
}

async function normalize(error: unknown): Promise<NormalizedError> {
  if (isNormalized(error)) return error;

  // `__business__` 判定与业务错误字段读取都包 try/catch：
  // Proxy / 抛错 getter 不得穿透归一化通道覆盖 NormalizedError
  let isBusiness = false;
  if (error instanceof Error) {
    try {
      isBusiness =
        "__business__" in error &&
        Boolean((error as { __business__?: boolean }).__business__);
    } catch {
      isBusiness = false;
    }
  }
  if (isBusiness) {
    try {
      const business = error as Error & {
        code?: NormalizedError["code"];
        raw?: unknown;
        config?: InternalAxiosRequestConfig;
      };
      return {
        kind: "business",
        code: business.code,
        message: business.message?.trim()
          ? business.message
          : "Business request failed",
        config: business.config,
        raw: business.raw ?? business,
      };
    } catch {
      return {
        kind: "unknown",
        message: "Unknown error",
        config: readConfig(error),
        raw: error,
      };
    }
  }

  let axiosError: AxiosError | undefined;
  try {
    axiosError =
      (error as AxiosError | undefined)?.isAxiosError === true
        ? (error as AxiosError)
        : undefined;
  } catch {
    // Proxy / 抛错 getter：按未知错误处理，保证统一为 NormalizedError
    axiosError = undefined;
  }
  if (!axiosError) {
    return {
      kind: "unknown",
      message: readableMessage(error),
      config: readConfig(error),
      raw: error,
    };
  }

  try {
    if (axiosError.code === "ERR_CANCELED") {
      return {
        kind: "canceled",
        message: "Request canceled",
        config: axiosError.config,
        raw: safeAxiosRaw(axiosError),
      };
    }
    if (
      axiosError.code === "ECONNABORTED" ||
      axiosError.code === "ETIMEDOUT" ||
      axiosError.message?.includes("timeout")
    ) {
      return {
        kind: "timeout",
        message: "Request timed out, please try again later",
        config: axiosError.config,
        raw: safeAxiosRaw(axiosError),
      };
    }
    if (!axiosError.response) {
      return {
        kind: "network",
        message: "Network error, please check your connection",
        config: axiosError.config,
        raw: safeAxiosRaw(axiosError),
      };
    }
    const { status, data } = axiosError.response;
    // responseType 为 blob / arraybuffer 时，错误体也是二进制；尝试解出其中的 JSON 信封
    const body = await readMessageBody(data);
    return {
      kind: "http",
      status,
      message: pickServerMessage(body) ?? `Request failed (${status})`,
      config: axiosError.config,
      raw: safeAxiosRaw(axiosError),
    };
  } catch {
    return {
      kind: "unknown",
      message: "Unknown error",
      config: readConfig(error),
      raw: error,
    };
  }
}

/**
 * 读取错误响应体的可读内容：
 * - Blob：只处理空 type / JSON / text 类型，避免把图片二进制当文案
 * - ArrayBuffer / TypedArray：尝试按文本解码并解析 JSON
 * 解析失败时返回原值，最终由 pickServerMessage 决定是否可用。
 */
async function readMessageBody(data: unknown): Promise<unknown> {
  if (typeof Blob !== "undefined" && data instanceof Blob) {
    const type = data.type ?? "";
    const textual = !type || type.includes("json") || type.startsWith("text/");
    if (!textual) return data;
    try {
      const text = await data.text();
      // JSON 解析失败时允许展示纯文本错误；二进制由 type 检查挡在上面
      return parseJsonText(text) ?? text;
    } catch {
      return data;
    }
  }
  if (typeof ArrayBuffer !== "undefined") {
    // 无法判断二进制内容是否可读，只在能解析出 JSON 时采用，避免展示乱码
    if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
      try {
        return parseJsonText(new TextDecoder().decode(data)) ?? data;
      } catch {
        // 分离 / 损坏的 buffer 解码失败，保持原始错误体
        return data;
      }
    }
  }
  return data;
}

function parseJsonText(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  try {
    return JSON.parse(trimmed);
  } catch {
    return undefined;
  }
}

/** 从后端错误响应体中提取可展示文案（兼容字符串 / message / msg / MSG） */
function pickServerMessage(data: unknown): string | undefined {
  if (typeof data === "string") {
    const text = data.trim();
    return text || undefined;
  }
  if (data && typeof data === "object") {
    const body = data as { message?: unknown; msg?: unknown; MSG?: unknown };
    for (const value of [body.message, body.msg, body.MSG]) {
      if (typeof value === "string" && value.trim()) return value.trim();
    }
  }
  return undefined;
}

/**
 * NormalizedError / Error → 可展示文案。
 *
 * @param error 任意错误值；`null` / 非对象 / 空文案会落到默认兜底
 * @returns 非空文案；无法提取时返回 `"Request failed, please try again later"`
 *
 * @example
 * ```ts
 * toErrorText(new Error("Network error")); // "Network error"
 * toErrorText(null); // "Request failed, please try again later"
 * ```
 */
export function toErrorText(error: unknown): string {
  try {
    const normalized = error as Partial<NormalizedError> | null;
    if (normalized && typeof normalized === "object") {
      const message = normalized.message;
      if (typeof message === "string" && message.trim()) return message;
    }
    if (error instanceof Error) {
      const message = error.message;
      if (typeof message === "string" && message.trim()) return message;
    }
  } catch {
    // Proxy / 抛错 getter：回落到默认文案
  }
  return "Request failed, please try again later";
}
