import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { App } from "vue";
import { nextTick } from "vue";

import { createDomStub } from "./dom-stub";

const dom = createDomStub();

let useColorMode: typeof import("../useColorMode").useColorMode;
let usePreferredDark: typeof import("../useMediaQuery").usePreferredDark;
let useEventListener: typeof import("../useEventListener").useEventListener;
let useEnvironment: typeof import("../useEnvironment").useEnvironment;
let ComposablesPlugin: typeof import("../plugin").ComposablesPlugin;

function storage(): Storage {
  return dom.window.localStorage as Storage;
}

/** 最小 app 桩：只用到 config.globalProperties，不启动真实应用 */
function createAppStub(): App {
  return {
    config: { globalProperties: {} as Record<string, unknown> },
  } as unknown as App;
}

beforeAll(async () => {
  ({ useColorMode } = await import("../useColorMode"));
  ({ usePreferredDark } = await import("../useMediaQuery"));
  ({ useEventListener } = await import("../useEventListener"));
  ({ useEnvironment } = await import("../useEnvironment"));
  ({ ComposablesPlugin } = await import("../plugin"));
});

afterAll(async () => {
  // useEnvironment 是模块级单例：把主题恢复成 auto 再还原 DOM 桩，
  // 并让排队的 watcher 先跑完，避免它们读到已被删除的 document。
  useEnvironment().setThemeMode("auto");
  await nextTick();
  dom.restore();
});

describe("ComposablesPlugin 插件安装", () => {
  it("插件对象上可直接取到三个 composable", () => {
    expect(typeof ComposablesPlugin.useColorMode).toBe("function");
    expect(typeof ComposablesPlugin.usePreferredDark).toBe("function");
    expect(typeof ComposablesPlugin.useEventListener).toBe("function");
    // 与具名导出是同一批函数
    expect(ComposablesPlugin.useColorMode).toBe(useColorMode);
    expect(ComposablesPlugin.usePreferredDark).toBe(usePreferredDark);
    expect(ComposablesPlugin.useEventListener).toBe(useEventListener);
  });

  it("install 挂载 $env 并把 options 透传给 setupEnvironment", () => {
    const app = createAppStub();

    ComposablesPlugin.install(app, { storageKey: "plugin-theme" });

    const env = app.config.globalProperties.$env;
    expect(env).toBeDefined();
    expect(env).toBe(useEnvironment());
    // options 透传：写入的是配置的 key，默认 key 没有被写过
    expect(storage().getItem("plugin-theme")).toBe("auto");
    expect(storage().getItem("vueboot-color-mode")).toBeNull();
    expect(env.colorMode).toBe("auto");
    expect(typeof env.setThemeMode).toBe("function");
  });

  it("install 不传 options 时也挂载 $env，且不重复初始化配置", () => {
    const app = createAppStub();

    expect(() => ComposablesPlugin.install(app)).not.toThrow();
    expect(app.config.globalProperties.$env).toBe(useEnvironment());
  });

  it("install 对非法 app / options 静默跳过或忽略", () => {
    expect(() => ComposablesPlugin.install(null as never)).not.toThrow();
    expect(() => ComposablesPlugin.install(undefined as never)).not.toThrow();
    expect(() => ComposablesPlugin.install({} as never)).not.toThrow();
    expect(() =>
      ComposablesPlugin.install({
        config: { globalProperties: "not-an-object" },
      } as never),
    ).not.toThrow();
    expect(() =>
      ComposablesPlugin.install(createAppStub(), "bad" as never),
    ).not.toThrow();
    expect(() =>
      ComposablesPlugin.install(
        new Proxy(
          {},
          {
            get() {
              throw new Error("app getter boom");
            },
          },
        ) as never,
      ),
    ).not.toThrow();
  });

  it("install 对数组 / revoked Proxy options 静默按缺省处理", () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    const app = createAppStub();

    expect(() =>
      ComposablesPlugin.install(app, [] as never),
    ).not.toThrow();
    expect(app.config.globalProperties.$env).toBe(useEnvironment());
    expect(() =>
      ComposablesPlugin.install(createAppStub(), proxy as never),
    ).not.toThrow();
  });

  it("非法 app 在 dev 下告警一次，生产构建静默", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      ComposablesPlugin.install({} as never);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(String(warnSpy.mock.calls[0]?.[0] ?? "")).toContain(
        "ComposablesPlugin",
      );

      warnSpy.mockClear();
      vi.stubEnv("DEV", false);
      ComposablesPlugin.install({} as never);
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
      warnSpy.mockRestore();
    }
  });
});
