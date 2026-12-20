import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, isRef, nextTick, watch } from "vue";

import { setupHttp, useHttp } from "../useHttp";
import {
  ALL_METHODS,
  DATA_METHODS,
  URL_METHODS,
  createCanceledError,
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

describe("useHttp 响应式请求基础行为", () => {
  it("立即执行：同步进入 pending，成功后写入 data / response", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();

    const handle = http.get<{ name: string }>("/user/1");
    expect(handle.status).toBe("pending");
    expect(handle.loading).toBe(true);
    expect(handle.data).toBeUndefined();
    expect(handle.response).toBeNull();
    expect(handle.error).toBeNull();
    expect(handle.canceled).toBe(false);
    expect(handle.promise).toBeInstanceOf(Promise);
    expect(http.pendingCount).toBe(1);
    expect(http.loading).toBe(true);

    requests[0]!.resolve({ name: "Ada" });
    await handle.promise;
    expect(handle.status).toBe("success");
    expect(handle.loading).toBe(false);
    expect(handle.data).toEqual({ name: "Ada" });
    expect(handle.response?.status).toBe(200);
    expect(handle.error).toBeNull();
    expect(handle.canceled).toBe(false);
    expect(http.pendingCount).toBe(0);
    expect(http.loading).toBe(false);
  });

  it("状态字段自动解包，watch 传 getter 可响应", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();
    const handle = http.get("/x");

    expect(isRef(handle.status)).toBe(false);
    expect(isRef(handle.loading)).toBe(false);
    expect(isRef(handle.data)).toBe(false);
    expect(isRef(handle.error)).toBe(false);
    expect(isRef(handle.promise)).toBe(false);
    expect(isRef(http.loading)).toBe(false);
    expect(isRef(http.pendingCount)).toBe(false);

    const statuses: string[] = [];
    watch(
      () => handle.status,
      (value) => {
        statuses.push(value);
      },
    );
    requests[0]!.resolve({ ok: true });
    await handle.promise;
    await nextTick();
    expect(statuses).toEqual(["success"]);
  });

  it("请求失败只影响对应句柄，另一句柄保留成功数据", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();

    const first = http.get<{ ok: boolean }>("/first");
    requests[0]!.resolve({ ok: true });
    await first.promise;

    const second = http.get<{ ok: boolean }>("/second");
    const failure = new Error("server down");
    requests[1]!.reject(failure);
    await expect(second.promise).rejects.toBe(failure);

    expect(second.status).toBe("error");
    expect(second.error).toBe(failure);
    expect(second.data).toBeUndefined();
    expect(second.canceled).toBe(false);
    expect(first.status).toBe("success");
    expect(first.data).toEqual({ ok: true });
    expect(first.error).toBeNull();
    expect(http.pendingCount).toBe(0);
    expect(http.loading).toBe(false);
  });

  it("初始数据 initialData：成功前与失败后保留，成功后替换", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp({ immediate: false });

    const handle = http.get<string[]>("/list", { initialData: [] });
    expect(handle.status).toBe("idle");
    expect(handle.data).toEqual([]);
    expect(handle.promise).toBeNull();

    const promise = handle.execute();
    expect(handle.status).toBe("pending");
    expect(handle.data).toEqual([]);
    requests[0]!.reject(new Error("fail"));
    await expect(promise).rejects.toThrow("fail");
    expect(handle.data).toEqual([]);

    handle.execute();
    requests[1]!.resolve(["a"]);
    await flushPromises();
    expect(handle.data).toEqual(["a"]);
  });

  it("immediate: false 时不发请求、不占 pendingCount，不执行 execute 的句柄不受 cancelAll 影响", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp({ immediate: false });

    const handle = http.get("/x");
    expect(handle.status).toBe("idle");
    expect(handle.loading).toBe(false);
    expect(handle.promise).toBeNull();
    expect(handle.data).toBeUndefined();
    expect(handle.error).toBeNull();
    expect(handle.canceled).toBe(false);
    expect(http.pendingCount).toBe(0);
    expect(requests).toHaveLength(0);

    expect(() => http.cancelAll()).not.toThrow();
    expect(() => handle.cancel()).not.toThrow();
    expect(handle.status).toBe("idle");
    expect(requests).toHaveLength(0);
  });

  it("config.immediate 优先于 options.immediate，非法值回退选项", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);

    const off = useHttp({ immediate: false });
    const forced = off.get("/forced", { immediate: true });
    expect(forced.status).toBe("pending");
    expect(requests).toHaveLength(1);

    const on = useHttp({ immediate: true });
    const delayed = on.get("/delayed", { immediate: false });
    expect(delayed.status).toBe("idle");
    expect(requests).toHaveLength(1);

    const invalid = on.get("/invalid", {
      immediate: "no" as unknown as boolean,
    });
    expect(invalid.status).toBe("pending");
    expect(requests).toHaveLength(2);
  });

  it("options.immediate 非严格 boolean 回退默认 true", () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp({ immediate: "false" as unknown as boolean });
    const handle = http.get("/x");
    expect(handle.status).toBe("pending");
    expect(requests).toHaveLength(1);
  });
});

