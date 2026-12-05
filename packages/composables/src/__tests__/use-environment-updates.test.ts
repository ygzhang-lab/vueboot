/**
 * 对照 README / API「响应式与更新时机」的契约：
 * resize、orientationchange、pageshow、系统亮暗切换、跨标签页 storage
 * 都必须自动更新状态。
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

import { createDomStub } from "./dom-stub";

const dom = createDomStub({
  screenWidth: 390,
  screenHeight: 844,
  screenType: "portrait-primary",
});

let useEnvironment: typeof import("../useEnvironment").useEnvironment;

beforeAll(async () => {
  ({ useEnvironment } = await import("../useEnvironment"));
});

afterAll(async () => {
  useEnvironment().setThemeMode("auto");
  await nextTick();
  dom.restore();
});

describe("useEnvironment 的响应式更新时机", () => {
  it("resize 后 width/height/isPortrait 自动更新", async () => {
    const env = useEnvironment();
    await nextTick();

    dom.window.innerWidth = 500;
    dom.window.innerHeight = 300;
    dom.fire("resize");
    dom.flushRaf();
    await nextTick();

    expect(env.width).toBe(500);
    expect(env.height).toBe(300);
    expect(env.isPortrait).toBe(false);

    // 同一帧多次 resize 只读一次（既有用例已覆盖，这里确认值仍正确）
    dom.window.innerWidth = 320;
    dom.window.innerHeight = 640;
    dom.fire("resize");
    dom.fire("resize");
    dom.flushRaf();
    await nextTick();
    expect(env.width).toBe(320);
    expect(env.height).toBe(640);
    expect(env.isPortrait).toBe(true);
  });

  it("尺寸未变化的 resize 仍会重写 <html> 属性（watcher 按引用触发）", async () => {
    useEnvironment();
    await nextTick();

    let writes = 0;
    const store: Record<string, string> = {};
    dom.html.dataset = new Proxy(store, {
      set(target, key, value) {
        writes += 1;
        target[String(key)] = String(value);
        return true;
      },
    });

    dom.fire("resize");
    dom.flushRaf();
    await nextTick();
    expect(writes).toBeGreaterThanOrEqual(3); // data-theme / data-orientation / data-orientation-source
  });

  it("系统亮暗切换自动更新 isDark（colorMode 为 auto）", async () => {
    const env = useEnvironment();
    await nextTick();
    env.setThemeMode("auto");
    await nextTick();
    expect(env.isDark).toBe(false);

    dom.fireMediaQuery(true);
    await nextTick();
    expect(env.isDark).toBe(true);
    expect(dom.html.dataset.theme).toBe("dark");

    dom.fireMediaQuery(false);
    await nextTick();
    expect(env.isDark).toBe(false);
  });

  it("pageshow 重读视口 / 方向", async () => {
    vi.useFakeTimers();
    try {
      const env = useEnvironment();
      await nextTick();

      dom.window.innerWidth = 700;
      dom.window.innerHeight = 400;
      dom.fire("pageshow");
      await nextTick();

      expect(env.width).toBe(700);
      expect(env.height).toBe(400);
      expect(env.isPortrait).toBe(false);

      vi.advanceTimersByTime(120);
      await nextTick();
    } finally {
      vi.useRealTimers();
    }
  });

  it("其他标签页 storage 事件同步主题", async () => {
    const env = useEnvironment();
    env.setThemeMode("auto");
    await nextTick();
    expect(env.isDark).toBe(false);

    dom.fire("storage", {
      key: "vueboot-color-mode",
      oldValue: "auto",
      newValue: "dark",
      storageArea: dom.window.localStorage,
    });
    await nextTick();
    expect(env.colorMode).toBe("dark");
    expect(env.isDark).toBe(true);

    env.setThemeMode("auto");
    await nextTick();
  });

  it("orientationchange 立即更新方向（stale screen API 不覆盖 viewport）", async () => {
    vi.useFakeTimers();
    try {
      const env = useEnvironment();
      await nextTick();

      dom.window.innerWidth = 300;
      dom.window.innerHeight = 500;
      dom.setScreenType("landscape-primary");
      dom.fire("orientationchange");
      await nextTick();

      expect(env.isPortrait).toBe(true);
      expect(env.orientationSource).toBe("viewport");

      vi.advanceTimersByTime(120);
      await nextTick();
      expect(env.isPortrait).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
