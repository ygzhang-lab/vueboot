import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthTokens } from "../types";
import type { SessionView } from "../index";
import { Session } from "../session";
import { createSessionStorage } from "../storage";
import { createFakeStorage } from "./helpers";

function createSession(
  options: {
    refresh?: (refreshToken: string | undefined) => Promise<AuthTokens>;
    storage?: ReturnType<typeof createSessionStorage> | null;
    cookieMode?: boolean;
  } = {},
) {
  return new Session({
    storage: options.storage ?? null,
    cookieMode: options.cookieMode,
    refreshTimeoutMs: 0,
    refresh: options.refresh
      ? (refreshToken) => options.refresh!(refreshToken)
      : undefined,
  });
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Session 状态与事件", () => {
  it("login 写入 token 并派发 login → change", () => {
    const session = createSession();
    const events: string[] = [];
    session.on("login", (payload) => events.push(`${payload.type}:${payload.snapshot.accessToken}`));
    session.on("change", (payload) => events.push(payload.type));

    session.login({ accessToken: "a", refreshToken: "r", expiresIn: 3_600 });

    expect(session.getAccessToken()).toBe("a");
    expect(session.getStatus()).toBe("valid");
    expect(session.isAuthenticated()).toBe(true);
    expect(events).toEqual(["login:a", "change"]);
  });

  it("缺少 accessToken 时拒绝写入", () => {
    const session = createSession();
    expect(() =>
      session.setTokens({ accessToken: "" } as AuthTokens),
    ).toThrow("[session] accessToken is required");
  });

  it("expiresAt 优先级高于 expiresIn", () => {
    const session = createSession();
    const expiresAt = Math.floor(Date.now() / 1000) + 100;
    session.login({ accessToken: "a", expiresIn: 3_600, expiresAt });
    expect(session.getSnapshot().expiresAt).toBe(expiresAt);
  });

  it("refreshToken 独立有效期：refreshExpiresIn / refreshExpiresAt", () => {
    const session = createSession();
    const now = Math.floor(Date.now() / 1000);

    session.login({
      accessToken: "a",
      refreshToken: "r",
      expiresIn: 60,
      refreshExpiresIn: 3_600,
    });

    const snapshot = session.getSnapshot();
    expect(snapshot.refreshToken).toBe("r");
    expect(snapshot.refreshExpiresAt).toBeGreaterThanOrEqual(now + 3_590);
    expect(session.getRefreshTokenStatus()).toBe("valid");

    session.login({
      accessToken: "b",
      refreshToken: "r2",
      refreshExpiresAt: now + 100,
    });
    expect(session.getSnapshot().refreshExpiresAt).toBe(now + 100);
  });

  it("refreshToken 轮换未给过期时间时清空旧值，不轮换时保留", () => {
    const session = createSession();
    session.login({
      accessToken: "a",
      refreshToken: "r1",
      expiresIn: 3_600,
      refreshExpiresIn: 3_600,
    });
    const original = session.getSnapshot().refreshExpiresAt;
    expect(original).toBeDefined();

    // accessToken 续期、refreshToken 不变 → 保留 refresh 过期时间
    session.updateTokens({ expiresIn: 1_800 });
    expect(session.getSnapshot().refreshExpiresAt).toBe(original);

    // 轮换 refreshToken 但后端没给新的过期时间 → 旧值不能沿用
    session.setTokens(
      { accessToken: "b", refreshToken: "r2", expiresIn: 3_600 },
      { event: "refresh" },
    );
    expect(session.getSnapshot().refreshExpiresAt).toBeUndefined();
  });

  it("refreshToken 过期后直接失败，不发起刷新请求", async () => {
    const refresh = vi.fn(async () => ({ accessToken: "new", expiresIn: 3_600 }));
    const session = createSession({ refresh });
    session.login({
      accessToken: "a",
      refreshToken: "r",
      expiresIn: 3_600,
      refreshExpiresAt: Math.floor(Date.now() / 1000) - 1,
    });
    const invalid = vi.fn();
    session.on("invalid", invalid);

    await expect(session.refresh("unauthorized")).rejects.toThrow(
      "Refresh token has expired",
    );

    expect(refresh).not.toHaveBeenCalled();
    expect(invalid).toHaveBeenCalledTimes(1);
    expect(session.getRefreshTokenStatus()).toBe("expired");
  });

  it("非法的 expiresAt / expiresIn 会被丢弃，避免 NaN 调度", () => {
    const session = createSession();
    session.login({ accessToken: "a", expiresAt: Number.NaN, expiresIn: Number.NaN });
    expect(session.getSnapshot().expiresAt).toBeUndefined();
    expect(session.getStatus()).toBe("unknown");
  });

  it("anonymous / expired / unknown 状态判定", () => {
    const session = createSession();
    expect(session.getStatus()).toBe("anonymous");

    session.login({ accessToken: "a" });
    expect(session.getStatus()).toBe("unknown");

    session.updateTokens({ expiresAt: Math.floor(Date.now() / 1000) - 1 });
    expect(session.getStatus()).toBe("expired");
    expect(session.isAuthenticated()).toBe(false);
  });

  it("临近过期进入 expiring 并视为已登录", () => {
    const session = createSession();
    session.login({ accessToken: "a", expiresIn: 10 });
    expect(session.getStatus()).toBe("expiring");
    expect(session.isExpiringSoon()).toBe(true);
    expect(session.isAuthenticated()).toBe(true);
  });

  it("logout 清空并派发 clear", () => {
    const session = createSession();
    session.login({ accessToken: "a" });
    const cleared: string[] = [];
    session.on("clear", (payload) => cleared.push(payload.reason ?? ""));

    session.logout();

    expect(cleared).toEqual(["logout"]);
    expect(session.getAccessToken()).toBeUndefined();
    expect(session.getStatus()).toBe("anonymous");
  });

  it("过期调度在 expiresAt 到达时派发 expire（只一次）", () => {
    vi.useFakeTimers();
    const session = createSession();
    const expired = vi.fn();
    session.on("expire", expired);

    session.login({ accessToken: "a", expiresIn: 1 });
    vi.advanceTimersByTime(1_500);
    vi.advanceTimersByTime(60_000);

    expect(expired).toHaveBeenCalledTimes(1);
  });
});

