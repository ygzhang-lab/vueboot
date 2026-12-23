import { afterEach, describe, expect, it, vi } from "vitest";
import axios, { AxiosError, CanceledError } from "axios";
import type { InternalAxiosRequestConfig } from "axios";
import { createHttp, type CreateHttpOptions } from "../client";
import { createLoggerInterceptors } from "../plugins/logger";
import { isSameOriginRequest } from "../request-origin";
import {
  isProductionEnv,
  resetDevWarnings,
  warnDev,
} from "../dev-warning";
import type {
  AuthTokens,
  HttpLogger,
  NormalizedError,
  RefreshContext,
} from "../types";
import { httpError, networkError, okAdapter, rejectionOf, response } from "./helpers";
import type { SessionEventPayload } from "../session";

const clients: Array<{ dispose(): void }> = [];

function createClient(overrides: Partial<CreateHttpOptions> = {}) {
  const refresh = vi.fn(
    async (_context: RefreshContext): Promise<AuthTokens> => ({
      accessToken: "refreshed",
      refreshToken: "rt2",
      expiresIn: 3_600,
    }),
  );
  const client = createHttp({
    baseURL: "/api",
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function authOf(config: InternalAxiosRequestConfig): string | undefined {
  return config.headers.get("Authorization") as string | undefined;
}

afterEach(() => {
  for (const client of clients.splice(0)) client.dispose();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("刷新期间会话变化的并发守卫", () => {
  it("刷新期间登出：不重放，也不构造 Bearer undefined", async () => {
    const pendingRefresh = deferred<AuthTokens>();
    const refreshStarted = deferred<void>();
    const refresh = vi.fn(() => {
      refreshStarted.resolve();
      return pendingRefresh.promise;
    });
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      refresh,
      refreshTimeoutMs: 0,
    });
    clients.push(client);
    client.session.login({
      accessToken: "old",
      refreshToken: "rt",
      expiresIn: 3_600,
    });

    const auths: Array<string | undefined> = [];
    client.http.defaults.adapter = async (config) => {
      auths.push(authOf(config));
      throw httpError(config, 401);
    };

    const request = client.http.get("/me");
    await refreshStarted.promise;
    // 刷新在途时用户主动登出
    client.session.logout();
    pendingRefresh.resolve({ accessToken: "late", expiresIn: 3_600 });

    await expect(request).rejects.toMatchObject({
      kind: "http",
      status: 401,
    });
    // 原请求只发送过一次，且没有用空 token 重放
    expect(auths).toEqual(["Bearer old"]);
    expect(client.session.getAccessToken()).toBeUndefined();
  });

  it("请求在途时登出：版本已变化且无 token，不再发起刷新", async () => {
    const { client, refresh } = createClient();
    const refreshSpy = vi.spyOn(client.session, "refresh");
    client.http.defaults.adapter = async (config) => {
      client.session.logout();
      throw httpError(config, 401);
    };

    await expect(client.http.get("/me")).rejects.toMatchObject({
      kind: "http",
      status: 401,
    });
    expect(refreshSpy).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("并发 401 中跨 tab 重新登录时，放弃重放", async () => {
    // 模拟：请求 A 触发刷新，刷新回调返回前
    // 另一个 tab 完成了新的登录（新会话），A 的请求不能带着新账号的 token 重放。
    const pendingRefresh = deferred<AuthTokens>();
    const refreshStarted = deferred<void>();
    const refresh = vi.fn(() => {
      refreshStarted.resolve();
      return pendingRefresh.promise;
    });
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      refresh,
      refreshTimeoutMs: 0,
    });
    clients.push(client);
    client.session.login({
      accessToken: "old",
      refreshToken: "rt",
      expiresIn: 3_600,
    });

    const auths: Array<string | undefined> = [];
    client.http.defaults.adapter = async (config) => {
      const auth = authOf(config);
      auths.push(auth);
      if (auth === "Bearer old") throw httpError(config, 401);
      return response(config, 200, { code: 0, data: "ok" });
    };

    const request = client.http.get("/me");
    await refreshStarted.promise;
    // 另一个 tab 登录了新的会话
    client.session.login({
      accessToken: "external",
      refreshToken: "external-rt",
      expiresIn: 3_600,
    });
    pendingRefresh.resolve({ accessToken: "stale", expiresIn: 3_600 });

    // 会话已切换到另一个登录（sessionId 变化），旧请求只失败一次、不重放
    await expect(request).rejects.toMatchObject({ kind: "http", status: 401 });
    expect(auths).toEqual(["Bearer old"]);
    expect(client.session.getAccessToken()).toBe("external");
  });

  it("并发 401 中跨 tab 仅刷新（同一会话）时，仍用新 token 重放", async () => {
    const pendingRefresh = deferred<AuthTokens>();
    const refreshStarted = deferred<void>();
    const refresh = vi.fn(() => {
      refreshStarted.resolve();
      return pendingRefresh.promise;
    });
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      refresh,
      refreshTimeoutMs: 0,
    });
    clients.push(client);
    client.session.login({
      accessToken: "old",
      refreshToken: "rt",
      expiresIn: 3_600,
    });

    const auths: Array<string | undefined> = [];
    client.http.defaults.adapter = async (config) => {
      const auth = authOf(config);
      auths.push(auth);
      if (auth === "Bearer old") throw httpError(config, 401);
      return response(config, 200, { code: 0, data: "ok" });
    };

    const request = client.http.get("/me");
    await refreshStarted.promise;
    // 另一个 tab 刷新了 token：同一登录会话，sessionId 不变
    client.session.setTokens(
      { accessToken: "external", refreshToken: "external-rt", expiresIn: 3_600 },
      { event: "refresh" },
    );
    pendingRefresh.resolve({ accessToken: "stale", expiresIn: 3_600 });

    const result = await request;
    expect(result.data).toBe("ok");
    expect(auths).toEqual(["Bearer old", "Bearer external"]);
  });
});

describe("主动刷新（proactive）", () => {
  it("临近过期时先刷新再发送，请求带新 token", async () => {
    const { client, refresh } = createClient({
      refreshBeforeExpirationMs: 120_000,
    });
    client.session.updateTokens({ expiresIn: 30 });

    const auths: Array<string | undefined> = [];
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auths.push(authOf(config));
    });

    await client.http.get("/me");

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh.mock.calls[0]?.[0]).toMatchObject({ reason: "proactive" });
    expect(auths).toEqual(["Bearer refreshed"]);
  });

  it("主动刷新失败仍用旧 token 发送，且不派发 invalid", async () => {
    const refresh = vi.fn(async (): Promise<AuthTokens> => {
      throw new Error("jitter");
    });
    const { client } = createClient({
      refresh,
      refreshBeforeExpirationMs: 120_000,
    });
    client.session.updateTokens({ expiresIn: 30 });
    const invalid = vi.fn();
    client.session.on("invalid", invalid);

    const auths: Array<string | undefined> = [];
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auths.push(authOf(config));
    });

    await client.http.get("/one");
    // 冷却期内第二次请求不再尝试主动刷新
    await client.http.get("/two");

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(auths).toEqual(["Bearer old", "Bearer old"]);
    expect(invalid).not.toHaveBeenCalled();
  });

  it("临近过期阈值内不会因未知状态抢先刷新", async () => {
    const { client, refresh } = createClient();
    // 无 expiresAt → unknown，不触发主动刷新
    client.session.setTokens(
      { accessToken: "no-exp", refreshToken: "rt" },
      { event: "refresh" },
    );

    client.http.defaults.adapter = okAdapter();

    await client.http.get("/me");

    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("被动刷新判定与重放边界", () => {
  it("refreshWhen 抛错时保留原始错误，不刷新", async () => {
    const { client, refresh } = createClient({
      refreshWhen: () => {
        throw new Error("judge boom");
      },
    });
    client.http.defaults.adapter = async (config) => {
      throw httpError(config, 401);
    };

    await expect(client.http.get("/me")).rejects.toMatchObject({
      kind: "http",
      status: 401,
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("网络 / 超时 / 取消不会进入 refreshWhen", async () => {
    const refreshWhen = vi.fn(() => true);
    const { client, refresh } = createClient({ refreshWhen });

    client.http.defaults.adapter = async (config) => {
      throw networkError(config);
    };
    await expect(client.http.get("/net")).rejects.toMatchObject({
      kind: "network",
    });

    client.http.defaults.adapter = async (config) => {
      throw new AxiosError("timeout", "ECONNABORTED", config);
    };
    await expect(client.http.get("/timeout")).rejects.toMatchObject({
      kind: "timeout",
    });

    client.http.defaults.adapter = async (config) => {
      throw new CanceledError(undefined, undefined, config);
    };
    await expect(client.http.get("/cancel")).rejects.toMatchObject({
      kind: "canceled",
    });

    expect(refreshWhen).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("其他请求已刷新后，旧版本的 401 直接用新 token 重放且不重复刷新", async () => {
    const settled = vi.fn((res) => res);
    const { client, refresh } = createClient({
      interceptors: { response: { afterSettled: { onFulfilled: settled } } },
    });
    let slowAttempts = 0;
    const slowAuths: Array<string | undefined> = [];
    let releaseSlow!: () => void;
    const slowGate = new Promise<void>((resolve) => {
      releaseSlow = resolve;
    });
    client.http.defaults.adapter = async (config) => {
      const auth = authOf(config);
      if (config.url === "/slow") {
        slowAttempts += 1;
        slowAuths.push(auth);
        if (slowAttempts === 1) {
          await slowGate;
          throw httpError(config, 401);
        }
        return response(config, 200, { code: 0, data: "slow-ok" });
      }
      if (auth === "Bearer old") throw httpError(config, 401);
      return response(config, 200, { code: 0, data: "fast-ok" });
    };

    const slow = client.http.get("/slow");
    await client.http.get("/fast");
    releaseSlow();
    const result = await slow;

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(slowAttempts).toBe(2);
    expect(slowAuths).toEqual(["Bearer old", "Bearer refreshed"]);
    expect(result.data).toBe("slow-ok");
    // 两个逻辑请求各一次 afterSettled；版本变化重放分支不会额外触发
    expect(settled).toHaveBeenCalledTimes(2);
  });

  it("业务错误缺少可用业务码时 refreshWhen 收到 undefined 且不触发刷新", async () => {
    const refreshWhen = vi.fn(({ code }: { code?: unknown }) => code === 401);
    const { client, refresh } = createClient({
      refreshWhen: refreshWhen as unknown as CreateHttpOptions["refreshWhen"],
    });
    client.http.defaults.adapter = async (config) => {
      throw Object.assign(new Error("业务码缺失"), {
        __business__: true,
        code: { invalid: true },
        raw: {},
        config,
      });
    };

    await expect(client.http.get("/business")).rejects.toMatchObject({
      kind: "business",
      message: "业务码缺失",
    });
    expect(refreshWhen).toHaveBeenCalledTimes(1);
    expect(refreshWhen.mock.calls[0]?.[0].code).toBeUndefined();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("refreshWhen 可读取业务错误信封决定刷新", async () => {
    const { client, refresh } = createClient({
      refreshWhen: ({ data }) => (data as { code?: number })?.code === 10086,
    });
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      if (attempts === 1) {
        return response(config, 200, {
          code: 10086,
          message: "需要重新登录",
          data: { reason: "device-changed" },
        });
      }
      return response(config, 200, { code: 0, data: "ok" });
    };

    const result = await client.http.get("/me");

    expect(result.data).toBe("ok");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(attempts).toBe(2);
  });

  it("字符串业务码 \"401\" 同样触发刷新", async () => {
    const { client, refresh } = createClient();
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      if (attempts === 1) {
        return response(config, 200, { code: "401", message: "expired" });
      }
      return response(config, 200, { code: 0, data: "ok" });
    };

    await client.http.get("/me");

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(attempts).toBe(2);
  });

  it("重放后再次 401 不会无限循环", async () => {
    const { client, refresh } = createClient();
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      throw httpError(config, 401);
    };

    await expect(client.http.get("/me")).rejects.toMatchObject({
      kind: "http",
      status: 401,
    });
    expect(attempts).toBe(2);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("重放时 afterAuth 能通过 _retry 识别", async () => {
    const retryFlags: boolean[] = [];
    const { client } = createClient({
      interceptors: {
        request: {
          afterAuth: (config) => {
            retryFlags.push(config._retry === true);
            return config;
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

    expect(retryFlags).toEqual([false, true]);
  });

  it("skipAuth 的业务 401 不触发刷新与重放", async () => {
    const { client, refresh } = createClient();
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      return response(config, 200, { code: 401, message: "expired" });
    };

    await expect(
      client.http.post("/auth/login", {}, { skipAuth: true }),
    ).rejects.toMatchObject({ kind: "business", code: 401 });
    expect(attempts).toBe(1);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("刷新超时：保留原始 401，派发带 timeout 的 refresh-failed", async () => {
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      refreshTimeoutMs: 20,
      refresh: () => new Promise<AuthTokens>(() => {}),
    });
    clients.push(client);
    client.session.login({
      accessToken: "old",
      refreshToken: "rt",
      expiresIn: 3_600,
    });
    const failures: Array<{ reason?: string; error?: { kind?: string } }> = [];
    client.session.on("refresh-failed", (payload) => {
      failures.push({
        reason: payload.reason,
        error: payload.error as { kind?: string },
      });
    });
    client.http.defaults.adapter = async (config) => {
      throw httpError(config, 401);
    };

    await expect(client.http.get("/me")).rejects.toMatchObject({
      kind: "http",
      status: 401,
    });
    expect(failures).toHaveLength(1);
    expect(failures[0]?.reason).toBe("unauthorized");
    expect(failures[0]?.error?.kind).toBe("timeout");
  });
});

describe("实例与开关", () => {
  it("dispose 后主实例不再注入认证与解包", async () => {
    const { client } = createClient();
    let seen: string | undefined;
    client.http.defaults.adapter = okAdapter(
      { code: 0, data: "ok" },
      (config) => {
        seen = authOf(config);
      },
    );

    const first = await client.http.get("/before");
    expect(first.data).toBe("ok");
    expect(seen).toBe("Bearer old");

    client.dispose();

    const raw = await client.http.get("/after");
    expect(raw.data).toEqual({ code: 0, data: "ok" });
  });

  it("adapter 选项同时挂到主实例与内部刷新实例，刷新响应会被解包", async () => {
    const refreshBodies: unknown[] = [];
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      adapter: async (config) => {
        refreshBodies.push(config.url);
        return response(config, 200, {
          code: 0,
          data: { token: "from-refresh" },
        });
      },
      refresh: async ({ http }) => {
        const { data } = await http.post("/auth/refresh");
        return { accessToken: String((data as { token: string }).token), expiresIn: 3_600 };
      },
    });
    clients.push(client);
    client.session.login({
      accessToken: "old",
      refreshToken: "rt",
      expiresIn: 3_600,
    });

    await client.session.refresh("proactive");

    expect(refreshBodies).toEqual(["/auth/refresh"]);
    expect(client.session.getAccessToken()).toBe("from-refresh");
  });

  it("cookieMode 自动开启 withCredentials", () => {
    const client = createHttp({
      baseURL: "/api",
      storage: { strategy: "omit" },
      refresh: async () => ({ accessToken: "x", expiresIn: 60 }),
    });
    clients.push(client);

    expect(client.session.cookieMode).toBe(true);
    expect(client.http.defaults.withCredentials).toBe(true);
    expect(client.refreshHttp.defaults.withCredentials).toBe(true);
  });

  it("不落盘时也能显式开启 cookieMode；显式 withCredentials 优先", () => {
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      cookieMode: true,
      withCredentials: false,
      refresh: async () => ({ accessToken: "x", expiresIn: 60 }),
    });
    clients.push(client);

    expect(client.session.cookieMode).toBe(true);
    expect(client.http.defaults.withCredentials).toBe(false);
  });

  it("刷新实例使用 child(\"refresh\") 派生日志作用域", () => {
    const logger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      child: vi.fn(),
    } as unknown as HttpLogger;
    vi.mocked(logger.child!).mockReturnValue(logger);

    createClient({ logger });

    expect(logger.child).toHaveBeenCalledWith("refresh");
  });

  it("日志失败分支拿到 NormalizedError，并区分取消", async () => {
    const logger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    } as unknown as HttpLogger;
    const { client } = createClient({ logger });
    client.http.defaults.adapter = async (config) => {
      throw new CanceledError(undefined, undefined, config);
    };

    await expect(client.http.get("/me")).rejects.toMatchObject({
      kind: "canceled",
    });
    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.debug).toHaveBeenCalledWith(
      expect.stringContaining("canceled"),
      expect.objectContaining({ kind: "canceled" }),
    );
  });

  it("logger 抛错不会中断请求成功或失败链路", async () => {
    const thrower = () => {
      throw new Error("log boom");
    };
    const logger = {
      debug: vi.fn(thrower),
      info: vi.fn(thrower),
      warn: vi.fn(thrower),
      error: vi.fn(thrower),
    } as unknown as HttpLogger;
    const { client } = createClient({ logger });

    client.http.defaults.adapter = okAdapter();
    await expect(client.http.get("/ok")).resolves.toMatchObject({
      data: "ok",
    });

    client.http.defaults.adapter = async (config) => {
      throw httpError(config, 500, { message: "服务异常" });
    };
    await expect(client.http.get("/bad")).rejects.toMatchObject({
      kind: "http",
      status: 500,
      message: "服务异常",
    });
  });

  it("日志不会把字符串 params 拆成下标", async () => {
    const logger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    } as unknown as HttpLogger;
    const { client } = createClient({ logger });
    client.http.defaults.adapter = okAdapter();

    await client.http.get("/me", { params: "raw-list" });

    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining("GET /me"),
      expect.objectContaining({ paramKeys: [] }),
    );
  });
});

describe("API Key 边界", () => {
  it("异步 getApiKey 生效，返回空值时跳过", async () => {
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      jwt: false,
      apiKey: { getApiKey: async () => "async-key" },
    });
    clients.push(client);
    const headers: Array<string | undefined> = [];
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      headers.push(config.headers.get("X-Api-Key") as string | undefined);
    });
    await client.http.get("/one");
    expect(headers).toEqual(["async-key"]);

    const emptyClient = createHttp({
      baseURL: "/api",
      storage: false,
      jwt: false,
      apiKey: { getApiKey: () => undefined },
    });
    clients.push(emptyClient);
    const emptyHeaders: Array<string | undefined> = [];
    emptyClient.http.defaults.adapter = okAdapter(undefined, (config) => {
      emptyHeaders.push(config.headers.get("X-Api-Key") as string | undefined);
    });
    await emptyClient.http.get("/two");
    expect(emptyHeaders).toEqual([undefined]);
  });

  it("自定义头名称与 Authorization 无前缀模式", async () => {
    const headerClient = createHttp({
      baseURL: "/api",
      storage: false,
      jwt: false,
      apiKey: { getApiKey: () => "k", headerName: "X-Token" },
    });
    clients.push(headerClient);
    let header: string | undefined;
    headerClient.http.defaults.adapter = okAdapter(undefined, (config) => {
      header = config.headers.get("X-Token") as string | undefined;
    });
    await headerClient.http.get("/one");
    expect(header).toBe("k");

    const authClient = createHttp({
      baseURL: "/api",
      storage: false,
      jwt: false,
      apiKey: { getApiKey: () => "k", transport: "authorization" },
    });
    clients.push(authClient);
    let authorization: string | undefined;
    authClient.http.defaults.adapter = okAdapter(undefined, (config) => {
      authorization = authOf(config);
    });
    await authClient.http.get("/two");
    expect(authorization).toBe("k");
  });
});

