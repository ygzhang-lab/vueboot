import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AxiosInstance } from "axios";
import { effectScope } from "vue";

import { setupHttp, useHttp, useHttpPromise } from "../useHttp";
import {
  createControlledFakeAxios,
  createFakeAxios,
  createFakeSignal,
  createResponse,
  flushPromises,
  getConfigArg,
} from "./http-test-helpers";

const NativeAbortController = globalThis.AbortController;

beforeEach(() => {
  setupHttp(null);
});

afterEach(() => {
  setupHttp(null);
  vi.unstubAllGlobals();
});

describe("边界数据：响应与初始数据", () => {
  it("response.data 为各种边界值（null / 0 / false / '' / 数组 / 嵌套对象）时原样交付", async () => {
    const values: unknown[] = [
      null,
      0,
      false,
      "",
      [],
      { nested: { deep: [1, 2] } },
    ];
    let index = 0;
    const fake = createFakeAxios(() => Promise.resolve(createResponse(values[index++])));
    setupHttp(fake.instance);
    const sync = useHttpPromise();
    const http = useHttp();

    for (const expected of values) {
      const response = await sync.get("/x");
      expect(response.data).toBe(expected);
      expect(sync.pendingCount).toBe(0);
    }
    index = 0;
    for (const expected of values) {
      const handle = http.get("/x");
      await handle.promise;
      expect(handle.status).toBe("success");
      expect(handle.data).toBe(expected);
      expect(handle.response?.data).toBe(expected);
      expect(handle.error).toBeNull();
    }
  });

  it("实例返回同步响应对象（非 Promise）也能正常完成", async () => {
    const payload = { ok: 1 };
    const response = createResponse(payload);
    const fake = createFakeAxios(() => response);
    setupHttp(fake.instance);
    const sync = useHttpPromise();
    const http = useHttp();

    await expect(sync.get("/x")).resolves.toBe(response);
    expect((await sync.get("/x")).data).toBe(payload);
    expect(sync.pendingCount).toBe(0);

    const handle = http.get("/x");
    await expect(handle.promise).resolves.toBe(response);
    expect(handle.status).toBe("success");
    expect(handle.data).toBe(payload);
    expect(handle.response).toBe(response);
  });

  it("响应不是对象（null / 数字 / 字符串）时句柄 data 为 undefined 且不抛错", async () => {
    const responses: unknown[] = [null, 0, "text"];
    let index = 0;
    const fake = createFakeAxios(() => Promise.resolve(responses[index++]));
    setupHttp(fake.instance);
    const sync = useHttpPromise();
    const http = useHttp();

    for (const response of responses) {
      await expect(sync.post("/x")).resolves.toBe(response);
      expect(sync.pendingCount).toBe(0);
    }
    index = 0;
    for (const response of responses) {
      const handle = http.get("/x");
      await expect(handle.promise).resolves.toBe(response);
      expect(handle.status).toBe("success");
      expect(handle.data).toBeUndefined();
    }
  });

  it("initialData 为 null / 0 / false / '' / 对象时，idle、pending、失败均保留", async () => {
    const values: unknown[] = [null, 0, false, "", { seed: true }];
    for (const initialData of values) {
      const { fake, requests } = createControlledFakeAxios();
      setupHttp(fake.instance);
      const http = useHttp({ immediate: false });
      const handle = http.get("/x", { initialData });

      expect(handle.status).toBe("idle");
      expect(handle.data).toBe(initialData);

      const promise = handle.execute();
      expect(handle.status).toBe("pending");
      expect(handle.data).toBe(initialData);

      const failure = new Error("fail");
      requests[0]!.reject(failure);
      await expect(promise).rejects.toBe(failure);
      expect(handle.status).toBe("error");
      expect(handle.data).toBe(initialData);
      expect(handle.error).toBe(failure);
    }
  });

  it("immediate: true 时 pending 阶段即暴露 initialData，成功后替换", async () => {
    const initialData = { cached: true };
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();
    const handle = http.get("/x", { initialData });

    expect(handle.status).toBe("pending");
    expect(handle.data).toBe(initialData);

    const next = { fresh: true };
    requests[0]!.resolve(next);
    await handle.promise;
    expect(handle.data).toBe(next);
  });

  it("拒绝值为 null / undefined / 0 / '' / false 等非对象时按非取消错误处理", async () => {
    const errors: unknown[] = [null, undefined, 0, "", false];
    let index = 0;
    const fake = createFakeAxios(() => Promise.reject(errors[index++]));
    setupHttp(fake.instance);
    const sync = useHttpPromise();
    const http = useHttp();

    for (const error of errors) {
      await expect(sync.get("/x")).rejects.toBe(error);
      expect(sync.pendingCount).toBe(0);
      expect(sync.loading).toBe(false);
    }
    // 重新跑一遍验证响应式句柄
    index = 0;
    for (const error of errors) {
      const handle = http.get("/x");
      await expect(handle.promise).rejects.toBe(error);
      expect(handle.status).toBe("error");
      expect(handle.canceled).toBe(false);
      expect(handle.error).toBe(error);
    }
  });
});

