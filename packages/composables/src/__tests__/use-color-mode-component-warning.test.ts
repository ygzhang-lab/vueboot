import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createRenderer, defineComponent } from "vue";

import { createDomStub } from "./dom-stub";

/**
 * 覆盖「组件 setup 作用域内调用 useColorMode 时 dev 只告警一次」。
 *
 * node 环境没有 DOM：先装 DOM 桩，再动态 import useColorMode（模块加载时即确定 canUseDOM）。
 * 组件挂载沿用仓库既有的 createRenderer 自定义渲染器范式（见 packages/event 的测试），
 * 不引入 @vue/test-utils / jsdom。
 */
const dom = createDomStub();

let useColorMode: typeof import("../useColorMode").useColorMode;

/** 用例用到的 storage key，结束时统一清掉 */
const STORAGE_KEYS = [
  "warn-a",
  "warn-b",
  "warn-c",
  "warn-prod-a",
  "warn-prod-b",
];

function storage(): Storage {
  return dom.window.localStorage as Storage;
}

/** 无 DOM 的最小自定义渲染器：只需要真实走 setup / mount / unmount 生命周期 */
const testRenderer = createRenderer({
  patchProp() {},
  insert() {},
  remove() {},
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  setText() {},
  setElementText() {},
  parentNode: () => null,
  nextSibling: () => null,
  querySelector: () => null,
  setScopeId() {},
});

/** 挂载一个在 setup 内调用 useColorMode 的空组件，返回 app 以便卸载 */
function mountColorModeComponent(
  storageKey: string,
  colorMode: typeof useColorMode,
) {
  const app = testRenderer.createApp(
    defineComponent({
      setup() {
        colorMode({ storageKey, initialValue: "auto" });
        return () => null;
      },
    }),
  );
  app.mount({});
  return app;
}

beforeAll(async () => {
  ({ useColorMode } = await import("../useColorMode"));
});

afterAll(() => {
  for (const key of STORAGE_KEYS) storage().removeItem(key);
  dom.restore();
});

describe("useColorMode 组件作用域告警", () => {
  it("组件 setup 内调用时 dev 只告警一次", () => {
    // 告警链路只在 development 构建生效；失败说明告警没接上
    const meta = import.meta as ImportMeta & { env?: { DEV?: boolean } };
    expect(meta.env?.DEV).toBe(true);

    // restoreMocks 会在用例之间还原 spy，必须在用例内创建
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const first = mountColorModeComponent("warn-a", useColorMode);
    const second = mountColorModeComponent("warn-b", useColorMode);
    try {
      // 两个组件都在 setup 里调用了 useColorMode，但同一条文案只告警一次
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const message = String(warnSpy.mock.calls[0]?.[0] ?? "");
      expect(message).toContain("useColorMode()");
      expect(message).toContain("component scope");
    } finally {
      second.unmount();
      first.unmount();
    }
  });

  it("生产构建下组件 setup 内调用不告警", async () => {
    vi.stubEnv("DEV", false);
    vi.resetModules();
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fresh = await import("../useColorMode");
    const app = mountColorModeComponent("warn-c", fresh.useColorMode);
    try {
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      app.unmount();
      vi.unstubAllEnvs();
    }
  });
});

describe("无作用域重复调用告警的生产静默（1.1.0）", () => {
  it("生产构建下重复调用 useColorMode / usePreferredDark 不告警", async () => {
    vi.stubEnv("DEV", false);
    try {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.resetModules();
      const colorMod = await import("../useColorMode");
      const mediaMod = await import("../useMediaQuery");
      colorMod.useColorMode({ storageKey: "warn-prod-a", initialValue: "auto" });
      colorMod.useColorMode({ storageKey: "warn-prod-b", initialValue: "auto" });
      mediaMod.usePreferredDark();
      mediaMod.usePreferredDark();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
