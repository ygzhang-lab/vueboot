import { describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

import { createDomStub } from "./dom-stub";
import type { DomStub, DomStubOptions } from "./dom-stub";

/**
 * useEnvironment 的选项形状、视口回退与 DOM 读取异常边界。
 *
 * 每个用例都用 vi.resetModules() 取得全新模块实例（运行时不共享），
 * 并在 finally 中还原主题、等待 watcher 跑完再还原 DOM 桩。
 */
async function loadEnvironment(options: DomStubOptions = {}) {
  const dom = createDomStub(options);
  vi.resetModules();
  const mod = await import("../useEnvironment");
  return { dom, ...mod };
}

async function restoreEnvironment(
  dom: DomStub,
  env?: ReturnType<typeof import("../useEnvironment").useEnvironment>,
): Promise<void> {
  if (env) {
    env.setThemeMode("auto");
    await nextTick();
  }
  dom.restore();
}

describe("useEnvironment 选项与视口边界", () => {
  it("options 为数组 / 原始值 / revoked Proxy 时按默认配置初始化", async () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();

    for (const options of [[], ["dark"], "dark", 42, proxy]) {
      const { dom, setupEnvironment, useEnvironment } = await loadEnvironment();
      let env: ReturnType<typeof useEnvironment> | undefined;
      try {
        expect(() => setupEnvironment(options as never)).not.toThrow();
        env = useEnvironment();
        expect(env.colorMode).toBe("auto");
        const storage = dom.window.localStorage as Storage;
        expect(storage.getItem("vueboot-color-mode")).toBe("auto");
      } finally {
        await restoreEnvironment(dom, env);
      }
    }
  });

  it("options 单个字段 getter 抛错只丢弃该字段，其余配置继续生效", async () => {
    const options = {
      get storageKey(): string {
        throw new Error("storageKey boom");
      },
      darkClass: "van-theme-dark",
    };

    const { dom, setupEnvironment, useEnvironment } = await loadEnvironment();
    let env: ReturnType<typeof useEnvironment> | undefined;
    try {
      setupEnvironment(options as never);
      env = useEnvironment();
      const storage = dom.window.localStorage as Storage;
      expect(storage.getItem("vueboot-color-mode")).toBe("auto");
      env.setThemeMode("dark");
      await nextTick();
      expect(dom.html.classList.contains("van-theme-dark")).toBe(true);
    } finally {
      await restoreEnvironment(dom, env);
    }
  });

  it("空 storageKey 与非字符串 / 空 class 名被忽略", async () => {
    const { dom, setupEnvironment, useEnvironment } = await loadEnvironment();
    let env: ReturnType<typeof useEnvironment> | undefined;
    try {
      setupEnvironment({
        storageKey: "",
        darkClass: "" as string,
        lightClass: 123 as unknown as string,
      });
      env = useEnvironment();
      const storage = dom.window.localStorage as Storage;
      expect(storage.getItem("vueboot-color-mode")).toBe("auto");
      expect(dom.html.classList.contains("")).toBe(false);
      expect(dom.html.classList.contains("123")).toBe(false);
      expect(env.colorMode).toBe("auto");
    } finally {
      await restoreEnvironment(dom, env);
    }
  });

  it("lightClass 与 darkClass 相同时只切换一个 class", async () => {
    const { dom, setupEnvironment, useEnvironment } = await loadEnvironment();
    let env: ReturnType<typeof useEnvironment> | undefined;
    try {
      setupEnvironment({
        lightClass: "theme-dark",
        darkClass: "theme-dark",
      });
      env = useEnvironment();
      // auto 且系统亮色：dark class 不写
      expect(dom.html.classList.contains("theme-dark")).toBe(false);

      env.setThemeMode("dark");
      await nextTick();
      expect(dom.html.classList.contains("theme-dark")).toBe(true);

      env.setThemeMode("light");
      await nextTick();
      expect(dom.html.classList.contains("theme-dark")).toBe(false);
    } finally {
      await restoreEnvironment(dom, env);
    }
  });

  it("首次初始化之后再调 setupEnvironment：不传 / null 不告警，传 options 在 dev 告警", async () => {
    const { dom, setupEnvironment, useEnvironment } = await loadEnvironment();
    let env: ReturnType<typeof useEnvironment> | undefined;
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      env = useEnvironment();
      warnSpy.mockClear();

      setupEnvironment();
      setupEnvironment(null);
      expect(warnSpy).not.toHaveBeenCalled();

      setupEnvironment({ storageKey: "late-key" });
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(String(warnSpy.mock.calls[0]?.[0] ?? "")).toContain(
        "setupEnvironment()",
      );
    } finally {
      warnSpy.mockRestore();
      await restoreEnvironment(dom, env);
    }
  });

  it("innerWidth / innerHeight 为 0 时回退 clientWidth / clientHeight，不用 screen 物理尺寸", async () => {
    const { dom, useEnvironment } = await loadEnvironment({
      innerWidth: 0,
      innerHeight: 0,
      clientWidth: 390,
      clientHeight: 844,
      screenWidth: 1000,
      screenHeight: 500,
      screenType: "portrait-primary",
    });
    let env: ReturnType<typeof useEnvironment> | undefined;
    try {
      env = useEnvironment();
      expect(env.width).toBe(390);
      expect(env.height).toBe(844);
      expect(env.isPortrait).toBe(true);
      expect(env.orientationSource).toBe("screen");
    } finally {
      await restoreEnvironment(dom, env);
    }
  });

  it("innerWidth 读取抛错 / 非有限数字时回退 clientWidth / clientHeight", async () => {
    for (const invalid of [Number.NaN, Number.POSITIVE_INFINITY, -1, "390"]) {
      const { dom, useEnvironment } = await loadEnvironment({
        innerWidth: 0,
        innerHeight: 0,
        clientWidth: 390,
        clientHeight: 844,
        screenType: undefined,
      });
      let env: ReturnType<typeof useEnvironment> | undefined;
      try {
        (dom.window as { innerWidth: unknown }).innerWidth = invalid;
        (dom.window as { innerHeight: unknown }).innerHeight = "844";

        env = useEnvironment();
        expect(env.width).toBe(390);
        expect(env.height).toBe(844);
        expect(env.resolvedOrientation).toBe("portrait");
        expect(env.orientationSource).toBe("viewport");
      } finally {
        await restoreEnvironment(dom, env);
      }
    }

    const { dom, useEnvironment } = await loadEnvironment({
      screenType: undefined,
      clientWidth: 390,
      clientHeight: 844,
    });
    let env: ReturnType<typeof useEnvironment> | undefined;
    try {
      Object.defineProperty(dom.window, "innerWidth", {
        configurable: true,
        get() {
          throw new Error("innerWidth blocked");
        },
      });
      Object.defineProperty(dom.window, "innerHeight", {
        configurable: true,
        get() {
          throw new Error("innerHeight blocked");
        },
      });

      env = useEnvironment();
      expect(env.width).toBe(390);
      expect(env.height).toBe(844);
    } finally {
      await restoreEnvironment(dom, env);
    }
  });

  it("document.documentElement 读取抛错时初始化不抛错，视口退化为 0 且跳过 html 属性", async () => {
    const { dom, useEnvironment } = await loadEnvironment({
      innerWidth: 0,
      innerHeight: 0,
      clientWidth: 0,
      clientHeight: 0,
      screenType: undefined,
    });
    let env: ReturnType<typeof useEnvironment> | undefined;
    try {
      const documentStub = dom.document as Record<string, unknown>;
      Object.defineProperty(documentStub, "documentElement", {
        configurable: true,
        get() {
          throw new Error("documentElement blocked");
        },
      });

      env = useEnvironment();
      expect(env.width).toBe(0);
      expect(env.height).toBe(0);
      expect(env.resolvedOrientation).toBe("portrait");
      expect(env.orientationSource).toBe("fallback");
      expect(dom.html.dataset.theme).toBeUndefined();
    } finally {
      await restoreEnvironment(dom, env);
    }
  });

  it("visualViewport 读取抛错时初始化成功并按不存在处理", async () => {
    const { dom, useEnvironment } = await loadEnvironment({
      screenType: undefined,
    });
    let env: ReturnType<typeof useEnvironment> | undefined;
    try {
      Object.defineProperty(dom.window, "visualViewport", {
        configurable: true,
        get() {
          throw new Error("visualViewport blocked");
        },
      });

      env = useEnvironment();
      expect(env.width).toBe(800);
      expect(env.height).toBe(600);
      expect(env.resolvedOrientation).toBe("landscape");
    } finally {
      await restoreEnvironment(dom, env);
    }
  });

  it("screen.orientation 字段类型异常时按不支持 / angle 0 处理", async () => {
    const cases: Array<{
      orientation: unknown;
      supported: boolean;
      angle: number;
      resolved: string;
      source: string;
    }> = [
      {
        orientation: { type: 123, angle: "bad" },
        supported: false,
        angle: 0,
        resolved: "landscape",
        source: "viewport",
      },
      {
        orientation: { type: "landscape-primary", angle: "bad" },
        supported: true,
        angle: 0,
        resolved: "landscape",
        source: "screen",
      },
      {
        orientation: { type: "landscape-primary", angle: Number.NaN },
        supported: true,
        angle: 0,
        resolved: "landscape",
        source: "screen",
      },
      {
        orientation: {
          type: "landscape-primary",
          angle: Number.POSITIVE_INFINITY,
        },
        supported: true,
        angle: 0,
        resolved: "landscape",
        source: "screen",
      },
    ];

    for (const item of cases) {
      const { dom, useEnvironment } = await loadEnvironment({
        screenType: undefined,
      });
      let env: ReturnType<typeof useEnvironment> | undefined;
      try {
        (dom.window.screen as { orientation: unknown }).orientation =
          item.orientation;

        env = useEnvironment();
        expect(env.orientationSupported).toBe(item.supported);
        expect(env.angle).toBe(item.angle);
        expect(env.resolvedOrientation).toBe(item.resolved);
        expect(env.orientationSource).toBe(item.source);
      } finally {
        await restoreEnvironment(dom, env);
      }
    }
  });

  it("window.orientation 非数字 / Infinity 视为不可用，回退视口判定", async () => {
    for (const legacy of ["90", Number.POSITIVE_INFINITY, Number.NaN]) {
      const { dom, useEnvironment } = await loadEnvironment({
        screenType: undefined,
      });
      let env: ReturnType<typeof useEnvironment> | undefined;
      try {
        (dom.window as { orientation?: unknown }).orientation = legacy;

        env = useEnvironment();
        expect(env.resolvedOrientation).toBe("landscape");
        expect(env.orientationSource).toBe("viewport");
      } finally {
        await restoreEnvironment(dom, env);
      }
    }
  });

  it("初始化后传 options 且生产构建静默不告警", async () => {
    const { dom, setupEnvironment, useEnvironment } = await loadEnvironment();
    let env: ReturnType<typeof useEnvironment> | undefined;
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      env = useEnvironment();
      warnSpy.mockClear();
      vi.stubEnv("DEV", false);

      setupEnvironment({ storageKey: "late-key" });
      expect(warnSpy).not.toHaveBeenCalled();
      expect(env.colorMode).toBe("auto");
    } finally {
      vi.unstubAllEnvs();
      warnSpy.mockRestore();
      await restoreEnvironment(dom, env);
    }
  });

  it("requestAnimationFrame 读取抛错时降级为 setTimeout 合帧", async () => {
    const dom = createDomStub();
    Object.defineProperty(dom.window, "requestAnimationFrame", {
      configurable: true,
      get() {
        throw new Error("rAF blocked");
      },
    });
    vi.resetModules();
    const { useEnvironment } = await import("../useEnvironment");
    let env: ReturnType<typeof useEnvironment> | undefined;
    vi.useFakeTimers();
    try {
      env = useEnvironment();
      const before = dom.getInnerWidthReads();
      dom.fire("resize");
      expect(dom.getInnerWidthReads()).toBe(before);
      vi.advanceTimersByTime(16);
      expect(dom.getInnerWidthReads()).toBe(before + 1);
    } finally {
      vi.useRealTimers();
      await restoreEnvironment(dom, env);
    }
  });

  it("window.matchMedia 属性读取抛错时初始化成功并按无媒体查询处理", async () => {
    const dom = createDomStub();
    Object.defineProperty(dom.window, "matchMedia", {
      configurable: true,
      get() {
        throw new Error("matchMedia blocked");
      },
    });
    vi.resetModules();
    const { useEnvironment } = await import("../useEnvironment");
    let env: ReturnType<typeof useEnvironment> | undefined;
    try {
      env = useEnvironment();
      expect(env.colorMode).toBe("auto");
      // 无 matchMedia → 系统偏好恒 false → 暗色关闭
      expect(env.isDark).toBe(false);
      expect(env.colorTheme).toBe("light");
    } finally {
      await restoreEnvironment(dom, env);
    }
  });
});
describe("主题 class 与受限 DOM 容错（1.1.0）", () => {
  it("lightClass / darkClass 含空白时 dev 告警且 classList 抛错不中断 watcher", async () => {
    const { dom, setupEnvironment, useEnvironment } = await loadEnvironment();
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    let state: ReturnType<typeof useEnvironment> | undefined;
    try {
      dom.html.classList.toggle = () => {
        throw new Error("InvalidCharacterError");
      };
      // 配置带尾部空白的 class 名：保留原样透传，但告警并降级跳过 toggle
      expect(() =>
        setupEnvironment({ darkClass: "van-theme-dark " }),
      ).not.toThrow();
      const current = useEnvironment();
      state = current;
      expect(dom.html.dataset.theme).toBe("light");
      expect(() => current.setThemeMode("dark")).not.toThrow();
      await nextTick();
      expect(current.colorMode).toBe("dark");
      expect(dom.html.dataset.theme).toBe("dark");
      const messages = warnSpy.mock.calls.map((call) => String(call[0] ?? ""));
      expect(
        messages.some((message) => message.includes("contains whitespace")),
      ).toBe(true);
      expect(
        messages.some((message) =>
          message.includes("Failed to toggle theme class"),
        ),
      ).toBe(true);
    } finally {
      await restoreEnvironment(dom, state);
      warnSpy.mockRestore();
    }
  });

  it("documentElement 缺少 dataset 时跳过该属性写入而其他副作用仍生效", async () => {
    const dom = createDomStub();
    dom.html.dataset = undefined as unknown as Record<string, string>;
    vi.resetModules();
    const { useEnvironment } = await import("../useEnvironment");
    let state: ReturnType<typeof useEnvironment> | undefined;
    try {
      expect(() => {
        state = useEnvironment();
      }).not.toThrow();
      expect(state?.colorTheme).toBe("light");
      expect(dom.html.style.colorScheme).toBe("light");
      expect(dom.html.classList.contains("light")).toBe(true);
    } finally {
      await restoreEnvironment(dom, state);
    }
  });

  it("requestAnimationFrame 调用抛错时降级 setTimeout 并用 Date.now 合帧", async () => {
    const dom = createDomStub();
    Object.defineProperty(dom.window, "requestAnimationFrame", {
      configurable: true,
      value: () => {
        throw new Error("rAF call boom");
      },
    });
    vi.resetModules();
    const { useEnvironment } = await import("../useEnvironment");
    let state: ReturnType<typeof useEnvironment> | undefined;
    vi.useFakeTimers();
    try {
      state = useEnvironment();
      const before = dom.getInnerWidthReads();
      expect(() => dom.fire("resize")).not.toThrow();
      vi.advanceTimersByTime(16);
      expect(dom.getInnerWidthReads()).toBe(before + 1);
    } finally {
      vi.useRealTimers();
      await restoreEnvironment(dom, state);
    }
  });
});

describe("rAF 取消抛错降级（1.1.0）", () => {
  it("cancelAnimationFrame 抛错时降级为定时器合帧且不抛出", async () => {
    const dom = createDomStub();
    Object.defineProperty(dom.window, "requestAnimationFrame", {
      configurable: true,
      value: () => 1,
    });
    Object.defineProperty(dom.window, "cancelAnimationFrame", {
      configurable: true,
      value: () => {
        throw new Error("cancel rAF boom");
      },
    });
    vi.resetModules();
    const { useEnvironment } = await import("../useEnvironment");
    let state: ReturnType<typeof useEnvironment> | undefined;
    vi.useFakeTimers();
    try {
      state = useEnvironment();
      dom.fire("resize");
      expect(() => dom.fire("resize")).not.toThrow();
      const before = dom.getInnerWidthReads();
      vi.advanceTimersByTime(16);
      expect(dom.getInnerWidthReads()).toBe(before + 1);
    } finally {
      vi.useRealTimers();
      await restoreEnvironment(dom, state);
    }
  });
});
