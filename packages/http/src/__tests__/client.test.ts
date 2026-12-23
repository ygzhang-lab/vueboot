import { afterEach, describe, expect, it, vi } from "vitest";
import axios from "axios";
import type { InternalAxiosRequestConfig } from "axios";
import { createHttp, type CreateHttpOptions } from "../client";
import type {
  HttpLogger,
  NormalizedError,
  RefreshContext,
} from "../types";
import {
  httpError,
  networkError,
  okAdapter,
  response,
} from "./helpers";

const clients: Array<{ dispose(): void }> = [];

function createClient(overrides: Partial<CreateHttpOptions> = {}) {
  const refresh = vi.fn(
    async () => ({ accessToken: "refreshed", refreshToken: "rt2", expiresIn: 3_600 }),
  );
  const client = createHttp({
    baseURL: "/api",
    timeout: 1_234,
    storage: false,
    refresh,
    ...overrides,
  });
  clients.push(client);
  client.session.login({
    accessToken: "old",
    refreshToken: "rt",
    expiresIn: 3_600,
  });
  return { client, refresh };
}

afterEach(() => {
  for (const client of clients.splice(0)) client.dispose();
  vi.restoreAllMocks();
});

describe("createHttp 装配", () => {
  it("应用默认配置、静态 header、JWT 与响应解包", async () => {
    const { client } = createClient({
      headers: { "X-Client": "web", Authorization: "Bearer static" },
    });
    let seen: InternalAxiosRequestConfig | undefined;
    client.http.defaults.adapter = okAdapter(
      { code: 0, message: "ok", data: { id: 1 } },
      (config) => {
        seen = config;
      },
    );

    const result = await client.http.get("/me");

    expect(seen?.baseURL).toBe("/api");
    expect(seen?.timeout).toBe(1_234);
    expect(seen?.headers.get("X-Client")).toBe("web");
    // JWT 在 header 之后写入，覆盖静态同名头
    expect(seen?.headers.get("Authorization")).toBe("Bearer old");
    expect(result.data).toEqual({ id: 1 });
  });

  it("skipAuth 时保留静态 Authorization", async () => {
    const { client } = createClient({
      headers: { Authorization: "Bearer static" },
    });
    let seen: InternalAxiosRequestConfig | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      seen = config;
    });

    await client.http.get("/public", { skipAuth: true });

    expect(seen?.headers.get("Authorization")).toBe("Bearer static");
  });

  it("传入 instance 时只追加拦截器，不覆盖 defaults", async () => {
    const instance = axios.create({ baseURL: "/custom", timeout: 999 });
    const client = createHttp({
      instance,
      storage: false,
      refresh: async () => ({ accessToken: "x", expiresIn: 60 }),
    });
    clients.push(client);
    client.session.login({ accessToken: "old", expiresIn: 3_600 });
    let seen: InternalAxiosRequestConfig | undefined;
    instance.defaults.adapter = okAdapter(undefined, (config) => {
      seen = config;
    });

    await client.http.get("/demo");

    expect(seen?.baseURL).toBe("/custom");
    expect(seen?.headers.get("Authorization")).toBe("Bearer old");
  });

  it("缺少 baseURL 且未传 instance 时抛错", () => {
    expect(() => createHttp({ storage: false })).toThrow("baseURL");
  });
});

