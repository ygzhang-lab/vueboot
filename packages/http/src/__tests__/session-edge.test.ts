import { afterEach, describe, expect, it, vi } from "vitest";
import { AxiosError } from "axios";
import type { InternalAxiosRequestConfig } from "axios";
import {
  Session,
  type SessionEventPayload,
  type SessionOptions,
  type SessionRefresh,
  type SessionView,
} from "../session";
import type { SessionStorage, TokenSnapshot } from "../types";
import { resetDevWarnings } from "../dev-warning";
import {
  createFakeLockManager,
  createFakeStorage,
  createSharedSessionStorage,
} from "./helpers";
import { createSessionStorage } from "../storage";

const sessions: Session[] = [];

function track(session: Session): Session {
  sessions.push(session);
  return session;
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

const nowSec = () => Math.floor(Date.now() / 1000);

function snapshot(overrides: Partial<TokenSnapshot> = {}): TokenSnapshot {
  return {
    accessToken: "access",
    tokenType: "Bearer",
    expiresAt: nowSec() + 3_600,
    version: Date.now(),
    ...overrides,
  };
}

/** 可控存储：read 固定返回，subscribe 暴露手动触发入口 */
function controllableStorage(initial: TokenSnapshot | null = null) {
  let listener: ((value: TokenSnapshot | null) => void) | null = null;
  const unsubscribe = vi.fn();
  const storage: SessionStorage = {
    read: () => initial,
    write: vi.fn(),
    subscribe: (fn) => {
      listener = fn;
      return unsubscribe;
    },
  };
  return {
    storage,
    unsubscribe,
    emit: (value: TokenSnapshot | null) => listener?.(value),
  };
}

afterEach(() => {
  for (const session of sessions.splice(0)) session.dispose();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("水合竞态与恢复", () => {
  it("慢存储返回旧快照时不覆盖期间完成的新登录", async () => {
    const reading = deferred<TokenSnapshot | null>();
    const storage: SessionStorage = {
      read: () => reading.promise,
      write: vi.fn(),
    };
    const session = track(new Session({ storage, refreshTimeoutMs: 0 }));
    const hydrated = vi.fn();
    session.on("hydrate", hydrated);

    const restoring = session.restore();
    session.login({ accessToken: "fresh", expiresIn: 3_600 });
    reading.resolve(snapshot({ accessToken: "stale", version: 1 }));

    const result = await restoring;

    expect(result.status).toBe("authenticated");
    expect(session.getAccessToken()).toBe("fresh");
    expect(hydrated).not.toHaveBeenCalled();
  });

  it("慢存储读取期间登出时旧快照不覆盖登出", async () => {
    const reading = deferred<TokenSnapshot | null>();
    const storage: SessionStorage = {
      read: () => reading.promise,
      write: vi.fn(),
    };
    const session = track(new Session({ storage, refreshTimeoutMs: 0 }));

    const restoring = session.restore();
    session.login({ accessToken: "fresh", expiresIn: 3_600 });
    session.logout();
    reading.resolve(snapshot({ version: 1 }));

    const result = await restoring;
    expect(session.getAccessToken()).toBeUndefined();
    expect(result).toMatchObject({
      status: "anonymous",
      tokenStatus: "anonymous",
      refresh: "not-needed",
      authenticated: false,
    });
  });

  it("并发 restore 只读取一次存储", async () => {
    const reading = deferred<TokenSnapshot | null>();
    let reads = 0;
    const storage: SessionStorage = {
      read: () => {
        reads += 1;
        return reading.promise;
      },
      write: vi.fn(),
    };
    const session = track(new Session({ storage, refreshTimeoutMs: 0 }));

    const first = session.restore();
    const second = session.restore();
    expect(reads).toBe(1);

    reading.resolve(snapshot());
    const [a, b] = await Promise.all([first, second]);

    expect(reads).toBe(1);
    expect(a).toEqual({
      status: "authenticated",
      tokenStatus: "valid",
      refresh: "not-needed",
      authenticated: true,
    });
    expect(b.status).toBe("authenticated");
  });

  it("并发 restore（expiring）只触发一次 bootstrap 刷新，结果对象独立但值一致", async () => {
    const pending = deferred<{ accessToken: string; expiresIn: number }>();
    const refresh = vi.fn<SessionRefresh>(() => pending.promise);
    const session = track(new Session({ refresh, refreshTimeoutMs: 0 }));
    session.login({ accessToken: "old", expiresIn: 10, refreshToken: "rt" });

    const first = session.restore();
    const second = session.restore();
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(refresh.mock.calls[0]?.[2]).toBe("bootstrap");

    pending.resolve({ accessToken: "new", expiresIn: 3_600 });
    const [a, b] = await Promise.all([first, second]);

    expect(a).not.toBe(b);
    expect(a).toEqual({
      status: "refreshed",
      tokenStatus: "valid",
      refresh: "succeeded",
      authenticated: true,
    });
    expect(b).toEqual(a);
  });

  it("并发 restore 刷新失败只调用一次刷新回调，结果结构一致", async () => {
    const pending = deferred<{ accessToken: string; expiresIn: number }>();
    const refresh = vi.fn<SessionRefresh>(() => pending.promise);
    const session = track(new Session({ refresh, refreshTimeoutMs: 0 }));
    session.login({ accessToken: "old", expiresIn: 10, refreshToken: "rt" });

    const first = session.restore();
    const second = session.restore();
    await Promise.resolve();
    await Promise.resolve();
    pending.reject(new Error("boom"));
    const [a, b] = await Promise.all([first, second]);

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(a).not.toBe(b);
    expect(a.status).toBe("authenticated");
    expect(a.refresh).toBe("failed");
    expect(b.status).toBe("authenticated");
    expect(b.refresh).toBe("failed");
  });

  it("cookieMode 匿名时 restore 先发起、probe 后到，两者共享一次 bootstrap 刷新并得到一致结果", async () => {
    const pending = deferred<{ accessToken: string; expiresIn: number }>();
    const refresh = vi.fn<SessionRefresh>(() => pending.promise);
    const session = track(
      new Session({ cookieMode: true, refresh, refreshTimeoutMs: 0 }),
    );

    const restorePromise = session.restore();
    const probePromise = session.probe();
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));

    pending.resolve({ accessToken: "cookie-access", expiresIn: 3_600 });
    const [restoreResult, probeResult] = await Promise.all([
      restorePromise,
      probePromise,
    ]);

    expect(restoreResult).not.toBe(probeResult);
    expect(restoreResult).toEqual({
      status: "refreshed",
      tokenStatus: "valid",
      refresh: "succeeded",
      authenticated: true,
    });
    expect(probeResult).toEqual(restoreResult);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(session.getStatus()).toBe("valid");
    expect(session.isAuthenticated()).toBe(true);
    restoreResult.authenticated = false;
    expect(probeResult.authenticated).toBe(true);
  });

  it("cookieMode 匿名时 probe 先发起、restore 后到，restore 加入探测事务并得到一致结果", async () => {
    const pending = deferred<{ accessToken: string; expiresIn: number }>();
    const refresh = vi.fn<SessionRefresh>(() => pending.promise);
    const session = track(
      new Session({ cookieMode: true, refresh, refreshTimeoutMs: 0 }),
    );

    const probePromise = session.probe();
    const restorePromise = session.restore();
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));

    pending.resolve({ accessToken: "cookie-access", expiresIn: 3_600 });
    const [probeResult, restoreResult] = await Promise.all([
      probePromise,
      restorePromise,
    ]);

    expect(probeResult).not.toBe(restoreResult);
    expect(probeResult.status).toBe("refreshed");
    expect(probeResult.refresh).toBe("succeeded");
    expect(restoreResult).toEqual(probeResult);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("cookieMode 匿名时 restore 已决策尚未结算，后到 probe 仍会发起探测刷新", async () => {
    const pending = deferred<{ accessToken: string; expiresIn: number }>();
    const refresh = vi.fn<SessionRefresh>(() => pending.promise);
    const session = track(
      new Session({ cookieMode: true, refresh, refreshTimeoutMs: 0 }),
    );
    // 先完成水合，确保 restore 的匿名决策在单个微任务内发生
    await session.restore();
    expect(refresh).not.toHaveBeenCalled();

    const restorePromise = session.restore();
    await Promise.resolve();
    const probePromise = session.probe();

    const restoreResult = await restorePromise;
    expect(restoreResult.status).toBe("anonymous");
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    pending.resolve({ accessToken: "cookie-access", expiresIn: 3_600 });

    const probeResult = await probePromise;
    expect(probeResult.status).toBe("refreshed");
    expect(probeResult.refresh).toBe("succeeded");
    expect(probeResult.authenticated).toBe(true);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("慢存储时并发 restore 与 probe 只读一次存储，两者共享刷新并得到一致结果", async () => {
    const reading = deferred<TokenSnapshot | null>();
    let reads = 0;
    const storage: SessionStorage = {
      read: () => {
        reads += 1;
        return reading.promise;
      },
      write: vi.fn(),
    };
    const refresh = vi.fn<SessionRefresh>(async () => ({
      accessToken: "cookie-access",
      expiresIn: 3_600,
    }));
    const session = track(
      new Session({
        storage,
        cookieMode: true,
        refresh,
        refreshTimeoutMs: 0,
      }),
    );

    const restorePromise = session.restore();
    const probePromise = session.probe();
    expect(reads).toBe(1);
    reading.resolve(null);

    const [restoreResult, probeResult] = await Promise.all([
      restorePromise,
      probePromise,
    ]);
    expect(reads).toBe(1);
    expect(restoreResult).not.toBe(probeResult);
    expect(restoreResult).toEqual({
      status: "refreshed",
      tokenStatus: "valid",
      refresh: "succeeded",
      authenticated: true,
    });
    expect(probeResult).toEqual(restoreResult);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("same 模式匿名时并发 restore 与 probe 两种顺序均返回匿名且不刷新", async () => {
    for (const probeFirst of [false, true]) {
      const refresh = vi.fn<SessionRefresh>(async () => ({
        accessToken: "unexpected",
        expiresIn: 3_600,
      }));
      const session = track(new Session({ refresh, refreshTimeoutMs: 0 }));

      const first = probeFirst ? session.probe() : session.restore();
      const second = probeFirst ? session.restore() : session.probe();
      const [a, b] = await Promise.all([first, second]);

      expect(refresh).not.toHaveBeenCalled();
      expect(a).not.toBe(b);
      expect(a).toEqual({
        status: "anonymous",
        tokenStatus: "anonymous",
        refresh: "not-needed",
        authenticated: false,
      });
      expect(b).toEqual(a);
      expect(session.getStatus()).toBe("anonymous");
      expect(session.isAuthenticated()).toBe(false);
    }
  });

  it("same 与 cookieMode 下 expiring 并发 restore 与 probe 均共享一次刷新且结果一致", async () => {
    for (const cookieMode of [false, true]) {
      const pending = deferred<{ accessToken: string; expiresIn: number }>();
      const refresh = vi.fn<SessionRefresh>(() => pending.promise);
      const session = track(
        new Session({ cookieMode, refresh, refreshTimeoutMs: 0 }),
      );
      session.login({ accessToken: "old", expiresIn: 10, refreshToken: "rt" });

      const restorePromise = cookieMode ? session.restore() : session.probe();
      const probePromise = cookieMode ? session.probe() : session.restore();
      await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));

      pending.resolve({ accessToken: "new", expiresIn: 3_600 });
      const [a, b] = await Promise.all([restorePromise, probePromise]);

      expect(refresh).toHaveBeenCalledTimes(1);
      expect(a).not.toBe(b);
      expect(a).toEqual({
        status: "refreshed",
        tokenStatus: "valid",
        refresh: "succeeded",
        authenticated: true,
      });
      expect(b).toEqual(a);
      expect(session.getStatus()).toBe("valid");
    }
  });

  it("cookieMode 匿名时并发 restore 与 probe 刷新失败只调用一次回调且结果一致", async () => {
    const pending = deferred<{ accessToken: string; expiresIn: number }>();
    const refresh = vi.fn<SessionRefresh>(() => pending.promise);
    const session = track(
      new Session({ cookieMode: true, refresh, refreshTimeoutMs: 0 }),
    );

    const restorePromise = session.restore();
    const probePromise = session.probe();
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    pending.reject(new Error("probe boom"));
    const [a, b] = await Promise.all([restorePromise, probePromise]);

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(a).not.toBe(b);
    expect(a).toMatchObject({
      status: "anonymous",
      tokenStatus: "anonymous",
      refresh: "failed",
      authenticated: false,
    });
    expect(b).toMatchObject(a);
    expect(session.getStatus()).toBe("anonymous");
  });

  it("慢存储期间登录时并发 restore 与 probe 均返回登录后的有效状态且不刷新", async () => {
    const reading = deferred<TokenSnapshot | null>();
    const storage: SessionStorage = {
      read: () => reading.promise,
      write: vi.fn(),
    };
    const refresh = vi.fn<SessionRefresh>(async () => ({
      accessToken: "unexpected",
      expiresIn: 3_600,
    }));
    const session = track(
      new Session({
        storage,
        cookieMode: true,
        refresh,
        refreshTimeoutMs: 0,
      }),
    );

    const restorePromise = session.restore();
    const probePromise = session.probe();
    session.login({ accessToken: "fresh", expiresIn: 3_600 });
    reading.resolve({
      accessToken: "stale",
      tokenType: "Bearer",
      expiresAt: nowSec() + 3_600,
      version: 1,
    });
    const [a, b] = await Promise.all([restorePromise, probePromise]);

    expect(refresh).not.toHaveBeenCalled();
    expect(a).not.toBe(b);
    expect(a).toEqual({
      status: "authenticated",
      tokenStatus: "valid",
      refresh: "not-needed",
      authenticated: true,
    });
    expect(b).toEqual(a);
    expect(session.getAccessToken()).toBe("fresh");
  });

  it("并发 restore 与 probe 刷新在途时 dispose，所有等待方一致结算", async () => {
    const pending = deferred<{ accessToken: string; expiresIn: number }>();
    const refresh = vi.fn<SessionRefresh>(() => pending.promise);
    const session = track(
      new Session({ cookieMode: true, refresh, refreshTimeoutMs: 0 }),
    );

    const restorePromise = session.restore();
    const probePromise = session.probe();
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    session.dispose();
    const [a, b] = await Promise.all([restorePromise, probePromise]);

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(a).not.toBe(b);
    expect(a).toMatchObject({
      status: "anonymous",
      tokenStatus: "anonymous",
      refresh: "failed",
      authenticated: false,
    });
    expect(b).toMatchObject(a);
  });

  it("dispose 后 restore 的身份状态由同一次状态采样派生", async () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    session.login({ accessToken: "a", expiresIn: 3_600 });
    session.dispose();
    const statusSpy = vi
      .spyOn(session, "getStatus")
      .mockReturnValueOnce("valid")
      .mockReturnValueOnce("anonymous");

    const result = await session.restore();

    expect(statusSpy).toHaveBeenCalledTimes(1);
    statusSpy.mockRestore();
    expect(result).toEqual({
      status: "authenticated",
      tokenStatus: "valid",
      refresh: "not-needed",
      authenticated: true,
    });
    expect(session.isAuthenticated()).toBe(true);
  });

  it("bootstrap 失败结束后下一次 restore 会再次尝试刷新", async () => {
    const refresh = vi
      .fn<SessionRefresh>()
      .mockRejectedValueOnce(new Error("first boom"))
      .mockResolvedValueOnce({ accessToken: "new", expiresIn: 3_600 });
    const session = track(new Session({ refresh, refreshTimeoutMs: 0 }));
    session.login({ accessToken: "old", expiresIn: 10, refreshToken: "rt" });

    const first = await session.restore();
    expect(first.refresh).toBe("failed");
    expect(refresh).toHaveBeenCalledTimes(1);

    const second = await session.restore();
    expect(second.refresh).toBe("succeeded");
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("慢存储期间登录时并发 restore 均返回登录后的状态", async () => {
    const reading = deferred<TokenSnapshot | null>();
    const storage: SessionStorage = {
      read: () => reading.promise,
      write: vi.fn(),
    };
    const session = track(new Session({ storage, refreshTimeoutMs: 0 }));

    const first = session.restore();
    const second = session.restore();
    session.login({ accessToken: "fresh", expiresIn: 3_600 });
    reading.resolve({
      accessToken: "stale",
      tokenType: "Bearer",
      expiresAt: nowSec() + 3_600,
      version: 1,
    });
    const [a, b] = await Promise.all([first, second]);

    expect(a).toEqual({
      status: "authenticated",
      tokenStatus: "valid",
      refresh: "not-needed",
      authenticated: true,
    });
    expect(b).toEqual(a);
    expect(session.getAccessToken()).toBe("fresh");
  });

  it("存储读取异常时按匿名继续，后续 restore 可重试", async () => {
    let reads = 0;
    const storage: SessionStorage = {
      read: () => {
        reads += 1;
        if (reads === 1) throw new Error("read boom");
        return snapshot();
      },
      write: vi.fn(),
    };
    const session = track(new Session({ storage, refreshTimeoutMs: 0 }));

    const first = await session.restore();
    expect(first.status).toBe("anonymous");
    expect(session.isHydrated()).toBe(false);

    const second = await session.restore();
    expect(second.status).toBe("authenticated");
    expect(session.getAccessToken()).toBe("access");
  });

  it("存储中的空 token / 非有限 version / 空 tokenType 被规范化", async () => {
    const storage: SessionStorage = {
      read: () => ({
        accessToken: "",
        refreshToken: "",
        tokenType: "",
        expiresAt: nowSec() + 3_600,
        version: Number.POSITIVE_INFINITY,
      }),
      write: vi.fn(),
    };
    const empty = track(new Session({ storage, refreshTimeoutMs: 0 }));

    const result = await empty.restore();
    expect(result.status).toBe("anonymous");

    const withToken = track(
      new Session({
        storage: {
          read: () => ({
            accessToken: "a",
            tokenType: "",
            expiresAt: nowSec() + 3_600,
            version: Number.POSITIVE_INFINITY,
          }),
          write: vi.fn(),
        },
        refreshTimeoutMs: 0,
      }),
    );

    const restored = await withToken.restore();
    expect(restored.status).toBe("authenticated");
    expect(withToken.getTokenType()).toBe("Bearer");
    expect(withToken.getVersion()).toBe(1);
    expect(Number.isFinite(withToken.getVersion())).toBe(true);
  });

  it("bootstrap 刷新失败：保留 refreshToken 并派发一次 invalid", async () => {
    const storage: SessionStorage = {
      read: () =>
        snapshot({
          accessToken: "old",
          refreshToken: "keep-me",
          expiresAt: nowSec() - 1,
          version: 1,
        }),
      write: vi.fn(),
    };
    const refresh = vi.fn(async () => {
      throw new Error("refresh down");
    });
    const session = track(
      new Session({ storage, refresh, refreshTimeoutMs: 0 }),
    );
    const invalid = vi.fn();
    session.on("invalid", invalid);

    const result = await session.restore();

    expect(result.status).toBe("expired");
    expect(result.tokenStatus).toBe("expired");
    expect(result.refresh).toBe("failed");
    expect(result.authenticated).toBe(false);
    expect(session.getRefreshToken()).toBe("keep-me");
    expect(invalid).toHaveBeenCalledTimes(1);
    // bootstrap 失败不写认证冷却；bootstrap 本身也永远不报告为冷却中
    expect(session.isCoolingDown("bootstrap")).toBe(false);
    expect(session.isCoolingDown("unauthorized")).toBe(false);
  });

  it("expiring + bootstrap 刷新失败：保持 authenticated，不派发 invalid", async () => {
    const storage: SessionStorage = {
      read: () =>
        snapshot({
          accessToken: "still-usable",
          refreshToken: "keep-me",
          expiresAt: nowSec() + 30,
          version: 1,
        }),
      write: vi.fn(),
    };
    const session = track(
      new Session({
        storage,
        refreshTimeoutMs: 0,
        refresh: async () => {
          throw new Error("network down");
        },
      }),
    );
    const invalid = vi.fn();
    session.on("invalid", invalid);

    const result = await session.restore();

    expect(result).toMatchObject({
      status: "authenticated",
      tokenStatus: "expiring",
      refresh: "failed",
      authenticated: true,
    });
    expect(result.error).toBeInstanceOf(Error);
    expect(invalid).not.toHaveBeenCalled();
    expect(session.isAuthenticated()).toBe(true);
  });

  it("未配置刷新回调：expiring 时返回 no-handler，不踢下线", async () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    session.login({ accessToken: "a", expiresIn: 30 });
    const invalid = vi.fn();
    session.on("invalid", invalid);

    const result = await session.restore();

    expect(result).toMatchObject({
      status: "authenticated",
      refresh: "no-handler",
      authenticated: true,
    });
    expect(invalid).not.toHaveBeenCalled();
  });

  it("缺少 refreshToken：expiring 时返回 no-token，不踢下线", async () => {
    const session = track(
      new Session({
        refreshTimeoutMs: 0,
        refresh: async () => ({ accessToken: "new", expiresIn: 3_600 }),
      }),
    );
    session.login({ accessToken: "a", expiresIn: 30 });
    const invalid = vi.fn();
    session.on("invalid", invalid);

    const result = await session.restore();

    expect(result).toMatchObject({
      status: "authenticated",
      refresh: "no-token",
      authenticated: true,
    });
    expect(invalid).not.toHaveBeenCalled();
  });

  it("cookie 模式探测失败：保持匿名且不派发 invalid", async () => {
    const session = track(
      new Session({
        cookieMode: true,
        refreshTimeoutMs: 0,
        refresh: async () => {
          throw new Error("no cookie");
        },
      }),
    );
    const invalid = vi.fn();
    session.on("invalid", invalid);

    const result = await session.probe();

    expect(result).toMatchObject({
      status: "anonymous",
      refresh: "failed",
      authenticated: false,
    });
    expect(invalid).not.toHaveBeenCalled();
    expect(session.getStatus()).toBe("anonymous");
  });

  it("未配置刷新回调时 refresh 明确报错", async () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));

    await expect(session.refresh("proactive")).rejects.toThrow(
      "No refresh handler is configured",
    );
  });
});

