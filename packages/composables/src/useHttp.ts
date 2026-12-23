import {
  computed,
  getCurrentScope,
  onScopeDispose,
  reactive,
  ref,
  shallowReadonly,
  shallowRef,
} from "vue";
import type { Ref } from "vue";
import type { AxiosInstance, AxiosRequestConfig, AxiosResponse } from "axios";

/**
 * Axios 请求封装：响应式风格（useHttp）与 Promise 风格（useHttpPromise，兼容别名 useSyncHttp）。
 *
 * 两种风格共享同一套请求执行逻辑与 `setupHttp` 注入的默认实例：
 * - 每个请求独立 `AbortController`，可合并调用方 `config.signal`；
 * - `cancelKey` 在同一运行时内实现同 key 请求互斥；
 * - 活跃 scope 销毁时自动取消在途请求（可通过 `autoCancel: false` 关闭）；
 * - 取消以 `ERR_CANCELED` 判定，不写入句柄 `error`，但正常扣减 `pendingCount`；
 * - 配置对象浅拷贝后注入 signal，不修改调用方对象，`cancelKey` / `immediate` /
 *   `initialData` 转发前剥离。
 *
 * 本文件只做 `import type` 引入 axios，运行时零依赖。
 */

export type HttpRequestStatus =
  | "idle"
  | "pending"
  | "success"
  | "error"
  | "canceled";

/** axios 请求配置 + `cancelKey`（同运行时内同 key 请求互斥） */
export type UseHttpRequestConfig<D = any> = AxiosRequestConfig<D> & {
  /** 非空字符串生效；其它值按未提供处理，转发 axios 前剥离 */
  cancelKey?: string;
};

/** 响应式风格的请求配置：在公共配置上增加延迟执行与初始数据 */
export interface UseHttpReactiveConfig<T = any, D = any>
  extends UseHttpRequestConfig<D> {
  /** 是否立即发起请求；未传时回落到 `UseHttpOptions.immediate`（默认 true） */
  immediate?: boolean;
  /** 请求成功前句柄 `data` 的初始值，默认 undefined */
  initialData?: T;
}

export interface UseHttpOptions {
  /** 本次使用的 axios 实例；省略或 `null` 时使用 `setupHttp` 的默认实例 */
  instance?: AxiosInstance | null;
  /** 作用域销毁时自动取消在途请求，默认 true；仅严格 boolean 生效 */
  autoCancel?: boolean;
  /** 响应式风格是否立即发起请求，默认 true；仅严格 boolean 生效 */
  immediate?: boolean;
}

/** Promise 风格选项：调用即返回 Promise，没有延迟执行选项 */
export type UseHttpPromiseOptions = Omit<UseHttpOptions, "immediate">;

/**
 * @deprecated 自 `1.1.2` 起请改用 {@link UseHttpPromiseOptions}；`UseSyncHttpOptions` 仅为 1.x 兼容别名，将在 `2.0.0` 移除。
 */
export type UseSyncHttpOptions = UseHttpPromiseOptions;

export interface HttpRequestHandle<T = any> {
  /** 生命周期状态 */
  readonly status: HttpRequestStatus;
  /** 是否有在途请求，等价于 `status === "pending"` */
  readonly loading: boolean;
  /** 成功后的 `response.data`；初始为 `initialData` 或 undefined */
  readonly data: T | undefined;
  /** 成功后的完整响应；初始 null */
  readonly response: AxiosResponse<T> | null;
  /** 非取消失败的错误；初始 null */
  readonly error: unknown | null;
  /** 是否被取消 */
  readonly canceled: boolean;
  /** 当前请求的 Promise；`immediate: false` 且尚未 `execute()` 时为 null */
  readonly promise: Promise<AxiosResponse<T>> | null;

  /** 发起或再次发起请求；在途时先取消当前请求 */
  execute(): Promise<AxiosResponse<T>>;
  /** 仅取消本次请求；幂等，未在途时无操作 */
  cancel(reason?: unknown): void;
}