describe("边界数据：配置与选项", () => {
  it("单个字段 getter 抛错只丢弃该字段，其余配置保留", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const sync = useHttpPromise();

    const config = {
      headers: { "X-Keep": "1" },
      get timeout() {
        throw new Error("timeout boom");
      },
      get cancelKey() {
        throw new Error("cancelKey boom");
      },
      get signal() {
        throw new Error("signal boom");
      },
    };

    const promise = sync.get("/x", config as never);
    expect(requests).toHaveLength(1);
    const forwarded = getConfigArg("get", requests[0]!.args)!;
    expect(forwarded.headers).toEqual({ "X-Keep": "1" });
    expect(forwarded).not.toHaveProperty("timeout");
    expect(forwarded).not.toHaveProperty("cancelKey");
    // 抛错 signal 被忽略，注入内部 signal
    expect(forwarded.signal).toBeInstanceOf(AbortSignal);
    // 抛错 cancelKey 未登记：按 key 取消不应命中该请求
    sync.cancel("undefined");
    requests[0]!.resolve({ ok: true });
    await expect(promise).resolves.toBeDefined();
    expect(sync.pendingCount).toBe(0);
  });

  it("config 为 Object.create(null) 或自带 __proto__ 键时安全拷贝，不污染原型", async () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);
    const sync = useHttpPromise();

    const nullProto = Object.create(null) as Record<string, unknown>;
    nullProto.timeout = 12;
    await sync.get("/x", nullProto as never);
    expect(getConfigArg("get", calls[0]!.args)!.timeout).toBe(12);

    const polluted = JSON.parse(
      '{"timeout":5,"__proto__":{"polluted":true},"cancelKey":"k"}',
    ) as Record<string, unknown>;
    await sync.get("/x", polluted as never);
    const forwarded = getConfigArg("get", calls[1]!.args)!;
    expect(forwarded.timeout).toBe(5);
    expect(Object.prototype.hasOwnProperty.call(forwarded, "__proto__")).toBe(
      true,
    );
    expect(Object.getPrototypeOf(forwarded)).toBe(Object.prototype);
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
    expect(forwarded).not.toHaveProperty("cancelKey");
  });

  it("原型链上的属性不会被复制到转发配置", async () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);
    const sync = useHttpPromise();

    const proto = { timeout: 99, headers: { inherited: true } };
    const config = Object.create(proto) as Record<string, unknown>;
    config.headers = { own: true };
    await sync.get("/x", config as never);

    const forwarded = getConfigArg("get", calls[0]!.args)!;
    expect(forwarded.headers).toEqual({ own: true });
    expect(forwarded).not.toHaveProperty("timeout");
  });

  it("cancelKey 非字符串 / 空串 / symbol 被忽略，空白字符串作为 key 生效", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const sync = useHttpPromise();

    const p1 = sync.get("/a", { cancelKey: 123 as unknown as string });
    const p2 = sync.get("/b", { cancelKey: 123 as unknown as string });
    const p3 = sync.get("/c", { cancelKey: "" });
    const p4 = sync.get("/d", {
      cancelKey: Symbol("k") as unknown as string,
    });
    expect(requests).toHaveLength(4);
    for (const request of requests) request.resolve({ ok: true });
    await expect(Promise.all([p1, p2, p3, p4])).resolves.toHaveLength(4);
    expect(sync.pendingCount).toBe(0);

    const keyed1 = sync.get("/e", { cancelKey: " " });
    const keyed2 = sync.get("/f", { cancelKey: " " });
    await expect(keyed1).rejects.toMatchObject({ code: "ERR_CANCELED" });
    requests[5]!.resolve({ ok: true });
    await expect(keyed2).resolves.toBeDefined();
  });

  it("options 为无原型对象 / 字段 getter 抛错时回退默认", () => {
    const first = createFakeAxios();
    setupHttp(first.instance);

    const nullProto = Object.create(null) as { instance?: AxiosInstance };
    const sync = useHttpPromise(nullProto);
    void sync.get("/x");
    expect(first.calls).toHaveLength(1);

    const throwing = {
      get instance(): AxiosInstance {
        throw new Error("instance boom");
      },
    };
    const fallback = useHttpPromise(throwing as never);
    void fallback.get("/y");
    expect(first.calls).toHaveLength(2);

    // 没有默认实例时，字段 getter 抛错按未提供处理 → 仍然抛缺实例错误
    setupHttp(null);
    expect(() => useHttpPromise(throwing as never)).toThrow(TypeError);
  });

  it("setupHttp 拒绝函数 / Date / 无原型对象等非实例对象", () => {
    const invalid: unknown[] = [
      () => undefined,
      new Date(),
      Object.create(null),
      new (class {
        request = 1;
      })(),
    ];
    for (const value of invalid) {
      expect(() => setupHttp(value as AxiosInstance)).toThrow(TypeError);
    }
  });

  it("setupHttp(null) 后，已创建的实例仍使用快照的旧实例", async () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);
    const sync = useHttpPromise();
    const http = useHttp();

    setupHttp(null);
    await sync.get("/x");
    const handle = http.get("/y");
    await handle.promise;
    expect(calls.map((call) => call.method)).toEqual(["get", "get"]);
  });

  it("post(url) 省略 data 时仍传 undefined 占位并带配置对象", async () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);
    await useHttpPromise().post("/x");

    const call = calls[0]!;
    expect(call.args[0]).toBe("/x");
    expect(call.args[1]).toBeUndefined();
    expect(call.args).toHaveLength(3);
    expect(call.args[2]).toMatchObject({ signal: expect.anything() });
  });

  it("request(null) / request(undefined) 按空配置转发", async () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);
    const sync = useHttpPromise();
    const http = useHttp();

    await sync.request(null);
    await sync.request(undefined);
    await http.request(null).promise;

    expect(calls).toHaveLength(3);
    for (const call of calls) {
      const forwarded = call.args[0] as Record<string, unknown>;
      expect(Object.keys(forwarded).every((key) => key === "signal")).toBe(true);
    }
  });

  it("可空 config：两种风格直接调用 request() 与各请求方法 config=null", async () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);
    const sync = useHttpPromise();
    const http = useHttp();
    const data = { body: true };

    await sync.request();
    await sync.request(null);
    await sync.request(undefined);
    await sync.get("/x", null);
    await sync.delete("/x", null);
    await sync.head("/x", null);
    await sync.options("/x", null);
    await sync.post("/x", data, null);
    await sync.put("/x", data, null);
    await sync.patch("/x", data, null);
    await sync.postForm("/x", data, null);
    await sync.putForm("/x", data, null);
    await sync.patchForm("/x", data, null);

    const handles = [
      http.request(),
      http.request(null),
      http.request(undefined),
      http.get("/x", null),
      http.delete("/x", null),
      http.head("/x", null),
      http.options("/x", null),
      http.post("/x", data, null),
      http.put("/x", data, null),
      http.patch("/x", data, null),
      http.postForm("/x", data, null),
      http.putForm("/x", data, null),
      http.patchForm("/x", data, null),
    ];
    for (const handle of handles) {
      await handle.promise;
    }

    expect(calls).toHaveLength(26);
    for (const call of calls) {
      const forwarded = getConfigArg(call.method, call.args)!;
      expect(Object.keys(forwarded).every((key) => key === "signal")).toBe(true);
      expect(forwarded.signal).toBeDefined();
    }
  });
});