describe("跨 tab 同步", () => {
  it("新版本覆盖、旧版本忽略、null 触发 clear，dispose 注销订阅", async () => {
    const control = controllableStorage();
    const session = track(
      new Session({ storage: control.storage, refreshTimeoutMs: 0 }),
    );
    await session.restore();

    const events: string[] = [];
    for (const type of ["login", "refresh", "clear", "change"] as const) {
      session.on(type, () => events.push(type));
    }

    const version = Date.now() + 1_000;
    control.emit(snapshot({ accessToken: "ext", version }));
    expect(session.getAccessToken()).toBe("ext");
    expect(events).toEqual(["login", "change"]);

    events.length = 0;
    control.emit(snapshot({ accessToken: "older", version: version - 1 }));
    expect(session.getAccessToken()).toBe("ext");
    expect(events).toEqual([]);

    events.length = 0;
    control.emit(snapshot({ accessToken: "ext2", version: version + 1 }));
    expect(session.getAccessToken()).toBe("ext2");
    expect(events).toEqual(["refresh", "change"]);

    events.length = 0;
    control.emit(null);
    expect(session.getAccessToken()).toBeUndefined();
    expect(session.getStatus()).toBe("anonymous");
    expect(events).toEqual(["clear", "change"]);

    session.dispose();
    expect(control.unsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe("刷新失败与冷却", () => {
  function loginSession(
    refresh: (token: string | undefined) => Promise<{ accessToken: string; expiresIn?: number }>,
  ) {
    const session = track(
      new Session({
        refreshTimeoutMs: 0,
        refresh: (token) => refresh(token),
      }),
    );
    session.login({
      accessToken: "a",
      refreshToken: "r",
      expiresIn: 3_600,
    });
    return session;
  }

  it("proactive 冷却不阻塞 unauthorized，成功刷新会清空冷却", async () => {
    const refresh = vi
      .fn()
      .mockRejectedValueOnce(new Error("proactive down"))
      .mockResolvedValueOnce({ accessToken: "new", expiresIn: 3_600 });
    const session = loginSession(refresh);

    await expect(session.refresh("proactive")).rejects.toThrow("proactive down");
    expect(session.isCoolingDown("proactive")).toBe(true);

    await session.refresh("unauthorized");

    expect(refresh).toHaveBeenCalledTimes(2);
    expect(session.getAccessToken()).toBe("new");
    expect(session.isCoolingDown("proactive")).toBe(false);
    expect(session.isCoolingDown("unauthorized")).toBe(false);
  });

  it("unauthorized 冷却会阻塞 unauthorized，但 bootstrap 可绕过", async () => {
    const refresh = vi.fn(async () => {
      throw new Error("down");
    });
    const session = loginSession(refresh);

    await expect(session.refresh("unauthorized")).rejects.toThrow("down");
    await expect(session.refresh("unauthorized")).rejects.toThrow(
      "Session expired",
    );
    expect(refresh).toHaveBeenCalledTimes(1);

    // bootstrap 不走冷却，用于启动恢复时可重试
    await expect(session.refresh("bootstrap")).rejects.toThrow("down");
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("登出后重新登录会清空失败冷却", async () => {
    const refresh = vi
      .fn()
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValueOnce({ accessToken: "new", expiresIn: 3_600 });
    const session = loginSession(refresh);

    await expect(session.refresh("unauthorized")).rejects.toThrow("down");
    expect(session.isCoolingDown("unauthorized")).toBe(true);

    session.logout();
    session.login({
      accessToken: "b",
      refreshToken: "r2",
      expiresIn: 3_600,
    });

    expect(session.isCoolingDown("unauthorized")).toBe(false);
    await session.refresh("unauthorized");
    expect(session.getAccessToken()).toBe("new");
  });

  it("resetCooldown 后可立即重试", async () => {
    const refresh = vi
      .fn()
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValueOnce({ accessToken: "new", expiresIn: 3_600 });
    const session = loginSession(refresh);

    await expect(session.refresh("unauthorized")).rejects.toThrow("down");
    session.resetCooldown();
    await session.refresh("unauthorized");

    expect(session.getAccessToken()).toBe("new");
  });

  it("并发刷新失败会为所有参与原因记录冷却", async () => {
    const refresh = vi.fn(async () => {
      throw new Error("down");
    });
    const session = loginSession(refresh);
    const failures: SessionEventPayload[] = [];
    const invalid = vi.fn();
    session.on("refresh-failed", (payload) => failures.push(payload));
    session.on("invalid", invalid);

    const results = await Promise.allSettled([
      session.refresh("proactive"),
      session.refresh("unauthorized"),
    ]);

    expect(results.every((result) => result.status === "rejected")).toBe(true);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(session.isCoolingDown("proactive")).toBe(true);
    expect(session.isCoolingDown("unauthorized")).toBe(true);
    // 只派发一次，reason 汇总所有参与原因
    expect(failures).toHaveLength(1);
    expect(failures[0]?.reason).toBe("proactive+unauthorized");
    // 混入 unauthorized 后按认证失败处理
    expect(invalid).toHaveBeenCalledTimes(1);
  });

  it("refresh-failed 事件携带 reason 与原始错误", async () => {
    const session = loginSession(async () => {
      throw new Error("boom");
    });
    const payloads: SessionEventPayload[] = [];
    session.on("refresh-failed", (payload) => payloads.push(payload));

    await expect(session.refresh("unauthorized")).rejects.toThrow("boom");

    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({
      type: "refresh-failed",
      reason: "unauthorized",
    });
    expect(payloads[0]?.error).toBeInstanceOf(Error);
  });

  it("刷新超时 abort signal，并记录 timeout 错误与冷却", async () => {
    const signals: AbortSignal[] = [];
    const session = track(
      new Session({
        refreshTimeoutMs: 10,
        refresh: (_token, signal) => {
          signals.push(signal);
          return new Promise(() => {});
        },
      }),
    );
    session.login({ accessToken: "a", refreshToken: "r", expiresIn: 3_600 });
    const payloads: SessionEventPayload[] = [];
    session.on("refresh-failed", (payload) => payloads.push(payload));

    await expect(session.refresh("unauthorized")).rejects.toThrow(
      "Refresh timed out",
    );

    expect(signals[0]?.aborted).toBe(true);
    expect(payloads[0]?.error).toMatchObject({ kind: "timeout" });
    expect(session.isCoolingDown("unauthorized")).toBe(true);
  });
});

describe("token 更新语义", () => {
  it("updateTokens 缺省保留 refreshToken 与 refreshExpiresAt", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    session.login({
      accessToken: "a",
      refreshToken: "r",
      expiresIn: 3_600,
      refreshExpiresIn: 3_600,
    });
    const previous = session.getSnapshot();

    const next = session.updateTokens({ expiresIn: 7_200 });

    expect(next.accessToken).toBe("a");
    expect(next.refreshToken).toBe("r");
    expect(next.refreshExpiresAt).toBe(previous.refreshExpiresAt);
    expect(next.expiresAt).toBeGreaterThan(previous.expiresAt ?? 0);
  });

  it("updateTokens 轮换 refreshToken 且未给过期时间时清空旧过期时间", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    session.login({
      accessToken: "a",
      refreshToken: "r1",
      expiresIn: 3_600,
      refreshExpiresIn: 3_600,
    });

    const next = session.updateTokens({ refreshToken: "r2" });

    expect(next.refreshToken).toBe("r2");
    expect(next.refreshExpiresAt).toBeUndefined();
  });

  it("updateTokens 在无会话时抛错", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    expect(() => session.updateTokens({ expiresIn: 60 })).toThrow(
      "[session] updateTokens",
    );
  });

  it("显式空字符串 refreshToken 表示移除，空 tokenType 回落 Bearer", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    session.login({
      accessToken: "a",
      refreshToken: "r",
      expiresIn: 3_600,
      refreshExpiresIn: 3_600,
    });

    session.setTokens({ accessToken: "b", refreshToken: "", expiresIn: 3_600 });
    expect(session.getRefreshToken()).toBeUndefined();
    expect(session.getSnapshot().refreshExpiresAt).toBeUndefined();

    session.setTokens({ accessToken: "c", tokenType: "", expiresIn: 3_600 });
    expect(session.getTokenType()).toBe("Bearer");
  });

  it("getSnapshot 返回副本，不暴露内部可变状态", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    session.login({ accessToken: "a", expiresIn: 3_600 });

    const copy = session.getSnapshot();
    copy.accessToken = "hacked";

    expect(session.getAccessToken()).toBe("a");
  });

  it("登出后重新登录会重新派发 login", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const events: string[] = [];
    session.on("login", () => events.push("login"));
    session.on("clear", () => events.push("clear"));

    session.login({ accessToken: "a", expiresIn: 3_600 });
    session.logout();
    session.login({ accessToken: "b", expiresIn: 3_600 });

    expect(events).toEqual(["login", "clear", "login"]);
  });
});

describe("refreshToken 状态边界", () => {
  it("missing / unknown / expiring / valid / expired 与阈值边界", () => {
    vi.useFakeTimers();
    const base = new Date("2026-06-01T00:00:00Z").getTime();
    vi.setSystemTime(base);
    const session = track(new Session({ refreshTimeoutMs: 0 }));

    expect(session.getRefreshTokenStatus()).toBe("missing");

    session.login({ accessToken: "a", refreshToken: "r", expiresIn: 3_600 });
    expect(session.getRefreshTokenStatus()).toBe("unknown");

    session.setTokens({
      accessToken: "a2",
      refreshToken: "r2",
      expiresIn: 3_600,
      refreshExpiresAt: Math.floor(base / 1000) + 60,
    });
    // 剩余正好等于阈值 60s → expiring
    expect(session.getRefreshTokenStatus()).toBe("expiring");
    expect(session.getRefreshTokenStatus(59_999)).toBe("valid");
    expect(session.getRefreshTokenStatus(60_000)).toBe("expiring");
    expect(session.getRefreshTokenStatus(0)).toBe("valid");
    expect(session.isRefreshTokenExpired()).toBe(false);

    vi.advanceTimersByTime(60_000);
    expect(session.getRefreshTokenStatus()).toBe("expired");
    expect(session.isRefreshTokenExpired()).toBe(true);
  });
});

describe("过期调度", () => {
  it("token 更新后重排定时器，旧到期时间不会提前派发", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const expire = vi.fn();
    session.on("expire", expire);

    session.login({ accessToken: "a", expiresIn: 60 });
    vi.advanceTimersByTime(30_000);
    session.updateTokens({ expiresIn: 60 });

    vi.advanceTimersByTime(45_000);
    expect(expire).not.toHaveBeenCalled();

    vi.advanceTimersByTime(20_000);
    expect(expire).toHaveBeenCalledTimes(1);
  });

  it("超过 setTimeout 上限的到期时间会分段续排，不会提前派发", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const expire = vi.fn();
    session.on("expire", expire);

    session.login({ accessToken: "a", expiresIn: 30 * 24 * 3_600 });

    vi.advanceTimersByTime(2_147_483_648);
    expect(expire).not.toHaveBeenCalled();
    expect(session.getStatus()).toBe("valid");

    // 截断后已重新排期，推进剩余时间应在到期点精确派发一次
    vi.advanceTimersByTime(30 * 24 * 3_600 * 1000 - 2_147_483_648);
    expect(expire).toHaveBeenCalledTimes(1);
  });

  it("dispose 后不再派发过期事件", () => {
    vi.useFakeTimers();
    const session = new Session({ refreshTimeoutMs: 0 });
    const expire = vi.fn();
    session.on("expire", expire);

    session.login({ accessToken: "a", expiresIn: 1 });
    session.dispose();
    vi.advanceTimersByTime(5_000);

    expect(expire).not.toHaveBeenCalled();
  });
});
describe("登录会话标识", () => {
  it("login 生成 sessionId，refresh 保留，重新登录更换，logout 清除", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));

    session.login({ accessToken: "a" });
    const first = session.getSnapshot().sessionId;
    expect(typeof first).toBe("string");
    expect(first).toBeTruthy();

    session.setTokens({ accessToken: "b" }, { event: "refresh" });
    expect(session.getSnapshot().sessionId).toBe(first);

    session.login({ accessToken: "c" });
    expect(session.getSnapshot().sessionId).not.toBe(first);

    session.logout();
    expect(session.getSnapshot().sessionId).toBeUndefined();
  });

  it("从存储水合时保留 sessionId", async () => {
    const storage: SessionStorage = {
      read: () => ({
        accessToken: "a",
        tokenType: "Bearer",
        version: 1,
        sessionId: "sid-from-storage",
      }),
      write: vi.fn(),
    };
    const session = track(new Session({ storage, refreshTimeoutMs: 0 }));

    await session.restore();

    expect(session.getSnapshot().sessionId).toBe("sid-from-storage");
  });
});