export interface UseHttp {
  request<T = any, D = any>(
    config?: UseHttpReactiveConfig<T, D> | null,
  ): HttpRequestHandle<T>;
  get<T = any, D = any>(
    url: string,
    config?: UseHttpReactiveConfig<T, D> | null,
  ): HttpRequestHandle<T>;
  delete<T = any, D = any>(
    url: string,
    config?: UseHttpReactiveConfig<T, D> | null,
  ): HttpRequestHandle<T>;
  head<T = any, D = any>(
    url: string,
    config?: UseHttpReactiveConfig<T, D> | null,
  ): HttpRequestHandle<T>;
  options<T = any, D = any>(
    url: string,
    config?: UseHttpReactiveConfig<T, D> | null,
  ): HttpRequestHandle<T>;
  post<T = any, D = any>(
    url: string,
    data?: D,
    config?: UseHttpReactiveConfig<T, D> | null,
  ): HttpRequestHandle<T>;
  put<T = any, D = any>(
    url: string,
    data?: D,
    config?: UseHttpReactiveConfig<T, D> | null,
  ): HttpRequestHandle<T>;
  patch<T = any, D = any>(
    url: string,
    data?: D,
    config?: UseHttpReactiveConfig<T, D> | null,
  ): HttpRequestHandle<T>;
  postForm<T = any, D = any>(
    url: string,
    data?: D,
    config?: UseHttpReactiveConfig<T, D> | null,
  ): HttpRequestHandle<T>;
  putForm<T = any, D = any>(
    url: string,
    data?: D,
    config?: UseHttpReactiveConfig<T, D> | null,
  ): HttpRequestHandle<T>;
  patchForm<T = any, D = any>(
    url: string,
    data?: D,
    config?: UseHttpReactiveConfig<T, D> | null,
  ): HttpRequestHandle<T>;

  readonly loading: boolean;
  readonly pendingCount: number;

  cancel(cancelKey: string): void;
  cancelAll(reason?: unknown): void;
}

export interface UseHttpPromise {
  request<T = any, R = AxiosResponse<T>, D = any>(
    config?: UseHttpRequestConfig<D> | null,
  ): Promise<R>;
  get<T = any, R = AxiosResponse<T>, D = any>(
    url: string,
    config?: UseHttpRequestConfig<D> | null,
  ): Promise<R>;
  delete<T = any, R = AxiosResponse<T>, D = any>(
    url: string,
    config?: UseHttpRequestConfig<D> | null,
  ): Promise<R>;
  head<T = any, R = AxiosResponse<T>, D = any>(
    url: string,
    config?: UseHttpRequestConfig<D> | null,
  ): Promise<R>;
  options<T = any, R = AxiosResponse<T>, D = any>(
    url: string,
    config?: UseHttpRequestConfig<D> | null,
  ): Promise<R>;
  post<T = any, R = AxiosResponse<T>, D = any>(
    url: string,
    data?: D,
    config?: UseHttpRequestConfig<D> | null,
  ): Promise<R>;
  put<T = any, R = AxiosResponse<T>, D = any>(
    url: string,
    data?: D,
    config?: UseHttpRequestConfig<D> | null,
  ): Promise<R>;
  patch<T = any, R = AxiosResponse<T>, D = any>(
    url: string,
    data?: D,
    config?: UseHttpRequestConfig<D> | null,
  ): Promise<R>;
  postForm<T = any, R = AxiosResponse<T>, D = any>(
    url: string,
    data?: D,
    config?: UseHttpRequestConfig<D> | null,
  ): Promise<R>;
  putForm<T = any, R = AxiosResponse<T>, D = any>(
    url: string,
    data?: D,
    config?: UseHttpRequestConfig<D> | null,
  ): Promise<R>;
  patchForm<T = any, R = AxiosResponse<T>, D = any>(
    url: string,
    data?: D,
    config?: UseHttpRequestConfig<D> | null,
  ): Promise<R>;
  getUri: AxiosInstance["getUri"];

  readonly loading: boolean;
  readonly pendingCount: number;

  cancel(cancelKey: string): void;
  cancelAll(reason?: unknown): void;
}

/**
 * @deprecated 自 `1.1.2` 起请改用 {@link UseHttpPromise}；`UseSyncHttp` 仅为 1.x 兼容别名，将在 `2.0.0` 移除。
 */
export type UseSyncHttp = UseHttpPromise;