describe("业务拦截器插槽", () => {
  it("请求按 beforeAuth → auth → afterAuth 执行", async () => {
    const calls: string[] = [];
    const { client } = createClient({
      interceptors: {
        request: {
          beforeAuth: (config) => {
            calls.push(`before:${config.headers.get("Authorization") ?? "none"}`);
            return config;
          },
          afterAuth: (config) => {
            calls.push(`after:${config.headers.get("Authorization") ?? "none"}`);
            return config;
          },
        },
      },
    });
    client.http.defaults.adapter = okAdapter();

    await client.http.get("/demo");

    expect(calls).toEqual(["before:none", "after:Bearer old"]);
  });

  it("响应 beforeUnwrap 看到原始信封，afterSettled 看到解包数据与信封元数据", async () => {
    const calls: string[] = [];
    const envelopes: Array<{ code?: unknown; message?: string }> = [];
    const { client } = createClient({
      interceptors: {
        response: {
          beforeUnwrap: async (res) => {
            calls.push(`raw:${JSON.stringify(res.data)}`);
            return res;
          },
          afterSettled: (res) => {
            calls.push(`settled:${JSON.stringify(res.data)}`);
            if (res.envelope) envelopes.push(res.envelope);
            return res;
          },
        },
      },
    });
    client.http.defaults.adapter = okAdapter({
      code: 0,
      message: "ok",
      data: { id: 1 },
    });

    await client.http.get("/demo");

    expect(calls).toEqual([
      'raw:{"code":0,"message":"ok","data":{"id":1}}',
      'settled:{"id":1}',
    ]);
    expect(envelopes[0]).toEqual({ code: 0, message: "ok" });
  });

  it("业务错误的 afterSettled 能拿到 code / message / raw", async () => {
    let captured: NormalizedError | undefined;
    const { client } = createClient({
      interceptors: {
        response: {
          afterSettled: {
            onRejected: (error) => {
              captured = error as NormalizedError;
              return Promise.reject(error);
            },
          },
        },
      },
    });
    client.http.defaults.adapter = okAdapter({
      code: 4001,
      message: "余额不足",
      data: null,
    });

    await expect(client.http.get("/pay")).rejects.toMatchObject({
      kind: "business",
      code: 4001,
      message: "余额不足",
    });

    expect(captured).toMatchObject({
      kind: "business",
      code: 4001,
      message: "余额不足",
    });
    expect((captured?.raw as { message?: string }).message).toBe("余额不足");
  });

  it("响应错误：beforeUnwrap 收到 AxiosError，afterSettled 收到 NormalizedError", async () => {
    const kinds: string[] = [];
    const { client } = createClient({
      interceptors: {
        response: {
          beforeUnwrap: { onRejected: (error) => Promise.reject(error) },
          afterSettled: {
            onRejected: (error) => {
              kinds.push((error as NormalizedError).kind);
              return Promise.reject(error);
            },
          },
        },
      },
    });
    client.http.defaults.adapter = async (config) => {
      throw httpError(config, 500);
    };

    await expect(client.http.get("/demo")).rejects.toMatchObject({
      kind: "http",
      status: 500,
    });
    expect(kinds).toEqual(["http"]);
  });

  it("重放成功时 beforeUnwrap 按尝试调用，afterSettled 与最终日志只触发一次", async () => {
    const before: string[] = [];
    const settled: string[] = [];
    const info = vi.fn();
    const logger: HttpLogger = {
      debug: vi.fn(),
      info,
      warn: vi.fn(),
      error: vi.fn(),
    };
    const { client, refresh } = createClient({
      logger,
      interceptors: {
        response: {
          beforeUnwrap: {
            onFulfilled: (res) => {
              before.push(`ok:${res.status}`);
              return res;
            },
            onRejected: (error) => {
              before.push(
                `err:${(error as { response?: { status?: number } }).response?.status}`,
              );
              return Promise.reject(error);
            },
          },
          afterSettled: {
            onFulfilled: (res) => {
              settled.push(`ok:${res.status}`);
              return res;
            },
            onRejected: (error) => {
              settled.push(`err:${(error as NormalizedError).status}`);
              return Promise.reject(error);
            },
          },
        },
      },
    });
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      if (attempts === 1) throw httpError(config, 401);
      return response(config, 200, { code: 0, data: "ok" });
    };

    await client.http.get("/me");

    expect(attempts).toBe(2);
    expect(refresh).toHaveBeenCalledTimes(1);
    // beforeUnwrap 每次 HTTP 尝试触发一次
    expect(before).toEqual(["err:401", "ok:200"]);
    // afterSettled 只对最终结果触发一次：内层重放链结算，外层链跳过
    expect(settled).toEqual(["ok:200"]);
    // 请求日志保留每次 HTTP 尝试，最终响应日志只输出一次
    expect(info.mock.calls.map((call) => call[0])).toEqual([
      "→ GET /me",
      "→ GET /me",
      "← 200 GET /me",
    ]);
  });

  it("重放后仍失败时 afterSettled 的 onRejected 只触发一次", async () => {
    const before: string[] = [];
    const settled: string[] = [];
    const { client } = createClient({
      interceptors: {
        response: {
          beforeUnwrap: {
            onFulfilled: (res) => {
              before.push(`ok:${res.status}`);
              return res;
            },
            onRejected: (error) => {
              before.push(
                `err:${(error as { response?: { status?: number } }).response?.status}`,
              );
              return Promise.reject(error);
            },
          },
          afterSettled: {
            onFulfilled: (res) => {
              settled.push(`ok:${res.status}`);
              return res;
            },
            onRejected: (error) => {
              settled.push(`err:${(error as NormalizedError).status}`);
              return Promise.reject(error);
            },
          },
        },
      },
    });
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      if (attempts === 1) throw httpError(config, 401);
      throw httpError(config, 403);
    };

    await expect(client.http.get("/me")).rejects.toMatchObject({
      kind: "http",
      status: 403,
    });

    expect(attempts).toBe(2);
    expect(before).toEqual(["err:401", "err:403"]);
    expect(settled).toEqual(["err:403"]);
  });

  it("重放时 afterSettled 改写响应只调用一次且改写结果返回给调用方", async () => {
    const settled = vi.fn((res) => ({ ...res, data: "rewritten" }));
    const { client } = createClient({
      interceptors: { response: { afterSettled: settled } },
    });
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      if (attempts === 1) throw httpError(config, 401);
      return response(config, 200, { code: 0, data: "ok" });
    };

    const result = await client.http.get("/me");

    expect(attempts).toBe(2);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(result.data).toBe("rewritten");
  });

  it("重放失败后 afterSettled 抛出新的原始错误只归一化并回调一次", async () => {
    const onFulfilled = vi.fn((res) => res);
    const onRejected = vi.fn(() => Promise.reject(new Error("rewritten error")));
    const { client } = createClient({
      interceptors: {
        response: {
          afterSettled: { onFulfilled, onRejected },
        },
      },
    });
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      if (attempts === 1) throw httpError(config, 401);
      throw httpError(config, 403);
    };

    await expect(client.http.get("/me")).rejects.toMatchObject({
      kind: "unknown",
      message: "rewritten error",
    });

    expect(attempts).toBe(2);
    expect(onFulfilled).not.toHaveBeenCalled();
    expect(onRejected).toHaveBeenCalledTimes(1);
  });
});