describe("dispose 生命周期", () => {
  it("dispose 后中断在途刷新，不再写回存储或覆盖状态", async () => {
    const pending = deferred<{ accessToken: string; expiresIn: number }>();
    const write = vi.fn();
    const session = track(
      new Session({
        storage: { read: () => null, write },
        refresh: () => pending.promise,
        refreshTimeoutMs: 0,
      }),
    );
    session.login({ accessToken: "a", refreshToken: "r" });
    write.mockClear();

    const refreshing = session.refresh("unauthorized");
    session.dispose();
    pending.resolve({ accessToken: "after", expiresIn: 3_600 });

    await expect(refreshing).rejects.toThrow("[session] disposed");
    expect(write).not.toHaveBeenCalled();
    expect(session.getAccessToken()).toBe("a");
  });

  it("dispose 清理刷新超时定时器", async () => {
    vi.useFakeTimers();
    const session = new Session({
      refresh: () => new Promise(() => {}),
      refreshTimeoutMs: 10_000,
    });
    session.login({ accessToken: "a", refreshToken: "r" });
    const refreshing = session.refresh("unauthorized");
    const rejected = expect(refreshing).rejects.toThrow("[session] disposed");
    expect(vi.getTimerCount()).toBe(1);

    session.dispose();

    await rejected;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("dispose 后拒绝新的刷新", async () => {
    const session = track(
      new Session({ refresh: async () => ({ accessToken: "b" }) }),
    );
    session.dispose();

    await expect(session.refresh("unauthorized")).rejects.toThrow(
      "[session] disposed",
    );
  });
});

describe("刷新结果的过期时间", () => {
  it("刷新缺 expiresAt / expiresIn 时沿用旧过期时间", async () => {
    const session = track(
      new Session({
        refresh: async () => ({ accessToken: "new" }),
        refreshTimeoutMs: 0,
      }),
    );
    session.login({
      accessToken: "old",
      refreshToken: "rt",
      expiresAt: nowSec() + 3_600,
    });
    const before = session.getSnapshot().expiresAt;

    await session.refresh("unauthorized");

    expect(session.getSnapshot().expiresAt).toBe(before);
    expect(session.getStatus()).not.toBe("unknown");
  });

  it("刷新显式返回 expiresIn 时以新值为准", async () => {
    const session = track(
      new Session({
        refresh: async () => ({ accessToken: "new", expiresIn: 60 }),
        refreshTimeoutMs: 0,
      }),
    );
    session.login({
      accessToken: "old",
      refreshToken: "rt",
      expiresAt: nowSec() + 3_600,
    });

    await session.refresh("unauthorized");

    const expiresAt = session.getSnapshot().expiresAt;
    expect(expiresAt).toBeDefined();
    expect(expiresAt!).toBeLessThanOrEqual(nowSec() + 60);
    expect(session.getStatus()).toBe("expiring");
  });
});

describe("刷新成功但无过期信息", () => {
  it("旧 expiresAt 已过期时不沿用，刷新成功不应立即判过期", async () => {
    const session = track(
      new Session({
        refresh: async () => ({ accessToken: "fresh" }),
        refreshTimeoutMs: 0,
      }),
    );
    session.login({
      accessToken: "old",
      refreshToken: "rt",
      expiresAt: nowSec() - 10,
    });
    // 让 login 触发的过期定时器先执行
    await new Promise((resolve) => setTimeout(resolve, 5));
    let expiredEvents = 0;
    session.on("expire", () => {
      expiredEvents += 1;
    });

    await session.refresh("unauthorized");

    expect(session.getSnapshot().expiresAt).toBeUndefined();
    expect(session.getStatus()).toBe("unknown");
    expect(session.isAuthenticated()).toBe(true);
    expect(expiredEvents).toBe(0);
  });
});

describe("cookieMode 的会话标识", () => {
  it("bootstrap / refresh 在 sessionId 为空时补发生成，刷新保持同值", async () => {
    const session = track(
      new Session({
        cookieMode: true,
        refresh: async () => ({ accessToken: "cookie-token" }),
        refreshTimeoutMs: 0,
      }),
    );

    await session.refresh("bootstrap");
    const id = session.getSnapshot().sessionId;
    expect(typeof id).toBe("string");
    expect(id).toBeTruthy();

    await session.refresh("unauthorized");
    expect(session.getSnapshot().sessionId).toBe(id);
  });
});

describe("dispose 结算在途刷新", () => {
  it("刷新实现忽略 abort 时，dispose 也会结算 inflight", async () => {
    const session = track(
      new Session({
        refresh: () => new Promise(() => {}),
        refreshTimeoutMs: 10_000,
      }),
    );
    session.login({ accessToken: "a", refreshToken: "r" });

    const refreshing = session.refresh("unauthorized");
    const rejected = expect(refreshing).rejects.toThrow("[session] disposed");

    session.dispose();
    await rejected;
  });
});

describe("水合与 restore 边界", () => {
  it("水合缺少 sessionId 的旧快照时补发", async () => {
    const storage: SessionStorage = {
      read: () => ({ accessToken: "a", tokenType: "Bearer", version: 1 }),
      write: vi.fn(),
    };
    const session = track(new Session({ storage, refreshTimeoutMs: 0 }));

    await session.restore();

    expect(session.getSnapshot().sessionId).toBeTruthy();
  });

  it("跨 tab 同步缺少 sessionId 的旧快照时补发", async () => {
    const control = controllableStorage();
    const session = track(
      new Session({ storage: control.storage, refreshTimeoutMs: 0 }),
    );
    await session.restore();

    control.emit(
      snapshot({ accessToken: "ext", version: Date.now() + 1 }),
    );

    expect(session.getSnapshot().sessionId).toBeTruthy();
  });

  it("restore 返回的 error 不携带 Authorization", async () => {
    const SECRET = "SECRET-RESTORE-TOKEN";
    const failing = new AxiosError("refresh failed", "ERR_BAD_RESPONSE", {
      url: "/auth/refresh",
      method: "post",
      headers: {
        Authorization: `Bearer ${SECRET}`,
      } as unknown as InternalAxiosRequestConfig["headers"],
    });
    const storage: SessionStorage = {
      read: () => ({
        accessToken: "old",
        refreshToken: "rt",
        tokenType: "Bearer",
        expiresAt: nowSec() - 10,
        version: 1,
      }),
      write: vi.fn(),
    };
    const session = track(
      new Session({
        storage,
        refresh: async () => {
          throw failing;
        },
        refreshTimeoutMs: 0,
      }),
    );

    const result = await session.restore();

    expect(result.error).toBeDefined();
    expect(JSON.stringify(result)).not.toContain(SECRET);
    expect(JSON.stringify(result)).not.toContain("Authorization");
  });

  it("自定义 storage.subscribe 首次抛错后后续 restore 会重试安装订阅", async () => {
    const listeners: Array<(value: TokenSnapshot | null) => void> = [];
    let attempts = 0;
    const unsubscribe = vi.fn();
    const storage: SessionStorage = {
      read: () => null,
      write: vi.fn(),
      subscribe: (fn) => {
        attempts += 1;
        if (attempts === 1) throw new Error("subscribe boom");
        listeners.push(fn);
        return unsubscribe;
      },
    };
    const session = track(new Session({ storage, refreshTimeoutMs: 0 }));

    await expect(session.restore()).rejects.toThrow("subscribe boom");
    expect(attempts).toBe(1);

    const result = await session.restore();
    expect(result.status).toBe("anonymous");
    expect(attempts).toBe(2);

    listeners[0]?.(snapshot({ version: Date.now() + 1 }));
    expect(session.getAccessToken()).toBe("access");
  });

  it("dispose 后 restore 不水合、不安装订阅", async () => {
    const read = vi.fn(() => snapshot());
    const subscribe = vi.fn(() => vi.fn());
    const session = track(
      new Session({
        storage: { read, write: vi.fn(), subscribe },
        refreshTimeoutMs: 0,
      }),
    );
    session.dispose();

    const result = await session.restore();

    expect(result.status).toBe("anonymous");
    expect(session.isHydrated()).toBe(false);
    expect(read).not.toHaveBeenCalled();
    expect(subscribe).not.toHaveBeenCalled();
  });
});

describe("dispose 与异步水合竞态", () => {
  it("dispose 期间完成的水合不会覆盖状态", async () => {
    const reading = deferred<TokenSnapshot | null>();
    const storage: SessionStorage = {
      read: () => reading.promise,
      write: vi.fn(),
    };
    const session = track(
      new Session({ storage, refreshTimeoutMs: 0 }),
    );

    const restoring = session.restore();
    session.dispose();
    reading.resolve({
      accessToken: "stored",
      tokenType: "Bearer",
      version: 1,
    });

    await restoring;
    expect(session.getSnapshot().accessToken).toBeUndefined();
    expect(session.isHydrated()).toBe(false);
  });
});

describe("Session 入参校验与数值兜底", () => {
  it("options / storage / refresh 类型不符时抛出 TypeError", () => {
    expect(() => new Session(null as never)).toThrow(TypeError);
    expect(() => new Session("x" as never)).toThrow(TypeError);
    expect(() => new Session({ storage: "x" as never })).toThrow(TypeError);
    expect(
      () => new Session({ storage: { read: 1 } as never }),
    ).toThrow(TypeError);
    expect(() => new Session({ refresh: "x" as never })).toThrow(TypeError);
  });

  it("restore 传 null / 非对象时不抛错", async () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const result = await session.restore(null as never);
    expect(result.status).toBe("anonymous");
    expect(result.authenticated).toBe(false);
    expect(session.isHydrated()).toBe(true);
  });

  it("setTokens 的 options 传 null 时按默认事件类型处理", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    session.login({ accessToken: "a", expiresIn: 3_600 });

    expect(() =>
      session.setTokens({ accessToken: "b", expiresIn: 3_600 }, null as never),
    ).not.toThrow();
    expect(session.getAccessToken()).toBe("b");
  });

  it("updateTokens 参数类型不符时抛出 TypeError", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    session.login({ accessToken: "a", expiresIn: 3_600 });

    expect(() => session.updateTokens(null as never)).toThrow(TypeError);
    expect(() =>
      session.updateTokens({ accessToken: 123 as never }),
    ).toThrow(TypeError);
  });

  it("匿名会话 updateTokens(null) 也先抛 TypeError（参数校验优先）", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));

    expect(() => session.updateTokens(null as never)).toThrow(TypeError);
  });

  it("cookieMode 只认严格 true", () => {
    const off = track(
      new Session({ refreshTimeoutMs: 0, cookieMode: "false" as never }),
    );
    const on = track(
      new Session({ refreshTimeoutMs: 0, cookieMode: true }),
    );

    expect(off.cookieMode).toBe(false);
    expect(on.cookieMode).toBe(true);
  });

  it("嵌套 storage / tokens 读取抛错时抛 TypeError", () => {
    const hostile = new Proxy(
      {},
      {
        get() {
          throw new Error("nested getter boom");
        },
      },
    );

    expect(
      () =>
        new Session({
          refreshTimeoutMs: 0,
          storage: hostile as never,
        }),
    ).toThrow(TypeError);

    const session = track(new Session({ refreshTimeoutMs: 0 }));
    expect(() => session.setTokens(hostile as never)).toThrow(TypeError);

    session.login({ accessToken: "a", expiresIn: 3_600 });
    expect(() => session.updateTokens(hostile as never)).toThrow(TypeError);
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

    expect(() => new Session(options as never)).toThrow(TypeError);
    expect(() => new Session(options as never)).toThrow("options");
  });

  it("updateTokens 传非有限数 expiresAt 时不清空已有过期时间", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    session.login({ accessToken: "a", expiresIn: 3_600 });
    const before = session.getSnapshot().expiresAt;

    session.updateTokens({ expiresAt: Number.NaN });

    expect(session.getSnapshot().expiresAt).toBe(before);
  });

  it("非字符串 refreshToken 按未提供处理", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    session.login({
      accessToken: "a",
      refreshToken: 123 as unknown as string,
    });

    expect(session.getRefreshToken()).toBeUndefined();
    expect(session.hasRefreshToken()).toBe(false);
  });

  it("on 的 listener 不是函数时抛出 TypeError", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    expect(() => session.on("login", null as never)).toThrow(TypeError);
  });

  it("on / off 的未知事件类型分别抛 TypeError / 静默忽略", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));

    expect(() => session.on("nope" as never, () => {})).toThrow(TypeError);
    expect(() => session.off("nope" as never, () => {})).not.toThrow();
    expect(() => session.off("login", null as never)).not.toThrow();
  });

  it("login / setTokens 传入 null 或非对象时抛 TypeError", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));

    expect(() => session.login(null as never)).toThrow(TypeError);
    expect(() => session.setTokens([] as never)).toThrow(TypeError);
    expect(() => session.setTokens("x" as never)).toThrow(TypeError);
    expect(() => session.setTokens({ accessToken: "" })).toThrow(
      "[session] accessToken is required",
    );
  });

  it("updateTokens 的 tokenType 非字符串时抛 TypeError", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    session.login({ accessToken: "a", expiresIn: 3_600 });

    expect(() =>
      session.updateTokens({ tokenType: 1 as never }),
    ).toThrow(TypeError);
  });

  it("负数 expiresIn / refreshExpiresIn 抛 RangeError", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));

    expect(() => session.login({ accessToken: "a", expiresIn: -1 })).toThrow(
      RangeError,
    );
    expect(() =>
      session.login({ accessToken: "a", refreshExpiresIn: -1 }),
    ).toThrow(RangeError);
  });

  it("refresh 的非法 reason 按 proactive 处理", async () => {
    const seen: string[] = [];
    const session = track(
      new Session({
        refreshTimeoutMs: 0,
        refresh: async (_token, _signal, reason) => {
          seen.push(reason);
          return { accessToken: "next" };
        },
      }),
    );
    session.login({ accessToken: "a", refreshToken: "r", expiresIn: 3_600 });

    await session.refresh("bogus" as never);
    expect(seen).toEqual(["proactive"]);
  });

  it("reason 非字符串时事件回落到默认值", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const reasons: Array<string | undefined> = [];
    session.on("clear", (payload) => reasons.push(payload.reason));

    session.clear(null as never);
    expect(reasons).toEqual(["logout"]);
  });

  it("非法阈值回落到默认 expiringThresholdMs", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    session.login({
      accessToken: "a",
      refreshToken: "r",
      expiresIn: 30,
      refreshExpiresIn: 30,
    });

    // 默认阈值 60s：30s 后过期应判为 expiring；NaN 若直接参与比较会误判为 valid
    expect(session.getStatus(Number.NaN)).toBe("expiring");
    expect(session.isExpiringSoon(Number.NaN)).toBe(true);
    expect(session.getRefreshTokenStatus(Number.NaN)).toBe("expiring");
  });

  it("refreshTimeoutMs 非法时回落到默认 10s", async () => {
    vi.useFakeTimers();
    const never = new Promise<never>(() => {});
    const session = track(
      new Session({
        refresh: () => never,
        refreshTimeoutMs: Number.NaN,
      }),
    );
    session.login({ accessToken: "a", refreshToken: "r", expiresIn: 3_600 });

    const refreshing = session.refresh("unauthorized");
    const assertion = expect(refreshing).rejects.toThrow(
      "Refresh timed out",
    );
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;
  });
});