describe("Session 只读视图", () => {
  function expectViewMatchesGetters(session: Session): SessionView {
    const view = session.getViewState();
    const snapshot = session.getSnapshot();
    expect(view.tokenStatus).toBe(session.getStatus());
    expect(view.authenticated).toBe(session.isAuthenticated());
    expect(view.refreshTokenStatus).toBe(session.getRefreshTokenStatus());
    expect(view.expiresAt).toBe(snapshot.expiresAt);
    expect(view.refreshExpiresAt).toBe(snapshot.refreshExpiresAt);
    expect(view.version).toBe(session.getVersion());
    expect(view.sessionId).toBe(session.getSessionId());
    expect(view).not.toHaveProperty("accessToken");
    expect(view).not.toHaveProperty("refreshToken");
    return view;
  }

  it("anonymous 状态返回不含凭据的视图", () => {
    const session = createSession();

    const view = expectViewMatchesGetters(session);

    expect(view).toEqual({
      tokenStatus: "anonymous",
      authenticated: false,
      refreshTokenStatus: "missing",
      expiresAt: undefined,
      refreshExpiresAt: undefined,
      version: 0,
      sessionId: undefined,
    });
    expect(Object.keys(view)).not.toContain("accessToken");
    expect(Object.keys(view)).not.toContain("refreshToken");
  });

  it("仅有 accessToken 时返回对应状态与过期时间", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-01-01T00:00:00.000Z"));
    const session = createSession();
    session.login({ accessToken: "a", expiresIn: 3_600 });

    const view = expectViewMatchesGetters(session);

    expect(view).toMatchObject({
      tokenStatus: "valid",
      authenticated: true,
      refreshTokenStatus: "missing",
      expiresAt: Math.floor(Date.now() / 1000) + 3_600,
      refreshExpiresAt: undefined,
      version: session.getVersion(),
    });
    expect(view.sessionId).toEqual(expect.any(String));
  });

  it("仅有 refreshToken 时返回对应状态与过期时间", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-01-01T00:00:00.000Z"));
    const now = Math.floor(Date.now() / 1000);
    const storage = createFakeStorage();
    const adapter = createSessionStorage({ key: "auth", storage });
    adapter.write({
      refreshToken: "r",
      tokenType: "Bearer",
      refreshExpiresAt: now + 3_600,
      version: 1,
    });
    const session = createSession({ storage: adapter });

    await session.restore();
    const view = expectViewMatchesGetters(session);

    expect(view).toMatchObject({
      tokenStatus: "expired",
      authenticated: false,
      refreshTokenStatus: "valid",
      expiresAt: undefined,
      refreshExpiresAt: now + 3_600,
      version: session.getVersion(),
    });
    expect(view.sessionId).toEqual(expect.any(String));
  });

  it("expiring 状态与 getStatus / isAuthenticated 一致", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-01-01T00:00:00.000Z"));
    const session = createSession();
    session.login({ accessToken: "a", expiresIn: 10 });

    const view = expectViewMatchesGetters(session);

    expect(view).toMatchObject({
      tokenStatus: "expiring",
      authenticated: true,
      refreshTokenStatus: "missing",
      expiresAt: Math.floor(Date.now() / 1000) + 10,
      refreshExpiresAt: undefined,
      version: session.getVersion(),
    });
    expect(view.sessionId).toEqual(expect.any(String));
  });

  it("Date.now 跨过 expiresAt 边界时仍由同一次 token 状态采样派生视图", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-01-01T00:00:00.000Z"));
    const session = createSession();
    session.login({ accessToken: "a", expiresIn: 120 });
    const expiresAt = session.getSnapshot().expiresAt!;
    vi.spyOn(Date, "now")
      .mockReturnValueOnce(expiresAt * 1000 - 1)
      .mockReturnValue(expiresAt * 1000 + 1);

    const view = session.getViewState();

    expect(view).toMatchObject({
      tokenStatus: "expiring",
      authenticated: true,
      refreshTokenStatus: "missing",
      expiresAt,
      refreshExpiresAt: undefined,
    });
  });

  it("expired 状态与 getStatus / isAuthenticated 一致", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-01-01T00:00:00.000Z"));
    const now = Math.floor(Date.now() / 1000);
    const session = createSession();
    session.login({ accessToken: "a", expiresAt: now - 1 });

    const view = expectViewMatchesGetters(session);

    expect(view).toMatchObject({
      tokenStatus: "expired",
      authenticated: false,
      refreshTokenStatus: "missing",
      expiresAt: now - 1,
      refreshExpiresAt: undefined,
      version: session.getVersion(),
    });
    expect(view.sessionId).toEqual(expect.any(String));
  });

  it("每次调用返回新对象，修改返回值不影响会话与后续视图", () => {
    const session = createSession();
    session.login({ accessToken: "a", refreshToken: "r", expiresIn: 3_600 });

    const first = expectViewMatchesGetters(session);
    const second = session.getViewState();
    expect(second).not.toBe(first);
    const original = { ...second };

    Object.assign(first, {
      tokenStatus: "anonymous",
      authenticated: false,
      refreshTokenStatus: "missing",
      expiresAt: 0,
      refreshExpiresAt: 0,
      version: 999,
      sessionId: "changed",
      accessToken: "leaked",
      refreshToken: "leaked",
    });

    expect(second).toEqual(original);
    expect(session.getAccessToken()).toBe("a");
    expect(session.getRefreshToken()).toBe("r");
    expect(expectViewMatchesGetters(session)).toEqual(original);
  });
});

