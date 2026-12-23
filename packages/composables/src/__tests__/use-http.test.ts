import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AxiosInstance } from "axios";
import { effectScope } from "vue";

import { setupHttp, useHttp, useHttpPromise, useSyncHttp } from "../use-http";
import {
  ALL_METHODS,
  DATA_METHODS,
  URL_METHODS,
  createControlledFakeAxios,
  createFakeAxios,
  createFakeSignal,
  createResponse,
  flushPromises,
  getConfigArg,
} from "./http-test-helpers";
import type { FakeCall, RequestMethodName } from "./http-test-helpers";

function throwingProxy<T extends object>(target: T): T {
  return new Proxy(target, {
    get() {
      throw new Error("getter boom");
    },
    ownKeys() {
      throw new Error("keys boom");
    },
  });
}

beforeEach(() => {
  setupHttp(null);
});

afterEach(() => {
  setupHttp(null);
  vi.unstubAllGlobals();
});

describe("setupHttp 装配校验", () => {
  it("非法实例抛 TypeError，不污染默认实例", () => {
    const valid = createFakeAxios().instance;
    setupHttp(valid);

    const { proxy: revoked, revoke } = Proxy.revocable({}, {});
    revoke();
    const invalid: unknown[] = [
      undefined,
      1,
      "axios",
      {},
      [],
      throwingProxy({}),
      revoked,
      { request() {}, get() {} },
    ];
    for (const value of invalid) {
      expect(() => setupHttp(value as AxiosInstance)).toThrow(TypeError);
      expect(() => setupHttp(value as AxiosInstance)).toThrow(/valid axios instance/);
    }

    // 默认实例仍可正常使用
    expect(useHttpPromise().get).toBeTypeOf("function");
  });

  it("缺少任一请求方法（含 getUri）按非法实例处理", () => {
    for (const method of [...ALL_METHODS, "getUri"] as const) {
      const { instance, methods } = createFakeAxios();
      delete methods[method];
      expect(() => setupHttp(instance)).toThrow(TypeError);
    }
  });

  it("接受可调用的 axios 实例（axios.create 返回带方法的函数对象）", () => {
    const { methods, calls } = createFakeAxios();
    const callable = Object.assign(
      (config: unknown) =>
        (methods.request as (arg: unknown) => unknown)(config),
      methods,
    );

    expect(() => setupHttp(callable as unknown as AxiosInstance)).not.toThrow();
    expect(() =>
      useHttpPromise({ instance: callable as unknown as AxiosInstance }),
    ).not.toThrow();

    void useHttpPromise().get("/users");
    expect(calls).toHaveLength(1);
  });

  it("重复调用允许覆盖，传 null 清空", () => {
    const first = createFakeAxios();
    const second = createFakeAxios();
    setupHttp(first.instance);
    setupHttp(second.instance);

    void useHttpPromise().get("/users");
    expect(first.calls).toHaveLength(0);
    expect(second.calls).toHaveLength(1);

    setupHttp(null);
    expect(() => useHttpPromise()).toThrow(TypeError);
    expect(() => useHttp()).toThrow(TypeError);
  });

  it("默认实例在 useHttp / useHttpPromise 调用时快照", () => {
    const first = createFakeAxios();
    const second = createFakeAxios();
    setupHttp(first.instance);
    const sync = useHttpPromise();
    const reactive = useHttp();

    setupHttp(second.instance);
    void sync.get("/a");
    reactive.get("/b");

    expect(first.calls.map((call) => call.method)).toEqual(["get", "get"]);
    expect(second.calls).toHaveLength(0);
  });
});

