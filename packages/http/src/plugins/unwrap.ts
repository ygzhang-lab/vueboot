/**
 * 响应解包：把后端信封（默认 { code, message, data }）解成业务数据。
 *
 * - `fields`：字段适配，值为键名或候选键名数组；未给出的键回落到 code / message / data
 * - `adapter`：函数适配，返回 null 表示不是信封，按原始响应透出
 * 业务码只接受数字或字符串；业务码不成功时抛出带 `__business__` 标记的 Error，
 * 交给 jwt 插件判定是否刷新，最终由错误归一化处理。
 */
import type { ResponseCode, ResponseFulfilled } from "../types";

/** 字段适配值：单个键名或候选键名数组（按顺序取第一个存在的键） */
export type EnvelopeFieldKeys = string | readonly string[];

export interface ApiEnvelopeFields {
  code?: EnvelopeFieldKeys;
  message?: EnvelopeFieldKeys;
  data?: EnvelopeFieldKeys;
}

export interface ApiEnvelope<T = unknown> {
  code: ResponseCode;
  message?: string;
  data?: T;
}

/** 函数适配：返回 null 表示该响应不是业务信封 */
export type ApiEnvelopeAdapter<T = unknown> = (
  body: unknown,
) => ApiEnvelope<T> | null;

export interface ResponseUnwrapOptions {
  isSuccess?: (code: ResponseCode) => boolean;
  fields?: ApiEnvelopeFields;
  adapter?: ApiEnvelopeAdapter;
}

const DEFAULT_KEYS = {
  code: ["code", "CODE"],
  message: ["message", "msg", "MSG"],
  data: ["data", "DATA"],
} as const satisfies Record<keyof ApiEnvelopeFields, readonly string[]>;

function toKeys(
  keys: EnvelopeFieldKeys | undefined,
  fallback: readonly string[],
): readonly string[] {
  if (typeof keys === "string") return [keys];
  // 非字符串 / 非数组的脏值回落到默认键，避免响应阶段 for...of 抛 TypeError；
  // 数组里混入的非字符串键直接忽略。
  if (Array.isArray(keys)) {
    return keys.filter((key): key is string => typeof key === "string");
  }
  return fallback;
}

function readField(
  body: Record<string, unknown>,
  keys: readonly string[],
  options: { skipNull?: boolean } = {},
): unknown {
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(body, key)) continue;
    const value = body[key];
    if (value === undefined) continue;
    // code / message 的 null 不是合法值，应继续尝试候选键；
    // data 的 null 是业务值，不能跳过。
    if (options.skipNull && value === null) continue;
    return value;
  }
  return undefined;
}

export function isResponseCode(value: unknown): value is ResponseCode {
  return typeof value === "number" || typeof value === "string";
}

function defaultIsSuccess(code: ResponseCode): boolean {
  return code === 0 || code === "0" || code === 200 || code === "200";
}

/** 非 JSON 载荷：图片 / 视频 / 文件流 / 文本，交给业务原样处理 */
function isNonJsonPayload(data: unknown): boolean {
  if (typeof Blob !== "undefined" && data instanceof Blob) return true;
  if (typeof ArrayBuffer !== "undefined") {
    if (data instanceof ArrayBuffer) return true;
    if (ArrayBuffer.isView(data)) return true;
  }
  if (typeof ReadableStream !== "undefined" && data instanceof ReadableStream) {
    return true;
  }
  return false;
}

function decodeEnvelope(
  body: unknown,
  fields: ApiEnvelopeFields,
): ApiEnvelope | null {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }
  const record = body as Record<string, unknown>;
  const code = readField(record, toKeys(fields.code, DEFAULT_KEYS.code), {
    skipNull: true,
  });
  if (!isResponseCode(code)) return null;
  const message = readField(
    record,
    toKeys(fields.message, DEFAULT_KEYS.message),
    { skipNull: true },
  );
  return {
    code,
    message: typeof message === "string" ? message : undefined,
    data: readField(record, toKeys(fields.data, DEFAULT_KEYS.data)),
  };
}

export function createUnwrapInterceptor(
  options: ResponseUnwrapOptions | null = {},
): ResponseFulfilled {
  const opts = options ?? {};
  // 回调 / 适配器类型不符时回落到默认实现，避免响应阶段才抛 TypeError。
  const isSuccess =
    typeof opts.isSuccess === "function" ? opts.isSuccess : defaultIsSuccess;
  const fields =
    opts.fields && typeof opts.fields === "object" && !Array.isArray(opts.fields)
      ? opts.fields
      : {};
  const adapter = typeof opts.adapter === "function" ? opts.adapter : undefined;
  // 同一响应对象可能因重放再次经过本拦截器，保证只解包一次
  const unwrapped = new WeakSet<object>();

  return (response) => {
    const responseType = response.config.responseType;
    const binaryResponse =
      responseType === "blob" ||
      responseType === "arraybuffer" ||
      responseType === "stream" ||
      isNonJsonPayload(response.data);
    // 二进制 / 流响应不参与信封解包；需要时业务可用 skipUnwrap 显式跳过
    if (
      binaryResponse ||
      response.config.skipUnwrap === true ||
      unwrapped.has(response)
    ) {
      return response;
    }
    const envelope = adapter
      ? adapter(response.data)
      : decodeEnvelope(response.data, fields);
    if (envelope === null) {
      unwrapped.add(response);
      return response;
    }
    if (!isResponseCode(envelope.code)) {
      throw new Error(
        "[response-unwrap] adapter must return a numeric or string code",
      );
    }
    if (!isSuccess(envelope.code)) {
      const message =
        typeof envelope.message === "string" && envelope.message.trim()
          ? envelope.message
          : "Business request failed";
      const error = new Error(message);
      Object.assign(error, {
        __business__: true,
        code: envelope.code,
        raw: response.data,
      });
      // jwt 的响应段（排在解包之后）需要请求配置才能重放
      Object.defineProperty(error, "config", {
        value: response.config,
        enumerable: false,
      });
      throw error;
    }
    response.data = envelope.data;
    // 保留解包前的 code / message，供 afterSettled 等业务拦截器读取；
    // 不可枚举，避免污染响应结构或日志序列化
    Object.defineProperty(response, "envelope", {
      value: { code: envelope.code, message: envelope.message },
      enumerable: false,
      configurable: true,
    });
    unwrapped.add(response);
    return response;
  };
}
