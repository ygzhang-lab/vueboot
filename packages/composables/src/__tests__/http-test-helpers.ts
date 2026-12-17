import { vi } from "vitest";
import type { AxiosInstance, AxiosResponse } from "axios";

export type RequestMethodName =
  | "request"
  | "get"
  | "delete"
  | "head"
  | "options"
  | "post"
  | "put"
  | "patch"
  | "postForm"
  | "putForm"
  | "patchForm";

export const URL_METHODS = ["get", "delete", "head", "options"] as const;
export const DATA_METHODS = [
  "post",
  "put",
  "patch",
  "postForm",
  "putForm",
  "patchForm",
] as const;
export const ALL_METHODS = [
  "request",
  ...URL_METHODS,
  ...DATA_METHODS,
] as const;

export interface FakeCall {
  method: RequestMethodName;
  args: unknown[];
}

export type FakeHandler = (
  method: RequestMethodName,
  args: unknown[],
) => unknown;

export function createResponse(data: unknown = { ok: true }, status = 200): AxiosResponse {
  return {
    data,
    status,
    statusText: "OK",
    headers: {},
    config: {} as AxiosResponse["config"],
    request: {},
  } as AxiosResponse;
}

export function getConfigArg(
  method: RequestMethodName,
  args: unknown[],
): Record<string, unknown> | undefined {
  if (method === "request") return args[0] as Record<string, unknown> | undefined;
  if ((DATA_METHODS as readonly string[]).includes(method)) {
    return args[2] as Record<string, unknown> | undefined;
  }
  return args[1] as Record<string, unknown> | undefined;
}

export function createFakeAxios(handler?: FakeHandler) {
  const calls: FakeCall[] = [];
  const methods: Record<string, unknown> = {};
  for (const method of ALL_METHODS) {
    methods[method] = vi.fn((...args: unknown[]) => {
      calls.push({ method, args });
      if (handler) return handler(method, args);
      return Promise.resolve(createResponse({ ok: true }));
    });
  }
  methods.getUri = vi.fn(
    (config?: { baseURL?: string; url?: string }) =>
      `${config?.baseURL ?? ""}${config?.url ?? ""}`,
  );
  return {
    instance: methods as unknown as AxiosInstance,
    methods,
    calls,
  };
}

export function createCanceledError(
  message = "canceled",
): Error & { code: string; __CANCEL__: boolean } {
  const error = new Error(message) as Error & {
    code: string;
    __CANCEL__: boolean;
  };
  error.name = "CanceledError";
  error.code = "ERR_CANCELED";
  error.__CANCEL__ = true;
  return error;
}

export interface ControlledRequest {
  method: RequestMethodName;
  args: unknown[];
  config: Record<string, unknown>;
  resolve(data?: unknown): void;
  reject(error: unknown): void;
}

/** 每个请求都可手动 resolve / reject；signal abort 自动以取消错误 reject */
export function createControlledFakeAxios() {
  const requests: ControlledRequest[] = [];
  const fake = createFakeAxios((method, args) => {
    const config = getConfigArg(method, args) ?? {};
    const signal = config.signal as AbortSignal | undefined;
    return new Promise((resolve, reject) => {
      let settled = false;
      const entry: ControlledRequest = {
        method,
        args,
        config,
        resolve(data: unknown = { ok: true }) {
          if (settled) return;
          settled = true;
          resolve(createResponse(data));
        },
        reject(error: unknown) {
          if (settled) return;
          settled = true;
          reject(error);
        },
      };
      requests.push(entry);
      if (signal?.aborted) {
        entry.reject(createCanceledError());
        return;
      }
      try {
        signal?.addEventListener(
          "abort",
          () => entry.reject(createCanceledError()),
          { once: true },
        );
      } catch {
        /* 非真实 AbortSignal：忽略 */
      }
    });
  });
  return { fake, requests };
}

export interface FakeSignal {
  aborted: boolean;
  reason?: unknown;
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
  triggerAbort(reason?: unknown): void;
}

/** 可观察监听清理的 AbortSignal 替身 */
export function createFakeSignal(): FakeSignal {
  const listeners = new Set<() => void>();
  const signal: FakeSignal = {
    aborted: false,
    reason: undefined,
    addEventListener: vi.fn((_event: string, listener: () => void) => {
      listeners.add(listener);
    }),
    removeEventListener: vi.fn((_event: string, listener: () => void) => {
      listeners.delete(listener);
    }),
    triggerAbort(reason?: unknown) {
      signal.aborted = true;
      signal.reason = reason;
      for (const listener of Array.from(listeners)) listener();
    },
  };
  return signal;
}

/** 等待微任务队列清空，让 Promise 链上的状态迁移完成 */
export async function flushPromises(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}