describe("useHttp / useHttpPromise 选项与入参兜底", () => {
  it("没有默认实例且未传 instance 时抛 TypeError", () => {
    expect(() => useHttpPromise()).toThrow(TypeError);
    expect(() => useHttpPromise({})).toThrow(TypeError);
    expect(() => useHttp()).toThrow(TypeError);
    expect(() => useHttp({ instance: null })).toThrow(TypeError);
  });

  it("options 为 null / 非对象 / 数组 / 抛错 Proxy 时按默认配置处理", () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);

    const { proxy: revoked, revoke } = Proxy.revocable({}, {});
    revoke();
    const optionsList = [
      undefined,
      null,
      "bad",
      123,
      [],
      throwingProxy({}),
      revoked,
    ];
    for (const options of optionsList) {
      const sync = useHttpPromise(options as never);
      void sync.get("/x");
    }
    expect(calls).toHaveLength(optionsList.length);
  });

  it("options.instance 覆盖默认实例，显式非法实例抛 TypeError", () => {
    const fallback = createFakeAxios();
    const custom = createFakeAxios();
    setupHttp(fallback.instance);

    const sync = useHttpPromise({ instance: custom.instance });
    void sync.get("/x");
    expect(custom.calls).toHaveLength(1);
    expect(fallback.calls).toHaveLength(0);

    expect(() =>
      useHttpPromise({ instance: {} as AxiosInstance }),
    ).toThrow(TypeError);
    expect(() =>
      useHttp({ instance: [] as unknown as AxiosInstance }),
    ).toThrow(TypeError);
    expect(() =>
      useHttpPromise({ instance: throwingProxy({}) as AxiosInstance }),
    ).toThrow(TypeError);

    // instance: null 使用默认实例
    void useHttpPromise({ instance: null }).get("/y");
    expect(fallback.calls).toHaveLength(1);
  });

  it("autoCancel 非严格 boolean 回退默认 true", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);

    const scope = effectScope();
    let promise: Promise<unknown>;
    scope.run(() => {
      promise = useHttpPromise({ autoCancel: "false" as unknown as boolean }).get(
        "/x",
      );
    });
    expect(requests).toHaveLength(1);
    scope.stop();

    await expect(promise!).rejects.toMatchObject({ code: "ERR_CANCELED" });
  });

  it("useHttpPromise 忽略 immediate 选项", () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);

    void useHttpPromise({ immediate: false } as unknown as {
      instance?: AxiosInstance;
    }).get("/x");
    expect(calls).toHaveLength(1);
  });
});