describe("invalid 失败分级", () => {
  /** 过期 + 有 refreshToken 的会话：bootstrap 失败时必然判定 invalid */
  function expiredSession(
    refresh: SessionRefresh,
    options: Partial<SessionOptions> = {},
  ): Session {
    const storage: SessionStorage = {
      read: () =>
        snapshot({
          accessToken: "old",
          refreshToken: "keep-me",
          expiresAt: nowSec() - 1,
          version: 1,
        }),
      write: vi.fn(),
    };
    return track(
      new Session({ storage, refresh, refreshTimeoutMs: 0, ...options }),
    );
  }

  it.each<[string, Record<string, unknown>, boolean]>([
    ["network", { kind: "network" }, true],
    ["timeout", { kind: "timeout" }, true],
    ["HTTP 500", { kind: "http", status: 500 }, true],
    ["HTTP 401", { kind: "http", status: 401 }, false],
    ["业务码失败", { kind: "business", code: 4003 }, false],
  ])(
    "bootstrap 失败（%s）：invalid 携带 error 且 recoverable=%s",
    async (_label, shape, expected) => {
      const session = expiredSession(async () => {
        throw Object.assign(new Error("refresh down"), shape);
      });
      const payloads: SessionEventPayload[] = [];
      session.on("invalid", (payload) => payloads.push(payload));

      await session.restore();

      expect(payloads).toHaveLength(1);
      expect(payloads[0]?.error).toMatchObject(shape);
      expect(payloads[0]?.recoverable).toBe(expected);
    },
  );

  it("unauthorized 权威失效：recoverable 为 false", async () => {
    const session = track(
      new Session({
        refreshTimeoutMs: 0,
        refresh: async () => {
          throw Object.assign(new Error("401"), {
            kind: "http",
            status: 401,
          });
        },
      }),
    );
    session.login({ accessToken: "a", refreshToken: "r", expiresIn: 3_600 });
    const payloads: SessionEventPayload[] = [];
    session.on("invalid", (payload) => payloads.push(payload));

    await expect(session.refresh("unauthorized")).rejects.toThrow("401");

    expect(payloads).toHaveLength(1);
    expect(payloads[0]?.recoverable).toBe(false);
    expect(payloads[0]?.error).toMatchObject({ kind: "http", status: 401 });
  });

  it("手动 markInvalid 携带脱敏 error，且不判定 recoverable", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const payloads: SessionEventPayload[] = [];
    session.on("invalid", (payload) => payloads.push(payload));
    const config = {
      headers: { Authorization: "Bearer secret-token" },
    } as unknown as InternalAxiosRequestConfig;
    const axiosError = new AxiosError(
      "boom",
      "ERR_BAD_REQUEST",
      config,
      undefined,
      {
        status: 500,
        statusText: "Internal Server Error",
        data: { code: 500 },
        headers: {},
        config,
      },
    );

    session.markInvalid("manual", axiosError);

    expect(payloads[0]?.recoverable).toBeUndefined();
    expect(payloads[0]?.error).not.toBe(axiosError);
    expect(JSON.stringify(payloads[0]?.error)).not.toContain("secret-token");
  });

  it("自定义 isRecoverableError 覆盖默认判定", async () => {
    const classify = vi.fn(() => true);
    const session = expiredSession(
      async () => {
        throw Object.assign(new Error("down"), { kind: "http", status: 401 });
      },
      { isRecoverableError: classify },
    );
    const payloads: SessionEventPayload[] = [];
    session.on("invalid", (payload) => payloads.push(payload));

    await session.restore();

    expect(classify).toHaveBeenCalledWith(expect.anything(), ["bootstrap"]);
    expect(payloads[0]?.recoverable).toBe(true);
  });

  it("isRecoverableError 抛错时按 false 处理", async () => {
    const session = expiredSession(
      async () => {
        throw Object.assign(new Error("down"), { kind: "network" });
      },
      {
        isRecoverableError: () => {
          throw new Error("classifier down");
        },
      },
    );
    const payloads: SessionEventPayload[] = [];
    session.on("invalid", (payload) => payloads.push(payload));

    await session.restore();

    expect(payloads[0]?.recoverable).toBe(false);
  });

  it("错误对象属性读取抛错时按非瞬态处理", async () => {
    const evil = {
      isAxiosError: false,
      get kind(): unknown {
        throw new Error("boom");
      },
    };
    const session = expiredSession(async () => {
      throw evil;
    });
    const payloads: SessionEventPayload[] = [];
    session.on("invalid", (payload) => payloads.push(payload));

    await session.restore();

    expect(payloads[0]?.recoverable).toBe(false);
  });

  it("事件顺序保持 invalid → change → refresh-failed", async () => {
    const session = expiredSession(async () => {
      throw Object.assign(new Error("down"), { kind: "network" });
    });
    const events: string[] = [];
    session.on("change", () => events.push("change"));
    session.on("invalid", () => events.push("invalid"));
    session.on("refresh-failed", () => events.push("refresh-failed"));

    await session.restore();

    const invalidIndex = events.indexOf("invalid");
    const failedIndex = events.indexOf("refresh-failed");
    expect(invalidIndex).toBeGreaterThan(-1);
    expect(failedIndex).toBeGreaterThan(invalidIndex);
    expect(events[invalidIndex + 1]).toBe("change");
  });
});

