import { afterEach, describe, expect, it, vi } from "vitest";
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

/** 捕获 window.storage 事件处理器 */
function stubWindow() {
  const handlers = new Set<(event: StorageEvent) => void>();
  const removeEventListener = vi.fn(
    (_type: string, handler: (event: StorageEvent) => void) => {
      handlers.delete(handler);
    },
  );
  vi.stubGlobal("window", {
    addEventListener: (
      type: string,
      handler: (event: StorageEvent) => void,
    ) => {
      if (type === "storage") handlers.add(handler);
    },
    removeEventListener,
  });
  return {
    fire: (key: string | null, storageArea?: Storage) => {
      for (const handler of handlers) {
        handler({ key, storageArea } as StorageEvent);
      }
    },
    removeEventListener,
    size: () => handlers.size,
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("有效期与损坏数据", () => {
  it("maxAgeMs 为 0 / 负数时不校验 _savedAt", () => {
    for (const maxAgeMs of [0, -1]) {
      const store = createFakeStorage();
      const adapter = createSessionStorage({
        key: "auth",
        storage: store,
        maxAgeMs,
      });
      store.setItem(
        "auth",
        JSON.stringify({ accessToken: "x", tokenType: "Bearer", version: 1 }),
      );

      expect(adapter.read()).toMatchObject({ accessToken: "x" });
    }
  });

  it("未来的 _savedAt（超过时钟偏移上界）视为过期", () => {
    const store = createFakeStorage();
    const adapter = createSessionStorage({ key: "auth", storage: store });
    store.setItem(
      "auth",
      JSON.stringify({
        accessToken: "x",
        tokenType: "Bearer",
        version: 1,
        _savedAt: Date.now() + 86_400_000,
      }),
    );

    expect(adapter.read()).toBeNull();
  });

  it.each([
    ["非 JSON", "not-json"],
    ["数组", "[]"],
    ["null", "null"],
    ["数字", "42"],
    ["字符串", '"str"'],
  ])("%s 视为无数据", (_name, raw) => {
    const store = createFakeStorage();
    const adapter = createSessionStorage({ key: "auth", storage: store });
    store.setItem("auth", raw);

    expect(adapter.read()).toBeNull();
  });

  it("读取结果不包含内部 _savedAt", () => {
    const store = createFakeStorage();
    const adapter = createSessionStorage({ key: "auth", storage: store });

    adapter.write(snapshot());
    const restored = adapter.read();

    expect(restored).not.toHaveProperty("_savedAt");
    expect(JSON.parse(store.getItem("auth") ?? "{}")).toHaveProperty(
      "_savedAt",
    );
  });

  it("无可用存储时读写静默降级", () => {
    vi.stubGlobal("localStorage", undefined);
    const adapter = createSessionStorage({ key: "auth" });

    expect(adapter.read()).toBeNull();
    expect(() => adapter.write(snapshot())).not.toThrow();
    expect(() => adapter.write(null)).not.toThrow();
  });

  it("读取 localStorage 抛错（隐私模式）时同样静默降级", () => {
    const original = Object.getOwnPropertyDescriptor(
      globalThis,
      "localStorage",
    );
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new Error("SecurityError");
      },
    });
    try {
      const adapter = createSessionStorage({ key: "auth" });

      expect(adapter.read()).toBeNull();
      expect(() => adapter.write(snapshot())).not.toThrow();
      expect(() => adapter.write(null)).not.toThrow();
    } finally {
      if (original) {
        Object.defineProperty(globalThis, "localStorage", original);
      } else {
        delete (globalThis as { localStorage?: unknown }).localStorage;
      }
    }
  });

  it("存储抛错（配额 / 隐私模式）不影响调用方", () => {
    const store = createFakeStorage();
    const brokenWrite = {
      ...store,
      setItem: () => {
        throw new Error("QuotaExceeded");
      },
    } as unknown as Storage;
    const adapter = createSessionStorage({
      key: "auth",
      storage: brokenWrite,
    });

    expect(() => adapter.write(snapshot())).not.toThrow();
    expect(adapter.read()).toBeNull();

    const brokenRead = {
      ...store,
      getItem: () => {
        throw new Error("SecurityError");
      },
    } as unknown as Storage;
    const readAdapter = createSessionStorage({
      key: "auth",
      storage: brokenRead,
    });

    expect(readAdapter.read()).toBeNull();
  });

  it("serializer 序列化失败时静默忽略", () => {
    const store = createFakeStorage();
    const adapter = createSessionStorage({
      key: "auth",
      storage: store,
      serializer: {
        serialize: () => {
          throw new Error("encrypt failed");
        },
        deserialize: jsonTokenSerializer.deserialize,
      },
    });

    expect(() => adapter.write(snapshot())).not.toThrow();
    expect(store.getItem("auth")).toBeNull();
  });
});