/** setupHttp 装配校验要求的方法（也是本模块对外暴露的全部请求方法） */
const INSTANCE_METHODS = [
  "request",
  "get",
  "delete",
  "head",
  "options",
  "post",
  "put",
  "patch",
  "postForm",
  "putForm",
  "patchForm",
  "getUri",
] as const;

type RequestMethod = Exclude<(typeof INSTANCE_METHODS)[number], "getUri">;

/** 模块级默认实例；仅由 setupHttp 写入，两种风格共用 */
let defaultInstance: AxiosInstance | null = null;

/** 服务端环境下 setupHttp 的 dev 告警只输出一次 */
let warnedServerSetupHttp = false;

function warnServerSetupHttp(): void {
  if (typeof window !== "undefined") return;
  const meta = import.meta as ImportMeta & { env?: { DEV?: boolean } };
  if (meta.env?.DEV !== true) return;
  if (warnedServerSetupHttp) return;
  warnedServerSetupHttp = true;
  console.warn(
    "[@vueboot/composables] setupHttp() was called in a server / SSR environment: the default axios instance is shared across requests and can leak auth or tenant context. Pass options.instance to useHttp() / useHttpPromise() per request instead.",
  );
}

function isAxiosInstanceLike(value: unknown): value is AxiosInstance {
  // axios.create() 返回的是带请求方法的可调用函数对象，不能只接受普通 object
  if (
    value === null ||
    (typeof value !== "object" && typeof value !== "function")
  ) {
    return false;
  }
  try {
    // Array.isArray 对 revoked Proxy 会抛 TypeError，必须放在 try 内
    if (Array.isArray(value)) return false;
    const candidate = value as Record<string, unknown>;
    for (const method of INSTANCE_METHODS) {
      if (typeof candidate[method] !== "function") return false;
    }
    return true;
  } catch {
    // Proxy / 抛错 getter / revoked Proxy：形状不可判定，按非法实例处理
    return false;
  }
}

/**
 * 设置 / 覆盖 / 清空模块级默认 axios 实例（`useHttp` 与 `useHttpPromise` 共用）。
 *
 * @param instance 合法的 axios 实例；传 `null` 清空默认实例
 * @throws {TypeError} `instance` 不是合法 axios 实例（含 `undefined`、Proxy / 抛错 getter）
 */
export function setupHttp(instance: AxiosInstance | null): void {
  if (instance === null) {
    defaultInstance = null;
    return;
  }
  if (!isAxiosInstanceLike(instance)) {
    throw new TypeError(
      "[@vueboot/composables] setupHttp: instance must be a valid axios instance with request/get/post methods",
    );
  }
  warnServerSetupHttp();
  defaultInstance = instance;
}

interface SanitizedOptions {
  instance: AxiosInstance;
  autoCancel: boolean;
  immediate: boolean;
}

function readOptions(
  options: UseHttpOptions | UseHttpPromiseOptions | null | undefined,
): {
  instance: unknown;
  autoCancel: unknown;
  immediate: unknown;
} {
  const empty = {
    instance: undefined,
    autoCancel: undefined,
    immediate: undefined,
  };
  try {
    if (
      options === null ||
      options === undefined ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      return empty;
    }
    const record = options as unknown as Record<string, unknown>;
    const read = (key: keyof UseHttpOptions): unknown => {
      try {
        return record[key];
      } catch {
        return undefined;
      }
    };
    return {
      instance: read("instance"),
      autoCancel: read("autoCancel"),
      immediate: read("immediate"),
    };
  } catch {
    // 形状守卫抛错（例如 revoked Proxy）：按默认配置处理
    return empty;
  }
}

function sanitizeOptions(
  options: UseHttpOptions | UseHttpPromiseOptions | null | undefined,
  allowImmediate: boolean,
): SanitizedOptions {
  const raw = readOptions(options);
  let instance: AxiosInstance | null;
  if (raw.instance !== undefined && raw.instance !== null) {
    if (!isAxiosInstanceLike(raw.instance)) {
      throw new TypeError(
        "[@vueboot/composables] useHttp: options.instance is not a valid axios instance",
      );
    }
    instance = raw.instance;
  } else {
    instance = defaultInstance;
    if (!instance) {
      throw new TypeError(
        "[@vueboot/composables] useHttp: no available axios instance; call setupHttp(instance) first or pass options.instance",
      );
    }
  }
  return {
    instance,
    autoCancel: typeof raw.autoCancel === "boolean" ? raw.autoCancel : true,
    immediate:
      allowImmediate && typeof raw.immediate === "boolean"
        ? raw.immediate
        : true,
  };
}