describe("冷却按原因隔离", () => {
  it("bootstrap 失败不写 unauthorized 冷却，也不阻塞 401 刷新", async () => {
    const refresh = vi
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error("down"), { kind: "network" }),
      )
      .mockResolvedValueOnce({ accessToken: "new", expiresIn: 3_600 });
    const session = track(new Session({ refresh, refreshTimeoutMs: 0 }));
    session.login({ accessToken: "a", refreshToken: "r", expiresIn: 3_600 });

    await expect(session.refresh("bootstrap")).rejects.toThrow("down");

    expect(session.isCoolingDown("bootstrap")).toBe(false);
    expect(session.isCoolingDown("unauthorized")).toBe(false);

    await session.refresh("unauthorized");

    expect(refresh).toHaveBeenCalledTimes(2);
    expect(session.getAccessToken()).toBe("new");
    expect(session.isCoolingDown("unauthorized")).toBe(false);
  });
});

describe("跨 tab 刷新单飞", () => {
  const VALID = () =>
    snapshot({
      accessToken: "old",
      refreshToken: "r",
      expiresAt: nowSec() + 3_600,
      version: 1,
    });

  async function createPair(
    options: { refreshLockName?: string | false } = {},
  ) {
    const shared = createSharedSessionStorage(VALID());
    const refreshA = vi.fn(async () => ({
      accessToken: "new",
      expiresIn: 3_600,
    }));
    const refreshB = vi.fn(async () => ({
      accessToken: "new-b",
      expiresIn: 3_600,
    }));
    const a = track(
      new Session({
        storage: shared.storage,
        refresh: refreshA,
        refreshTimeoutMs: 0,
        ...options,
      }),
    );
    const b = track(
      new Session({
        storage: shared.storage,
        refresh: refreshB,
        refreshTimeoutMs: 0,
        ...options,
      }),
    );
    await a.restore();
    await b.restore();
    return { shared, a, b, refreshA, refreshB };
  }

  it("有锁：两个 Session 共享存储只刷新一次，且状态一致", async () => {
    vi.stubGlobal("navigator", { locks: createFakeLockManager() });
    const { a, b, refreshA, refreshB } = await createPair();
    const events: SessionEventPayload[] = [];
    b.on("refresh", (payload) => events.push(payload));

    await Promise.all([
      a.refresh("unauthorized"),
      b.refresh("unauthorized"),
    ]);

    expect(refreshA.mock.calls.length + refreshB.mock.calls.length).toBe(1);
    expect(a.getAccessToken()).toBe("new");
    expect(b.getAccessToken()).toBe("new");
    // 等待方通过锁内重读采纳了对方的快照，派发同源同步事件
    expect(events[0]?.reason).toBe("external-sync");
  });

  it("无 navigator.locks：行为与现状一致（各自请求）", async () => {
    vi.stubGlobal("navigator", {});
    const { a, b, refreshA, refreshB } = await createPair();

    await Promise.all([
      a.refresh("unauthorized"),
      b.refresh("unauthorized"),
    ]);

    expect(refreshA.mock.calls.length + refreshB.mock.calls.length).toBe(2);
  });

  it("refreshLockName: false 时不使用锁", async () => {
    vi.stubGlobal("navigator", { locks: createFakeLockManager() });
    const { a, b, refreshA, refreshB } = await createPair({
      refreshLockName: false,
    });

    await Promise.all([
      a.refresh("unauthorized"),
      b.refresh("unauthorized"),
    ]);

    expect(refreshA.mock.calls.length + refreshB.mock.calls.length).toBe(2);
  });

  it("锁等待超时：降级为无锁执行", async () => {
    const locks = createFakeLockManager();
    vi.stubGlobal("navigator", { locks });
    const gate = deferred<void>();
    const holding = locks.request("vueboot:http:refresh", {}, async () => {
      await gate.promise;
    });

    const refresh = vi.fn(async () => ({
      accessToken: "new",
      expiresIn: 3_600,
    }));
    const session = track(
      new Session({
        storage: createSharedSessionStorage(VALID()).storage,
        refresh,
        refreshTimeoutMs: 50,
      }),
    );
    await session.restore();

    vi.useFakeTimers();
    const pending = session.refresh("unauthorized");
    const assertion = expect(pending).resolves.toMatchObject({
      accessToken: "new",
    });
    await vi.advanceTimersByTimeAsync(60);
    await assertion;
    expect(refresh).toHaveBeenCalledTimes(1);

    gate.resolve();
    await holding;
  });

  it("有锁 + 异步 write：写入完成前不释放锁", async () => {
    vi.stubGlobal("navigator", { locks: createFakeLockManager() });
    let value: TokenSnapshot | null = VALID();
    let gateOn = false;
    let releaseGate!: () => void;
    let gate = Promise.resolve();
    const writeStarted = deferred<void>();
    const storage: SessionStorage = {
      read: () => (value ? { ...value } : null),
      write: async (next) => {
        if (gateOn) {
          writeStarted.resolve();
          await gate;
        }
        value = next ? { ...next } : null;
      },
    };
    const refreshA = vi.fn(async () => ({
      accessToken: "new",
      expiresIn: 3_600,
    }));
    const refreshB = vi.fn(async () => ({
      accessToken: "new-b",
      expiresIn: 3_600,
    }));
    const a = track(
      new Session({ storage, refresh: refreshA, refreshTimeoutMs: 0 }),
    );
    const b = track(
      new Session({ storage, refresh: refreshB, refreshTimeoutMs: 0 }),
    );
    await a.restore();
    await b.restore();

    gateOn = true;
    gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });

    const first = a.refresh("unauthorized");
    await writeStarted.promise;
    const second = b.refresh("unauthorized");
    // 让 b 进入锁等待；写入未完成前不能抢到锁
    await Promise.resolve();
    await Promise.resolve();
    expect(refreshB).not.toHaveBeenCalled();

    releaseGate();
    await Promise.all([first, second]);

    expect(refreshA).toHaveBeenCalledTimes(1);
    expect(refreshB).not.toHaveBeenCalled();
    expect(b.getAccessToken()).toBe("new");
  });

  it("读取 navigator.locks 抛错时按无锁处理", async () => {
    const navigatorStub: Record<string, unknown> = {};
    Object.defineProperty(navigatorStub, "locks", {
      get() {
        throw new Error("locks getter down");
      },
    });
    vi.stubGlobal("navigator", navigatorStub);
    const refresh = vi.fn(async () => ({
      accessToken: "new",
      expiresIn: 3_600,
    }));
    const session = track(
      new Session({
        storage: createSharedSessionStorage(VALID()).storage,
        refresh,
        refreshTimeoutMs: 0,
      }),
    );
    await session.restore();

    await session.refresh("unauthorized");

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(session.getAccessToken()).toBe("new");
  });

  it("锁内 storage.read 抛错时继续发起刷新", async () => {
    vi.stubGlobal("navigator", { locks: createFakeLockManager() });
    const storage: SessionStorage = {
      read: () => {
        throw new Error("read down");
      },
      write: vi.fn(),
    };
    const refresh = vi.fn(async () => ({
      accessToken: "new",
      expiresIn: 3_600,
    }));
    const session = track(
      new Session({ storage, refresh, refreshTimeoutMs: 0 }),
    );
    session.login({
      accessToken: "old",
      refreshToken: "r",
      expiresIn: 3_600,
    });

    await session.refresh("unauthorized");

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(session.getAccessToken()).toBe("new");
  });

  it("锁内读到更高版本但已过期的 token 时不采纳，继续刷新", async () => {
    vi.stubGlobal("navigator", { locks: createFakeLockManager() });
    const shared = createSharedSessionStorage(VALID());
    const refresh = vi.fn(async () => ({
      accessToken: "new",
      expiresIn: 3_600,
    }));
    const session = track(
      new Session({
        storage: shared.storage,
        refresh,
        refreshTimeoutMs: 0,
      }),
    );
    await session.restore();
    // 模拟另一个 tab 写入更高版本、但 accessToken 已过期的快照
    shared.storage.write(
      snapshot({
        accessToken: "stale",
        refreshToken: "r",
        expiresAt: nowSec() - 1,
        version: session.getVersion() + 1_000,
      }),
    );

    await session.refresh("unauthorized");

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(session.getAccessToken()).toBe("new");
  });

  it("显式 refreshLockName 使用自定义锁名", async () => {
    const names: string[] = [];
    const locks = {
      request<T>(
        name: string,
        _options: { signal?: AbortSignal },
        callback: (lock: unknown) => Promise<T> | T,
      ): Promise<T> {
        names.push(name);
        return Promise.resolve(callback(undefined));
      },
    };
    vi.stubGlobal("navigator", { locks });
    const refresh = vi.fn(async () => ({
      accessToken: "new",
      expiresIn: 3_600,
    }));
    const session = track(
      new Session({
        storage: createSharedSessionStorage(VALID()).storage,
        refresh,
        refreshTimeoutMs: 0,
        refreshLockName: "custom:refresh",
      }),
    );
    await session.restore();

    await session.refresh("unauthorized");

    expect(names).toEqual(["custom:refresh"]);
  });

  it("锁获取失败（非超时）时降级为无锁执行", async () => {
    const locks = {
      request<T>(
        _name: string,
        _options: { signal?: AbortSignal },
        _callback: (lock: unknown) => Promise<T> | T,
      ): Promise<T> {
        return Promise.reject(new Error("lock manager down"));
      },
    };
    vi.stubGlobal("navigator", { locks });
    const refresh = vi.fn(async () => ({
      accessToken: "new",
      expiresIn: 3_600,
    }));
    const session = track(
      new Session({
        storage: createSharedSessionStorage(VALID()).storage,
        refresh,
        refreshTimeoutMs: 0,
      }),
    );
    await session.restore();

    await session.refresh("unauthorized");

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(session.getAccessToken()).toBe("new");
  });

  it("dispose 中止锁等待", async () => {
    const locks = createFakeLockManager();
    vi.stubGlobal("navigator", { locks });
    const gate = deferred<void>();
    const holding = locks.request("vueboot:http:refresh", {}, async () => {
      await gate.promise;
    });
    const session = track(
      new Session({
        storage: createSharedSessionStorage(VALID()).storage,
        refresh: vi.fn(async () => ({ accessToken: "new", expiresIn: 3_600 })),
        refreshTimeoutMs: 0,
      }),
    );
    await session.restore();

    const pending = session.refresh("unauthorized");
    session.dispose();

    await expect(pending).rejects.toThrow("disposed");
    gate.resolve();
    await holding;
  });
});