describe("useHttpPromise 请求转发", () => {
  it("所有方法按 axios 签名转发并返回响应", async () => {
    const { instance, methods, calls } = createFakeAxios();
    setupHttp(instance);
    const sync = useHttpPromise();

    const config = { headers: { "X-Test": "1" } };
    const data = { name: "vueboot" };

    for (const method of URL_METHODS) {
      const response = await (
        sync[method] as (
          url: string,
          cfg?: typeof config,
        ) => Promise<{ data: unknown }>
      )("/x", config);
      expect(response.data).toEqual({ ok: true });
    }
    for (const method of DATA_METHODS) {
      await (
        sync[method] as (
          url: string,
          body?: typeof data,
          cfg?: typeof config,
        ) => Promise<unknown>
      )("/x", data, config);
    }
    await sync.request({ url: "/r", method: "get" });

    expect(calls).toHaveLength(URL_METHODS.length + DATA_METHODS.length + 1);
    const byMethod = new Map<RequestMethodName, FakeCall>(calls.map((c) => [c.method, c]));

    for (const method of URL_METHODS) {
      const call = byMethod.get(method)!;
      expect(call.args[0]).toBe("/x");
      const forwarded = call.args[1] as Record<string, unknown>;
      expect(forwarded.headers).toEqual({ "X-Test": "1" });
      expect(forwarded.signal).toBeDefined();
    }
    for (const method of DATA_METHODS) {
      const call = byMethod.get(method)!;
      expect(call.args[0]).toBe("/x");
      expect(call.args[1]).toBe(data);
      const forwarded = call.args[2] as Record<string, unknown>;
      expect(forwarded.headers).toEqual({ "X-Test": "1" });
      expect(forwarded.signal).toBeDefined();
    }
    const requestCall = byMethod.get("request")!;
    const requestConfig = requestCall.args[0] as Record<string, unknown>;
    expect(requestConfig.url).toBe("/r");
    expect(requestConfig.signal).toBeDefined();
    expect(methods.request).toHaveBeenCalledTimes(1);
  });

  it("自定义配置字段被剥离，调用方配置不被修改", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const sync = useHttpPromise();

    const config = {
      timeout: 100,
      cancelKey: "search",
      immediate: false,
      initialData: [1],
    } as Record<string, unknown>;
    const promise = sync.get("/x", config);
    expect(requests).toHaveLength(1);
    // 通过 fake 读取转发出去的配置
    const forwarded = getConfigArg("get", requests[0]!.args)!;
    expect(forwarded.timeout).toBe(100);
    expect(forwarded).not.toHaveProperty("cancelKey");
    expect(forwarded).not.toHaveProperty("immediate");
    expect(forwarded).not.toHaveProperty("initialData");
    // 原对象不被写入 signal
    expect(Object.keys(config)).toEqual([
      "timeout",
      "cancelKey",
      "immediate",
      "initialData",
    ]);
    expect(config).not.toHaveProperty("signal");
    sync.cancelAll();
    await expect(promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
  });

  it("同一配置对象多次请求不串用 signal", async () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);
    const sync = useHttpPromise();
    const config = { timeout: 10 };

    await sync.get("/a", config);
    await sync.get("/b", config);

    const signalA = (calls[0]!.args[1] as Record<string, unknown>).signal;
    const signalB = (calls[1]!.args[1] as Record<string, unknown>).signal;
    expect(signalA).toBeDefined();
    expect(signalB).toBeDefined();
    expect(signalA).not.toBe(signalB);
    expect(config).toEqual({ timeout: 10 });
  });

  it("config 为 null / 非对象 / 数组 / 抛错 Proxy 时按空配置处理", async () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);
    const sync = useHttpPromise();

    await sync.get("/x", null);
    await sync.get("/x", [] as never);
    await sync.get("/x", "bad" as never);
    await sync.get("/x", throwingProxy({}) as never);

    for (const call of calls) {
      const forwarded = call.args[1] as Record<string, unknown>;
      expect(Object.keys(forwarded).every((key) => key === "signal")).toBe(true);
    }
  });

  it("非法 cancelKey / immediate 字段被忽略", async () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);
    const sync = useHttpPromise();

    await sync.get("/x", {
      cancelKey: "",
      immediate: "yes",
    } as never);

    const forwarded = calls[0]!.args[1] as Record<string, unknown>;
    expect(forwarded).not.toHaveProperty("cancelKey");
    expect(forwarded).not.toHaveProperty("immediate");
  });

  it("getUri 保留 this 绑定并透传参数", () => {
    const { instance, methods } = createFakeAxios();
    (methods as { defaults?: unknown }).defaults = { baseURL: "https://api" };
    methods.getUri = vi.fn(function (this: { defaults: { baseURL: string } }, config?: { url?: string }) {
      return `${this.defaults.baseURL}${config?.url ?? ""}`;
    });
    setupHttp(instance);

    expect(useHttpPromise().getUri({ url: "/users" })).toBe(
      "https://api/users",
    );
  });

  it("实例同步抛错转为 rejected Promise 并维护状态", async () => {
    const boom = new Error("sync boom");
    const fake = createFakeAxios((method) => {
      if (method === "get") throw boom;
      return Promise.resolve(createResponse({ ok: true }));
    });
    setupHttp(fake.instance);
    const sync = useHttpPromise();

    await expect(sync.get("/x")).rejects.toBe(boom);
    expect(sync.pendingCount).toBe(0);
    expect(sync.loading).toBe(false);
  });

  it("实例缺少方法时返回 rejected Promise", async () => {
    const { instance, methods } = createFakeAxios();
    setupHttp(instance);
    const sync = useHttpPromise();
    // 装配校验后方法被删除：调用必须走 rejected Promise 而不是同步抛错
    delete methods.get;

    await expect(sync.get("/x")).rejects.toThrow(/missing method get/);
    expect(sync.pendingCount).toBe(0);
  });

  it("并发请求只维护实例计数，结果由各自 Promise 交付", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const sync = useHttpPromise();

    const failPromise = sync.get("/fail");
    const successPromise = sync.get("/ok");
    expect(sync.pendingCount).toBe(2);
    expect(sync.loading).toBe(true);

    const failure = new Error("network");
    requests[0]!.reject(failure);
    await expect(failPromise).rejects.toBe(failure);
    expect(sync.pendingCount).toBe(1);
    expect(sync.loading).toBe(true);

    requests[1]!.resolve({ list: [1, 2] });
    await expect(successPromise).resolves.toMatchObject({
      data: { list: [1, 2] },
    });
    expect(sync.pendingCount).toBe(0);
    expect(sync.loading).toBe(false);
  });

  it("响应的 data getter 抛错 / 非对象响应时 Promise 原样完成", async () => {
    const fake = createFakeAxios((method) => {
      if (method === "get") {
        return Promise.resolve({
          get data(): never {
            throw new Error("data boom");
          },
        });
      }
      return Promise.resolve(null);
    });
    setupHttp(fake.instance);
    const sync = useHttpPromise();

    await expect(sync.get("/x")).resolves.toBeDefined();
    await expect(sync.post("/y")).resolves.toBeNull();
    expect(sync.pendingCount).toBe(0);
  });

  it("方法可解构、状态属性为只读解包值", () => {
    const { instance } = createFakeAxios();
    setupHttp(instance);
    const sync = useHttpPromise();
    const { get, loading, pendingCount, cancel, cancelAll } = sync;

    expect(typeof get).toBe("function");
    expect(typeof cancel).toBe("function");
    expect(typeof cancelAll).toBe("function");
    expect(loading).toBe(false);
    expect(pendingCount).toBe(0);
    expect(Object.getOwnPropertyDescriptor(sync, "loading")?.get).toBeUndefined();
    expect((sync as unknown as { loading: boolean }).loading).toBe(false);
  });

  it("useHttp / useHttpPromise 返回对象不含实例级 data / error / clearError", () => {
    const { instance } = createFakeAxios();
    setupHttp(instance);
    const sync = useHttpPromise();
    const http = useHttp();

    for (const api of [sync, http] as unknown as Array<
      Record<string, unknown>
    >) {
      expect("data" in api).toBe(false);
      expect("error" in api).toBe(false);
      expect("clearError" in api).toBe(false);
      expect(Object.keys(api)).not.toContain("data");
      expect(Object.keys(api)).not.toContain("error");
      expect(Object.keys(api)).not.toContain("clearError");
    }
  });
});