interface ParsedRequestConfig {
  /** 已剥离自定义字段的 axios 配置浅拷贝 */
  config: Record<string, unknown>;
  cancelKey: string | null;
  immediate: boolean | null;
  initialData: unknown;
  userSignal: AbortSignal | undefined;
}

function extractAbortSignal(value: unknown): AbortSignal | undefined {
  try {
    if (
      value !== null &&
      typeof value === "object" &&
      typeof (value as AbortSignal).addEventListener === "function" &&
      typeof (value as AbortSignal).removeEventListener === "function"
    ) {
      return value as AbortSignal;
    }
  } catch {
    // Proxy / 抛错 getter：按未提供处理
  }
  return undefined;
}

function safeRead(source: Record<string, unknown>, key: string): unknown {
  try {
    return source[key];
  } catch {
    // 单个字段 getter 抛错：该字段按未提供处理，不影响其它配置
    return undefined;
  }
}

function parseConfig(input: unknown): ParsedRequestConfig {
  const empty: ParsedRequestConfig = {
    config: {},
    cancelKey: null,
    immediate: null,
    initialData: undefined,
    userSignal: undefined,
  };
  try {
    if (input === null || typeof input !== "object" || Array.isArray(input)) {
      return empty;
    }
    const source = input as Record<string, unknown>;
    // 无原型对象：避免配置里自有 "__proto__" 键触发原型赋值；signal 统一在 dispatch 注入
    const copy: Record<string, unknown> = Object.create(null);
    for (const key of Object.keys(source)) {
      if (
        key === "cancelKey" ||
        key === "immediate" ||
        key === "initialData" ||
        key === "signal"
      ) {
        continue;
      }
      try {
        copy[key] = source[key];
      } catch {
        // 单个字段 getter 抛错：丢弃该字段，其它配置继续保留
      }
    }
    const cancelKey = safeRead(source, "cancelKey");
    const immediate = safeRead(source, "immediate");
    return {
      config: copy,
      cancelKey:
        typeof cancelKey === "string" && cancelKey.length > 0 ? cancelKey : null,
      immediate: typeof immediate === "boolean" ? immediate : null,
      initialData: safeRead(source, "initialData"),
      userSignal: extractAbortSignal(safeRead(source, "signal")),
    };
  } catch {
    // 配置对象本身不可遍历（例如 Proxy ownKeys 抛错）：按空配置处理
    return empty;
  }
}


function createAbortController(): AbortController | null {
  try {
    if (typeof AbortController !== "function") return null;
    const controller = new AbortController();
    const candidate = controller as unknown as {
      abort?: unknown;
      signal?: unknown;
    };
    if (
      typeof candidate.abort !== "function" ||
      candidate.signal === null ||
      typeof candidate.signal !== "object"
    ) {
      return null;
    }
    return controller;
  } catch {
    return null;
  }
}

function abortQuietly(controller: AbortController, reason?: unknown): void {
  try {
    controller.abort(reason);
  } catch {
    try {
      controller.abort();
    } catch {
      /* 环境不支持 abort：忽略 */
    }
  }
}

/** 把用户 signal 链接到内部 controller；返回清理监听函数 */
function linkUserSignal(
  controller: AbortController,
  userSignal: AbortSignal | undefined,
): () => void {
  if (!userSignal) return () => undefined;
  let aborted = false;
  try {
    aborted = userSignal.aborted === true;
  } catch {
    return () => undefined;
  }
  if (aborted) {
    let reason: unknown;
    try {
      reason = (userSignal as AbortSignal & { reason?: unknown }).reason;
    } catch {
      reason = undefined;
    }
    abortQuietly(controller, reason);
    return () => undefined;
  }
  const onAbort = (): void => {
    let reason: unknown;
    try {
      reason = (userSignal as AbortSignal & { reason?: unknown }).reason;
    } catch {
      reason = undefined;
    }
    abortQuietly(controller, reason);
  };
  try {
    userSignal.addEventListener("abort", onAbort, { once: true });
  } catch {
    return () => undefined;
  }
  return () => {
    try {
      userSignal.removeEventListener("abort", onAbort);
    } catch {
      /* 移除失败无补救手段 */
    }
  };
}