describe("JWT 刷新与重放", () => {
  it("HTTP 401 → 刷新 → 用新 token 重放一次", async () => {
    const { client, refresh } = createClient();
    const authHeaders: string[] = [];
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      authHeaders.push(config.headers.get("Authorization") as string);
      if (attempts === 1) throw httpError(config, 401);
      return response(config, 200, { code: 0, data: { ok: true } });
    };

    const result = await client.http.get("/me");

    expect(attempts).toBe(2);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(authHeaders).toEqual(["Bearer old", "Bearer refreshed"]);
    expect(result.data).toEqual({ ok: true });
  });

  it("并发 401 只刷新一次，所有请求都重放成功", async () => {
    const { client, refresh } = createClient();
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      const auth = config.headers.get("Authorization");
      if (auth === "Bearer old") throw httpError(config, 401);
      return response(config, 200, { code: 0, data: "ok" });
    };

    const results = await Promise.all([
      client.http.get("/a"),
      client.http.get("/b"),
    ]);

    expect(results.map((result) => result.data)).toEqual(["ok", "ok"]);
    expect(attempts).toBe(4);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(client.session.getAccessToken()).toBe("refreshed");
  });

  it("业务码 401 也触发刷新", async () => {
    const { client, refresh } = createClient();
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      if (attempts === 1) {
        return response(config, 200, { code: 401, message: "expired" });
      }
      return response(config, 200, { code: 0, data: "ok" });
    };

    await client.http.get("/me");

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(attempts).toBe(2);
  });

  it("refreshWhen 可识别自定义业务码", async () => {
    const { client, refresh } = createClient({
      refreshWhen: ({ code }) => code === 10001,
    });
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      if (attempts === 1) {
        return response(config, 200, { code: 10001, message: "expired" });
      }
      return response(config, 200, { code: 0, data: "ok" });
    };

    await client.http.get("/me");

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("skipAuth 的 401 不触发刷新", async () => {
    const { client, refresh } = createClient();
    client.http.defaults.adapter = async (config) => {
      throw httpError(config, 401);
    };

    await expect(
      client.http.post("/auth/login", {}, { skipAuth: true }),
    ).rejects.toMatchObject({ kind: "http", status: 401 });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("刷新失败时保留原始错误并派发 invalid", async () => {
    const refresh = vi.fn(async () => {
      throw new Error("refresh down");
    });
    const { client } = createClient({ refresh });
    const invalid = vi.fn();
    client.session.on("invalid", invalid);
    client.http.defaults.adapter = async (config) => {
      throw httpError(config, 401);
    };

    await expect(client.http.get("/me")).rejects.toMatchObject({
      kind: "http",
      status: 401,
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(invalid).toHaveBeenCalledTimes(1);
  });

  it("jwt: false 时既不注入也不刷新，401 也不重放", async () => {
    // 装配期会对「jwt: false 且未传 apiKey」提示一次：本用例只验证注入/刷新行为，静音避免测试输出噪声
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { client, refresh } = createClient({ jwt: false });
    const headers: Array<string | undefined> = [];
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      headers.push(config.headers.get("Authorization") as string | undefined);
    });

    await client.http.get("/me");

    expect(headers).toEqual([undefined]);
    expect(refresh).not.toHaveBeenCalled();

    // 401 也不刷新、不重放：jwt: false 时没有响应侧刷新拦截器
    client.http.defaults.adapter = async (config) => {
      headers.push(config.headers.get("Authorization") as string | undefined);
      throw httpError(config, 401);
    };

    await expect(client.http.get("/fail")).rejects.toMatchObject({
      kind: "http",
      status: 401,
    });
    expect(headers).toEqual([undefined, undefined]);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("API Key 与错误分类", () => {
  it("API Key 默认写入 X-Api-Key，skipApiKey 可跳过", async () => {
    const { client } = createClient({
      jwt: false,
      apiKey: { getApiKey: () => "secret" },
    });
    const headers: Array<string | undefined> = [];
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      headers.push(config.headers.get("X-Api-Key") as string | undefined);
    });

    await client.http.get("/one");
    await client.http.get("/two", { skipApiKey: true });

    expect(headers).toEqual(["secret", undefined]);
  });

  it("jwt: false 时 API Key 可走 Authorization", async () => {
    const { client } = createClient({
      jwt: false,
      apiKey: {
        getApiKey: () => "secret",
        transport: "authorization",
        authorizationScheme: "ApiKey",
      },
    });
    let seen: InternalAxiosRequestConfig | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      seen = config;
    });

    await client.http.get("/machine");

    expect(seen?.headers.get("Authorization")).toBe("ApiKey secret");
  });

  it("JWT 与 API Key 同时开启时拒绝 authorization 传输", () => {
    expect(() =>
      createClient({
        apiKey: { getApiKey: () => "secret", transport: "authorization" },
      }),
    ).toThrow("jwt: false");
  });

  it("JWT 与 API Key 同时启用：两个头同时注入，401 重放后仍带 API Key", async () => {
    const { client, refresh } = createClient({
      apiKey: { getApiKey: () => "secret" },
    });
    const authorizations: Array<string | undefined> = [];
    const apiKeys: Array<string | undefined> = [];
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      authorizations.push(config.headers.get("Authorization") as string | undefined);
      apiKeys.push(config.headers.get("X-Api-Key") as string | undefined);
      if (attempts === 1) throw httpError(config, 401);
      return response(config, 200, { code: 0, data: { ok: true } });
    };

    const result = await client.http.get("/me");

    expect(attempts).toBe(2);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(authorizations).toEqual(["Bearer old", "Bearer refreshed"]);
    expect(apiKeys).toEqual(["secret", "secret"]);
    expect(result.data).toEqual({ ok: true });
  });

  it("JWT 开启时 skipApiKey 只跳过 API Key", async () => {
    const { client } = createClient({
      apiKey: { getApiKey: () => "secret" },
    });
    let seen: InternalAxiosRequestConfig | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      seen = config;
    });

    await client.http.get("/me", { skipApiKey: true });

    expect(seen?.headers.get("Authorization")).toBe("Bearer old");
    expect(seen?.headers.get("X-Api-Key")).toBeUndefined();
  });

  it("getApiKey 抛错时请求以 kind: unknown 失败", async () => {
    const { client } = createClient({
      apiKey: {
        getApiKey: () => {
          throw new Error("key 读取失败");
        },
      },
    });
    client.http.defaults.adapter = okAdapter();

    await expect(client.http.get("/me")).rejects.toMatchObject({
      kind: "unknown",
      message: "key 读取失败",
    });
  });

  it("网络错误与超时归一化", async () => {
    const { client } = createClient();
    client.http.defaults.adapter = async (config) => {
      throw networkError(config);
    };

    await expect(client.http.get("/me")).rejects.toMatchObject({
      kind: "network",
    });
  });
});