describe("边界数据：AbortSignal 与 AbortController", () => {
  it("用户 signal 的 aborted getter 抛错时按未提供处理并注入内部 signal", async () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);
    const signal = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      get aborted(): boolean {
        throw new Error("aborted boom");
      },
    };

    await useHttpPromise().get("/x", { signal: signal as unknown as AbortSignal });
    const forwarded = calls[0]!.args[1] as Record<string, unknown>;
    expect(forwarded.signal).toBeInstanceOf(AbortSignal);
    expect(forwarded.signal).not.toBe(signal);
    expect(signal.addEventListener).not.toHaveBeenCalled();
  });

  it("已取消用户 signal 的 reason getter 抛错时仍完成取消", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const signal = {
      aborted: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      get reason(): unknown {
        throw new Error("reason boom");
      },
    };

    const promise = useHttpPromise().get("/x", {
      signal: signal as unknown as AbortSignal,
    });
    await expect(promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(requests).toHaveLength(1);
  });

  it("触发取消事件时 reason getter 抛错仍能取消请求", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    let listener: (() => void) | undefined;
    const signal = {
      aborted: false,
      addEventListener: vi.fn((_event: string, fn: () => void) => {
        listener = fn;
      }),
      removeEventListener: vi.fn(),
      get reason(): unknown {
        throw new Error("reason boom");
      },
    };

    const sync = useHttpPromise();
    const promise = sync.get("/x", { signal: signal as unknown as AbortSignal });
    listener?.();
    await expect(promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(sync.pendingCount).toBe(0);
    expect(requests).toHaveLength(1);
  });

  it("addEventListener 同步触发取消时请求立即按取消处理", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const signal = {
      aborted: false,
      addEventListener: vi.fn((_event: string, fn: () => void) => {
        fn();
      }),
      removeEventListener: vi.fn(),
      reason: "sync-abort",
    };

    const http = useHttp();
    const handle = http.get("/x", { signal: signal as unknown as AbortSignal });
    await expect(handle.promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(handle.status).toBe("canceled");
    expect(handle.canceled).toBe(true);
    expect(handle.error).toBeNull();
    expect(http.pendingCount).toBe(0);
    expect(requests[0]!.config.signal).toMatchObject({ aborted: true });
  });

  it("请求 settle 后再触发用户 signal 取消不会影响状态", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const sync = useHttpPromise();
    const signal = createFakeSignal();
    const promise = sync.get("/x", {
      signal: signal as unknown as AbortSignal,
    });
    requests[0]!.resolve({ ok: true });
    await expect(promise).resolves.toMatchObject({ data: { ok: true } });
    signal.triggerAbort("late");
    expect(sync.pendingCount).toBe(0);
    expect(sync.loading).toBe(false);
    expect(signal.removeEventListener).toHaveBeenCalledTimes(1);
  });

  it("cancelAll / handle.cancel 的 reason 透传到 AbortSignal.reason", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const sync = useHttpPromise();
    const http = useHttp();

    const p1 = sync.get("/a");
    sync.cancelAll("all-reason");
    expect(requests[0]!.config.signal).toMatchObject({ reason: "all-reason" });
    await expect(p1).rejects.toMatchObject({ code: "ERR_CANCELED" });

    const h1 = http.get("/b");
    h1.cancel("handle-reason");
    expect(requests[1]!.config.signal).toMatchObject({
      reason: "handle-reason",
    });
    await expect(h1.promise).rejects.toMatchObject({ code: "ERR_CANCELED" });

    const h2 = http.get("/c");
    http.cancelAll("instance-reason");
    expect(requests[2]!.config.signal).toMatchObject({
      reason: "instance-reason",
    });
    await expect(h2.promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
  });

  it("用户 signal 的 reason 透传到内部 controller", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const sync = useHttpPromise();
    const signal = createFakeSignal();

    const promise = sync.get("/x", {
      signal: signal as unknown as AbortSignal,
    });
    signal.triggerAbort("user-reason");
    expect(requests[0]!.config.signal).toMatchObject({ reason: "user-reason" });
    await expect(promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
  });

  it("abort(reason) 抛错时回退为无参 abort", async () => {
    class ReasonRejectingAbortController {
      private inner = new NativeAbortController();
      private firstAbort = true;

      get signal(): AbortSignal {
        return this.inner.signal;
      }

      abort(reason?: unknown): void {
        if (this.firstAbort) {
          this.firstAbort = false;
          throw new Error("reason unsupported");
        }
        this.inner.abort(reason);
      }
    }
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    vi.stubGlobal("AbortController", ReasonRejectingAbortController);
    try {
      const sync = useHttpPromise();
      const promise = sync.get("/x");
      expect(() => sync.cancelAll("bad-reason")).not.toThrow();
      await expect(promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
      expect(sync.pendingCount).toBe(0);
      expect(requests).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("AbortController 构造返回缺少 abort / signal 的对象时按不可用降级", async () => {
    const invalidControllers: Array<new () => unknown> = [
      class {
        constructor() {
          return {};
        }
      } as unknown as new () => unknown,
      class {
        abort() {
          /* noop */
        }
        signal = null;
      } as unknown as new () => unknown,
    ];
    for (const BrokenController of invalidControllers) {
      const { instance, calls } = createFakeAxios();
      setupHttp(instance);
      vi.stubGlobal("AbortController", BrokenController);
      try {
        await useHttpPromise().get("/x");
        const forwarded = calls[0]!.args[1] as Record<string, unknown>;
        expect(forwarded).not.toHaveProperty("signal");
      } finally {
        vi.unstubAllGlobals();
      }
    }
  });

  it("AbortController 不可用时 cancelKey 不互斥也不报错，重复请求都可完成", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    vi.stubGlobal("AbortController", undefined);
    try {
      const sync = useHttpPromise();
      const first = sync.get("/a", { cancelKey: "k" });
      const second = sync.get("/b", { cancelKey: "k" });
      expect(() => sync.cancel("k")).not.toThrow();
      expect(() => sync.cancelAll("stop")).not.toThrow();
      expect(sync.pendingCount).toBe(2);
      requests[0]!.resolve({ a: 1 });
      requests[1]!.resolve({ b: 2 });
      await expect(first).resolves.toBeDefined();
      await expect(second).resolves.toBeDefined();
      expect(sync.pendingCount).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("边界数据：cancelKey 与 execute 竞态", () => {
  it("手动 cancel(key) 后立刻发同 key 新请求，旧请求 settle 不误删新映射", async () => {
    const { fake } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const sync = useHttpPromise();

    const first = sync.get("/a", { cancelKey: "k" });
    sync.cancel("k");
    const second = sync.get("/b", { cancelKey: "k" });

    await expect(first).rejects.toMatchObject({ code: "ERR_CANCELED" });
    sync.cancel("k");
    await expect(second).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(sync.pendingCount).toBe(0);
  });

  it("响应式句柄 execute() 进入同 cancelKey 时取消已有请求", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();

    const first = http.get("/a", { cancelKey: "k" });
    const second = http.get("/b", { cancelKey: "k", immediate: false });
    expect(second.status).toBe("idle");

    const promise = second.execute();
    await expect(first.promise).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(first.status).toBe("canceled");
    expect(first.canceled).toBe(true);

    requests[1]!.resolve({ b: 1 });
    await promise;
    expect(second.status).toBe("success");
    expect(second.data).toEqual({ b: 1 });
  });

  it("连续多次 execute 只保留最后一次请求的状态", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();
    const handle = http.get("/x");
    const first = handle.promise!;
    const second = handle.execute();
    const third = handle.execute();

    await expect(first).rejects.toMatchObject({ code: "ERR_CANCELED" });
    await expect(second).rejects.toMatchObject({ code: "ERR_CANCELED" });

    requests[2]!.resolve({ v: 3 });
    await third;
    expect(handle.status).toBe("success");
    expect(handle.data).toEqual({ v: 3 });
    expect(handle.canceled).toBe(false);
    expect(handle.error).toBeNull();
    expect(http.pendingCount).toBe(0);
  });

  it("成功后 cancel 保留旧 data / response，后续 execute 恢复正常", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();
    const handle = http.get<{ v: number }>("/x");

    requests[0]!.resolve({ v: 1 });
    await handle.promise;
    const oldResponse = handle.response;

    const canceledPromise = handle.execute();
    handle.cancel();
    await expect(canceledPromise).rejects.toMatchObject({
      code: "ERR_CANCELED",
    });
    expect(handle.status).toBe("canceled");
    expect(handle.canceled).toBe(true);
    expect(handle.data).toEqual({ v: 1 });
    expect(handle.response).toBe(oldResponse);
    expect(handle.error).toBeNull();
    expect(http.pendingCount).toBe(0);
    expect(http.loading).toBe(false);

    const refreshed = handle.execute();
    requests[2]!.resolve({ v: 2 });
    await refreshed;
    expect(handle.status).toBe("success");
    expect(handle.canceled).toBe(false);
    expect(handle.data).toEqual({ v: 2 });
  });

  it("execute 期间旧请求晚于新请求 settle 也不覆盖状态（错误场景）", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp();
    const handle = http.get("/x");
    const first = handle.promise!;

    const second = handle.execute();
    const failure = new Error("new failed");
    requests[1]!.reject(failure);
    await expect(second).rejects.toBe(failure);
    expect(handle.status).toBe("error");
    expect(handle.error).toBe(failure);

    await expect(first).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(handle.status).toBe("error");
    expect(handle.error).toBe(failure);
    expect(handle.canceled).toBe(false);
    expect(http.pendingCount).toBe(0);
  });

  it("旧请求忽略取消并成功返回时，不覆盖新请求的句柄状态", async () => {
    const pending: Array<(data: unknown) => void> = [];
    const fake = createFakeAxios(
      () =>
        new Promise((resolve) => {
          pending.push((data) => resolve(createResponse(data)));
        }),
    );
    setupHttp(fake.instance);
    const http = useHttp();
    const handle = http.get<{ v: number }>("/x");
    const first = handle.promise!;
    const second = handle.execute();

    pending[0]!({ v: 1 });
    await expect(first).resolves.toMatchObject({ data: { v: 1 } });
    // 旧请求晚于新请求开始但先 settle：句柄仍为 pending，data 不写入旧值
    expect(handle.status).toBe("pending");
    expect(handle.data).toBeUndefined();

    pending[1]!({ v: 2 });
    await second;
    expect(handle.status).toBe("success");
    expect(handle.data).toEqual({ v: 2 });
    expect(handle.canceled).toBe(false);
    expect(http.pendingCount).toBe(0);
  });

  it("响应式句柄 rejection 挂有内部 catch：不 await 时不产生 unhandledRejection", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    const http = useHttp({ immediate: false });
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);
    try {
      const handle = http.get("/x");
      const promise = handle.execute();
      const failure = new Error("ignored by template-only usage");
      requests[0]!.reject(failure);
      await flushPromises();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(unhandled).toEqual([]);
      expect(handle.status).toBe("error");
      expect(handle.error).toBe(failure);
      // 显式 await 时仍能拿到原始 rejection
      await expect(promise).rejects.toBe(failure);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});

describe("边界数据：配置形状与取消异常安全", () => {
  it("config 为函数或 revoked Proxy 时按空配置处理", async () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);
    const sync = useHttpPromise();
    const http = useHttp();

    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();

    await sync.get("/x", (() => undefined) as never);
    await sync.get("/y", proxy as never);
    const handle = http.get("/z", proxy as never);
    await handle.promise;

    expect(calls).toHaveLength(3);
    for (const call of calls) {
      const forwarded = getConfigArg(call.method, call.args)!;
      expect(Object.keys(forwarded).every((key) => key === "signal")).toBe(true);
    }
  });

  it("响应式配置单次 immediate / initialData getter 抛错只丢弃该字段", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);

    const immediateThrows = {
      get immediate(): boolean {
        throw new Error("immediate boom");
      },
    };

    const defaultOn = useHttp();
    const first = defaultOn.get("/x", immediateThrows as never);
    expect(first.status).toBe("pending");
    expect(requests).toHaveLength(1);

    const defaultOff = useHttp({ immediate: false });
    const second = defaultOff.get("/y", immediateThrows as never);
    expect(second.status).toBe("idle");
    expect(requests).toHaveLength(1);

    const initialDataThrows = {
      immediate: false,
      get initialData(): string {
        throw new Error("initialData boom");
      },
    };
    const third = defaultOn.get("/z", initialDataThrows as never);
    expect(third.status).toBe("idle");
    expect(third.data).toBeUndefined();
    expect(requests).toHaveLength(1);
  });

  it("signal 形状属性读取抛错时按未提供处理并注入内部 signal", async () => {
    const { instance, calls } = createFakeAxios();
    setupHttp(instance);
    const signal = new Proxy(
      {},
      {
        get(_target, key) {
          if (key === "addEventListener" || key === "removeEventListener") {
            throw new Error("signal getter boom");
          }
          return undefined;
        },
      },
    );

    await useHttpPromise().get("/x", { signal: signal as unknown as AbortSignal });
    const forwarded = calls[0]!.args[1] as Record<string, unknown>;
    expect(forwarded.signal).toBeInstanceOf(AbortSignal);
    expect(forwarded.signal).not.toBe(signal);
  });

  it("abort(reason) 与无参 abort() 都抛错时取消不向外抛错，请求仍可完成", async () => {
    class AlwaysThrowingAbortController {
      signal = {
        aborted: false,
        addEventListener() {},
        removeEventListener() {},
      } as unknown as AbortSignal;
      abort(): void {
        throw new Error("abort never works");
      }
    }
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);
    vi.stubGlobal("AbortController", AlwaysThrowingAbortController);
    try {
      const sync = useHttpPromise();
      const promise = sync.get("/x");
      expect(() => sync.cancelAll("reason")).not.toThrow();
      requests[0]!.resolve({ ok: true });
      await expect(promise).resolves.toMatchObject({ data: { ok: true } });
      expect(sync.pendingCount).toBe(0);
      expect(sync.loading).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("边界数据：options 单个字段 getter 异常", () => {
  it("options 单个字段 getter 抛错只丢弃该字段，其余选项继续生效", async () => {
    const { fake, requests } = createControlledFakeAxios();
    setupHttp(fake.instance);

    const options = {
      get instance(): AxiosInstance {
        throw new Error("instance boom");
      },
      autoCancel: false,
      immediate: false,
    };

    const scope = effectScope();
    let handle!: ReturnType<ReturnType<typeof useHttp>["get"]>;
    try {
      scope.run(() => {
        const http = useHttp(options as never);
        handle = http.get("/x");
      });
    } finally {
      scope.stop();
    }

    // instance 不可用回落到默认实例；immediate 保留 false 返回 idle
    expect(handle.status).toBe("idle");
    const promise = handle.execute();
    expect(requests).toHaveLength(1);
    // autoCancel 保留 false：作用域停止后请求不被取消
    requests[0]!.resolve({ ok: true });
    await expect(promise).resolves.toMatchObject({ data: { ok: true } });
  });
});