describe("useHttp 重试 execute() 与竞态", () => {
  it("idle 句柄 execute 返回当前 Promise 并更新 promise 属性", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp({ immediate: false });
    const handle = http.get("/x");

    const promise = handle.execute();
    expect(handle.promise).toBe(promise);
    expect(http.pendingCount).toBe(1);
    requests[0]!.resolve({ ok: true });
    await expect(promise).resolves.toMatchObject({ data: { ok: true } });
    expect(handle.status).toBe("success");
    expect(handle.promise).toBe(promise);
  });

  it("成功后再次 execute：保留旧 data / response 直到新请求成功，期间清 error", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();
    const handle = http.get<{ v: number }>("/x");

    requests[0]!.resolve({ v: 1 });
    await handle.promise;
    const oldResponse = handle.response;

    const promise = handle.execute();
    expect(handle.status).toBe("pending");
    expect(handle.loading).toBe(true);
    expect(handle.data).toEqual({ v: 1 });
    expect(handle.response).toBe(oldResponse);
    expect(handle.promise).toBe(promise);
    expect(http.pendingCount).toBe(1);

    requests[1]!.resolve({ v: 2 });
    await promise;
    expect(handle.status).toBe("success");
    expect(handle.data).toEqual({ v: 2 });
    expect(handle.response).not.toBe(oldResponse);
  });

  it("失败后 execute 开始时清空 error 与 canceled", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();
    const handle = http.get("/x");

    requests[0]!.reject(new Error("first fail"));
    await expect(handle.promise).rejects.toThrow("first fail");
    expect(handle.status).toBe("error");
    expect(handle.error).toBeInstanceOf(Error);

    const promise = handle.execute();
    expect(handle.error).toBeNull();
    expect(handle.canceled).toBe(false);
    expect(handle.status).toBe("pending");
    requests[1]!.resolve({ ok: true });
    await promise;
    expect(handle.status).toBe("success");
    expect(handle.error).toBeNull();
  });

  it("在途时再次 execute 先取消旧请求，旧请求拒绝不覆盖新状态", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();
    const handle = http.get<{ v: number }>("/x");
    const firstPromise = handle.promise!;

    const secondPromise = handle.execute();
    await expect(firstPromise).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(handle.status).toBe("pending");
    expect(handle.canceled).toBe(false);

    requests[1]!.resolve({ v: 2 });
    await secondPromise;
    expect(handle.status).toBe("success");
    expect(handle.data).toEqual({ v: 2 });
    expect(handle.canceled).toBe(false);
    expect(handle.error).toBeNull();
    expect(http.pendingCount).toBe(0);
  });

  it("旧请求晚于新请求 settle 时不影响句柄状态与实例计数", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();
    const handle = http.get("/x");
    const first = handle.promise!;

    const second = handle.execute();
    requests[1]!.resolve({ ok: 2 });
    await second;
    expect(handle.status).toBe("success");

    await expect(first).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(handle.status).toBe("success");
    expect(handle.canceled).toBe(false);
    expect(handle.error).toBeNull();
    expect(http.pendingCount).toBe(0);
  });
});