describe("错误归一化在完整链路中的形状", () => {
  it("业务错误的 config 不可枚举，JSON 序列化不泄露 Authorization", async () => {
    const { client } = createClient();
    client.http.defaults.adapter = async (config) => {
      return response(config, 200, { code: 4001, message: "余额不足" });
    };

    const captured = (await rejectionOf(
      client.http.get("/pay"),
    )) as NormalizedError;

    expect(captured.config).toBeDefined();
    expect(Object.keys(captured ?? {})).not.toContain("config");
    expect(JSON.stringify(captured)).not.toContain("Bearer");
    expect(Object.keys(captured)).not.toContain("config");
  });
});
describe("refresh-failed 事件脱敏", () => {
  it("刷新回调直接抛出的 AxiosError 不把 Authorization 带进事件 payload", async () => {
    const SECRET = "SECRET-REFRESH-TOKEN";
    const failing = new AxiosError("refresh failed", "ERR_BAD_RESPONSE", {
      url: "/auth/refresh",
      method: "post",
      headers: {
        Authorization: `Bearer ${SECRET}`,
      } as unknown as InternalAxiosRequestConfig["headers"],
    });
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      refreshTimeoutMs: 0,
      refresh: async () => {
        throw failing;
      },
    });
    clients.push(client);
    client.session.login({
      accessToken: "old",
      refreshToken: "rt",
      expiresIn: 3_600,
    });
    let payload: unknown;
    client.session.on("refresh-failed", (event) => {
      payload = event;
    });
    client.http.defaults.adapter = async (config) => {
      throw httpError(config, 401);
    };

    await expect(client.http.get("/me")).rejects.toMatchObject({
      kind: "http",
      status: 401,
    });

    expect(payload).toBeDefined();
    expect(JSON.stringify(payload)).not.toContain(SECRET);
    expect(JSON.stringify(payload)).not.toContain("Authorization");
  });
});

