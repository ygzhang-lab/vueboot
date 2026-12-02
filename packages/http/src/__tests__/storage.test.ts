import { describe, expect, it, vi } from "vitest";
import { createSessionStorage, jsonTokenSerializer } from "../storage";
import type { TokenSnapshot } from "../types";
import { createFakeStorage } from "./helpers";

function snapshot(overrides: Partial<TokenSnapshot> = {}): TokenSnapshot {
  return {
    accessToken: "access",
    refreshToken: "refresh",
    tokenType: "Bearer",
    expiresAt: Math.floor(Date.now() / 1000) + 3_600,
    version: 1,
    ...overrides,
  };
}

describe("会话存储", () => {
  it("same 策略读写完整快照", () => {
    const store = createFakeStorage();
    const adapter = createSessionStorage({ key: "auth", storage: store });

    adapter.write(snapshot());

    expect(adapter.read()).toMatchObject({
      accessToken: "access",
      refreshToken: "refresh",
    });
  });

  it("omit 策略不落盘 refreshToken", () => {
    const store = createFakeStorage();
    const adapter = createSessionStorage({
      key: "auth",
      storage: store,
      strategy: "omit",
    });

    adapter.write(snapshot());

    expect(adapter.read()).toMatchObject({ accessToken: "access" });
    expect((adapter.read() as TokenSnapshot | null)?.refreshToken).toBeUndefined();
    expect(store.getItem("auth")).not.toContain("refresh");
  });

  it("separate 策略把 refreshToken 写到独立 key", () => {
    const store = createFakeStorage();
    const adapter = createSessionStorage({
      key: "auth",
      storage: store,
      strategy: "separate",
    });

    adapter.write(snapshot({ refreshExpiresAt: 123_456 }));

    const main = JSON.parse(store.getItem("auth") ?? "{}");
    const refresh = JSON.parse(store.getItem("auth.rt") ?? "{}");
    expect(main.refreshToken).toBeUndefined();
    expect(main.refreshExpiresAt).toBeUndefined();
    expect(refresh.refreshToken).toBe("refresh");
    expect(refresh.refreshExpiresAt).toBe(123_456);
    const restored = adapter.read() as TokenSnapshot | null;
    expect(restored?.refreshToken).toBe("refresh");
    expect(restored?.refreshExpiresAt).toBe(123_456);
  });

  it("主 key 缺失时 separate 仍能读到遗留 refreshToken", () => {
    const store = createFakeStorage();
    const adapter = createSessionStorage({
      key: "auth",
      storage: store,
      strategy: "separate",
    });

    adapter.write(snapshot({ refreshExpiresAt: 123_456 }));
    store.removeItem("auth");

    expect(adapter.read()).toMatchObject({
      refreshToken: "refresh",
      refreshExpiresAt: 123_456,
    });
  });

  it("超过 maxAgeMs 视为无效", () => {
    vi.useFakeTimers();
    const store = createFakeStorage();
    const adapter = createSessionStorage({
      key: "auth",
      storage: store,
      maxAgeMs: 1_000,
    });

    adapter.write(snapshot());
    vi.advanceTimersByTime(2_000);

    expect(adapter.read()).toBeNull();
    vi.useRealTimers();
  });

  it("缺少 _savedAt 的数据视为过期", () => {
    const store = createFakeStorage();
    const adapter = createSessionStorage({ key: "auth", storage: store });
    store.setItem(
      "auth",
      JSON.stringify({ accessToken: "x", tokenType: "Bearer", version: 1 }),
    );

    expect(adapter.read()).toBeNull();
  });

  it("serializer 抛错时按无数据处理", () => {
    const store = createFakeStorage();
    const adapter = createSessionStorage({
      key: "auth",
      storage: store,
      serializer: {
        serialize: jsonTokenSerializer.serialize,
        deserialize: () => {
          throw new Error("bad data");
        },
      },
    });
    store.setItem("auth", "not-json");

    expect(adapter.read()).toBeNull();
  });

  it("跨 tab 写入通过 storage 事件同步为快照", () => {
    const handlers: Array<(event: StorageEvent) => void> = [];
    vi.stubGlobal("window", {
      addEventListener: (_type: string, handler: (event: StorageEvent) => void) => {
        handlers.push(handler);
      },
      removeEventListener: () => {},
    });
    try {
      const store = createFakeStorage();
      const adapter = createSessionStorage({ key: "auth", storage: store });
      const seen: Array<TokenSnapshot | null> = [];
      const unsubscribe = adapter.subscribe?.((snapshot) => {
        seen.push(snapshot);
      });

      store.setItem(
        "auth",
        JSON.stringify({
          accessToken: "from-other-tab",
          tokenType: "Bearer",
          version: 2,
          _savedAt: Date.now(),
        }),
      );
      for (const handler of handlers) {
        handler({ key: "auth" } as StorageEvent);
      }

      expect(seen[0]).toMatchObject({ accessToken: "from-other-tab" });
      unsubscribe?.();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("写入 null 删除主 key 与独立 key", () => {
    const store = createFakeStorage();
    const adapter = createSessionStorage({
      key: "auth",
      storage: store,
      strategy: "separate",
    });
    adapter.write(snapshot());

    adapter.write(null);

    expect(store.getItem("auth")).toBeNull();
    expect(store.getItem("auth.rt")).toBeNull();
  });
});