/** 结构化判断 axios 取消错误，避免运行时依赖 axios */
function isCanceledError(error: unknown): boolean {
  try {
    if (error !== null && typeof error === "object") {
      const record = error as {
        code?: unknown;
        name?: unknown;
        __CANCEL__?: unknown;
      };
      return (
        record.code === "ERR_CANCELED" ||
        record.__CANCEL__ === true ||
        record.name === "CanceledError"
      );
    }
  } catch {
    // 抛错 getter：按非取消处理
  }
  return false;
}

function readResponseData(response: unknown): unknown {
  try {
    if (response !== null && typeof response === "object") {
      return (response as { data?: unknown }).data;
    }
  } catch {
    // 抛错 getter：按 undefined 处理
  }
  return undefined;
}

interface Runtime {
  instance: AxiosInstance;
  pendingCount: Ref<number>;
  controllers: Set<AbortController>;
  keyed: Map<string, AbortController>;
  cancel: (cancelKey: string) => void;
  cancelAll: (reason?: unknown) => void;
}

interface DispatchHooks<T = unknown> {
  onStart?: (controller: AbortController | null) => void;
  onFulfill?: (response: AxiosResponse<T>) => void;
  onReject?: (error: unknown, canceled: boolean) => void;
}

function createRuntime(
  instance: AxiosInstance,
  autoCancel: boolean,
): Runtime {
  const pendingCount = ref(0);
  const controllers = new Set<AbortController>();
  const keyed = new Map<string, AbortController>();

  const cancelAll = (reason?: unknown): void => {
    const active = Array.from(controllers);
    controllers.clear();
    keyed.clear();
    for (const controller of active) {
      abortQuietly(controller, reason);
    }
  };

  const cancel = (cancelKey: string): void => {
    if (typeof cancelKey !== "string" || cancelKey.length === 0) return;
    const controller = keyed.get(cancelKey);
    if (!controller) return;
    keyed.delete(cancelKey);
    controllers.delete(controller);
    abortQuietly(controller);
  };

  const runtime: Runtime = {
    instance,
    pendingCount,
    controllers,
    keyed,
    cancel,
    cancelAll,
  };

  if (autoCancel && getCurrentScope()) {
    onScopeDispose(() => runtime.cancelAll());
  }

  return runtime;
}

function buildInvokeArgs(
  method: RequestMethod,
  url: string | undefined,
  data: unknown,
  hasData: boolean,
  config: Record<string, unknown>,
): unknown[] {
  if (method === "request") return [config];
  if (hasData) return [url, data, config];
  return [url, config];
}

function dispatch<T>(
  runtime: Runtime,
  method: RequestMethod,
  url: string | undefined,
  data: unknown,
  hasData: boolean,
  parsed: ParsedRequestConfig,
  hooks?: DispatchHooks<T>,
): Promise<AxiosResponse<T>> {
  // 每次执行浅拷贝配置，避免多次 execute / 多个请求串用 signal
  const config: Record<string, unknown> = { ...parsed.config };
  const controller = createAbortController();
  let cleanupSignal: () => void = () => undefined;

  if (controller) {
    cleanupSignal = linkUserSignal(controller, parsed.userSignal);
    config.signal = controller.signal;
  } else if (parsed.userSignal) {
    // 没有内部 controller 时直接透传用户 signal，仍支持手动取消
    config.signal = parsed.userSignal;
  }

  if (parsed.cancelKey && controller) {
    const previous = runtime.keyed.get(parsed.cancelKey);
    if (previous && previous !== controller) abortQuietly(previous);
    runtime.keyed.set(parsed.cancelKey, controller);
  }
  if (controller) runtime.controllers.add(controller);
  runtime.pendingCount.value += 1;
  hooks?.onStart?.(controller);

  let rawPromise: Promise<AxiosResponse<T>>;
  try {
    const fn = (runtime.instance as unknown as Record<string, unknown>)[method];
    if (typeof fn !== "function") {
      throw new TypeError(
        `[@vueboot/composables] axios instance is missing method ${method}`,
      );
    }
    const args = buildInvokeArgs(method, url, data, hasData, config);
    const result = Reflect.apply(
      fn as (...args: unknown[]) => unknown,
      runtime.instance,
      args,
    );
    rawPromise = Promise.resolve(result as Promise<AxiosResponse<T>>);
  } catch (error) {
    rawPromise = Promise.reject(error);
  }

  const finalize = (): void => {
    cleanupSignal();
    if (controller) runtime.controllers.delete(controller);
    if (
      parsed.cancelKey &&
      controller &&
      runtime.keyed.get(parsed.cancelKey) === controller
    ) {
      runtime.keyed.delete(parsed.cancelKey);
    }
    runtime.pendingCount.value = Math.max(0, runtime.pendingCount.value - 1);
  };

  return rawPromise.then(
    (response) => {
      finalize();
      hooks?.onFulfill?.(response);
      return response;
    },
    (error) => {
      finalize();
      const canceled = isCanceledError(error);
      hooks?.onReject?.(error, canceled);
      throw error;
    },
  );
}