describe("刷新 token 存放策略", () => {
  it("separate：没有 refreshToken 时移除独立 key", () => {
    const store = createFakeStorage();
    const adapter = createSessionStorage({
      key: "auth",
      storage: store,
      strategy: "separate",
    });

    adapter.write(snapshot());
    expect(store.getItem("auth.rt")).not.toBeNull();

    adapter.write(snapshot({ refreshToken: undefined }));
    expect(store.getItem("auth.rt")).toBeNull();
  });

  it("separate：自定义 refreshKey", () => {
    const store = createFakeStorage();
    const adapter = createSessionStorage({
      key: "auth",
      refreshKey: "auth-refresh",
      storage: store,
      strategy: "separate",
    });

    adapter.write(snapshot({ refreshExpiresAt: 999 }));

    expect(JSON.parse(store.getItem("auth-refresh") ?? "{}")).toMatchObject({
      refreshToken: "refresh",
      refreshExpiresAt: 999,
    });
    expect(adapter.read()).toMatchObject({
      accessToken: "access",
      refreshToken: "refresh",
      refreshExpiresAt: 999,
    });
  });

  it("separate：refreshKey 与主 key 相同时退化为单 key 存储", () => {
    const store = createFakeStorage();
    const adapter = createSessionStorage({
      key: "auth",
      refreshKey: "auth",
      storage: store,
      strategy: "separate",
    });

    adapter.write(snapshot({ refreshExpiresAt: 999 }));

    const main = JSON.parse(store.getItem("auth") ?? "{}");
    expect(main.refreshToken).toBe("refresh");
    expect(main.refreshExpiresAt).toBe(999);
    expect(adapter.read()).toMatchObject({
      accessToken: "access",
      refreshToken: "refresh",
    });
  });

  it("omit：写入时移除遗留的独立 key", () => {
    const store = createFakeStorage();
    store.setItem("auth.rt", "legacy");
    const adapter = createSessionStorage({
      key: "auth",
      storage: store,
      strategy: "omit",
    });

    adapter.write(snapshot());

    expect(store.getItem("auth.rt")).toBeNull();
    const restored = adapter.read() as TokenSnapshot | null;
    expect(restored?.refreshToken).toBeUndefined();
  });

  it("separate：主 key 与独立 key 都超过 maxAge 时不可恢复", () => {
    vi.useFakeTimers();
    const store = createFakeStorage();
    const adapter = createSessionStorage({
      key: "auth",
      storage: store,
      strategy: "separate",
      maxAgeMs: 1_000,
    });

    adapter.write(snapshot());
    store.removeItem("auth");
    vi.advanceTimersByTime(2_000);

    expect(adapter.read()).toBeNull();
  });

  it("自定义 serializer 可完整往返", () => {
    const store = createFakeStorage();
    const adapter = createSessionStorage({
      key: "auth",
      storage: store,
      serializer: {
        serialize: (value) => `enc:${JSON.stringify(value)}`,
        deserialize: (raw) => JSON.parse(raw.slice(4)) as unknown,
      },
    });

    adapter.write(snapshot({ refreshExpiresAt: 123 }));

    expect(store.getItem("auth")).toMatch(/^enc:/);
    expect(adapter.read()).toMatchObject({
      accessToken: "access",
      refreshExpiresAt: 123,
    });
  });
});

