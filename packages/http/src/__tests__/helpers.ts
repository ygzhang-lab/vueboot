import { AxiosError } from "axios";
import type {
  AxiosAdapter,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from "axios";
import type { SessionStorage, TokenSnapshot } from "../types";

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

/**
 * 多个 Session 共享的内存会话存储。
 *
 * 与真实 localStorage 一样，写入不会自动通知订阅者；需要模拟跨 tab 事件时
 * 手动调用 `emit()`。
 */
export function createSharedSessionStorage(
  initial: TokenSnapshot | null = null,
) {
  let value = initial ? { ...initial } : null;
  const listeners = new Set<(snapshot: TokenSnapshot | null) => void>();
  const snapshot = (): TokenSnapshot | null => (value ? { ...value } : null);
  const storage: SessionStorage = {
    read: () => snapshot(),
    write: (next) => {
      value = next ? { ...next } : null;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    storage,
    current: snapshot,
    emit: () => {
      for (const listener of listeners) listener(snapshot());
    },
  };
}

/**
 * 内存版 Web Locks：同名锁串行，支持 `{ signal }` 中止等待。
 * 用于验证跨 tab 刷新互斥，不模拟浏览器进程间真实行为。
 */
export function createFakeLockManager() {
  const tails = new Map<string, Promise<void>>();
  return {
    request<T>(
      name: string,
      optionsOrCallback:
        | { signal?: AbortSignal }
        | ((lock: unknown) => Promise<T> | T),
      maybeCallback?: (lock: unknown) => Promise<T> | T,
    ): Promise<T> {
      const callback =
        typeof optionsOrCallback === "function"
          ? optionsOrCallback
          : maybeCallback;
      if (!callback) throw new TypeError("missing lock callback");
      const options =
        typeof optionsOrCallback === "function" ? undefined : optionsOrCallback;
      const previous = tails.get(name) ?? Promise.resolve();
      const signal = options?.signal;

      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      tails.set(name, held);

      const waitForTurn = new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
          reject(new DOMException("aborted", "AbortError"));
          return;
        }
        const onAbort = () =>
          reject(new DOMException("aborted", "AbortError"));
        signal?.addEventListener("abort", onAbort, { once: true });
        previous.then(() => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        });
      });

      const releaseSlot = () => {
        release();
        if (tails.get(name) === held) tails.delete(name);
      };

      return waitForTurn.then(
        async () => {
          try {
            return await callback(undefined);
          } finally {
            releaseSlot();
          }
        },
        (error: unknown) => {
          releaseSlot();
          throw error;
        },
      );
    },
  };
}

/**
 * 断言 Promise 必须以拒绝结束并返回拒绝原因。
 * 成功时显式抛错，避免用例把意外成功误当成通过。
 */
export async function rejectionOf(
  promise: PromiseLike<unknown>,
): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error("期望 Promise 被拒绝，但它成功了");
    },
    (error: unknown) => error,
  );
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