function wrapReactiveInstanceState(runtime: Runtime) {
  return {
    loading: computed(() => runtime.pendingCount.value > 0),
    pendingCount: runtime.pendingCount,
    cancel: runtime.cancel,
    cancelAll: runtime.cancelAll,
  };
}

function createHandle<T>(
  runtime: Runtime,
  method: RequestMethod,
  url: string | undefined,
  data: unknown,
  hasData: boolean,
  parsed: ParsedRequestConfig,
  immediate: boolean,
): HttpRequestHandle<T> {
  const statusRef = ref<HttpRequestStatus>("idle");
  const dataRef = shallowRef<T | undefined>(parsed.initialData as T | undefined);
  const responseRef = shallowRef<AxiosResponse<T> | null>(null);
  const errorRef = shallowRef<unknown | null>(null);
  const canceledRef = ref(false);
  const promiseRef = shallowRef<Promise<AxiosResponse<T>> | null>(null);

  let attempt = 0;
  let activeController: AbortController | null = null;

  const execute = (): Promise<AxiosResponse<T>> => {
    attempt += 1;
    const currentAttempt = attempt;
    // 再次 execute 时先取消本次句柄的上一个在途请求
    if (activeController) {
      const previous = activeController;
      activeController = null;
      abortQuietly(previous);
    }
    statusRef.value = "pending";
    errorRef.value = null;
    canceledRef.value = false;

    const hooks: DispatchHooks<T> = {
      onStart: (controller) => {
        activeController = controller;
      },
      onFulfill: (response) => {
        if (currentAttempt !== attempt) return;
        activeController = null;
        statusRef.value = "success";
        responseRef.value = response;
        dataRef.value = readResponseData(response) as T;
        errorRef.value = null;
        canceledRef.value = false;
      },
      onReject: (error, canceled) => {
        if (currentAttempt !== attempt) return;
        activeController = null;
        canceledRef.value = canceled;
        statusRef.value = canceled ? "canceled" : "error";
        if (!canceled) errorRef.value = error;
      },
    };

    const promise = dispatch<T>(
      runtime,
      method,
      url,
      data,
      hasData,
      parsed,
      hooks,
    );
    // 仅消费模板状态、不 await 时避免触发 unhandledrejection；
    // await handle.promise / execute() 仍能收到原始 rejection。
    void promise.catch(() => undefined);
    promiseRef.value = promise;
    return promise;
  };

  const cancel = (reason?: unknown): void => {
    if (statusRef.value !== "pending") return;
    const controller = activeController;
    if (!controller) return;
    abortQuietly(controller, reason);
  };

  const handle = shallowReadonly(
    reactive({
      status: statusRef,
      loading: computed(() => statusRef.value === "pending"),
      data: dataRef,
      response: responseRef,
      error: errorRef,
      canceled: canceledRef,
      promise: promiseRef,
      execute,
      cancel,
    }),
  );

  if (immediate) execute();

  return handle as unknown as HttpRequestHandle<T>;
}

