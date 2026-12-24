import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { watch } from "vue";

import { createDomStub } from "./dom-stub";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

const dom = createDomStub({ userAgent: IPHONE_SAFARI });

let useUserAgent: typeof import("../useUserAgent").useUserAgent;

/** UA-CH 补写经过数层 await，跑几轮微任务即可落地 */
async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

function setUserAgent(userAgent: string): void {
  (globalThis.navigator as unknown as Record<string, unknown>).userAgent =
    userAgent;
}

function setVisibilityState(state: string): void {
  (globalThis.document as unknown as Record<string, unknown>).visibilityState =
    state;
}

beforeAll(async () => {
  ({ useUserAgent } = await import("../useUserAgent"));
});

beforeEach(async () => {
  setUserAgent(IPHONE_SAFARI);
  setVisibilityState("visible");
  await useUserAgent().refreshUserAgent();
});

afterAll(async () => {
  dom.restore();
  // 模块级快照单例还原为空快照，避免 --no-isolate 下串用
  await useUserAgent().refreshUserAgent();
});

describe("useUserAgent 自动刷新（focus / visibilitychange）", () => {
  it("focus 时仅在 UA 变化后刷新快照", async () => {
    const ua = useUserAgent();
    expect(ua.isIOS).toBe(true);

    let changes = 0;
    const stop = watch(
      () => ua.userAgent,
      () => {
        changes += 1;
      },
      { flush: "sync" },
    );
    try {
      // UA 未变化：focus 不替换快照
      dom.fire("focus");
      expect(changes).toBe(0);

      // UA 变化：focus 触发刷新
      setUserAgent(ANDROID_CHROME);
      dom.fire("focus");
      expect(ua.isAndroid).toBe(true);
      expect(ua.isIOS).toBe(false);
      await flushMicrotasks();
      expect(changes).toBe(1);
    } finally {
      stop();
    }
  });

  it("visibilitychange 仅在可见且 UA 变化时刷新", async () => {
    const ua = useUserAgent();

    // 隐藏状态：即使 UA 已变化也不刷新
    setVisibilityState("hidden");
    setUserAgent(ANDROID_CHROME);
    dom.fireDocument("visibilitychange");
    expect(ua.isAndroid).toBe(false);

    // 回到可见：重读并刷新一次
    setVisibilityState("visible");
    let changes = 0;
    const stop = watch(
      () => ua.userAgent,
      () => {
        changes += 1;
      },
      { flush: "sync" },
    );
    try {
      dom.fireDocument("visibilitychange");
      expect(ua.isAndroid).toBe(true);
      await flushMicrotasks();
      expect(changes).toBe(1);
    } finally {
      stop();
    }
  });

  it("visibilityState 读取抛错时按不可见处理且不抛错", () => {
    const ua = useUserAgent();
    const doc = globalThis.document as unknown as Record<string, unknown>;
    const original = doc.visibilityState;
    Object.defineProperty(doc, "visibilityState", {
      configurable: true,
      get() {
        throw new Error("blocked");
      },
    });
    try {
      setUserAgent(ANDROID_CHROME);
      expect(() => dom.fireDocument("visibilitychange")).not.toThrow();
      expect(ua.isAndroid).toBe(false);
    } finally {
      Object.defineProperty(doc, "visibilityState", {
        configurable: true,
        writable: true,
        value: original,
      });
    }
  });

  it("navigator.userAgent 读取抛错时 focus 安全跳过且不清空已有快照", () => {
    const ua = useUserAgent();
    expect(ua.isIOS).toBe(true);
    const nav = globalThis.navigator as unknown as Record<string, unknown>;
    const original = nav.userAgent;
    Object.defineProperty(nav, "userAgent", {
      configurable: true,
      get() {
        throw new Error("blocked");
      },
    });
    try {
      expect(() => dom.fire("focus")).not.toThrow();
      // 读取失败按无变化跳过，不能把已有解析结果覆盖成空快照
      expect(ua.isIOS).toBe(true);
      expect(ua.isAndroid).toBe(false);
    } finally {
      Object.defineProperty(nav, "userAgent", {
        configurable: true,
        writable: true,
        value: original,
      });
    }
  });
});