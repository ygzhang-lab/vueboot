import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

import { createDomStub } from "./dom-stub";

const dom = createDomStub({
  innerWidth: 0,
  innerHeight: 0,
  clientWidth: 0,
  clientHeight: 0,
  screenWidth: 390,
  screenHeight: 844,
  screenType: "portrait-primary",
});

const documentStub = dom.document as { querySelector: () => unknown };
const originalQuerySelector = documentStub.querySelector;

let useEnvironment: typeof import("../useEnvironment").useEnvironment;
let setupEnvironment: typeof import("../useEnvironment").setupEnvironment;
/** 初始化成功后的单例，仅用于结束前还原主题；初始化失败时保持 undefined */
let initializedEnv: ReturnType<typeof useEnvironment> | undefined;

beforeAll(async () => {
  ({ useEnvironment, setupEnvironment } = await import("../useEnvironment"));
});

afterAll(async () => {
  if (initializedEnv) {
    initializedEnv.setThemeMode("auto");
    await nextTick();
  }
  documentStub.querySelector = originalQuerySelector;
  dom.restore();
});

describe("useEnvironment 初始化容错", () => {
  it("首次初始化抛错后，环境恢复时能重试成功", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      // 受限 WebView：useColorMode 初始化时的 querySelector 抛错
      documentStub.querySelector = () => {
        throw new Error("querySelector blocked");
      };
      expect(() => useEnvironment()).toThrow("querySelector blocked");

      // 环境恢复后必须能重试，而不是永久抛「初始化失败」
      documentStub.querySelector = originalQuerySelector;
      const env = useEnvironment();
      initializedEnv = env;
      expect(env.colorMode).toBe("auto");

      env.setThemeMode("dark");
      await nextTick();
      expect(dom.html.dataset.theme).toBe("dark");
    } finally {
      documentStub.querySelector = originalQuerySelector;
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });

  it("首次初始化之后再调 setupEnvironment() 会警告且不改变已生效配置", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      setupEnvironment({ storageKey: "another-key", darkClass: "other-dark" });
      expect(warnSpy).toHaveBeenCalled();
      expect(dom.html.classList.contains("other-dark")).toBe(false);
    } finally {
      warnSpy.mockRestore();
    }
  });
});