describe("Session 持久化与恢复", () => {
  it("登录后落盘，登出后删除", () => {
    const storage = createFakeStorage();
    const adapter = createSessionStorage({ key: "auth", storage });
    const session = createSession({ storage: adapter });

    session.login({ accessToken: "a", refreshToken: "r", expiresIn: 3_600 });
    expect(adapter.read()).toMatchObject({ accessToken: "a", refreshToken: "r" });

    session.logout();
    expect(adapter.read()).toBeNull();
  });

  it("restore 从存储水合并返回 authenticated", async () => {
    const storage = createFakeStorage();
    const adapter = createSessionStorage({ key: "auth", storage });
    adapter.write({
      accessToken: "stored",
      tokenType: "Bearer",
      expiresAt: Math.floor(Date.now() / 1000) + 3_600,
      version: 1,
    });
    const session = createSession({ storage: adapter });
    const hydrated = vi.fn();
    session.on("hydrate", hydrated);

    const result = await session.restore();

    expect(hydrated).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      status: "authenticated",
      refresh: "not-needed",
      authenticated: true,
    });
    expect(session.getAccessToken()).toBe("stored");
  });

  it("expiring 时 restore 触发 bootstrap 刷新", async () => {
    const refresh = vi.fn(async () => ({ accessToken: "fresh", expiresIn: 3_600 }));
    const storage = createFakeStorage();
    const adapter = createSessionStorage({ key: "auth", storage });
    adapter.write({
      accessToken: "old",
      refreshToken: "r",
      tokenType: "Bearer",
      expiresAt: Math.floor(Date.now() / 1000) + 5,
      version: 1,
    });
    const session = createSession({ refresh, storage: adapter });

    const result = await session.restore();

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      status: "refreshed",
      refresh: "succeeded",
      authenticated: true,
    });
    expect(session.getAccessToken()).toBe("fresh");
  });

  it("刷新失败返回 expired 且保留 refreshToken", async () => {
    const storage = createFakeStorage();
    const adapter = createSessionStorage({ key: "auth", storage });
    adapter.write({
      accessToken: "old",
      refreshToken: "keep-me",
      tokenType: "Bearer",
      expiresAt: Math.floor(Date.now() / 1000) - 1,
      version: 1,
    });
    const session = createSession({
      refresh: async () => {
        throw new Error("network");
      },
      storage: adapter,
    });

    const result = await session.restore();

    expect(result).toMatchObject({
      status: "expired",
      refresh: "failed",
      authenticated: false,
    });
    expect(session.getRefreshToken()).toBe("keep-me");
  });

  it("cookie 模式匿名时 probe 会尝试刷新", async () => {
    const refresh = vi.fn(async () => ({ accessToken: "cookie", expiresIn: 3_600 }));
    const session = createSession({ refresh, cookieMode: true });

    const result = await session.probe();

    expect(refresh).toHaveBeenCalledWith(undefined);
    expect(result).toMatchObject({
      status: "refreshed",
      refresh: "succeeded",
      authenticated: true,
    });
  });

  it("非 cookie 模式匿名 probe 不发起刷新", async () => {
    const refresh = vi.fn(async () => ({ accessToken: "x", expiresIn: 60 }));
    const session = createSession({ refresh });

    const result = await session.probe();

    expect(refresh).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      status: "anonymous",
      refresh: "not-needed",
      authenticated: false,
    });
  });
});