describe("useHttpPromise 取消", () => {
  it("用户 signal 取消单个请求，监听在 settle 后解绑", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const sync = useHttpPromise();
    const signal = createFakeSignal();

    const promise = sync.get("/x", { signal: signal as unknown as AbortSignal });
    expect(requests).toHaveLength(1);
    expect(sync.pendingCount).toBe(1);
    expect(signal.addEventListener).toHaveBeenCalledTimes(1);

    signal.triggerAbort("user cancel");
    await expect(promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(sync.pendingCount).toBe(0);
    expect(sync.loading).toBe(false);
    expect(signal.removeEventListener).toHaveBeenCalledTimes(1);
  });

  it("用户 signal 已取消时立即取消请求并透传 reason", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const sync = useHttpPromise();
    const signal = createFakeSignal();
    signal.aborted = true;
    signal.reason = "already";

    const promise = sync.get("/x", { signal: signal as unknown as AbortSignal });
    await expect(promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(requests[0]!.config.signal).toMatchObject({ aborted: true });
    expect(signal.addEventListener).not.toHaveBeenCalled();
  });

  it("非法 signal 对象被忽略，注入内部 signal", async () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);

    await useHttpPromise().get("/x", {
      signal: { not: "a signal" } as unknown as AbortSignal,
    });
    const forwarded = calls[0]!.args[1] as Record<string, unknown>;
    expect(forwarded.signal).toBeInstanceOf(AbortSignal);
  });

  it("signal 的 addEventListener / removeEventListener 抛错时仍正常请求", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const sync = useHttpPromise();
    const signal = createFakeSignal();
    signal.addEventListener.mockImplementation(() => {
      throw new Error("add boom");
    });

    const promise = sync.get("/x", { signal: signal as unknown as AbortSignal });
    requests[0]!.resolve({ ok: 1 });
    await expect(promise).resolves.toBeDefined();
    expect(sync.pendingCount).toBe(0);

    const signal2 = createFakeSignal();
    signal2.removeEventListener.mockImplementation(() => {
      throw new Error("remove boom");
    });
    const promise2 = sync.get("/y", { signal: signal2 as unknown as AbortSignal });
    requests[1]!.resolve({ ok: 2 });
    await expect(promise2).resolves.toBeDefined();
  });

  it("cancelAll 取消全部在途请求，幂等且支持 reason", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const sync = useHttpPromise();

    const first = sync.get("/a");
    const second = sync.get("/b");
    expect(sync.pendingCount).toBe(2);
    expect(sync.loading).toBe(true);

    sync.cancelAll("stop");
    expect(() => sync.cancelAll()).not.toThrow();
    await expect(first).rejects.toMatchObject({ code: "ERR_CANCELED" });
    await expect(second).rejects.toMatchObject({ code: "ERR_CANCELED" });
    await flushPromises();
    expect(sync.pendingCount).toBe(0);
    expect(sync.loading).toBe(false);
    expect(requests).toHaveLength(2);
  });

  it("cancel(cancelKey) 只取消对应 key 的请求", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const sync = useHttpPromise();

    const keyed = sync.get("/keyed", { cancelKey: "k" });
    const other = sync.get("/other", { cancelKey: "other" });

    sync.cancel("k");
    await expect(keyed).rejects.toMatchObject({ code: "ERR_CANCELED" });
    requests[1]!.resolve({ ok: true });
    await expect(other).resolves.toBeDefined();
    expect(sync.pendingCount).toBe(0);
  });

  it("cancel 对空 key / 非字符串 / 不存在的 key 无操作", () => {
    const { instance } = createFakeAxios();
    setupHttp(instance);
    const sync = useHttpPromise();

    expect(() => sync.cancel("")).not.toThrow();
    expect(() => sync.cancel(123 as unknown as string)).not.toThrow();
    expect(() => sync.cancel("missing")).not.toThrow();
  });

  it("同 cancelKey 新请求自动取消旧请求，旧请求 settle 不误删新映射", async () => {
    const { fake } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const sync = useHttpPromise();

    const first = sync.get("/a", { cancelKey: "search" });
    const second = sync.get("/b", { cancelKey: "search" });

    // 旧请求先被取消并 settle
    await expect(first).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(sync.pendingCount).toBe(1);

    // 旧请求 settle 不能删掉新请求的映射：按 key 取消仍能命中新请求
    sync.cancel("search");
    await expect(second).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(sync.pendingCount).toBe(0);
  });

  it("同 cancelKey 旧请求在途时成功被取消；不同 key 互不影响", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const sync = useHttpPromise();

    const a = sync.get("/a", { cancelKey: "a" });
    const b = sync.get("/b", { cancelKey: "b" });
    const a2 = sync.get("/a2", { cancelKey: "a" });

    await expect(a).rejects.toMatchObject({ code: "ERR_CANCELED" });
    requests[1]!.resolve({ b: true });
    requests[2]!.resolve({ a2: true });
    await expect(b).resolves.toBeDefined();
    await expect(a2).resolves.toBeDefined();
    expect(sync.pendingCount).toBe(0);
  });

  it("不同 useHttpPromise 运行时的 cancelKey 互相隔离", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const one = useHttpPromise();
    const two = useHttpPromise();

    const p1 = one.get("/a", { cancelKey: "same" });
    const p2 = two.get("/b", { cancelKey: "same" });

    requests[0]!.resolve({ ok: 1 });
    requests[1]!.resolve({ ok: 2 });
    await expect(p1).resolves.toBeDefined();
    await expect(p2).resolves.toBeDefined();
  });

  it("取消不覆盖既有失败，后续请求仍可成功", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const sync = useHttpPromise();

    const bad = sync.get("/bad");
    const failure = new Error("boom");
    requests[0]!.reject(failure);
    await expect(bad).rejects.toBe(failure);
    expect(sync.pendingCount).toBe(0);

    const canceled = sync.get("/cancel", { cancelKey: "c" });
    sync.cancel("c");
    await expect(canceled).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(sync.pendingCount).toBe(0);

    const ok = sync.get("/ok");
    requests[2]!.resolve({ ok: true });
    await expect(ok).resolves.toMatchObject({ data: { ok: true } });
    expect(sync.pendingCount).toBe(0);
  });

  it("多种取消错误形状与非取消失败均原样拒绝并正确扣减计数", async () => {
    const errors: Array<{ error: unknown; canceled: boolean }> = [
      { error: { code: "ERR_CANCELED" }, canceled: true },
      { error: { __CANCEL__: true }, canceled: true },
      { error: { name: "CanceledError" }, canceled: true },
      { error: "plain string error", canceled: false },
      { error: new Error("real failure"), canceled: false },
    ];
    let index = 0;
    const fake = createFakeAxios(() => {
      const current = errors[index++]!;
      return Promise.reject(current.error);
    });
    setupHttp(fake.instance);
    const sync = useHttpPromise();

    for (const item of errors) {
      await expect(sync.get("/x")).rejects.toBe(item.error);
      expect(sync.pendingCount).toBe(0);
      expect(sync.loading).toBe(false);
    }
  });

  it("错误对象属性读取抛错时原样拒绝并正常扣减计数", async () => {
    const error = throwingProxy({});
    const fake = createFakeAxios(() => Promise.reject(error));
    setupHttp(fake.instance);
    const sync = useHttpPromise();

    await expect(sync.get("/x")).rejects.toBe(error);
    expect(sync.pendingCount).toBe(0);
    expect(sync.loading).toBe(false);
  });

  it("返回的 Promise 拒绝时错误原样抛出", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const sync = useHttpPromise();
    const promise = sync.get("/x");
    const error = new Error("original");
    requests[0]!.reject(error);
    await expect(promise).rejects.toBe(error);
  });
});