function runReactive<T>(
  runtime: Runtime,
  method: RequestMethod,
  url: string | undefined,
  data: unknown,
  hasData: boolean,
  config: unknown,
  optionImmediate: boolean,
): HttpRequestHandle<T> {
  const parsed = parseConfig(config);
  const immediate =
    parsed.immediate !== null ? parsed.immediate : optionImmediate;
  return createHandle<T>(
    runtime,
    method,
    url,
    data,
    hasData,
    parsed,
    immediate,
  );
}

function runPromise<T = any, R = AxiosResponse<T>>(
  runtime: Runtime,
  method: RequestMethod,
  url: string | undefined,
  data: unknown,
  hasData: boolean,
  config: unknown,
): Promise<R> {
  const parsed = parseConfig(config);
  return dispatch<T>(
    runtime,
    method,
    url,
    data,
    hasData,
    parsed,
  ) as unknown as Promise<R>;
}

/**
 * 响应式风格接口：调用请求方法立即（或延迟）返回响应式句柄。
 *
 * @param options 实例覆盖 / 自动取消 / 是否立即执行
 * @returns 响应式请求接口（方法可解构；状态字段自动解包，不要解构）
 * @throws {TypeError} 显式传入非法 `instance`，或没有可用默认实例
 */
export function useHttp(options?: UseHttpOptions | null): UseHttp {
  const sanitized = sanitizeOptions(options, true);
  const runtime = createRuntime(sanitized.instance, sanitized.autoCancel);
  const optionImmediate = sanitized.immediate;

  const api = {
    request: <T = any, D = any>(config?: UseHttpReactiveConfig<T, D> | null) =>
      runReactive<T>(runtime, "request", undefined, undefined, false, config, optionImmediate),
    get: <T = any, D = any>(
      url: string,
      config?: UseHttpReactiveConfig<T, D> | null,
    ) => runReactive<T>(runtime, "get", url, undefined, false, config, optionImmediate),
    delete: <T = any, D = any>(
      url: string,
      config?: UseHttpReactiveConfig<T, D> | null,
    ) => runReactive<T>(runtime, "delete", url, undefined, false, config, optionImmediate),
    head: <T = any, D = any>(
      url: string,
      config?: UseHttpReactiveConfig<T, D> | null,
    ) => runReactive<T>(runtime, "head", url, undefined, false, config, optionImmediate),
    options: <T = any, D = any>(
      url: string,
      config?: UseHttpReactiveConfig<T, D> | null,
    ) =>
      runReactive<T>(runtime, "options", url, undefined, false, config, optionImmediate),
    post: <T = any, D = any>(
      url: string,
      data?: D,
      config?: UseHttpReactiveConfig<T, D> | null,
    ) => runReactive<T>(runtime, "post", url, data, true, config, optionImmediate),
    put: <T = any, D = any>(
      url: string,
      data?: D,
      config?: UseHttpReactiveConfig<T, D> | null,
    ) => runReactive<T>(runtime, "put", url, data, true, config, optionImmediate),
    patch: <T = any, D = any>(
      url: string,
      data?: D,
      config?: UseHttpReactiveConfig<T, D> | null,
    ) => runReactive<T>(runtime, "patch", url, data, true, config, optionImmediate),
    postForm: <T = any, D = any>(
      url: string,
      data?: D,
      config?: UseHttpReactiveConfig<T, D> | null,
    ) =>
      runReactive<T>(runtime, "postForm", url, data, true, config, optionImmediate),
    putForm: <T = any, D = any>(
      url: string,
      data?: D,
      config?: UseHttpReactiveConfig<T, D> | null,
    ) => runReactive<T>(runtime, "putForm", url, data, true, config, optionImmediate),
    patchForm: <T = any, D = any>(
      url: string,
      data?: D,
      config?: UseHttpReactiveConfig<T, D> | null,
    ) =>
      runReactive<T>(runtime, "patchForm", url, data, true, config, optionImmediate),
    ...wrapReactiveInstanceState(runtime),
  };

  return shallowReadonly(reactive(api)) as unknown as UseHttp;
}

/**
 * Promise 风格接口：方法与 axios 签名一致，调用即返回 Promise。
 *
 * @param options 实例覆盖 / 自动取消
 * @returns Promise 风格请求接口（方法可解构；状态字段自动解包，不要解构）
 * @throws {TypeError} 显式传入非法 `instance`，或没有可用默认实例
 * @example
 * import { useHttpPromise } from "@vueboot/composables/use-http";
 * const { get } = useHttpPromise();
 * const res = await get("/users");
 */