describe("Session 视图订阅", () => {
  it("注册时不立即回调，状态写入后收到新视图", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const views: SessionView[] = [];
    const listener = vi.fn((view: SessionView) => views.push(view));

    const unsubscribe = session.subscribeView(listener);
    expect(listener).not.toHaveBeenCalled();

    session.login({
      accessToken: "a",
      refreshToken: "r",
      expiresIn: 3_600,
    });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(views[0]).toEqual(session.getViewState());
    expect(views[0]).not.toBe(session.getViewState());
    expect(views[0]).not.toHaveProperty("accessToken");
    expect(views[0]).not.toHaveProperty("refreshToken");
    unsubscribe();
  });

  it("listener 不是函数时抛 TypeError", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));

    expect(() => session.subscribeView(null as never)).toThrow(TypeError);
    expect(() => session.subscribeView(undefined as never)).toThrow(
      /subscribeView/,
    );
    expect(() => session.subscribeView({} as never)).toThrow(TypeError);
  });

  it("单个视图订阅者抛错不影响其余回调和状态写入", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const failing = vi.fn(() => {
      throw new Error("view boom");
    });
    const healthy = vi.fn();
    session.subscribeView(failing);
    session.subscribeView(healthy);

    session.login({ accessToken: "a", refreshToken: "r", expiresIn: 3_600 });

    expect(failing).toHaveBeenCalledTimes(1);
    expect(healthy).toHaveBeenCalledTimes(1);
    expect(healthy).toHaveBeenCalledWith(session.getViewState());
    expect(session.getAccessToken()).toBe("a");
    expect(session.getStatus()).toBe("valid");

    session.clear();

    expect(failing).toHaveBeenCalledTimes(2);
    expect(healthy).toHaveBeenCalledTimes(2);
    expect(session.getAccessToken()).toBeUndefined();
    expect(session.getStatus()).toBe("anonymous");
  });

  it("取消函数可重复调用，只移除对应订阅并停止后续通知", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const removed = vi.fn();
    const kept = vi.fn();
    const cancelRemoved = session.subscribeView(removed);
    const cancelKept = session.subscribeView(kept);

    cancelRemoved();
    cancelRemoved();
    session.login({ accessToken: "a", expiresIn: 3_600 });

    expect(removed).not.toHaveBeenCalled();
    expect(kept).toHaveBeenCalledTimes(1);

    cancelKept();
    cancelKept();
    session.clear();

    expect(removed).not.toHaveBeenCalled();
    expect(kept).toHaveBeenCalledTimes(1);
  });

  it("dispose 清空视图订阅，之后调用 subscribeView 不抛错也不通知", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const existing = vi.fn();
    session.subscribeView(existing);

    session.dispose();

    const late = vi.fn();
    const cancelLate = session.subscribeView(late);
    expect(() => cancelLate()).not.toThrow();
    session.clear();
    session.markExpired();

    expect(existing).not.toHaveBeenCalled();
    expect(late).not.toHaveBeenCalled();
  });

  it("login / refresh / clear 按具体事件 → change → 视图通知的顺序回调", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const events: string[] = [];
    for (const type of ["login", "refresh", "clear", "change"] as const) {
      session.on(type, () => events.push(type));
    }
    session.subscribeView((view) => events.push(`view:${view.tokenStatus}`));

    session.login({
      accessToken: "a",
      refreshToken: "r",
      expiresIn: 3_600,
    });
    expect(events).toEqual(["login", "change", "view:valid"]);

    events.length = 0;
    session.updateTokens({ expiresIn: 3_600 });
    expect(events).toEqual(["refresh", "change", "view:valid"]);

    events.length = 0;
    session.clear();
    expect(events).toEqual(["clear", "change", "view:anonymous"]);
  });

  it("expire 按 expire → change → 视图通知的顺序回调", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const events: string[] = [];
    session.on("expire", () => events.push("expire"));
    session.on("change", () => events.push("change"));
    session.subscribeView((view) => events.push(`view:${view.tokenStatus}`));

    session.login({ accessToken: "a", expiresIn: 60 });
    events.length = 0;
    vi.advanceTimersByTime(60_000);

    expect(events).toEqual(["expire", "change", "view:expired"]);
  });

  it("invalid 保持 invalid → change → refresh-failed，且不通知视图订阅者", async () => {
    const session = track(
      new Session({
        refreshTimeoutMs: 0,
        refresh: async () => {
          throw Object.assign(new Error("down"), { kind: "network" });
        },
      }),
    );
    session.login({
      accessToken: "a",
      refreshToken: "r",
      expiresIn: 3_600,
    });
    const events: string[] = [];
    session.on("invalid", () => events.push("invalid"));
    session.on("change", () => events.push("change"));
    session.on("refresh-failed", () => events.push("refresh-failed"));
    const viewListener = vi.fn();
    session.subscribeView(viewListener);

    await expect(session.refresh("unauthorized")).rejects.toThrow("down");

    expect(events).toEqual(["invalid", "change", "refresh-failed"]);
    expect(viewListener).not.toHaveBeenCalled();
  });

  it("通知对象运行时冻结，订阅者改写不影响其他订阅者", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const receivedByB: SessionView[] = [];
    const frozenStates: boolean[] = [];
    const mutationResults: boolean[] = [];
    session.subscribeView((view) => {
      frozenStates.push(Object.isFrozen(view));
      // 冻结对象的 Reflect.set 只返回 false，不会抛异常
      mutationResults.push(
        Reflect.set(view, "tokenStatus", "expired", view),
      );
      mutationResults.push(
        Reflect.set(view, "authenticated", false, view),
      );
    });
    session.subscribeView((view) => receivedByB.push(view));

    session.login({ accessToken: "a", expiresIn: 120 });

    expect(frozenStates).toEqual([true]);
    expect(mutationResults).toEqual([false, false]);
    expect(receivedByB).toHaveLength(1);
    expect(receivedByB[0]?.tokenStatus).toBe("valid");
    expect(receivedByB[0]?.authenticated).toBe(true);
  });

  it("订阅者改写尝试不会吞掉后续到期通知", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const statusesByB: string[] = [];
    const mutationResults: boolean[] = [];
    session.subscribeView((view) => {
      mutationResults.push(
        Reflect.set(view, "tokenStatus", "expired", view),
      );
    });
    session.subscribeView((view) => statusesByB.push(view.tokenStatus));

    session.login({ accessToken: "a", expiresIn: 120 });
    vi.advanceTimersByTime(120_000);

    expect(statusesByB).toEqual(["valid", "expiring", "expired"]);
    expect(mutationResults).toEqual([false, false, false]);
  });

  it("回调中同步写入状态时，其余订阅者不会在较新视图之后再收到旧视图", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const viewsA: string[] = [];
    const viewsB: string[] = [];
    session.subscribeView((view) => {
      viewsA.push(view.tokenStatus);
      if (view.tokenStatus === "valid") session.clear();
    });
    session.subscribeView((view) => viewsB.push(view.tokenStatus));

    session.login({ accessToken: "a", expiresIn: 3_600 });

    expect(viewsA).toEqual(["valid", "anonymous"]);
    expect(viewsB).toEqual(["anonymous"]);
  });

  it("回调中新增的视图订阅者不会收到本次通知", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const added = vi.fn();
    session.subscribeView((view) => {
      if (view.tokenStatus === "valid") session.subscribeView(added);
    });

    session.login({ accessToken: "a", expiresIn: 3_600 });

    expect(added).not.toHaveBeenCalled();
  });

  it("同一 listener 重复注册只保留一份回调", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const listener = vi.fn();
    session.subscribeView(listener);
    session.subscribeView(listener);

    session.login({ accessToken: "a", expiresIn: 3_600 });

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("dispose 后传入非法 listener 仍先抛 TypeError", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    session.dispose();

    expect(() => session.subscribeView(null as never)).toThrow(TypeError);
  });
});

describe("Session 视图时间边界调度", () => {
  const BASE = new Date("2026-01-01T00:00:00Z").getTime();

  function start(options: Partial<SessionOptions> = {}): Session {
    vi.useFakeTimers();
    vi.setSystemTime(BASE);
    return track(new Session({ refreshTimeoutMs: 0, ...options }));
  }

  it("accessToken 进入 expiring 与 expired：仅视图通知，到期恰好一次 expire/change/视图", () => {
    const session = start();
    session.login({ accessToken: "a", expiresIn: 3_600 });
    const views: SessionView[] = [];
    const expire = vi.fn();
    const change = vi.fn();
    session.subscribeView((view) => views.push(view));
    session.on("expire", expire);
    session.on("change", change);

    // 阈值边界 = 到期前 60s
    vi.advanceTimersByTime(3_539_999);
    expect(views).toHaveLength(0);
    expect(change).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({
      tokenStatus: "expiring",
      authenticated: true,
    });
    expect(expire).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();

    vi.advanceTimersByTime(59_999);
    expect(views).toHaveLength(1);
    expect(expire).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(expire).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledTimes(1);
    expect(views).toHaveLength(2);
    expect(views[1]).toMatchObject({
      tokenStatus: "expired",
      authenticated: false,
    });
  });

  it("accessToken 仍 valid 时 refreshToken 的 expiring / expired 各只通知一次视图", () => {
    const session = start();
    session.login({
      accessToken: "a",
      refreshToken: "r",
      expiresIn: 7_200,
      refreshExpiresIn: 120,
    });
    const views: SessionView[] = [];
    const expire = vi.fn();
    const change = vi.fn();
    session.subscribeView((view) => views.push(view));
    session.on("expire", expire);
    session.on("change", change);
    expect(session.getRefreshTokenStatus()).toBe("valid");

    vi.advanceTimersByTime(59_999);
    expect(views).toHaveLength(0);

    vi.advanceTimersByTime(1);
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({
      tokenStatus: "valid",
      authenticated: true,
      refreshTokenStatus: "expiring",
    });

    vi.advanceTimersByTime(59_999);
    expect(views).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(views).toHaveLength(2);
    expect(views[1]).toMatchObject({
      tokenStatus: "valid",
      authenticated: true,
      refreshTokenStatus: "expired",
    });
    expect(expire).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();
  });

  it("access 与 refresh 同时进入 expiring、同时到期：各边界只通知一次最新视图", () => {
    const session = start();
    session.login({
      accessToken: "a",
      refreshToken: "r",
      expiresIn: 120,
      refreshExpiresIn: 120,
    });
    const views: SessionView[] = [];
    const expire = vi.fn();
    const change = vi.fn();
    session.subscribeView((view) => views.push(view));
    session.on("expire", expire);
    session.on("change", change);

    vi.advanceTimersByTime(59_999);
    expect(views).toHaveLength(0);

    vi.advanceTimersByTime(1);
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({
      tokenStatus: "expiring",
      authenticated: true,
      refreshTokenStatus: "expiring",
    });
    expect(expire).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();

    vi.advanceTimersByTime(59_999);
    expect(views).toHaveLength(1);
    expect(expire).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(views).toHaveLength(2);
    expect(views[1]).toMatchObject({
      tokenStatus: "expired",
      authenticated: false,
      refreshTokenStatus: "expired",
    });
    expect(expire).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledTimes(1);
  });

  it("重新登录后旧时间边界不再通知，新边界继续生效", () => {
    const session = start();
    session.login({ accessToken: "a", expiresIn: 120 });
    const views: SessionView[] = [];
    const expire = vi.fn();
    const change = vi.fn();
    session.subscribeView((view) => views.push(view));
    session.on("expire", expire);
    session.on("change", change);

    vi.advanceTimersByTime(30_000);
    session.login({ accessToken: "b", expiresIn: 120 });
    expect(views).toHaveLength(1);
    expect(views[0]?.tokenStatus).toBe("valid");

    // 旧 expiring 边界（t=60s）不再通知
    vi.advanceTimersByTime(29_999);
    expect(views).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(views).toHaveLength(1);

    // 新的 expiring 边界（t=90s）通知；旧 expiry（t=120s）不派发 expire
    vi.advanceTimersByTime(60_000);
    expect(views).toHaveLength(2);
    expect(views[1]?.tokenStatus).toBe("expiring");
    expect(expire).not.toHaveBeenCalled();

    // 新的 expiry（t=150s）派发一次 expire
    vi.advanceTimersByTime(30_000);
    expect(views).toHaveLength(3);
    expect(views[2]?.tokenStatus).toBe("expired");
    expect(expire).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledTimes(2);
  });

  it("updateTokens 重排后旧到期边界不再派发 expire 或通知", () => {
    const session = start();
    session.login({ accessToken: "a", expiresIn: 120 });
    const views: SessionView[] = [];
    const expire = vi.fn();
    const change = vi.fn();
    session.subscribeView((view) => views.push(view));
    session.on("expire", expire);
    session.on("change", change);

    vi.advanceTimersByTime(30_000);
    session.updateTokens({ expiresIn: 3_600 });
    expect(views).toHaveLength(1);
    expect(change).toHaveBeenCalledTimes(1);

    // 旧到期点 t=120s
    vi.advanceTimersByTime(90_000);
    expect(views).toHaveLength(1);
    expect(expire).not.toHaveBeenCalled();
    expect(change).toHaveBeenCalledTimes(1);

    // 新阈值边界 t=3_570s
    vi.advanceTimersByTime(3_450_000);
    expect(views).toHaveLength(2);
    expect(views[1]?.tokenStatus).toBe("expiring");
    expect(expire).not.toHaveBeenCalled();
  });

  it("refresh 成功后旧到期边界不再派发 expire 或通知", async () => {
    const session = start({
      refresh: async () => ({ accessToken: "new", expiresIn: 3_600 }),
    });
    session.login({ accessToken: "a", refreshToken: "r", expiresIn: 120 });
    const views: SessionView[] = [];
    const expire = vi.fn();
    const change = vi.fn();
    session.subscribeView((view) => views.push(view));
    session.on("expire", expire);
    session.on("change", change);

    vi.advanceTimersByTime(30_000);
    await session.refresh("proactive");
    expect(views).toHaveLength(1);
    expect(change).toHaveBeenCalledTimes(1);

    // 旧到期点 t=120s
    vi.advanceTimersByTime(90_000);
    expect(views).toHaveLength(1);
    expect(expire).not.toHaveBeenCalled();
    expect(change).toHaveBeenCalledTimes(1);

    // 新阈值边界 t=3_570s
    vi.advanceTimersByTime(3_450_000);
    expect(views).toHaveLength(2);
    expect(views[1]?.tokenStatus).toBe("expiring");
    expect(expire).not.toHaveBeenCalled();
  });

  it("clear 取消旧时间边界并通知一次 anonymous 视图", () => {
    const session = start();
    session.login({
      accessToken: "a",
      refreshToken: "r",
      expiresIn: 120,
      refreshExpiresIn: 240,
    });
    const views: SessionView[] = [];
    const expire = vi.fn();
    const change = vi.fn();
    session.subscribeView((view) => views.push(view));
    session.on("expire", expire);
    session.on("change", change);

    vi.advanceTimersByTime(30_000);
    session.clear();
    expect(views).toHaveLength(1);
    expect(views[0]?.tokenStatus).toBe("anonymous");
    expect(vi.getTimerCount()).toBe(0);

    vi.advanceTimersByTime(300_000);
    expect(views).toHaveLength(1);
    expect(expire).not.toHaveBeenCalled();
    expect(change).toHaveBeenCalledTimes(1);
  });

  it("dispose 清理唯一边界定时器，之后不再通知", () => {
    const session = start();
    session.login({
      accessToken: "a",
      refreshToken: "r",
      expiresIn: 120,
      refreshExpiresIn: 240,
    });
    const views: SessionView[] = [];
    const expire = vi.fn();
    const change = vi.fn();
    session.subscribeView((view) => views.push(view));
    session.on("expire", expire);
    session.on("change", change);
    expect(vi.getTimerCount()).toBe(1);

    session.dispose();
    expect(vi.getTimerCount()).toBe(0);

    vi.advanceTimersByTime(300_000);
    expect(views).toHaveLength(0);
    expect(expire).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();
  });

  it("超过 MAX_TIMEOUT_MS 的长有效期分段续排：不提前通知，到边界才通知", () => {
    const session = start();
    session.login({ accessToken: "a", expiresIn: 30 * 24 * 3_600 });
    const views: SessionView[] = [];
    const expire = vi.fn();
    const change = vi.fn();
    session.subscribeView((view) => views.push(view));
    session.on("expire", expire);
    session.on("change", change);

    vi.advanceTimersByTime(2_147_483_647);
    expect(views).toHaveLength(0);
    expect(expire).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();
    expect(session.getStatus()).toBe("valid");

    // 阈值边界 = 30 天 - 60s
    vi.advanceTimersByTime(2_591_940_000 - 2_147_483_647);
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({
      tokenStatus: "expiring",
      authenticated: true,
    });
    expect(expire).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();

    vi.advanceTimersByTime(60_000);
    expect(views).toHaveLength(2);
    expect(views[1]).toMatchObject({
      tokenStatus: "expired",
      authenticated: false,
    });
    expect(expire).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledTimes(1);
  });

  it("自定义 expiringThresholdMs 同时驱动 access 与 refresh 的内部边界", () => {
    const session = start({ expiringThresholdMs: 10_000 });
    session.login({
      accessToken: "a",
      refreshToken: "r",
      expiresIn: 120,
      refreshExpiresIn: 300,
    });
    const views: SessionView[] = [];
    const expire = vi.fn();
    const change = vi.fn();
    session.subscribeView((view) => views.push(view));
    session.on("expire", expire);
    session.on("change", change);
    expect(session.getStatus()).toBe("valid");
    expect(session.getRefreshTokenStatus()).toBe("valid");

    // access expiring = 到期前 10s（t=110s）
    vi.advanceTimersByTime(109_999);
    expect(views).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({
      tokenStatus: "expiring",
      authenticated: true,
      refreshTokenStatus: "valid",
    });
    expect(change).not.toHaveBeenCalled();

    // access 到期（t=120s）
    vi.advanceTimersByTime(10_000);
    expect(expire).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledTimes(1);
    expect(views).toHaveLength(2);
    expect(views[1]).toMatchObject({
      tokenStatus: "expired",
      authenticated: false,
      refreshTokenStatus: "valid",
    });

    // refresh expiring = 到期前 10s（t=290s），而非默认 60s（t=240s）
    vi.advanceTimersByTime(169_999);
    expect(views).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(views).toHaveLength(3);
    expect(views[2]).toMatchObject({
      tokenStatus: "expired",
      authenticated: false,
      refreshTokenStatus: "expiring",
    });
    expect(change).toHaveBeenCalledTimes(1);

    // refresh 到期（t=300s）
    vi.advanceTimersByTime(9_999);
    expect(views).toHaveLength(3);
    vi.advanceTimersByTime(1);
    expect(views).toHaveLength(4);
    expect(views[3]).toMatchObject({
      tokenStatus: "expired",
      authenticated: false,
      refreshTokenStatus: "expired",
    });
    expect(expire).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledTimes(1);
  });

  it("手动 markExpired 后实际到期点仍通知视图，且不重复派发 expire", () => {
    const session = start();
    session.login({ accessToken: "a", expiresIn: 120 });
    const views: SessionView[] = [];
    const expire = vi.fn();
    const change = vi.fn();
    session.subscribeView((view) => views.push(view));
    session.on("expire", expire);
    session.on("change", change);

    session.markExpired("manual");
    expect(expire).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledTimes(1);
    // 视图字段与登录时完全一致，去重后不重复通知
    expect(views).toHaveLength(0);

    vi.advanceTimersByTime(60_000);
    expect(views).toHaveLength(1);
    expect(views[0]?.tokenStatus).toBe("expiring");

    vi.advanceTimersByTime(60_000);
    expect(views).toHaveLength(2);
    expect(views[1]).toMatchObject({
      tokenStatus: "expired",
      authenticated: false,
    });
    expect(expire).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledTimes(1);
  });

  it("写入时已过期的 accessToken 仍在下一 tick 走 markExpired", () => {
    const session = start();
    const views: SessionView[] = [];
    const expire = vi.fn();
    const change = vi.fn();
    session.subscribeView((view) => views.push(view));
    session.on("expire", expire);
    session.on("change", change);

    session.login({
      accessToken: "a",
      expiresAt: Math.floor(BASE / 1000) - 10,
    });
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({
      tokenStatus: "expired",
      authenticated: false,
    });
    expect(expire).not.toHaveBeenCalled();
    expect(change).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    expect(expire).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledTimes(2);
    // 视图仍是 expired / authenticated=false，不重复通知
    expect(views).toHaveLength(1);
  });

  it("首次 restore 不取消已跨过 expiring 边界但尚未触发的视图定时器", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let now = BASE;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    session.login({ accessToken: "a", expiresIn: 120 });
    const views: SessionView[] = [];
    session.subscribeView((view) => views.push(view));

    // 模拟事件循环阻塞到 expiring 边界之后，原定时器尚未执行
    now = BASE + 70_000;
    await session.restore();

    vi.advanceTimersByTime(60_000);
    expect(views.map((view) => view.tokenStatus)).toContain("expiring");
  });
});