describe("useHttpPromise 作用域自动取消", () => {
  it("scope 销毁时自动取消在途请求", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);

    const scope = effectScope();
    let promise!: Promise<unknown>;
    scope.run(() => {
      promise = useHttpPromise().get("/x");
    });
    expect(requests).toHaveLength(1);
    scope.stop();

    await expect(promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
    await flushPromises();
  });

  it("autoCancel: false 时 scope 销毁不取消请求", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);

    const scope = effectScope();
    let promise!: Promise<{ data: unknown }>;
    scope.run(() => {
      promise = useHttpPromise({ autoCancel: false }).get("/x") as Promise<{
        data: unknown;
      }>;
    });
    scope.stop();

    requests[0]!.resolve({ ok: true });
    await expect(promise).resolves.toMatchObject({ data: { ok: true } });
  });

  it("无活跃 scope 时可正常工作，手动 cancelAll 生效", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const sync = useHttpPromise();

    const promise = sync.get("/x");
    sync.cancelAll();
    await expect(promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(requests).toHaveLength(1);
  });

  it("AbortController 不可用时降级：不注入 signal，取消为空操作", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    vi.stubGlobal("AbortController", undefined);
    try {
      const sync = useHttpPromise();
      const promise = sync.get("/x");
      expect(requests[0]!.config).not.toHaveProperty("signal");
      expect(() => sync.cancelAll("stop")).not.toThrow();
      requests[0]!.resolve({ ok: true });
      await expect(promise).resolves.toBeDefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("AbortController 不可用时仍透传用户 signal", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    vi.stubGlobal("AbortController", undefined);
    try {
      const sync = useHttpPromise();
      const signal = createFakeSignal();
      const promise = sync.get("/x", {
        signal: signal as unknown as AbortSignal,
      });
      expect(requests[0]!.config.signal).toBe(signal);
      signal.triggerAbort("user");
      await expect(promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
      expect(sync.pendingCount).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("AbortController 构造抛错时按不可用降级", async () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);
    class BrokenAbortController {
      constructor() {
        throw new Error("no AbortController");
      }
    }
    vi.stubGlobal("AbortController", BrokenAbortController);
    try {
      await useHttpPromise().get("/x");
      const forwarded = calls[0]!.args[1] as Record<string, unknown>;
      expect(forwarded).not.toHaveProperty("signal");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("abort 抛错时忽略并继续", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    class ThrowingAbortController {
      signal = {
        aborted: false,
        addEventListener() {},
        removeEventListener() {},
      } as unknown as AbortSignal;
      abort(): void {
        throw new Error("abort boom");
      }
    }
    vi.stubGlobal("AbortController", ThrowingAbortController);
    try {
      const sync = useHttpPromise();
      const promise = sync.get("/x");
      expect(() => sync.cancelAll()).not.toThrow();
      requests[0]!.resolve({ ok: true });
      await expect(promise).resolves.toBeDefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("服务端 setupHttp 告警（1.1.0）", () => {
  it("服务端环境调用 setupHttp 输出一次 SSR 隔离告警", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.resetModules();
    const mod = await import("../useHttp");
    const { instance } = createFakeAxios();

    mod.setupHttp(instance);
    mod.setupHttp(createFakeAxios().instance);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0] ?? "")).toContain(
      "setupHttp() was called in a server / SSR environment",
    );
    mod.setupHttp(null);
  });

  it("生产构建下 setupHttp 服务端告警静默", async () => {
    vi.stubEnv("DEV", false);
    try {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.resetModules();
      const mod = await import("../useHttp");
      mod.setupHttp(createFakeAxios().instance);
      expect(warn).not.toHaveBeenCalled();
      mod.setupHttp(null);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("浏览器环境（存在 window）调用 setupHttp 不输出 SSR 告警", async () => {
    vi.stubGlobal("window", {});
    try {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.resetModules();
      const mod = await import("../useHttp");
      mod.setupHttp(createFakeAxios().instance);

      expect(warn).not.toHaveBeenCalled();
      mod.setupHttp(null);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("useSyncHttp 兼容别名（@deprecated，2.x 移除）", () => {
  it("行为与 useHttpPromise 一致：转发请求、取消与状态计数", async () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);

    const legacy = useSyncHttp();
    const current = useHttpPromise();
    const legacyResponse = await legacy.get("/legacy");
    const currentResponse = await current.get("/current");

    expect(legacyResponse.data).toEqual({ ok: true });
    expect(currentResponse.data).toEqual({ ok: true });
    expect(calls.map((call: FakeCall) => call.args[0])).toEqual([
      "/legacy",
      "/current",
    ]);
    expect(legacy.pendingCount).toBe(0);
    expect(legacy.loading).toBe(false);
    expect(legacy.getUri({ url: "/uri" })).toBe("/uri");
  });

  it("与 useHttpPromise 共用同一套入参校验（非法 / 缺失实例抛 TypeError）", () => {
    expect(() => useSyncHttp()).toThrow(TypeError);
    expect(() => useSyncHttp({ instance: {} as AxiosInstance })).toThrow(
      TypeError,
    );
  });

  it("子路径入口同时导出 useHttpPromise 与兼容别名 useSyncHttp", async () => {
    const legacyEntry = await import("../use-http");
    expect(legacyEntry.useHttpPromise).toBeTypeOf("function");
    expect(legacyEntry.useSyncHttp).toBeTypeOf("function");
  });
});