describe("跨 tab 订阅边界", () => {
  it("忽略无关 key 与解析失败之外的静默场景", () => {
    const win = stubWindow();
    const store = createFakeStorage();
    const adapter = createSessionStorage({ key: "auth", storage: store });
    const listener = vi.fn();
    adapter.subscribe?.(listener);

    win.fire("other-key");
    expect(listener).not.toHaveBeenCalled();

    store.setItem("auth", "not-json");
    win.fire("auth");
    // 损坏的数据按「无会话」通知，触发其他 tab 登出
    expect(listener).toHaveBeenCalledWith(null);
  });

  it("storage.clear()（key === null）通知为 null", () => {
    const win = stubWindow();
    const store = createFakeStorage();
    const adapter = createSessionStorage({ key: "auth", storage: store });
    adapter.write(snapshot());
    const listener = vi.fn();
    adapter.subscribe?.(listener);

    store.clear();
    win.fire(null);

    expect(listener).toHaveBeenCalledWith(null);
  });

  it("separate 策略下独立 key 事件会合并 refreshToken", () => {
    const win = stubWindow();
    const store = createFakeStorage();
    const adapter = createSessionStorage({
      key: "auth",
      storage: store,
      strategy: "separate",
    });
    adapter.write(snapshot({ refreshExpiresAt: 321 }));
    const seen: Array<TokenSnapshot | null> = [];
    adapter.subscribe?.((value) => seen.push(value));

    win.fire("auth.rt");

    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({
      accessToken: "access",
      refreshToken: "refresh",
      refreshExpiresAt: 321,
    });
  });

  it("separate 策略下主 key 缺失时回退到遗留 refreshToken", () => {
    const win = stubWindow();
    const store = createFakeStorage();
    const adapter = createSessionStorage({
      key: "auth",
      storage: store,
      strategy: "separate",
    });
    adapter.write(snapshot({ refreshExpiresAt: 654 }));
    store.removeItem("auth");
    const seen: Array<TokenSnapshot | null> = [];
    adapter.subscribe?.((value) => seen.push(value));

    win.fire("auth.rt");

    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({
      refreshToken: "refresh",
      refreshExpiresAt: 654,
      version: 0,
    });
  });

  it("忽略其他 Storage 区域（localStorage / sessionStorage）的同名事件", () => {
    const win = stubWindow();
    const store = createFakeStorage();
    const other = createFakeStorage();
    const adapter = createSessionStorage({ key: "auth", storage: store });
    const listener = vi.fn();
    adapter.subscribe?.(listener);

    other.setItem(
      "auth",
      JSON.stringify({
        accessToken: "from-session-storage",
        tokenType: "Bearer",
        version: 9,
        _savedAt: Date.now(),
      }),
    );
    win.fire("auth", other);
    expect(listener).not.toHaveBeenCalled();

    store.setItem(
      "auth",
      JSON.stringify({
        accessToken: "from-local-storage",
        tokenType: "Bearer",
        version: 1,
        _savedAt: Date.now(),
      }),
    );
    win.fire("auth", store);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({ accessToken: "from-local-storage" }),
    );
  });

  it("取消订阅后不再回调", () => {
    const win = stubWindow();
    const store = createFakeStorage();
    const adapter = createSessionStorage({ key: "auth", storage: store });
    const listener = vi.fn();
    const unsubscribe = adapter.subscribe?.(listener);

    expect(win.size()).toBe(1);
    unsubscribe?.();
    expect(win.size()).toBe(0);

    win.fire("auth");
    expect(listener).not.toHaveBeenCalled();
  });

  it("无 window（SSR / 测试）时返回空取消函数", () => {
    vi.stubGlobal("window", undefined);
    const adapter = createSessionStorage({ key: "auth" });
    const unsubscribe = adapter.subscribe?.(() => {});

    expect(typeof unsubscribe).toBe("function");
    expect(() => unsubscribe?.()).not.toThrow();
  });

  it("storage 事件到来时存储不可用，通知为 null 而非静默忽略", () => {
    const win = stubWindow();
    vi.stubGlobal("localStorage", undefined);
    const adapter = createSessionStorage({ key: "auth" });
    const listener = vi.fn();
    adapter.subscribe?.(listener);

    win.fire("auth");

    expect(listener).toHaveBeenCalledWith(null);
  });

  it("存储读取抛错时不回调", () => {
    const win = stubWindow();
    const store = createFakeStorage();
    const adapter = createSessionStorage({
      key: "auth",
      storage: {
        ...store,
        getItem: () => {
          throw new Error("denied");
        },
      } as unknown as Storage,
    });
    const listener = vi.fn();
    adapter.subscribe?.(listener);

    win.fire("auth");

    expect(listener).not.toHaveBeenCalled();
  });
});
describe("_savedAt 上下界", () => {
  it("未来的 _savedAt 不能绕过 maxAge 有效期", () => {
    const store = createFakeStorage();
    const adapter = createSessionStorage({ storage: store, maxAgeMs: 60_000 });
    store.setItem(
      "app.auth",
      jsonTokenSerializer.serialize({
        accessToken: "old",
        tokenType: "Bearer",
        version: 1,
        _savedAt: Date.now() + 10 * 60_000,
      }),
    );

    expect(adapter.read()).toBeNull();
  });
});
describe("jsonTokenSerializer 入参边界", () => {
  it("deserialize 非字符串时返回 undefined 而不是抛错", () => {
    expect(jsonTokenSerializer.deserialize(undefined as never)).toBeUndefined();
    expect(jsonTokenSerializer.deserialize(null as never)).toBeUndefined();
    expect(jsonTokenSerializer.deserialize(123 as never)).toBeUndefined();
  });

  it("deserialize 合法 JSON 字符串正常解析", () => {
    expect(jsonTokenSerializer.deserialize('{"a":1}')).toEqual({ a: 1 });
  });

  it("deserialize 的参数类型放宽为 unknown", () => {
    const raw: unknown = "not-json";
    expect(() => jsonTokenSerializer.deserialize(raw)).toThrow(SyntaxError);
  });

  it("serialize 始终返回 string，无法序列化的值抛 TypeError", () => {
    expect(jsonTokenSerializer.serialize({ a: 1 } as never)).toBe('{"a":1}');

    expect(() => jsonTokenSerializer.serialize(undefined as never)).toThrow(
      TypeError,
    );
    expect(() => jsonTokenSerializer.serialize((() => 1) as never)).toThrow(
      TypeError,
    );

    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(() => jsonTokenSerializer.serialize(circular as never)).toThrow(
      TypeError,
    );
  });
});

describe("storageArea 过滤边界", () => {
  it("storageArea 为 null 或与其他存储不一致时忽略事件，一致时正常通知", () => {
    const win = stubWindow();
    const store = createFakeStorage();
    const adapter = createSessionStorage({ key: "auth", storage: store });
    adapter.write(snapshot());
    const listener = vi.fn();
    adapter.subscribe?.(listener);

    win.fire("auth", null as unknown as Storage);
    win.fire("auth", createFakeStorage());
    expect(listener).not.toHaveBeenCalled();

    win.fire("auth", store);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