describe("非 JSON 响应", () => {
  it("blob / arraybuffer 原样透出，不参与解包", async () => {
    const { client } = createClient();
    const blob = new Blob(["image"], { type: "image/png" });
    client.http.defaults.adapter = okAdapter(blob);

    const image = await client.http.get("/avatar", { responseType: "blob" });
    expect(image.data).toBe(blob);
    expect(image.envelope).toBeUndefined();

    const buffer = new Uint8Array([1, 2, 3]).buffer;
    client.http.defaults.adapter = okAdapter(buffer);
    const file = await client.http.get("/file", { responseType: "arraybuffer" });
    expect(file.data).toBe(buffer);
  });

  it("未声明 responseType 但返回 Blob 时同样透出", async () => {
    const { client } = createClient();
    const blob = new Blob(["video"], { type: "video/mp4" });
    client.http.defaults.adapter = okAdapter(blob);

    const result = await client.http.get("/media");

    expect(result.data).toBe(blob);
  });
});

describe("请求级开关与刷新上下文", () => {
  it("skipUnwrap 原样透出响应体", async () => {
    const { client } = createClient();
    client.http.defaults.adapter = okAdapter({ code: 7, data: { raw: true } });

    const result = await client.http.get("/raw", { skipUnwrap: true });

    expect(result.data).toEqual({ code: 7, data: { raw: true } });
  });

  it("skipRefresh 保留认证但不触发刷新", async () => {
    const { client, refresh } = createClient();
    client.http.defaults.adapter = async (config) => {
      throw httpError(config, 401);
    };

    await expect(
      client.http.get("/probe", { skipRefresh: true }),
    ).rejects.toMatchObject({ kind: "http", status: 401 });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("刷新回调能拿到 reason", async () => {
    const reasons: string[] = [];
    const refresh = vi.fn(async (context: RefreshContext) => {
      reasons.push(context.reason);
      return { accessToken: "new", expiresIn: 3_600 };
    });
    const { client } = createClient({ refresh });
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      if (attempts === 1) throw httpError(config, 401);
      return response(config, 200, { code: 0, data: "ok" });
    };

    await client.http.get("/me");

    expect(reasons).toEqual(["unauthorized"]);
  });

  it("cookieMode 可在不落盘时单独开启，刷新不外发 refreshToken", async () => {
    let seenToken: string | undefined = "unset";
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      cookieMode: true,
      refresh: async ({ refreshToken }) => {
        seenToken = refreshToken;
        return { accessToken: "cookie", expiresIn: 3_600 };
      },
    });
    clients.push(client);
    client.session.login({
      accessToken: "a",
      refreshToken: "should-not-be-sent",
      expiresIn: 3_600,
    });

    await client.session.refresh("unauthorized");

    expect(client.session.cookieMode).toBe(true);
    expect(seenToken).toBeUndefined();
  });

  it("refreshInstance 会作为刷新回调的 http 传入", async () => {
    const refreshInstance = axios.create();
    let received: unknown;
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      refreshInstance,
      refresh: async (context) => {
        received = context.http;
        return { accessToken: "new", expiresIn: 3_600 };
      },
    });
    clients.push(client);
    client.session.login({
      accessToken: "a",
      refreshToken: "r",
      expiresIn: 3_600,
    });

    await client.session.refresh("proactive");

    expect(received).toBe(refreshInstance);
    expect(client.refreshHttp).toBe(refreshInstance);
  });
});