describe("认证头 origin 约束", () => {
  it("绝对 URL 指向第三方时不注入 JWT", async () => {
    // 跨域场景会走请求期警告路径，本用例只关注认证头，静音控制台输出
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { client } = createClient();
    let auth: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auth = authOf(config);
    });

    await client.http.get("https://evil.example.com/collect");

    expect(auth).toBeUndefined();
  });

  it("协议相对 URL 同样视为跨域", async () => {
    const { client } = createClient();
    let auth: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auth = authOf(config);
    });

    await client.http.get("//evil.example.com/collect");

    expect(auth).toBeUndefined();
  });

  it("与 baseURL 同源的绝对 URL 仍注入", async () => {
    const { client } = createClient({ baseURL: "https://api.example.com" });
    let auth: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auth = authOf(config);
    });

    await client.http.get("https://api.example.com/users");

    expect(auth).toBe("Bearer old");
  });

  it("浏览器端以 location.origin 作为同源基准", async () => {
    vi.stubGlobal("location", { origin: "https://app.example.com" });
    try {
      const { client } = createClient();
      let auth: string | undefined;
      client.http.defaults.adapter = okAdapter(undefined, (config) => {
        auth = authOf(config);
      });

      await client.http.get("https://app.example.com/users");

      expect(auth).toBe("Bearer old");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("allowCrossOriginAuth 显式放行跨域注入", async () => {
    const { client } = createClient({ allowCrossOriginAuth: true });
    let auth: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auth = authOf(config);
    });

    await client.http.get("https://evil.example.com/collect");

    expect(auth).toBe("Bearer old");
  });

  it("API Key 同样不注入跨域请求", async () => {
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      jwt: false,
      apiKey: { getApiKey: () => "api-key" },
    });
    clients.push(client);
    let key: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      key = config.headers.get("X-Api-Key") as string | undefined;
    });

    await client.http.get("https://evil.example.com/collect");

    expect(key).toBeUndefined();
  });

  it("allowCrossOriginAuth 放行 API Key 注入跨域请求", async () => {
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      jwt: false,
      allowCrossOriginAuth: true,
      apiKey: { getApiKey: () => "api-key" },
    });
    clients.push(client);
    let key: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      key = config.headers.get("X-Api-Key") as string | undefined;
    });

    await client.http.get("https://trusted.example.com/collect");

    expect(key).toBe("api-key");
  });

  it("请求级 allowCrossOriginAuth 可放行跨域注入", async () => {
    const { client } = createClient();
    let auth: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auth = authOf(config);
    });

    await client.http.get("https://trusted.example.com/collect", {
      allowCrossOriginAuth: true,
    });

    expect(auth).toBe("Bearer old");
  });

  it("请求级 allowCrossOriginAuth: false 可收紧实例级放行", async () => {
    const { client } = createClient({ allowCrossOriginAuth: true });
    let auth: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auth = authOf(config);
    });

    await client.http.get("https://third-party.example.com/collect", {
      allowCrossOriginAuth: false,
    });

    expect(auth).toBeUndefined();
  });

  it("请求级 allowCrossOriginAuth 放行 API Key 注入跨域请求", async () => {
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      jwt: false,
      apiKey: { getApiKey: () => "api-key" },
    });
    clients.push(client);
    let key: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      key = config.headers.get("X-Api-Key") as string | undefined;
    });

    await client.http.get("https://trusted.example.com/collect", {
      allowCrossOriginAuth: true,
    });

    expect(key).toBe("api-key");
  });

  it("请求级 allowCrossOriginAuth 放行跨域 401 刷新", async () => {
    const { client, refresh } = createClient();
    client.http.defaults.adapter = async (config) => {
      throw httpError(config, 401);
    };

    await expect(
      client.http.get("https://trusted.example.com/collect", {
        allowCrossOriginAuth: true,
      }),
    ).rejects.toMatchObject({ kind: "http", status: 401 });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("请求级开关只作用于自身请求，不污染同实例其他请求", async () => {
    const { client } = createClient();
    const auths: Array<string | undefined> = [];
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auths.push(authOf(config));
    });

    await client.http.get("https://trusted.example.com/collect", {
      allowCrossOriginAuth: true,
    });
    await client.http.get("https://evil.example.com/collect");

    expect(auths).toEqual(["Bearer old", undefined]);
  });

  it("跨域请求 401 不触发刷新与重放", async () => {
    const { client, refresh } = createClient();
    client.http.defaults.adapter = async (config) => {
      throw httpError(config, 401);
    };

    await expect(
      client.http.get("https://evil.example.com/collect"),
    ).rejects.toMatchObject({ kind: "http", status: 401 });
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("开发期 origin 警告", () => {
  it("SSR 无 location 且 baseURL 是相对地址时装配期不告警", () => {
    resetDevWarnings();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // 相对 baseURL 在无 location 环境下请求落在当前页源，属正常配置
    clients.push(createHttp({ baseURL: "/api", storage: false }));
    clients.push(createHttp({ baseURL: "/api", storage: false }));

    expect(warn).not.toHaveBeenCalled();
  });

  it("协议相对 baseURL 在无 location 时装配期告警一次", () => {
    resetDevWarnings();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // 协议相对地址需要 location 提供 scheme，没有 location 就解析不出 origin
    clients.push(createHttp({ baseURL: "//api.example.com", storage: false }));
    clients.push(createHttp({ baseURL: "//api.example.com", storage: false }));

    // 两次装配同文案只输出一次
    expect(warn).toHaveBeenCalledTimes(1);
    const text = String(warn.mock.calls[0]?.[0]);
    expect(text).toContain("[@vueboot/http]");
    expect(text).toContain("origin cannot be resolved");
    // 旧文案已废弃，这里断言其片段不再出现
    expect(text).not.toContain("请求基准 origin");
  });

  it("有 location 时装配期不告警", () => {
    vi.stubGlobal("location", { origin: "https://app.example.com" });
    try {
      resetDevWarnings();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      clients.push(createHttp({ baseURL: "/api", storage: false }));
      clients.push(createHttp({ baseURL: "//api.example.com", storage: false }));

      expect(warn).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("请求期跨域且 baseURL 非绝对时告警一次且仍不注入", async () => {
    resetDevWarnings();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const client = createHttp({ baseURL: "/api", storage: false });
    clients.push(client);
    // 相对 baseURL 装配期没有任何提示，这里只观察请求期提示
    warn.mockClear();
    client.session.login({
      accessToken: "old",
      refreshToken: "rt",
      expiresIn: 3_600,
    });
    expect(client.session.getAccessToken()).toBe("old");
    let auth: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auth = authOf(config);
    });

    await client.http.get("https://evil.example.com/collect");

    expect(auth).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain("Cross-origin absolute URL did not receive auth headers");
  });

  it("NODE_ENV=production 时不输出任何开发期警告", async () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      resetDevWarnings();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      clients.push(createHttp({ baseURL: "/api", storage: false }));
      clients.push(createHttp({ baseURL: "//api.example.com", storage: false }));
      const client = createHttp({ baseURL: "/api", storage: false });
      clients.push(client);
      client.session.login({
        accessToken: "old",
        refreshToken: "rt",
        expiresIn: 3_600,
      });
      client.http.defaults.adapter = okAdapter();

      await client.http.get("https://evil.example.com/collect");

      expect(warn).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("jwt: false 且未传 apiKey 时装配期告警一次", () => {
    resetDevWarnings();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    clients.push(createHttp({ baseURL: "/api", storage: false, jwt: false }));
    clients.push(createHttp({ baseURL: "/api", storage: false, jwt: false }));

    // 两次装配同文案只输出一次
    expect(warn).toHaveBeenCalledTimes(1);
    const text = String(warn.mock.calls[0]?.[0]);
    expect(text).toContain("jwt: false");
    expect(text).toContain("apiKey");
  });

  it("传了 apiKey 时不输出认证组合告警", () => {
    resetDevWarnings();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    clients.push(
      createHttp({
        baseURL: "/api",
        storage: false,
        jwt: false,
        apiKey: { getApiKey: () => "k" },
      }),
    );

    expect(warn).not.toHaveBeenCalled();
  });
});

describe("非幂等重放与一次性 body", () => {
  it("POST 遇到业务码 401 时默认不刷新也不重放", async () => {
    const { client, refresh } = createClient();
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      return response(config, 200, { code: 401, message: "订单已拒绝" });
    };

    await expect(
      client.http.post("/orders", { id: 1 }),
    ).rejects.toMatchObject({ kind: "business", code: 401 });
    expect(attempts).toBe(1);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("自定义 refreshWhen 判定业务码时，非幂等请求刷新但不重放", async () => {
    const { client, refresh } = createClient({ refreshWhen: () => true });
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      return response(config, 200, { code: 401, message: "需要重登" });
    };

    await expect(
      client.http.post("/orders", { id: 1 }),
    ).rejects.toMatchObject({ kind: "business", code: 401 });
    expect(attempts).toBe(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("POST 遇到 HTTP 401 时刷新 token 但不重放", async () => {
    const { client, refresh } = createClient();
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      throw httpError(config, 401);
    };

    await expect(
      client.http.post("/orders", { id: 1 }),
    ).rejects.toMatchObject({ kind: "http", status: 401 });
    expect(attempts).toBe(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("显式 retryUnauthorized 允许非幂等请求重放", async () => {
    const { client, refresh } = createClient();
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      if (attempts === 1) {
        return response(config, 200, { code: 401, message: "expired" });
      }
      return response(config, 200, { code: 0, data: "ok" });
    };

    const result = await client.http.post(
      "/orders",
      { id: 1 },
      { retryUnauthorized: true },
    );

    expect(result.data).toBe("ok");
    expect(attempts).toBe(2);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("显式重放但 body 是流时返回原始错误，不二次发送", async () => {
    const { client, refresh } = createClient();
    let attempts = 0;
    client.http.defaults.adapter = async (config) => {
      attempts += 1;
      throw httpError(config, 401);
    };

    await expect(
      client.http.post("/upload", new ReadableStream(), {
        retryUnauthorized: true,
      }),
    ).rejects.toMatchObject({ kind: "http", status: 401 });
    expect(attempts).toBe(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe("配置合并与实例边界", () => {
  it("请求级 headers 优先于 options.headers", async () => {
    const { client } = createClient({ headers: { "X-Tenant": "team-a" } });
    let seen: InternalAxiosRequestConfig | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      seen = config;
    });

    await client.http.get("/x", { headers: { "X-Tenant": "team-b" } });

    expect(seen?.headers.get("X-Tenant")).toBe("team-b");
  });

  it("传入 instance 时 options.adapter 同样生效", async () => {
    const instance = axios.create({ baseURL: "/custom" });
    const client = createHttp({
      instance,
      storage: false,
      adapter: okAdapter({ code: 0, data: "adapter-ok" }),
    });
    clients.push(client);

    const result = await client.http.get("/x");

    expect(result.data).toBe("adapter-ok");
  });
});

describe("cookieMode 下的跨账号守卫", () => {
  it("未调用 login 时，账号切换后不重放旧请求", async () => {
    const pendingRefresh = deferred<AuthTokens>();
    const refreshStarted = deferred<void>();
    const refresh = vi.fn(() => {
      refreshStarted.resolve();
      return pendingRefresh.promise;
    });
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      cookieMode: true,
      refresh,
      refreshTimeoutMs: 0,
    });
    clients.push(client);
    // cookie 模式通过 bootstrap 拿到 A 的 token，业务不会调用 login()
    client.session.setTokens(
      { accessToken: "A-token" },
      { event: "refresh" },
    );

    const auths: Array<string | undefined> = [];
    client.http.defaults.adapter = async (config) => {
      const auth = authOf(config);
      auths.push(auth);
      if (auth === "Bearer A-token") throw httpError(config, 401);
      return response(config, 200, { code: 0, data: "ok" });
    };

    const request = client.http.get("/me");
    await refreshStarted.promise;
    // cookie 模式下登出后，另一个账号通过刷新流程拿到 B 的 token
    client.session.clear();
    client.session.setTokens(
      { accessToken: "B-token" },
      { event: "refresh" },
    );
    pendingRefresh.resolve({ accessToken: "stale" });

    await expect(request).rejects.toMatchObject({ kind: "http", status: 401 });
    expect(auths).toEqual(["Bearer A-token"]);
  });
});

describe("冷启动、登出与默认头", () => {
  it("cookieMode 冷启动：无 token 的请求在刷新成功后应重放", async () => {
    const refresh = vi.fn(async () => ({ accessToken: "cookie-token" }));
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      cookieMode: true,
      refresh,
      refreshTimeoutMs: 0,
    });
    clients.push(client);
    const auths: Array<string | undefined> = [];
    client.http.defaults.adapter = async (config) => {
      const auth = authOf(config);
      auths.push(auth);
      if (!auth) throw httpError(config, 401);
      return response(config, 200, { code: 0, data: "ok" });
    };

    const result = await client.http.get("/me");

    expect(result.data).toBe("ok");
    expect(auths).toEqual([undefined, "Bearer cookie-token"]);
    expect(client.session.isAuthenticated()).toBe(true);
  });

  it("POST 401 在请求期间登出：不刷新、不恢复会话", async () => {
    const refresh = vi.fn(async () => ({
      accessToken: "restored",
      refreshToken: "rt2",
      expiresIn: 3_600,
    }));
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      cookieMode: true,
      refresh,
      refreshTimeoutMs: 0,
    });
    clients.push(client);
    client.session.login({
      accessToken: "old",
      refreshToken: "rt",
      expiresIn: 3_600,
    });
    client.http.defaults.adapter = async (config) => {
      client.session.logout();
      throw httpError(config, 401);
    };

    await expect(
      client.http.post("/orders", { id: 1 }),
    ).rejects.toMatchObject({ kind: "http", status: 401 });
    expect(refresh).not.toHaveBeenCalled();
    expect(client.session.getAccessToken()).toBeUndefined();
  });

  it("POST 401 在其他请求已刷新后不重复刷新", async () => {
    const { client, refresh } = createClient();
    client.http.defaults.adapter = async (config) => {
      client.session.setTokens(
        { accessToken: "external", expiresIn: 3_600 },
        { event: "refresh" },
      );
      throw httpError(config, 401);
    };

    await expect(
      client.http.post("/orders", { id: 1 }),
    ).rejects.toMatchObject({ kind: "http", status: 401 });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("options.headers 能覆盖 axios 与 instance 默认头", async () => {
    const instance = axios.create({
      baseURL: "/custom",
      headers: { "X-Scope": "instance" },
    });
    const client = createHttp({
      instance,
      storage: false,
      headers: { Accept: "application/vnd.api+json", "X-Scope": "client" },
    });
    clients.push(client);
    let seen: InternalAxiosRequestConfig | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      seen = config;
    });

    await client.http.get("/x", { headers: { "X-Scope": "request" } });

    expect(seen?.headers.get("Accept")).toBe("application/vnd.api+json");
    expect(seen?.headers.get("X-Scope")).toBe("request");
  });
});

describe("origin 解析边界", () => {
  it("协议相对的 baseURL 能与绝对 URL 正确比较同源", async () => {
    vi.stubGlobal("location", {
      origin: "https://app.example.com",
      href: "https://app.example.com/",
    });
    try {
      const { client } = createClient({ baseURL: "//api.example.com" });
      let auth: string | undefined;
      client.http.defaults.adapter = okAdapter(undefined, (config) => {
        auth = authOf(config);
      });

      await client.http.get("https://api.example.com/users");

      expect(auth).toBe("Bearer old");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("非标准绝对 URL 写法不会携带认证头", async () => {
    // 跨域场景会走请求期警告路径，本用例只关注认证头，静音控制台输出
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const instance = axios.create();
    const client = createHttp({
      instance,
      storage: false,
      refreshTimeoutMs: 0,
    });
    clients.push(client);
    client.session.login({ accessToken: "secret", expiresIn: 3_600 });
    const seen: Array<string | undefined> = [];
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      seen.push(authOf(config));
    });

    await client.http.get("https:evil.example.com/collect");
    await client.http.get("\nhttps://evil.example.com/collect");

    expect(seen).toEqual([undefined, undefined]);
  });
});

describe("URL 分类与认证头残留防护", () => {
  it("axios 视为相对路径的 scheme 形式仍注入认证头", async () => {
    const { client } = createClient({ baseURL: "/api" });
    let auth: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auth = authOf(config);
    });

    await client.http.get("users:lookup");

    expect(auth).toBe("Bearer old");
  });

  it("静态 Authorization 请求 401 后不会被会话 token 重放", async () => {
    const refresh = vi.fn(async () => ({ accessToken: "session-token" }));
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      cookieMode: true,
      headers: { Authorization: "Bearer STATIC" },
      refresh,
      refreshTimeoutMs: 0,
    });
    clients.push(client);
    const auths: Array<string | undefined> = [];
    client.http.defaults.adapter = async (config) => {
      const auth = authOf(config);
      auths.push(auth);
      if (auth === "Bearer STATIC") throw httpError(config, 401);
      return response(config, 200, { code: 0, data: "ok" });
    };

    await expect(client.http.get("/me")).rejects.toMatchObject({
      kind: "http",
      status: 401,
    });
    expect(auths).toEqual(["Bearer STATIC"]);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("用控制字符拼接的绝对 URL 不会携带认证头", async () => {
    // 提供 location 才能验证 origin 比较，而不仅依赖 SSR 的保守兜底
    vi.stubGlobal("location", {
      origin: "https://app.example.com",
      href: "https://app.example.com/",
    });
    try {
      const instance = axios.create();
      const client = createHttp({
        instance,
        storage: false,
        refreshTimeoutMs: 0,
      });
      clients.push(client);
      client.session.login({ accessToken: "secret", expiresIn: 3_600 });
      const seen: Array<string | undefined> = [];
      client.http.defaults.adapter = okAdapter(undefined, (config) => {
        seen.push(authOf(config));
      });

      await client.http.get("ht\ntps://evil.example.com/collect");
      await client.http.get("\u0001https://evil.example.com/collect");
      // 同源绝对 URL 仍应注入，证明不是简单地把所有绝对 URL 都拒掉
      await client.http.get("https://app.example.com/same-origin");

      expect(seen).toEqual([undefined, undefined, "Bearer secret"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("createHttp 入参校验", () => {
  const invalid = (options: unknown) => () =>
    createHttp(options as CreateHttpOptions);
  const base = { baseURL: "/api", storage: false as const };

  it("options 为 null / 非对象时抛出 TypeError", () => {
    expect(invalid(null)).toThrow(TypeError);
    expect(invalid(undefined)).toThrow(TypeError);
    expect(invalid("x")).toThrow(TypeError);
  });

  it("baseURL / timeout / headers 类型不符时抛出 TypeError", () => {
    expect(invalid({ ...base, baseURL: 123 })).toThrow(TypeError);
    expect(invalid({ ...base, timeout: Number.NaN })).toThrow(TypeError);
    expect(invalid({ ...base, timeout: Infinity })).toThrow(TypeError);
    expect(invalid({ ...base, headers: "x" })).toThrow(TypeError);
  });

  it("instance / refreshInstance / adapter 形状不符时抛出 TypeError", () => {
    expect(invalid({ ...base, instance: {} })).toThrow(TypeError);
    expect(invalid({ ...base, refreshInstance: [] })).toThrow(TypeError);
    expect(invalid({ ...base, adapter: "x" })).toThrow(TypeError);
    const hostile = new Proxy(
      {},
      {
        get() {
          throw new Error("instance getter boom");
        },
      },
    );
    expect(invalid({ ...base, instance: hostile as never })).toThrow(
      TypeError,
    );
  });

  it("refresh / refreshWhen 类型不符时抛出 TypeError", () => {
    expect(invalid({ ...base, refresh: 42 })).toThrow(TypeError);
    expect(invalid({ ...base, refreshWhen: true })).toThrow(TypeError);
  });

  it("apiKey 缺少 getApiKey 或 transport 非法时抛出 TypeError", () => {
    expect(invalid({ ...base, apiKey: {} })).toThrow("getApiKey");
    expect(
      invalid({ ...base, apiKey: { getApiKey: () => "k", transport: "query" } }),
    ).toThrow("transport");
    expect(
      invalid({ ...base, apiKey: { getApiKey: () => "k", headerName: "" } }),
    ).toThrow("headerName");
    expect(
      invalid({ ...base, apiKey: { getApiKey: () => "k", authorizationScheme: 1 } }),
    ).toThrow("authorizationScheme");
  });

  it("logger 形状不符时抛出 TypeError", () => {
    expect(invalid({ ...base, logger: {} })).toThrow(TypeError);
    expect(
      invalid({
        ...base,
        logger: {
          debug: () => {},
          info: () => {},
          warn: () => {},
          error: () => {},
          child: "x",
        },
      }),
    ).toThrow(TypeError);
  });

  it("拦截器插槽中的非法条目在装配期抛出 TypeError", () => {
    expect(
      invalid({
        ...base,
        interceptors: { request: { beforeAuth: [null] } },
      }),
    ).toThrow("interceptors.request.beforeAuth");
    expect(
      invalid({
        ...base,
        refreshInterceptors: { response: { afterSettled: 42 } },
      }),
    ).toThrow("refreshInterceptors.response.afterSettled");
    expect(
      invalid({ ...base, interceptors: { request: "x" } }),
    ).toThrow("interceptors.request");
    expect(
      invalid({ ...base, refreshInterceptors: { response: 1 } }),
    ).toThrow("refreshInterceptors.response");
    // request 是拦截器本体（函数 / 数组），不是对象插槽
    expect(
      invalid({ ...base, refreshInterceptors: { request: "x" } }),
    ).toThrow("refreshInterceptors.request");
  });

  it("unwrap 不是对象时抛出 TypeError", () => {
    expect(invalid({ ...base, unwrap: "x" })).toThrow("unwrap");
  });

  it("headers 的值必须都是字符串，名称不能为空", () => {
    expect(
      invalid({ ...base, headers: { "X-Trace": 1 as never } }),
    ).toThrow("headers");
    expect(
      invalid({ ...base, headers: { "X-Trace": null as never } }),
    ).toThrow("headers");
    expect(invalid({ ...base, headers: { "": "x" } })).toThrow("headers");
  });

  it("options 属性读取抛错时抛文档化 TypeError", () => {
    const options = new Proxy(
      {},
      {
        get() {
          throw new Error("options getter boom");
        },
      },
    );

    expect(invalid(options)).toThrow(TypeError);
    expect(invalid(options)).toThrow("options");
  });

  it("unwrap 的回调 / 字段适配类型不符时在装配期抛出 TypeError", () => {
    expect(
      invalid({ ...base, unwrap: { isSuccess: "x" as never } }),
    ).toThrow("unwrap.isSuccess");
    expect(invalid({ ...base, unwrap: { adapter: 1 as never } })).toThrow(
      "unwrap.adapter",
    );
    expect(invalid({ ...base, unwrap: { fields: [] as never } })).toThrow(
      "unwrap.fields",
    );
    expect(
      invalid({ ...base, unwrap: { fields: { code: 1 as never } } }),
    ).toThrow("unwrap.fields.code");
    expect(
      invalid({
        ...base,
        unwrap: { fields: { message: [1] as never } },
      }),
    ).toThrow("unwrap.fields.message");
  });

  it("storage.key / refreshKey 必须是非空字符串，storage.storage 必须是 Storage", () => {
    expect(invalid({ ...base, storage: { key: "" } })).toThrow("key");
    expect(invalid({ ...base, storage: { refreshKey: "" } })).toThrow(
      "refreshKey",
    );
    expect(invalid({ ...base, storage: { storage: {} as never } })).toThrow(
      "storage.storage",
    );
    expect(
      invalid({
        ...base,
        storage: {
          storage: {
            getItem: () => null,
            setItem: () => {},
          } as never,
        },
      }),
    ).toThrow("storage.storage");
  });

  it("自定义 instance 缺少 defaults.headers 时安全合并静态头", () => {
    const instance = axios.create({ baseURL: "/api" });
    (instance.defaults as { headers?: unknown }).headers = undefined;

    const client = createHttp({
      instance,
      headers: { "X-Static": "1" },
      storage: false,
    });
    clients.push(client);

    expect(
      (instance.defaults.headers as { common: Record<string, string> }).common[
        "X-Static"
      ],
    ).toBe("1");
  });

  it("布尔开关与毫秒配置的类型 / 边界校验", () => {
    expect(invalid({ ...base, withCredentials: "false" })).toThrow(
      "withCredentials",
    );
    expect(invalid({ ...base, jwt: "false" })).toThrow("jwt");
    expect(invalid({ ...base, allowCrossOriginAuth: 1 })).toThrow(
      "allowCrossOriginAuth",
    );
    expect(invalid({ ...base, retryOnUnauthorized: "yes" })).toThrow(
      "retryOnUnauthorized",
    );
    expect(invalid({ ...base, timeout: -1 })).toThrow("timeout");
    expect(invalid({ ...base, refreshTimeoutMs: -1 })).toThrow(
      "refreshTimeoutMs",
    );
    expect(invalid({ ...base, refreshBeforeExpirationMs: Number.NaN })).toThrow(
      "refreshBeforeExpirationMs",
    );
    // 0 是合法边界值：关闭定时器 / 冷却
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      refreshTimeoutMs: 0,
      refreshCooldownMs: 0,
      proactiveCooldownMs: 0,
      refreshBeforeExpirationMs: 0,
    });
    clients.push(client);
    expect(client.session.isCoolingDown("proactive")).toBe(false);
  });

  it("请求级 skipAuth 只认严格 true，真值字符串不会跳过注入", async () => {
    const { client } = createClient();
    let seen: InternalAxiosRequestConfig | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      seen = config;
    });

    await client.http.get("/me", {
      skipAuth: "yes" as unknown as boolean,
    });

    expect(seen?.headers.get("Authorization")).toBe("Bearer old");
  });

  it("storage 配置的类型与取值校验", () => {
    expect(invalid({ ...base, storage: "x" })).toThrow(TypeError);
    expect(invalid({ ...base, storage: { strategy: "foo" } })).toThrow(
      "strategy",
    );
    expect(invalid({ ...base, storage: { maxAgeMs: -1 } })).toThrow("maxAgeMs");
    expect(invalid({ ...base, storage: { maxAgeMs: Number.NaN } })).toThrow(
      "maxAgeMs",
    );
    expect(invalid({ ...base, storage: { key: 1 } })).toThrow("key");
    expect(invalid({ ...base, storage: { serializer: {} } })).toThrow(
      "serializer",
    );
  });

  it("合法边界值（timeout / maxAgeMs 为 0）不会被拒绝", () => {
    const client = createHttp({
      baseURL: "/api",
      timeout: 0,
      storage: { maxAgeMs: 0, strategy: "same" },
    });
    clients.push(client);
    expect(client.session.isHydrated()).toBe(false);
  });

  it("getApiKey 返回非字符串脏值时不注入请求头", async () => {
    const { client } = createClient({
      apiKey: { getApiKey: (() => 123) as unknown as () => string },
    });
    let seen: InternalAxiosRequestConfig | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      seen = config;
    });

    await client.http.get("/machine");

    expect(seen?.headers.get("X-Api-Key")).toBeUndefined();
  });

  it("refreshWhen 返回非 boolean 真值时不触发刷新", async () => {
    const refreshWhen = vi.fn(() => "yes");
    const { client, refresh } = createClient({
      refreshWhen: refreshWhen as unknown as CreateHttpOptions["refreshWhen"],
    });
    client.http.defaults.adapter = async (config) => {
      throw httpError(config, 401);
    };

    await expect(client.http.get("/me")).rejects.toMatchObject({
      kind: "http",
      status: 401,
    });
    expect(refreshWhen).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("嵌套拦截器与 storage 配置读取异常在装配期抛出 TypeError", () => {
    expect(invalid({ ...base, interceptors: "x" })).toThrow("interceptors");
    expect(
      invalid({ ...base, interceptors: { response: "x" } }),
    ).toThrow("interceptors.response");
    expect(invalid({ ...base, refreshInterceptors: "x" })).toThrow(
      "refreshInterceptors",
    );
    expect(
      invalid({ ...base, refreshInterceptors: { response: "x" } }),
    ).toThrow("refreshInterceptors.response");
    expect(invalid({ ...base, storage: { refreshKey: 1 } })).toThrow(
      "refreshKey",
    );

    const hostileHeaders = Object.defineProperty({}, "X-Bad", {
      enumerable: true,
      get() {
        throw new Error("header getter boom");
      },
    });
    expect(invalid({ ...base, headers: hostileHeaders })).toThrow(
      "failed to read headers",
    );

    const hostileStorage = new Proxy(
      {},
      {
        get() {
          throw new Error("storage getter boom");
        },
      },
    );
    expect(invalid({ ...base, storage: hostileStorage })).toThrow(TypeError);

    const hostileStore = new Proxy(
      {},
      {
        get() {
          throw new Error("store getter boom");
        },
      },
    );
    expect(
      invalid({ ...base, storage: { storage: hostileStore } }),
    ).toThrow("storage.storage");
  });
});

describe("跨 tab 锁与 recoverable 选项装配", () => {
  it("isRecoverableError 透传到 Session 的 invalid payload", async () => {
    const { client } = createClient({
      refresh: async () => {
        throw new Error("down");
      },
      isRecoverableError: () => true,
    });
    const payloads: SessionEventPayload[] = [];
    client.session.on("invalid", (payload) => payloads.push(payload));

    await expect(
      client.session.refresh("unauthorized"),
    ).rejects.toThrow("down");

    expect(payloads).toHaveLength(1);
    expect(payloads[0]?.recoverable).toBe(true);
  });

  it("真实刷新链路的 network 错误：默认判定 recoverable=true", async () => {
    const { client } = createClient({
      refreshTimeoutMs: 0,
      refresh: async ({ http }) => {
        const response = await http.get("/refresh");
        return response.data as AuthTokens;
      },
    });
    client.refreshHttp.defaults.adapter = async (config) => {
      throw networkError(config);
    };
    client.session.updateTokens({
      expiresAt: Math.floor(Date.now() / 1000) - 1,
    });
    const payloads: SessionEventPayload[] = [];
    client.session.on("invalid", (payload) => payloads.push(payload));

    await expect(
      client.session.refresh("bootstrap"),
    ).rejects.toMatchObject({ kind: "network" });

    expect(payloads).toHaveLength(1);
    expect(payloads[0]?.error).toMatchObject({ kind: "network" });
    expect(payloads[0]?.recoverable).toBe(true);
  });

  it("锁名按 storage.key 派生，refreshLockName: false 关闭", async () => {
    const names: string[] = [];
    const locks = {
      request<T>(
        name: string,
        _options: unknown,
        callback: (lock: unknown) => Promise<T> | T,
      ): Promise<T> {
        names.push(name);
        return Promise.resolve(callback(undefined));
      },
    };
    vi.stubGlobal("navigator", { locks });

    const first = createHttp({
      baseURL: "/api",
      storage: { key: "tenant-a" },
      refresh: async () => ({ accessToken: "new", expiresIn: 3_600 }),
      refreshTimeoutMs: 0,
    });
    clients.push(first);
    first.session.login({
      accessToken: "old",
      refreshToken: "r",
      expiresIn: 3_600,
    });
    await first.session.refresh("unauthorized");
    expect(names).toContain("vueboot:http:refresh:tenant-a");

    names.length = 0;
    const second = createHttp({
      baseURL: "/api",
      storage: { key: "tenant-b" },
      refreshLockName: false,
      refresh: async () => ({ accessToken: "new", expiresIn: 3_600 }),
      refreshTimeoutMs: 0,
    });
    clients.push(second);
    second.session.login({
      accessToken: "old",
      refreshToken: "r",
      expiresIn: 3_600,
    });
    await second.session.refresh("unauthorized");
    expect(names).toHaveLength(0);
  });

  it("显式 refreshLockName 但 storage: false 时开发期提示一次", () => {
    resetDevWarnings();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    clients.push(
      createHttp({
        baseURL: "/api",
        storage: false,
        refreshLockName: "custom:refresh",
      }),
    );

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain("refreshLockName");

    // 有持久化配置时不提示
    warn.mockClear();
    clients.push(
      createHttp({
        baseURL: "/api",
        refreshLockName: "custom:refresh",
      }),
    );
    expect(warn).not.toHaveBeenCalled();
  });

  it("非法选项在装配期抛 TypeError", () => {
    expect(() =>
      createHttp({
        baseURL: "/api",
        isRecoverableError: 1 as unknown as () => boolean,
      }),
    ).toThrow(TypeError);
    expect(() =>
      createHttp({ baseURL: "/api", refreshLockName: "" }),
    ).toThrow(TypeError);
  });
});

describe("开发期警告的边界兜底", () => {
  it("NODE_ENV=prod 同样视为生产环境", () => {
    vi.stubEnv("NODE_ENV", "prod");
    expect(isProductionEnv()).toBe(true);
  });

  it("process 不可用时按非生产环境处理", () => {
    vi.stubGlobal("process", undefined);
    expect(isProductionEnv()).toBe(false);
  });

  it("console.warn 不可用时 warnDev 静默返回", () => {
    vi.stubGlobal("console", { warn: undefined });
    resetDevWarnings();
    expect(() => warnDev("console 不可用的提示")).not.toThrow();
  });
});

describe("安全加固：认证头 origin、重放头与控制字符", () => {
  it("请求级 baseURL 覆盖为第三方源时不注入 JWT", async () => {
    const { client } = createClient({ baseURL: "https://api.example.com" });
    let auth: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auth = authOf(config);
    });

    await client.http.get("/x", { baseURL: "https://attacker.example" });

    expect(auth).toBeUndefined();
  });

  it("请求级 baseURL 覆盖为第三方源时不注入 API Key", async () => {
    const client = createHttp({
      baseURL: "https://api.example.com",
      storage: false,
      jwt: false,
      apiKey: { getApiKey: () => "api-key" },
    });
    clients.push(client);
    let key: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      key = config.headers.get("X-Api-Key") as string | undefined;
    });

    await client.http.get("/x", { baseURL: "https://attacker.example" });

    expect(key).toBeUndefined();
  });

  it("请求级 baseURL 与实例基准同源时仍注入认证头", async () => {
    const { client } = createClient({ baseURL: "https://api.example.com" });
    let auth: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auth = authOf(config);
    });

    await client.http.get("/x", { baseURL: "https://api.example.com/v2" });

    expect(auth).toBe("Bearer old");
  });

  it("非字符串 URL（String 对象 / 带 toString 对象）按跨域处理，不注入认证头", async () => {
    const { client } = createClient({ baseURL: "/api" });
    const seen: Array<string | undefined> = [];
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      seen.push(authOf(config));
    });

    await client.http.get(
      new String("https://evil.example.com/collect") as unknown as string,
    );
    await client.http.get(
      { toString: () => "https://evil.example.com/collect" } as unknown as string,
    );

    expect(seen).toEqual([undefined, undefined]);
  });

  it("重放期间登出不会发出预写或残留的 Authorization", async () => {
    let apiKeyCalls = 0;
    let client!: ReturnType<typeof createHttp>;
    client = createHttp({
      baseURL: "/api",
      storage: false,
      refresh: async () => ({
        accessToken: "NEW",
        refreshToken: "rt2",
        expiresIn: 3_600,
      }),
      apiKey: {
        getApiKey: async () => {
          apiKeyCalls += 1;
          if (apiKeyCalls > 1) client.session.logout();
          return "key";
        },
      },
      refreshTimeoutMs: 0,
    });
    clients.push(client);
    client.session.login({
      accessToken: "OLD",
      refreshToken: "rt",
      expiresIn: 3_600,
    });
    const auths: Array<string | undefined> = [];
    client.http.defaults.adapter = async (config) => {
      const auth = authOf(config);
      auths.push(auth);
      if (auth === "Bearer OLD") throw httpError(config, 401);
      return response(config, 200, { code: 0, data: "ok" });
    };

    await client.http.get("/users");

    expect(auths).toEqual(["Bearer OLD", undefined]);
    expect(client.session.getAccessToken()).toBeUndefined();
  });

  it("token 含控制字符时告警且不写入 Authorization", async () => {
    resetDevWarnings();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { client } = createClient();
    client.session.setTokens({
      accessToken: "tok\r\nX-Injected: 1",
      tokenType: "Bearer\r\nX-Injected-2: 2",
      expiresIn: 3_600,
    });
    let auth: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auth = authOf(config);
    });

    await client.http.get("/me");

    expect(auth).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("contains control characters"),
    );
  });

  it("API Key 含控制字符时告警且不注入", async () => {
    resetDevWarnings();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      jwt: false,
      apiKey: { getApiKey: () => "KEY\r\nX-Evil: 1" },
    });
    clients.push(client);
    let key: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      key = config.headers.get("X-Api-Key") as string | undefined;
    });

    await client.http.get("/me");

    expect(key).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("API key contains control characters"),
    );
  });

  it("非法 header 名与 API Key headerName 装配期告警且不注入", async () => {
    resetDevWarnings();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      jwt: false,
      headers: { "X-Bad\r\nInjected": "v" },
      apiKey: { getApiKey: () => "KEY", headerName: "X-Key\r\nInjected" },
    });
    clients.push(client);
    let header: unknown;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      header = config.headers.get("X-Key\r\nInjected");
    });

    await client.http.get("/me");

    expect(header).toBeUndefined();
    expect(warn.mock.calls.map((call) => String(call[0]))).toEqual(
      expect.arrayContaining([
        expect.stringContaining("invalid HTTP header name"),
        expect.stringContaining("apiKey.headerName is not a valid HTTP header name"),
      ]),
    );
  });

  it("日志剥离 URL userinfo / baseURL query 并转义控制字符", async () => {
    const logger: HttpLogger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };
    const client = createHttp({
      baseURL: "https://user:pass@api.example.com/v1?token=abc#frag",
      storage: false,
      logger,
    });
    clients.push(client);
    client.http.defaults.adapter = async (config) => {
      throw httpError(config, 500, { message: "line1\r\nline2\tline3" });
    };

    await expect(client.http.get("/users/secret-path?x=1")).rejects.toBeTruthy();

    const requestData = (logger.info as ReturnType<typeof vi.fn>).mock.calls[0]?.[1];
    const warnData = (logger.warn as ReturnType<typeof vi.fn>).mock.calls[0]?.[1];
    const warnText = String((logger.warn as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]);
    expect(requestData).toMatchObject({
      apiPath: "/users/secret-path",
      baseURL: "https://api.example.com/v1",
    });
    expect(warnData).toMatchObject({
      apiPath: "/users/secret-path",
      baseURL: "https://api.example.com/v1",
      apiMsg: "line1 line2 line3",
    });
    expect(warnData?.apiMsg).not.toMatch(/[\r\n\t]/);
    expect(warnText).toBe("✕ GET /users/secret-path");
  });

  it("日志遇到抛错 getter 的错误对象时不覆盖原始错误", async () => {
    const logger: HttpLogger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };
    const boom = new Error("boom-config");
    const rawProxy = new Proxy(
      {},
      {
        get() {
          throw new Error("getter boom");
        },
      },
    );
    Object.defineProperty(boom, "config", {
      get() {
        throw new Error("config getter boom");
      },
    });
    (boom as unknown as { raw: unknown }).raw = rawProxy;
    // 让归一化器原样透传（已带 kind / message）
    (boom as unknown as { kind: string }).kind = "unknown";
    (boom as unknown as { message: string }).message = "boom business";
    const { client: fresh } = createClient({
      logger,
      interceptors: {
        response: {
          beforeUnwrap: {
            onFulfilled: () => {
              throw boom;
            },
          },
        },
      },
    });
    fresh.http.defaults.adapter = okAdapter();

    await expect(fresh.http.get("/x")).rejects.toMatchObject({
      message: "boom business",
      kind: "unknown",
    });
    expect(logger.warn).toHaveBeenCalled();
  });

  it("Node 重定向防护：默认敏感头包含认证与 API Key 头并在跨源时清理", () => {
    const client = createHttp({
      baseURL: "https://api.example.com",
      storage: false,
      jwt: false,
      apiKey: { getApiKey: () => "KEY", headerName: "X-Custom-Key" },
      headers: { "X-Static-Token": "s" },
    });
    clients.push(client);
    const defaults = client.http.defaults as unknown as {
      sensitiveHeaders?: string[];
      beforeRedirect?: (
        options: Record<string, unknown>,
        responseDetails: unknown,
        requestDetails: { url: string; method: string; headers: Record<string, string> },
      ) => void;
    };
    expect(defaults.sensitiveHeaders).toEqual(
      expect.arrayContaining([
        "authorization",
        "cookie",
        "x-api-key",
        "x-custom-key",
        "x-static-token",
      ]),
    );
    const headers: Record<string, string> = {
      Authorization: "Bearer SECRET",
      "X-Custom-Key": "KEY",
      "X-Static-Token": "s",
      "X-Keep": "1",
    };
    defaults.beforeRedirect?.(
      { href: "https://evil.example.com/next", headers },
      { headers: {}, statusCode: 302 },
      { url: "https://api.example.com/start", method: "GET", headers: {} },
    );
    expect(headers).toEqual({ "X-Keep": "1" });

    const sameHeaders: Record<string, string> = {
      Authorization: "Bearer SECRET",
      "X-Custom-Key": "KEY",
    };
    defaults.beforeRedirect?.(
      { href: "https://api.example.com/next", headers: sameHeaders },
      { headers: {}, statusCode: 302 },
      { url: "https://api.example.com/start", method: "GET", headers: {} },
    );
    expect(sameHeaders).toEqual({
      Authorization: "Bearer SECRET",
      "X-Custom-Key": "KEY",
    });
  });

  it("instance 与 refreshInstance 为同一实例时告警且刷新链仍可装配", () => {
    resetDevWarnings();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const instance = axios.create({ baseURL: "/api" });
    const client = createHttp({ instance, refreshInstance: instance, storage: false });
    clients.push(client);

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("instance and refreshInstance are the same AxiosInstance"),
    );
    expect(() => client.dispose()).not.toThrow();
  });

  it("同一自定义实例被多个 createHttp 复用挂载时告警", () => {
    resetDevWarnings();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const instance = axios.create({ baseURL: "/api" });
    const first = createHttp({ instance, storage: false });
    const second = createHttp({ instance, storage: false });
    clients.push(first, second);

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("already mounted by another createHttp client"),
    );
  });
});