describe("会话边界兜底补充", () => {
  it("构造期校验 isRecoverableError 与 refreshLockName", () => {
    expect(
      () => new Session({ isRecoverableError: 1 as never }),
    ).toThrow(TypeError);
    expect(() => new Session({ refreshLockName: "" })).toThrow(TypeError);
    expect(() => new Session({ refreshLockName: 1 as never })).toThrow(
      TypeError,
    );
  });

  it("crypto.randomUUID 不可用时生成兜底 sessionId", () => {
    vi.stubGlobal("crypto", {});
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    session.login({ accessToken: "a", expiresIn: 3_600 });

    expect(session.getSessionId()).toMatch(/^[0-9a-z]+-[0-9a-z]+$/);
  });

  it("restore 读取 cookieProbe 抛错时按默认选项处理", async () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const options = Object.defineProperty({}, "cookieProbe", {
      get() {
        throw new Error("cookieProbe getter boom");
      },
    });

    const result = await session.restore(options);

    expect(result.status).toBe("anonymous");
    expect(result.authenticated).toBe(false);
  });

  it("已水合后再次 restore 不重复读取存储", async () => {
    const read = vi.fn(() => ({
      accessToken: "a",
      tokenType: "Bearer",
      expiresAt: nowSec() + 3_600,
      version: 1,
    }));
    const session = track(
      new Session({
        storage: { read, write: vi.fn() },
        refreshTimeoutMs: 0,
      }),
    );

    await session.restore();
    const second = await session.restore();

    expect(read).toHaveBeenCalledTimes(1);
    expect(second.status).toBe("authenticated");
  });

  it("空会话收到跨 tab 清空通知时不派发 clear", async () => {
    const { storage, emit } = controllableStorage(null);
    const session = track(new Session({ storage, refreshTimeoutMs: 0 }));
    const clear = vi.fn();
    session.on("clear", clear);
    await session.restore();

    emit(null);

    expect(clear).not.toHaveBeenCalled();
  });

  it("setTokens 的 options 读取抛错时回退默认事件类型", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const login = vi.fn();
    session.on("login", login);
    const options = Object.defineProperty({}, "event", {
      get() {
        throw new Error("options getter boom");
      },
    });

    session.setTokens({ accessToken: "a", expiresIn: 3_600 }, options as never);

    expect(login).toHaveBeenCalledTimes(1);
  });

  it("updateTokens 显式传空 accessToken 时拒绝写入", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    session.login({ accessToken: "a", expiresIn: 3_600 });

    expect(() => session.updateTokens({ accessToken: "" })).toThrow(
      "updateTokens requires existing token",
    );
    expect(session.getAccessToken()).toBe("a");
  });

  it("markExpired 对同一 token 只派发一次 expire", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const expire = vi.fn();
    session.on("expire", expire);
    session.login({ accessToken: "a", expiresIn: 3_600 });

    session.markExpired();
    session.markExpired();

    expect(expire).toHaveBeenCalledTimes(1);
  });

  it("storage.write 同步抛错时静默降级，不影响内存状态", () => {
    const storage: SessionStorage = {
      read: () => null,
      write: () => {
        throw new Error("QuotaExceeded");
      },
    };
    const session = track(new Session({ storage, refreshTimeoutMs: 0 }));

    expect(() =>
      session.login({ accessToken: "a", expiresIn: 3_600 }),
    ).not.toThrow();
    expect(session.getAccessToken()).toBe("a");
  });

  it("通知过程中取消其他视图订阅后，其不再收到本次旧视图", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    const receivedByB: SessionView[] = [];
    let cancelB!: () => void;
    session.subscribeView(() => {
      cancelB();
    });
    cancelB = session.subscribeView((view) => receivedByB.push(view));

    session.login({ accessToken: "a", expiresIn: 3_600 });

    expect(receivedByB).toHaveLength(0);
  });

  it("刷新抛出属性读取抛错的 Proxy 错误时仍派发 refresh-failed", async () => {
    const hostile = new Proxy(
      {},
      {
        get() {
          throw new Error("proxy getter boom");
        },
      },
    );
    const session = track(
      new Session({
        refreshTimeoutMs: 0,
        refresh: async () => {
          throw hostile;
        },
      }),
    );
    session.login({
      accessToken: "a",
      refreshToken: "r",
      expiresAt: nowSec() - 10,
    });
    const payloads: SessionEventPayload[] = [];
    session.on("refresh-failed", (payload) => payloads.push(payload));

    await expect(session.refresh("unauthorized")).rejects.toBe(hostile);

    expect(payloads).toHaveLength(1);
    expect(payloads[0]?.error).toBe(hostile);
    expect(payloads[0]?.recoverable).toBe(false);
  });

  it("刷新错误读取 kind 抛错时 recoverable 判为 false", async () => {
    const hostile = Object.defineProperty(new Error("boom"), "kind", {
      get() {
        throw new Error("kind getter boom");
      },
    });
    const session = track(
      new Session({
        refreshTimeoutMs: 0,
        refresh: async () => {
          throw hostile;
        },
      }),
    );
    session.login({
      accessToken: "a",
      refreshToken: "r",
      expiresAt: nowSec() - 10,
    });
    const payloads: SessionEventPayload[] = [];
    session.on("refresh-failed", (payload) => payloads.push(payload));

    await expect(session.refresh("unauthorized")).rejects.toBe(hostile);
    expect(payloads[0]?.recoverable).toBe(false);
  });

  it("navigator.locks 读取抛错时降级为无锁刷新", async () => {
    vi.stubGlobal(
      "navigator",
      Object.defineProperty({}, "locks", {
        get() {
          throw new Error("locks getter boom");
        },
      }),
    );
    const shared = createSharedSessionStorage();
    const refreshImpl = vi.fn(async () => ({
      accessToken: "fresh",
      expiresIn: 3_600,
    }));
    const session = track(
      new Session({
        storage: shared.storage,
        refresh: refreshImpl,
        refreshTimeoutMs: 0,
      }),
    );
    session.login({ accessToken: "old", refreshToken: "r", expiresIn: 3_600 });

    await session.refresh("unauthorized");

    expect(refreshImpl).toHaveBeenCalledTimes(1);
    expect(session.getAccessToken()).toBe("fresh");
  });

  it("锁内存储快照的 accessToken 已过期时不采纳，仍执行刷新", async () => {
    vi.stubGlobal("navigator", { locks: createFakeLockManager() });
    const shared = createSharedSessionStorage();
    const refreshImpl = vi.fn(async () => ({
      accessToken: "fresh",
      expiresIn: 3_600,
    }));
    const session = track(
      new Session({
        storage: shared.storage,
        refresh: refreshImpl,
        refreshTimeoutMs: 0,
      }),
    );
    session.login({ accessToken: "old", refreshToken: "r", expiresIn: 3_600 });
    const base = shared.current();
    if (!base) throw new Error("登录后存储中应存在快照");
    shared.storage.write({
      ...base,
      accessToken: "stale",
      expiresAt: nowSec() - 60,
      version: base.version + 1000,
    });

    await session.refresh("unauthorized");

    expect(refreshImpl).toHaveBeenCalledTimes(1);
    expect(session.getAccessToken()).toBe("fresh");
  });

  it("锁内刷新失败时派发一次 refresh-failed 并拒绝", async () => {
    vi.stubGlobal("navigator", { locks: createFakeLockManager() });
    const shared = createSharedSessionStorage();
    const session = track(
      new Session({
        storage: shared.storage,
        refresh: async () => {
          throw new Error("refresh down");
        },
        refreshTimeoutMs: 0,
      }),
    );
    session.login({ accessToken: "old", refreshToken: "r", expiresIn: 3_600 });
    const failed = vi.fn();
    session.on("refresh-failed", failed);

    await expect(session.refresh("unauthorized")).rejects.toThrow(
      "refresh down",
    );

    expect(failed).toHaveBeenCalledTimes(1);
  });

  it("锁 API 在回调后抛错时按刷新失败处理", async () => {
    const locks = {
      async request(
        _name: string,
        _options: unknown,
        callback: (lock: unknown) => Promise<unknown>,
      ): Promise<unknown> {
        await callback(undefined);
        throw new Error("lock api boom");
      },
    };
    vi.stubGlobal("navigator", { locks });
    const shared = createSharedSessionStorage();
    const session = track(
      new Session({
        storage: shared.storage,
        refresh: async () => ({ accessToken: "fresh", expiresIn: 3_600 }),
        refreshTimeoutMs: 0,
      }),
    );
    session.login({ accessToken: "old", refreshToken: "r", expiresIn: 3_600 });

    await expect(session.refresh("unauthorized")).rejects.toThrow(
      "lock api boom",
    );
  });

  it("等待锁期间会话版本已变化时直接返回当前快照，不发起刷新", async () => {
    let releaseLock!: () => void;
    const lockGate = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    const locks = {
      async request(
        _name: string,
        _options: unknown,
        callback: (lock: unknown) => Promise<unknown>,
      ): Promise<unknown> {
        await lockGate;
        return callback(undefined);
      },
    };
    vi.stubGlobal("navigator", { locks });
    const storageListeners: Array<(value: TokenSnapshot | null) => void> = [];
    const storage: SessionStorage = {
      read: () => null,
      write: vi.fn(),
      subscribe: (listener) => {
        storageListeners.push(listener);
        return () => {};
      },
    };
    const refreshImpl = vi.fn(async () => ({
      accessToken: "new",
      expiresIn: 3_600,
    }));
    const session = track(
      new Session({
        storage,
        refresh: refreshImpl,
        refreshTimeoutMs: 0,
      }),
    );
    session.login({ accessToken: "a", refreshToken: "r", expiresIn: 3_600 });
    await session.restore();

    const refreshing = session.refresh("unauthorized");
    for (const listener of storageListeners) {
      listener({
        accessToken: "external",
        refreshToken: "external-r",
        tokenType: "Bearer",
        expiresAt: nowSec() + 3_600,
        version: session.getVersion() + 100,
      });
    }
    releaseLock();
    await refreshing;

    expect(refreshImpl).not.toHaveBeenCalled();
    expect(session.getAccessToken()).toBe("external");
  });
});

