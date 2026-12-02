import { AxiosError } from "axios";
import type {
  AxiosAdapter,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from "axios";

/** 返回固定响应体的 adapter */
export function okAdapter(
  body: unknown = { code: 0, data: "ok" },
  onConfig?: (config: InternalAxiosRequestConfig) => void,
): AxiosAdapter {
  return async (config) => {
    onConfig?.(config);
    return response(config, 200, body);
  };
}

export function response(
  config: InternalAxiosRequestConfig,
  status: number,
  body: unknown,
): AxiosResponse {
  return {
    data: body,
    status,
    statusText: status >= 400 ? "Error" : "OK",
    headers: {},
    config,
  };
}

/** 直接抛错的 adapter */
export function throwAdapter(
  makeError: (config: InternalAxiosRequestConfig) => unknown,
): AxiosAdapter {
  return async (config) => {
    throw makeError(config);
  };
}

/** 构造一个带 response 的 AxiosError */
export function httpError(
  config: InternalAxiosRequestConfig,
  status: number,
  data?: unknown,
): AxiosError {
  return new AxiosError(
    `HTTP ${status}`,
    "ERR_BAD_REQUEST",
    config,
    undefined,
    {
      status,
      statusText: `HTTP ${status}`,
      data,
      headers: {},
      config,
    },
  );
}

/** 构造一个网络错误（无 response） */
export function networkError(
  config: InternalAxiosRequestConfig,
): AxiosError {
  return new AxiosError("Network Error", "ERR_NETWORK", config);
}

/** 内存版 Storage */
export function createFakeStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => Array.from(map.keys())[index] ?? null,
    removeItem: (key) => {
      map.delete(key);
    },
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}