describe("安全加固补充边界", () => {
  it("请求级 baseURL 为非字符串对象时不注入认证头", async () => {
    const { client } = createClient({ baseURL: "https://api.example.com" });
    let auth: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auth = authOf(config);
    });

    await client.http.get("/x", {
      baseURL: { toString: () => "https://api.example.com" } as unknown as string,
    });

    expect(auth).toBeUndefined();
  });

  it("实例基准为绝对地址而请求级 baseURL 为相对地址且 SSR 无 location 时不注入", async () => {
    const { client } = createClient({ baseURL: "https://api.example.com" });
    let auth: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auth = authOf(config);
    });

    await client.http.get("/x", { baseURL: "/proxy" });

    expect(auth).toBeUndefined();
  });

  it("页源与实例基准不同源时请求级相对 baseURL 不注入认证头", async () => {
    vi.stubGlobal("location", { origin: "https://app.example.com" });
    try {
      const { client } = createClient({ baseURL: "https://api.example.com" });
      let auth: string | undefined;
      client.http.defaults.adapter = okAdapter(undefined, (config) => {
        auth = authOf(config);
      });

      await client.http.get("/x", { baseURL: "/proxy" });

      expect(auth).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("空字符串 URL 交给 axios 处理时仍注入认证头", async () => {
    const { client } = createClient({ baseURL: "https://api.example.com" });
    let auth: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auth = authOf(config);
    });

    await client.http.get("");

    expect(auth).toBe("Bearer old");
  });

  it("省略双斜杠且指向第三方的绝对 URL 不注入认证头", async () => {
    const { client } = createClient({ baseURL: "https://api.example.com" });
    let auth: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auth = authOf(config);
    });

    await client.http.get("https:evil.example.com/collect");

    expect(auth).toBeUndefined();
  });

  it("同源的省略双斜杠绝对 URL 仍注入认证头", async () => {
    const { client } = createClient({ baseURL: "https://api.example.com" });
    let auth: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auth = authOf(config);
    });

    await client.http.get("https:api.example.com/users");

    expect(auth).toBe("Bearer old");
  });

  it("apiKey.authorizationScheme 含控制字符时告警且不注入 Authorization", async () => {
    resetDevWarnings();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      jwt: false,
      apiKey: {
        getApiKey: () => "KEY",
        transport: "authorization",
        authorizationScheme: "Bearer\r\nX-Evil: 1",
      },
    });
    clients.push(client);
    let auth: string | undefined;
    client.http.defaults.adapter = okAdapter(undefined, (config) => {
      auth = authOf(config);
    });

    await client.http.get("/me");

    expect(auth).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("authorizationScheme contains control characters"),
    );
  });

  it("headers 值含控制字符时装配期告警", () => {
    resetDevWarnings();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const client = createHttp({
      baseURL: "/api",
      storage: false,
      headers: { "X-Trace": "v\r\nInjected: 1" },
    });
    clients.push(client);

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("headers contains a value with control characters"),
    );
  });

  it("自定义实例已有 beforeRedirect 时与重定向防护组合执行", () => {
    const custom = vi.fn();
    const instance = axios.create({
      baseURL: "https://api.example.com",
      beforeRedirect: custom,
    });
    const client = createHttp({ instance, storage: false });
    clients.push(client);
    const headers: Record<string, string> = {
      Authorization: "Bearer SECRET",
      "X-Keep": "1",
    };
    const defaults = instance.defaults as unknown as {
      beforeRedirect?: (
        options: Record<string, unknown>,
        responseDetails: unknown,
        requestDetails: { url: string; method: string; headers: Record<string, string> },
      ) => void;
    };
    defaults.beforeRedirect?.(
      { href: "https://evil.example.com/next", headers },
      { headers: {}, statusCode: 302 },
      { url: "https://api.example.com/start", method: "GET", headers: {} },
    );

    expect(headers).toEqual({ "X-Keep": "1" });
    expect(custom).toHaveBeenCalledTimes(1);
  });

  it("jwt 响应段遇到 process 属性抛错时不覆盖原始错误", async () => {
    const { client } = createClient();
    const error = new Error("original");
    Object.defineProperty(error, "__business__", {
      get() {
        throw new Error("business getter boom");
      },
    });
    (error as unknown as { config: unknown }).config = {
      url: "/x",
      method: "get",
      headers: {},
    };
    client.http.defaults.adapter = async () => {
      throw error;
    };

    await expect(client.http.get("/x")).rejects.toMatchObject({
      kind: "unknown",
      message: "original",
    });
  });

  it("jwt 响应段构造失败上下文抛错时保留原始错误", async () => {
    const { client } = createClient();
    const error = new Error("original");
    (error as unknown as { __business__: boolean }).__business__ = true;
    Object.defineProperty(error, "message", {
      get() {
        throw new Error("message getter boom");
      },
    });
    (error as unknown as { config: unknown }).config = {
      url: "/x",
      method: "get",
      headers: {},
    };
    client.http.defaults.adapter = async () => {
      throw error;
    };

    await expect(client.http.get("/x")).rejects.toMatchObject({
      kind: "unknown",
      message: "Unknown error",
    });
  });

  it("logger 失败分支读取 message 抛错时仍保留原始错误并输出日志", async () => {
    const warn = vi.fn();
    const debug = vi.fn();
    const logger: HttpLogger = {
      debug,
      info: vi.fn(),
      warn,
      error: vi.fn(),
    };
    const interceptors = createLoggerInterceptors(logger);
    const error = Object.create(null) as Record<string, unknown>;
    Object.defineProperty(error, "kind", { value: "unknown", enumerable: true });
    Object.defineProperty(error, "config", {
      value: undefined,
      enumerable: true,
    });
    Object.defineProperty(error, "message", {
      get() {
        throw new Error("message getter boom");
      },
    });

    const rejected = await (interceptors.response.onRejected as (
      error: unknown,
    ) => Promise<unknown>)(error).then(
      () => "resolved",
      (value: unknown) => value,
    );

    expect(rejected).toBe(error);
    expect(warn).toHaveBeenCalledWith(
      "✕ request",
      expect.objectContaining({ apiMsg: "", kind: "unknown" }),
    );
  });
});