describe("请求日志", () => {
  it("失败日志拿到归一化后的状态码", async () => {
    const logger: HttpLogger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };
    const { client } = createClient({ logger });
    client.http.defaults.adapter = async (config) => {
      throw httpError(config, 403, { message: "无权限" });
    };

    await expect(client.http.get("/me")).rejects.toBeTruthy();

    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("GET /me"),
      expect.objectContaining({
        kind: "http",
        apiStatus: 403,
        apiMsg: "无权限",
      }),
    );
  });

  it("字符串业务码写入日志时归一化为数字，非数字字符串记为 null", async () => {
    const logger: HttpLogger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };
    const { client } = createClient({ logger });
    client.http.defaults.adapter = okAdapter({
      code: "4001",
      message: "业务失败",
    });

    await expect(client.http.get("/biz")).rejects.toMatchObject({
      kind: "business",
      code: "4001",
    });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("GET /biz"),
      expect.objectContaining({
        kind: "business",
        apiCode: 4001,
        apiMsg: "业务失败",
      }),
    );

    client.http.defaults.adapter = okAdapter({
      code: "NOT_A_NUMBER",
      message: "业务失败",
    });
    await expect(client.http.get("/biz-text")).rejects.toBeTruthy();
    expect(logger.warn).toHaveBeenLastCalledWith(
      expect.stringContaining("GET /biz-text"),
      expect.objectContaining({ kind: "business", apiCode: null }),
    );
  });
});