export function useHttpPromise(
  options?: UseHttpPromiseOptions | null,
): UseHttpPromise {
  const sanitized = sanitizeOptions(options, false);
  const runtime = createRuntime(sanitized.instance, sanitized.autoCancel);
  const instance = sanitized.instance;

  const api = {
    request: <T = any, R = AxiosResponse<T>, D = any>(
      config?: UseHttpRequestConfig<D> | null,
    ) => runPromise<T, R>(runtime, "request", undefined, undefined, false, config),
    get: <T = any, R = AxiosResponse<T>, D = any>(
      url: string,
      config?: UseHttpRequestConfig<D> | null,
    ) => runPromise<T, R>(runtime, "get", url, undefined, false, config),
    delete: <T = any, R = AxiosResponse<T>, D = any>(
      url: string,
      config?: UseHttpRequestConfig<D> | null,
    ) => runPromise<T, R>(runtime, "delete", url, undefined, false, config),
    head: <T = any, R = AxiosResponse<T>, D = any>(
      url: string,
      config?: UseHttpRequestConfig<D> | null,
    ) => runPromise<T, R>(runtime, "head", url, undefined, false, config),
    options: <T = any, R = AxiosResponse<T>, D = any>(
      url: string,
      config?: UseHttpRequestConfig<D> | null,
    ) => runPromise<T, R>(runtime, "options", url, undefined, false, config),
    post: <T = any, R = AxiosResponse<T>, D = any>(
      url: string,
      data?: D,
      config?: UseHttpRequestConfig<D> | null,
    ) => runPromise<T, R>(runtime, "post", url, data, true, config),
    put: <T = any, R = AxiosResponse<T>, D = any>(
      url: string,
      data?: D,
      config?: UseHttpRequestConfig<D> | null,
    ) => runPromise<T, R>(runtime, "put", url, data, true, config),
    patch: <T = any, R = AxiosResponse<T>, D = any>(
      url: string,
      data?: D,
      config?: UseHttpRequestConfig<D> | null,
    ) => runPromise<T, R>(runtime, "patch", url, data, true, config),
    postForm: <T = any, R = AxiosResponse<T>, D = any>(
      url: string,
      data?: D,
      config?: UseHttpRequestConfig<D> | null,
    ) => runPromise<T, R>(runtime, "postForm", url, data, true, config),
    putForm: <T = any, R = AxiosResponse<T>, D = any>(
      url: string,
      data?: D,
      config?: UseHttpRequestConfig<D> | null,
    ) => runPromise<T, R>(runtime, "putForm", url, data, true, config),
    patchForm: <T = any, R = AxiosResponse<T>, D = any>(
      url: string,
      data?: D,
      config?: UseHttpRequestConfig<D> | null,
    ) => runPromise<T, R>(runtime, "patchForm", url, data, true, config),
    getUri: ((...args: Parameters<AxiosInstance["getUri"]>) =>
      Reflect.apply(
        instance.getUri as (...args: unknown[]) => unknown,
        instance,
        args,
      )) as AxiosInstance["getUri"],
    ...wrapReactiveInstanceState(runtime),
  };

  return shallowReadonly(reactive(api)) as unknown as UseHttpPromise;
}

/**
 * `useHttpPromise` 的 1.x 兼容别名。
 *
 * @deprecated 自 `1.1.2` 起更名为 {@link useHttpPromise}，请改用 `useHttpPromise`；
 * 原名 `useSyncHttp` 是依据 async/await 同步等等请求场景进行命名，容易被误解为同步（阻塞式）请求，而该入口实际返回 Promise，因此更名为 `useHttpPromise`，与响应式风格的 `useHttp` 形成明确对照
 * 本别名仅为保证 1.x 不破坏既有导入而保留，将在 `2.0.0` 移除。
 * @param options 实例覆盖 / 自动取消
 * @returns 与 `useHttpPromise` 完全一致的 Promise 风格请求接口
 * @throws {TypeError} 显式传入非法 `instance`，或没有可用默认实例
 */
export function useSyncHttp(
  options?: UseHttpPromiseOptions | null,
): UseHttpPromise {
  return useHttpPromise(options);
}