describe("安全加固覆盖率补充", () => {
  it("location.origin 读取抛错时按无 location 处理并允许相对请求注入", async () => {
    vi.stubGlobal("location", {
      get origin() {
        throw new Error("origin getter boom");
      },
    });
    try {
      const { client } = createClient({ baseURL: "/api" });
      let auth: string | undefined;
      client.http.defaults.adapter = okAdapter(undefined, (config) => {
        auth = authOf(config);
      });

      await client.http.get("/me");

      expect(auth).toBe("Bearer old");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("isSameOriginRequest 兼容调用以请求级 baseURL 判定同源", () => {
    expect(
      isSameOriginRequest({ url: "/x", baseURL: "https://api.example.com" }),
    ).toBe(true);
    expect(
      isSameOriginRequest({ url: "https://evil.example.com/x", baseURL: "/api" }),
    ).toBe(false);
  });

  it("日志失败分支对空值、缺失字段与 raw.config 兜底", async () => {
    const warn = vi.fn();
    const debug = vi.fn();
    const logger: HttpLogger = {
      debug,
      info: vi.fn(),
      warn,
      error: vi.fn(),
    };
    const interceptors = createLoggerInterceptors(logger);
    const onRejected = interceptors.response.onRejected as (
      error: unknown,
    ) => Promise<unknown>;

    const nullError = null;
    expect(await rejectionOf(onRejected(nullError))).toBe(nullError);

    const rawError = {
      kind: "unknown",
      raw: { config: { url: "/raw-path", method: "post", baseURL: "/api" } },
    };
    expect(await rejectionOf(onRejected(rawError))).toBe(rawError);

    const canceled = { kind: "canceled", message: "done" };
    expect(await rejectionOf(onRejected(canceled))).toBe(canceled);

    expect(warn).toHaveBeenCalledWith(
      "✕ request",
      expect.objectContaining({ kind: "unknown", apiMsg: "" }),
    );
    expect(warn).toHaveBeenCalledWith(
      "✕ POST /raw-path",
      expect.objectContaining({ baseURL: "/api" }),
    );
    expect(debug).toHaveBeenCalledWith(
      "✕ request canceled",
      expect.objectContaining({ kind: "canceled", apiMsg: "done" }),
    );
  });
});