describe("安全加固：版本上界与敏感文本告警", () => {
  it("持久化快照 version 为 MAX_VALUE 时回落到安全版本，跨 tab 同步仍可生效", async () => {
    const store = controllableStorage({
      accessToken: "T1",
      tokenType: "Bearer",
      expiresAt: nowSec() + 3_600,
      version: Number.MAX_VALUE,
    });
    const session = track(new Session({ storage: store.storage, refreshTimeoutMs: 0 }));

    await session.restore();
    expect(session.getVersion()).toBeLessThan(Number.MAX_SAFE_INTEGER);

    const beforeLogin = session.getVersion();
    session.login({
      accessToken: "T1",
      refreshToken: "rt",
      expiresIn: 3_600,
    });
    expect(beforeLogin).toBeLessThan(Number.MAX_SAFE_INTEGER);
    expect(session.getVersion()).toBeGreaterThan(beforeLogin);

    store.emit({
      accessToken: "T2",
      tokenType: "Bearer",
      expiresAt: nowSec() + 3_600,
      version: Date.now() + 1_000_000_000,
    });

    expect(session.getAccessToken()).toBe("T2");
  });

  it("setTokens 遇到含控制字符的 token / tokenType 时告警但仍写入会话", () => {
    resetDevWarnings();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const session = track(new Session({ refreshTimeoutMs: 0 }));

    session.setTokens({ accessToken: "tok\r\nX-Inj: 1", expiresIn: 60 });

    expect(session.getAccessToken()).toBe("tok\r\nX-Inj: 1");
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("Token or tokenType contains control characters"),
    );
  });
});

describe("会话标识与版本机制（sessionId / version）", () => {
  it("updateTokens 与默认事件的重复 setTokens 沿用 sessionId，clear 后重新写入生成新值", () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));

    session.login({ accessToken: "a", expiresIn: 3_600 });
    const first = session.getSessionId();
    expect(typeof first).toBe("string");
    expect(first).toBeTruthy();

    session.updateTokens({ expiresIn: 1_800 });
    expect(session.getSessionId()).toBe(first);

    // 不传 event 且此前已有 accessToken：按 refresh 处理，沿用 sessionId
    session.setTokens({ accessToken: "b", expiresIn: 3_600 });
    expect(session.getSessionId()).toBe(first);

    session.clear();
    expect(session.getSessionId()).toBeUndefined();
    expect(session.getViewState().sessionId).toBeUndefined();

    // 匿名声明的 setTokens 按 login 处理，生成新的会话标识
    session.setTokens({ accessToken: "c", expiresIn: 3_600 });
    expect(session.getSessionId()).toBeTruthy();
    expect(session.getSessionId()).not.toBe(first);
  });

  it("关闭页面后重新恢复：token 有效或经 refresh 续期都保留 sessionId，刷新会推进 version", async () => {
    const validStorage: SessionStorage = {
      read: () =>
        snapshot({
          accessToken: "a",
          refreshToken: "r",
          sessionId: "sid-persisted",
          version: 5,
        }),
      write: vi.fn(),
    };
    const validSession = track(
      new Session({ storage: validStorage, refreshTimeoutMs: 0 }),
    );

    const validResult = await validSession.restore();

    expect(validResult).toMatchObject({
      status: "authenticated",
      refresh: "not-needed",
    });
    expect(validSession.getSessionId()).toBe("sid-persisted");
    expect(validSession.getVersion()).toBe(5);

    const refresh = vi.fn(async () => ({
      accessToken: "refreshed",
      expiresIn: 3_600,
    }));
    const expiredStorage: SessionStorage = {
      read: () =>
        snapshot({
          accessToken: "old",
          refreshToken: "rt",
          expiresAt: nowSec() - 10,
          sessionId: "sid-persisted",
          version: 5,
        }),
      write: vi.fn(),
    };
    const refreshedSession = track(
      new Session({ storage: expiredStorage, refresh, refreshTimeoutMs: 0 }),
    );

    const refreshResult = await refreshedSession.restore();

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refreshResult).toMatchObject({
      status: "refreshed",
      refresh: "succeeded",
    });
    expect(refreshedSession.getAccessToken()).toBe("refreshed");
    expect(refreshedSession.getSessionId()).toBe("sid-persisted");
    expect(refreshedSession.getVersion()).toBeGreaterThan(5);
  });

  it("separate 策略仅从独立 refresh key 恢复时补发新的 sessionId", async () => {
    const store = createFakeStorage();
    const storage = createSessionStorage({
      key: "auth",
      storage: store,
      strategy: "separate",
    });
    storage.write(
      snapshot({
        accessToken: "old",
        refreshToken: "rt",
        sessionId: "sid-old",
        version: 7,
      }),
    );
    // 模拟主 key 过期 / 丢失，只剩独立 refresh key
    store.removeItem("auth");

    const refresh = vi.fn(async (_refreshToken: string | undefined) => ({
      accessToken: "fresh",
      expiresIn: 3_600,
    }));
    const session = track(
      new Session({ storage, refresh, refreshTimeoutMs: 0 }),
    );

    const result = await session.restore();

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh.mock.calls[0]?.[0]).toBe("rt");
    expect(result.status).toBe("refreshed");
    expect(session.getSessionId()).toBeTruthy();
    expect(session.getSessionId()).not.toBe("sid-old");
    // 刷新沿用补发的新值，不再次更换
    expect(session.getSessionId()).toBe(session.getViewState().sessionId);
  });

  it("跨 tab 共享同一 sessionId：登录、切号同步为新值，登出清除", async () => {
    const shared = createSharedSessionStorage();
    const tabA = track(
      new Session({ storage: shared.storage, refreshTimeoutMs: 0 }),
    );
    const tabB = track(
      new Session({ storage: shared.storage, refreshTimeoutMs: 0 }),
    );
    await Promise.all([tabA.restore(), tabB.restore()]);

    tabA.login({ accessToken: "a1", refreshToken: "r1", expiresIn: 3_600 });
    shared.emit();
    const first = tabA.getSessionId();
    expect(first).toBeTruthy();
    expect(tabB.getSessionId()).toBe(first);

    tabA.login({ accessToken: "a2", refreshToken: "r2", expiresIn: 3_600 });
    shared.emit();
    const second = tabA.getSessionId();
    expect(second).toBeTruthy();
    expect(second).not.toBe(first);
    expect(tabB.getSessionId()).toBe(second);

    tabA.logout();
    shared.emit();
    expect(tabA.getSessionId()).toBeUndefined();
    expect(tabB.getSessionId()).toBeUndefined();
  });
});

describe("业务场景：基于 sessionId 的身份隔离", () => {
  it("subscribeView 比较 sessionId 可识别登录、切号、登出，同会话刷新不误判", async () => {
    const refresh = vi.fn(async () => ({
      accessToken: "refreshed",
      expiresIn: 3_600,
    }));
    const session = track(
      new Session({ refreshTimeoutMs: 0, refresh }),
    );
    let current = session.getViewState().sessionId;
    const transitions: Array<[string | undefined, string | undefined]> = [];
    const stop = session.subscribeView((view) => {
      if (view.sessionId === current) return;
      transitions.push([current, view.sessionId]);
      current = view.sessionId;
    });

    session.login({ accessToken: "u1", refreshToken: "r1", expiresIn: 3_600 });
    const id1 = session.getSessionId();

    // 同会话刷新：sessionId 不变，不应被业务识别为切换账号
    await session.refresh("unauthorized");
    expect(session.getSessionId()).toBe(id1);
    expect(transitions).toHaveLength(1);

    session.login({ accessToken: "u2", refreshToken: "r2", expiresIn: 3_600 });
    const id2 = session.getSessionId();
    session.logout();
    session.login({ accessToken: "u3", refreshToken: "r3", expiresIn: 3_600 });
    const id3 = session.getSessionId();
    stop();

    expect(id2).not.toBe(id1);
    expect(id3).not.toBe(id2);
    expect(id3).not.toBe(id1);
    expect(transitions).toEqual([
      [undefined, id1],
      [id1, id2],
      [id2, undefined],
      [undefined, id3],
    ]);
  });

  it("强关联身份的异步操作：切号后丢弃旧账号结果，同会话刷新仍可应用", async () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    let identityEpoch = 0;
    let lastSessionId = session.getViewState().sessionId;
    const stop = session.subscribeView((view) => {
      if (view.sessionId !== lastSessionId) {
        lastSessionId = view.sessionId;
        identityEpoch += 1;
      }
    });

    const applied: string[] = [];
    async function runForCurrentIdentity(pending: Promise<string>) {
      const startedEpoch = identityEpoch;
      const result = await pending;
      if (startedEpoch !== identityEpoch) return "stale";
      applied.push(result);
      return "applied";
    }

    session.login({ accessToken: "u1", expiresIn: 3_600 });
    const firstTask = deferred<string>();
    const firstRun = runForCurrentIdentity(firstTask.promise);

    // 任务进行中切换账号
    session.login({ accessToken: "u2", expiresIn: 3_600 });
    firstTask.resolve("report-for-u1");
    await expect(firstRun).resolves.toBe("stale");
    expect(applied).toEqual([]);

    const secondTask = deferred<string>();
    const secondRun = runForCurrentIdentity(secondTask.promise);

    // 同会话续期：sessionId 不变，进行中的任务结果仍属于当前账号
    const beforeRefresh = session.getViewState();
    session.setTokens(
      { accessToken: "u2-renewed", expiresIn: 3_600 },
      { event: "refresh" },
    );
    expect(session.getSessionId()).toBe(beforeRefresh.sessionId);
    secondTask.resolve("report-for-u2");
    await expect(secondRun).resolves.toBe("applied");
    expect(applied).toEqual(["report-for-u2"]);

    stop();
  });

  it("匿名发起、期间登录又登出：sessionId 回到 undefined，业务身份纪元仍丢弃旧结果", async () => {
    const session = track(new Session({ refreshTimeoutMs: 0 }));
    let identityEpoch = 0;
    let lastSessionId = session.getViewState().sessionId;
    const stop = session.subscribeView((view) => {
      if (view.sessionId !== lastSessionId) {
        lastSessionId = view.sessionId;
        identityEpoch += 1;
      }
    });

    const applied: string[] = [];
    async function runForCurrentIdentity(pending: Promise<string>) {
      const startedEpoch = identityEpoch;
      const result = await pending;
      if (startedEpoch !== identityEpoch) return "stale";
      applied.push(result);
      return "applied";
    }

    const anonymousIdAtStart = session.getSessionId();
    const startedEpoch = identityEpoch;
    const pending = deferred<string>();
    const running = runForCurrentIdentity(pending.promise);

    session.login({ accessToken: "u1", expiresIn: 3_600 });
    session.logout();
    expect(session.getSessionId()).toBe(anonymousIdAtStart);
    expect(identityEpoch).toBe(startedEpoch + 2);

    pending.resolve("anonymous-report");
    await expect(running).resolves.toBe("stale");

    // 直接比较 sessionId 会误判为同一身份（undefined === undefined），身份纪元可识别往返
    expect(session.getSessionId()).toBe(anonymousIdAtStart);
    expect(applied).toEqual([]);
    stop();
  });

  it("跨 tab 切号时另一 tab 的 subscribeView 也能观察到 sessionId 变化", async () => {
    const shared = createSharedSessionStorage();
    const tabA = track(
      new Session({ storage: shared.storage, refreshTimeoutMs: 0 }),
    );
    const tabB = track(
      new Session({ storage: shared.storage, refreshTimeoutMs: 0 }),
    );
    await Promise.all([tabA.restore(), tabB.restore()]);

    let current = tabB.getViewState().sessionId;
    const changed: Array<string | undefined> = [];
    const stop = tabB.subscribeView((view) => {
      if (view.sessionId === current) return;
      changed.push(view.sessionId);
      current = view.sessionId;
    });

    tabA.login({ accessToken: "a1", refreshToken: "r1", expiresIn: 3_600 });
    shared.emit();
    const first = tabA.getSessionId();

    tabA.login({ accessToken: "a2", refreshToken: "r2", expiresIn: 3_600 });
    shared.emit();
    const second = tabA.getSessionId();

    tabA.logout();
    shared.emit();
    stop();

    expect(first).toBeTruthy();
    expect(second).not.toBe(first);
    expect(changed).toEqual([first, second, undefined]);
  });
});