describe("useHttp cancel / 作用域取消", () => {
  it("handle.cancel() 只取消本次请求，不写入 error", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();

    const first = http.get("/a");
    const second = http.get("/b");
    first.cancel("manual");
    await expect(first.promise).rejects.toMatchObject({ code: "ERR_CANCELED" });

    expect(first.status).toBe("canceled");
    expect(first.canceled).toBe(true);
    expect(first.loading).toBe(false);
    expect(first.error).toBeNull();

    requests[1]!.resolve({ b: true });
    await second.promise;
    expect(second.status).toBe("success");
  });

  it("cancel 幂等，已结束的句柄再 cancel 无操作", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();
    const handle = http.get("/x");
    handle.cancel();
    handle.cancel();
    await expect(handle.promise).rejects.toMatchObject({ code: "ERR_CANCELED" });

    const done = http.get("/y");
    requests[1]!.resolve({ ok: true });
    await done.promise;
    expect(() => done.cancel()).not.toThrow();
    expect(done.status).toBe("success");
  });

  it("取消后重新 execute：旧请求 settle 被忽略，新请求成功", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();
    const handle = http.get("/x");
    const first = handle.promise!;

    handle.cancel();
    const second = handle.execute();
    requests[1]!.resolve({ ok: "new" });
    await second;
    await expect(first).rejects.toMatchObject({ code: "ERR_CANCELED" });

    expect(handle.status).toBe("success");
    expect(handle.data).toEqual({ ok: "new" });
    expect(handle.canceled).toBe(false);
  });

  it("cancelKey 互斥：同 key 新句柄取消旧句柄", async () => {
    const { fake } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();

    const first = http.get("/a", { cancelKey: "search" });
    const second = http.get("/b", { cancelKey: "search" });

    await expect(first.promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(first.status).toBe("canceled");
    expect(first.canceled).toBe(true);
    expect(first.error).toBeNull();

    http.cancel("search");
    await expect(second.promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(second.status).toBe("canceled");
  });

  it("cancel(key) 与 cancelAll 同时作用于响应式句柄", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();

    const keyed = http.get("/k", { cancelKey: "k" });
    const other = http.get("/o");
    http.cancel("k");
    await expect(keyed.promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(keyed.canceled).toBe(true);

    http.cancelAll();
    await expect(other.promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(other.status).toBe("canceled");
    expect(other.error).toBeNull();
    expect(http.pendingCount).toBe(0);
    expect(requests).toHaveLength(2);
  });

  it("scope 销毁自动取消句柄在途请求并标记 canceled", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);

    const scope = effectScope();
    let handle!: ReturnType<ReturnType<typeof useHttp>["get"]>;
    scope.run(() => {
      handle = useHttp().get("/x");
    });
    scope.stop();

    await expect(handle.promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(handle.status).toBe("canceled");
    expect(handle.canceled).toBe(true);
    expect(handle.error).toBeNull();
    expect(requests).toHaveLength(1);
  });

  it("autoCancel: false 时 scope 销毁不取消响应式句柄", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);

    const scope = effectScope();
    let handle!: ReturnType<ReturnType<typeof useHttp>["get"]>;
    scope.run(() => {
      handle = useHttp({ autoCancel: false }).get("/x");
    });
    scope.stop();
    requests[0]!.resolve({ ok: true });
    await handle.promise;
    expect(handle.status).toBe("success");
  });

  it("用户 signal 取消响应式句柄并在 settle 后解绑", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();
    const signal = createFakeSignal();

    const handle = http.get("/x", {
      signal: signal as unknown as AbortSignal,
    });
    signal.triggerAbort("user");
    await expect(handle.promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(handle.status).toBe("canceled");
    expect(handle.canceled).toBe(true);
    expect(handle.error).toBeNull();
    expect(signal.removeEventListener).toHaveBeenCalledTimes(1);
    expect(requests).toHaveLength(1);
  });

  it("AbortController 不可用时响应式句柄降级", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    vi.stubGlobal("AbortController", undefined);
    try {
      const http = useHttp();
      const handle = http.get("/x");
      expect(requests[0]!.config).not.toHaveProperty("signal");
      expect(() => handle.cancel()).not.toThrow();
      requests[0]!.resolve({ ok: 1 });
      await handle.promise;
      expect(handle.status).toBe("success");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("useHttp 请求转发与配置", () => {
  it("所有方法按 axios 签名转发", async () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);
    const http = useHttp();
    const config = { headers: { "X-A": "1" } };
    const data = { body: true };

    for (const method of URL_METHODS) {
      await (
        http[method] as (
          url: string,
          cfg?: typeof config,
        ) => { promise: Promise<unknown> }
      )("/x", config).promise;
    }
    for (const method of DATA_METHODS) {
      await (
        http[method] as (
          url: string,
          body?: typeof data,
          cfg?: typeof config,
        ) => { promise: Promise<unknown> }
      )("/x", data, config).promise;
    }
    await http.request({ url: "/r" }).promise;

    expect(calls).toHaveLength(ALL_METHODS.length);
    const byMethod = new Map<RequestMethodName, FakeCall>(
      calls.map((call) => [call.method, call]),
    );
    for (const method of URL_METHODS) {
      const call = byMethod.get(method)!;
      expect(call.args[0]).toBe("/x");
      expect((call.args[1] as Record<string, unknown>).headers).toEqual({
        "X-A": "1",
      });
    }
    for (const method of DATA_METHODS) {
      const call = byMethod.get(method)!;
      expect(call.args[0]).toBe("/x");
      expect(call.args[1]).toBe(data);
      expect((call.args[2] as Record<string, unknown>).headers).toEqual({
        "X-A": "1",
      });
    }
    expect((byMethod.get("request")!.args[0] as Record<string, unknown>).url).toBe(
      "/r",
    );
  });

  it("自定义字段剥离且不修改调用方配置；null / 数组 / 抛错 Proxy 回退空配置", async () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);
    const http = useHttp();
    const config: Record<string, unknown> = {
      timeout: 50,
      cancelKey: "",
      immediate: true,
      initialData: "seed",
    };

    const handle = http.get("/x", config);
    await handle.promise;
    const forwarded = getConfigArg("get", calls[0]!.args)!;
    expect(forwarded.timeout).toBe(50);
    expect(forwarded).not.toHaveProperty("cancelKey");
    expect(forwarded).not.toHaveProperty("immediate");
    expect(forwarded).not.toHaveProperty("initialData");
    expect(config).not.toHaveProperty("signal");

    await http.get("/x", null).promise;
    await http.get("/x", [] as never).promise;
    await http.get("/x", throwingProxy({}) as never).promise;
    for (const call of calls.slice(1)) {
      const forwardedCfg = call.args[1] as Record<string, unknown>;
      expect(
        Object.keys(forwardedCfg).every((key) => key === "signal"),
      ).toBe(true);
    }
  });

  it("实例同步抛错转为句柄 error 状态", async () => {
    const boom = new Error("sync boom");
    const fake = createFakeAxios((method) => {
      if (method === "get") throw boom;
      return Promise.resolve(createResponse({ ok: true }));
    });
    setupHttp(fake.instance);
    const http = useHttp();
    const handle = http.get("/x");

    await expect(handle.promise).rejects.toBe(boom);
    expect(handle.status).toBe("error");
    expect(handle.error).toBe(boom);
    expect(handle.loading).toBe(false);
    expect(http.pendingCount).toBe(0);
  });

  it("实例缺少方法时句柄进入 error 状态", async () => {
    const { instance, methods } = createFakeAxios();
    setupHttp(instance);
    const http = useHttp();
    delete methods.post;
    const handle = http.post("/x", { a: 1 });
    await expect(handle.promise).rejects.toThrow(/missing method post/);
    expect(handle.status).toBe("error");
  });

  it("响应 data getter 抛错时句柄 data 为 undefined 且不抛错", async () => {
    const fake = createFakeAxios(() =>
      Promise.resolve({
        get data(): never {
          throw new Error("data boom");
        },
      }),
    );
    setupHttp(fake.instance);
    const http = useHttp();
    const handle = http.get("/x");
    await expect(handle.promise).resolves.toBeDefined();
    expect(handle.status).toBe("success");
    expect(handle.data).toBeUndefined();
  });

  it("取消错误的不同形状均标记 canceled 且不写 error", async () => {
    const canceledErrors: unknown[] = [
      { code: "ERR_CANCELED" },
      { __CANCEL__: true },
      { name: "CanceledError" },
    ];
    let index = 0;
    const fake = createFakeAxios(() =>
      Promise.reject(canceledErrors[index++]),
    );
    setupHttp(fake.instance);
    const http = useHttp();

    for (const error of canceledErrors) {
      const handle = http.get("/x");
      await expect(handle.promise).rejects.toBe(error);
      expect(handle.status).toBe("canceled");
      expect(handle.canceled).toBe(true);
      expect(handle.error).toBeNull();
    }
  });

  it("非取消错误（含字符串与抛错 Proxy）写入句柄 error", async () => {
    const errors: unknown[] = ["plain", throwingProxy({})];
    let index = 0;
    const fake = createFakeAxios(() => Promise.reject(errors[index++]));
    setupHttp(fake.instance);
    const http = useHttp();

    for (const error of errors) {
      const handle = http.get("/x");
      await expect(handle.promise).rejects.toBe(error);
      expect(handle.status).toBe("error");
      expect(handle.canceled).toBe(false);
      expect(handle.error).toBe(error);
    }
  });

  it("并发句柄状态互相独立，实例只维护 pendingCount / loading", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();

    const first = http.get<{ n: number }>("/first");
    const second = http.get<{ n: number }>("/second");
    expect(http.pendingCount).toBe(2);
    expect(http.loading).toBe(true);

    requests[0]!.resolve({ n: 1 });
    await first.promise;
    expect(first.data).toEqual({ n: 1 });
    expect(second.data).toBeUndefined();
    expect(http.pendingCount).toBe(1);

    const failure = new Error("second failed");
    requests[1]!.reject(failure);
    await expect(second.promise).rejects.toBe(failure);
    expect(second.error).toBe(failure);
    expect(first.error).toBeNull();
    expect(first.data).toEqual({ n: 1 });
    expect(http.pendingCount).toBe(0);
    expect(http.loading).toBe(false);
  });

  it("同实例并发时一个句柄成功不清除另一句柄的 error", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();

    const failing = http.get("/fail");
    const succeeding = http.get("/ok");
    requests[0]!.reject(new Error("boom"));
    await expect(failing.promise).rejects.toThrow("boom");
    expect(failing.status).toBe("error");
    expect(failing.error).toBeInstanceOf(Error);

    requests[1]!.resolve({ ok: true });
    await succeeding.promise;
    expect(succeeding.status).toBe("success");
    expect(succeeding.error).toBeNull();
    expect(succeeding.data).toEqual({ ok: true });
    expect(failing.status).toBe("error");
    expect(failing.error).toBeInstanceOf(Error);
    expect(failing.data).toBeUndefined();
    expect(http.pendingCount).toBe(0);
    expect(http.loading).toBe(false);
  });

  it("不同 useHttp 运行的 cancelKey、计数与句柄状态互相隔离", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const one = useHttp();
    const two = useHttp();

    const first = one.get<{ a: number }>("/a", { cancelKey: "same" });
    const second = two.get<{ b: number }>("/b", { cancelKey: "same" });
    expect(one.pendingCount).toBe(1);
    expect(two.pendingCount).toBe(1);

    requests[0]!.resolve({ a: 1 });
    requests[1]!.resolve({ b: 2 });
    await expect(first.promise).resolves.toMatchObject({ data: { a: 1 } });
    await expect(second.promise).resolves.toMatchObject({ data: { b: 2 } });
    expect(first.data).toEqual({ a: 1 });
    expect(second.data).toEqual({ b: 2 });
    expect(one.pendingCount).toBe(0);
    expect(two.pendingCount).toBe(0);
  });

  it("常量与辅助分支：取消已取消的 controller 不抛错", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();
    const handle = http.get("/x", { cancelKey: "k" });
    handle.cancel();
    // 再次按 key 取消 / 全局取消都不应抛错
    expect(() => http.cancel("k")).not.toThrow();
    expect(() => http.cancelAll()).not.toThrow();
    await expect(handle.promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(requests).toHaveLength(1);
  });

  it("AbortController 不可用时用户 signal 仍可取消，并标记 canceled", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    vi.stubGlobal("AbortController", undefined);
    try {
      const http = useHttp();
      const signal = createFakeSignal();
      const handle = http.get("/x", {
        signal: signal as unknown as AbortSignal,
      });
      expect(requests[0]!.config.signal).toBe(signal);
      signal.triggerAbort("user");
      await expect(handle.promise).rejects.toMatchObject({
        code: "ERR_CANCELED",
      });
      expect(handle.status).toBe("canceled");
      expect(handle.canceled).toBe(true);
      expect(handle.error).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("createCanceledError 辅助类别名与实际拒绝一致", async () => {
    const fake = createFakeAxios(() => Promise.reject(createCanceledError()));
    setupHttp(fake.instance);
    const handle = useHttp().get("/x");
    await expect(handle.promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(handle.canceled).toBe(true);
  });
});