describe("刷新实例业务拦截器插槽", () => {
  it("refreshInterceptors 请求与响应插槽按声明顺序执行", async () => {
    const calls: string[] = [];
    let envelopeSeen: unknown;
    let settledSeen: unknown;
    const { client } = createClient({
      refreshInterceptors: {
        request: (config) => {
          calls.push("request");
          return config;
        },
        response: {
          beforeUnwrap: (response) => {
            calls.push("beforeUnwrap");
            envelopeSeen = response.data;
            return response;
          },
          afterSettled: (response) => {
            calls.push("afterSettled");
            settledSeen = response.data;
            return response;
          },
        },
      },
    });
    client.refreshHttp.defaults.adapter = okAdapter({
      code: 0,
      message: "ok",
      data: { token: "t1" },
    });

    await client.refreshHttp.get("/refresh");

    expect(calls).toEqual(["request", "beforeUnwrap", "afterSettled"]);
    // beforeUnwrap 看到原始信封，afterSettled 看到解包后的业务数据
    expect(envelopeSeen).toEqual({ code: 0, message: "ok", data: { token: "t1" } });
    expect(settledSeen).toEqual({ token: "t1" });
  });

  it("refreshInterceptors.afterSettled 在刷新请求失败时拿到归一化错误", async () => {
    let settledError: unknown;
    const { client } = createClient({
      refreshInterceptors: {
        response: {
          afterSettled: {
            onRejected: (error) => {
              settledError = error;
              return Promise.reject(error);
            },
          },
        },
      },
    });
    client.refreshHttp.defaults.adapter = async (config) => {
      throw httpError(config, 500, { message: "刷新失败" });
    };

    await expect(client.refreshHttp.get("/refresh")).rejects.toBeTruthy();

    expect(settledError).toMatchObject({ kind: "http", status: 500 });
  });

  it("dispose 后 refreshInterceptors 不再执行", async () => {
    const request = vi.fn((config: InternalAxiosRequestConfig) => config);
    const { client } = createClient({ refreshInterceptors: { request } });
    client.refreshHttp.defaults.adapter = okAdapter();

    await client.refreshHttp.get("/refresh");
    expect(request).toHaveBeenCalledTimes(1);

    client.dispose();
    await client.refreshHttp.get("/refresh");
    expect(request).toHaveBeenCalledTimes(1);
  });
});