describe("Session 刷新编排", () => {
  it("并发刷新只执行一次", async () => {
    let resolveRefresh: (tokens: AuthTokens) => void = () => {};
    const refresh = vi.fn(
      () =>
        new Promise<AuthTokens>((resolve) => {
          resolveRefresh = resolve;
        }),
    );
    const session = createSession({ refresh });
    session.login({ accessToken: "old", refreshToken: "r", expiresIn: 3_600 });

    const first = session.refresh("proactive");
    const second = session.refresh("proactive");
    expect(refresh).toHaveBeenCalledTimes(1);

    resolveRefresh({ accessToken: "new", expiresIn: 3_600 });
    await Promise.all([first, second]);

    expect(session.getAccessToken()).toBe("new");
  });

  it("刷新返回前登出，结果被会话代际守卫丢弃", async () => {
    let resolveRefresh: (tokens: AuthTokens) => void = () => {};
    const session = createSession({
      refresh: () =>
        new Promise<AuthTokens>((resolve) => {
          resolveRefresh = resolve;
        }),
    });
    session.login({ accessToken: "old", refreshToken: "r", expiresIn: 3_600 });

    const pending = session.refresh("proactive");
    session.logout();
    resolveRefresh({ accessToken: "stale", expiresIn: 3_600 });

    await pending;

    expect(session.getAccessToken()).toBeUndefined();
  });

  it("无 refreshToken 的落盘会话刷新失败并派发 invalid", async () => {
    const session = createSession({ refresh: async () => ({ accessToken: "x" }) });
    session.login({ accessToken: "a", expiresIn: 3_600 });
    const invalid = vi.fn();
    session.on("invalid", invalid);

    await expect(session.refresh("unauthorized")).rejects.toThrow(
      "Session is no longer valid",
    );

    expect(invalid).toHaveBeenCalledTimes(1);
  });

  it("并发刷新失败只派发一次 invalid", async () => {
    const refresh = vi.fn(async () => {
      throw new Error("refresh failed");
    });
    const session = createSession({ refresh });
    session.login({ accessToken: "a", refreshToken: "r", expiresIn: 3_600 });
    const invalid = vi.fn();
    session.on("invalid", invalid);

    const results = await Promise.allSettled([
      session.refresh("unauthorized"),
      session.refresh("unauthorized"),
    ]);

    expect(results.every((result) => result.status === "rejected")).toBe(true);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(invalid).toHaveBeenCalledTimes(1);
  });

  it("unauthorized 失败进入冷却，第二次不再请求", async () => {
    const refresh = vi.fn(async () => {
      throw new Error("refresh failed");
    });
    const session = createSession({ refresh });
    session.login({ accessToken: "a", refreshToken: "r", expiresIn: 3_600 });

    await expect(session.refresh("unauthorized")).rejects.toThrow("refresh failed");
    await expect(session.refresh("unauthorized")).rejects.toThrow(
      "Session expired",
    );

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("proactive 失败但 accessToken 仍有效时不派发 invalid", async () => {
    const session = createSession({
      refresh: async () => {
        throw new Error("jitter");
      },
    });
    session.login({ accessToken: "a", refreshToken: "r", expiresIn: 3_600 });
    const invalid = vi.fn();
    session.on("invalid", invalid);

    await expect(session.refresh("proactive")).rejects.toThrow("jitter");

    expect(invalid).not.toHaveBeenCalled();
  });

  it("刷新超时会 abort signal 并给出 timeout 错误", async () => {
    const seen: AbortSignal[] = [];
    const session = new Session({
      storage: null,
      refreshTimeoutMs: 10,
      refresh: (_rt, signal) => {
        seen.push(signal);
        return new Promise(() => {});
      },
    });
    session.login({ accessToken: "a", refreshToken: "r", expiresIn: 3_600 });

    await expect(session.refresh("proactive")).rejects.toThrow("Refresh timed out");
    expect(seen[0]?.aborted).toBe(true);
  });
});
