import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createDomStub } from "./dom-stub";

// 失败点发生在 useStorage 已经写入默认值之后、useColorMode 首次 querySelector 之时，
// 因此下面的断言检查的正是「初始化失败留下的 storage 残留」。
const dom = createDomStub();

const documentStub = dom.document as { querySelector: () => unknown };
const originalQuerySelector = documentStub.querySelector;

let useEnvironment: typeof import("../useEnvironment").useEnvironment;
let setupEnvironment: typeof import("../useEnvironment").setupEnvironment;

interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

function storage(): StorageLike {
  return dom.window.localStorage as StorageLike;
}

/** dom-stub 的 Storage 有 removeItem，但类型上按可选处理，不加方法到 dom-stub */
function clearStored(key: string): void {
  storage().removeItem?.(key);
}

function blockQuerySelector(): void {
  documentStub.querySelector = () => {
    throw new Error("querySelector blocked");
  };
}

beforeAll(async () => {
  ({ useEnvironment, setupEnvironment } = await import("../useEnvironment"));
});

afterAll(() => {
  documentStub.querySelector = originalQuerySelector;
  dom.restore();
});

describe("useEnvironment 初始化失败后的 storage 清理", () => {
  it("初始化失败时删除本次写入的默认值", () => {
    // vitest.config.ts 开了 restoreMocks，spy 必须在用例内创建，
    // 放到 beforeAll 会在每个用例前被还原，Vue 的 warn 依旧会漏出来。
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(storage().getItem("vueboot-color-mode")).toBeNull();
      blockQuerySelector();
      expect(() => useEnvironment()).toThrow("querySelector blocked");
      expect(storage().getItem("vueboot-color-mode")).toBeNull();
    } finally {
      warnSpy.mockRestore();
      errorSpy.mockRestore();
      documentStub.querySelector = originalQuerySelector;
    }
  });

  it("初始化前已有的主题值不会被回滚删除", () => {
    // vitest.config.ts 开了 restoreMocks，spy 必须在用例内创建，
    // 放到 beforeAll 会在每个用例前被还原，Vue 的 warn 依旧会漏出来。
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      storage().setItem("vueboot-color-mode", "dark");
      blockQuerySelector();
      expect(() => useEnvironment()).toThrow("querySelector blocked");
      expect(storage().getItem("vueboot-color-mode")).toBe("dark");
    } finally {
      warnSpy.mockRestore();
      errorSpy.mockRestore();
      documentStub.querySelector = originalQuerySelector;
      // 本用例预置过 dark，恢复干净，避免影响后续
      clearStored("vueboot-color-mode");
    }
  });

  it("回滚窗口内其他标签页写入的主题值不会被误删", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const rawStorage = dom.window.localStorage as StorageLike;
    const originalSetItem = rawStorage.setItem;
    try {
      // 模拟其他标签页在本次 writeDefaults 之后立即写入 dark
      rawStorage.setItem = (key: string, _value: string) => {
        originalSetItem.call(rawStorage, key, "dark");
      };
      blockQuerySelector();
      expect(() => useEnvironment()).toThrow("querySelector blocked");
      expect(storage().getItem("vueboot-color-mode")).toBe("dark");
      expect(storage().getItem("vueboot-color-mode")).not.toBeNull();
    } finally {
      rawStorage.setItem = originalSetItem;
      warnSpy.mockRestore();
      errorSpy.mockRestore();
      documentStub.querySelector = originalQuerySelector;
      clearStored("vueboot-color-mode");
    }
  });

  it("自定义 storageKey 时清理的是配置的 key", () => {
    // vitest.config.ts 开了 restoreMocks，spy 必须在用例内创建，
    // 放到 beforeAll 会在每个用例前被还原，Vue 的 warn 依旧会漏出来。
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      // 配置只在初始化时读取，必须让 setupEnvironment() 走到失败路径才能验证清理目标
      blockQuerySelector();
      expect(() => setupEnvironment({ storageKey: "app-theme" })).toThrow(
        "querySelector blocked",
      );
      expect(storage().getItem("app-theme")).toBeNull();
      expect(storage().getItem("vueboot-color-mode")).toBeNull();
    } finally {
      warnSpy.mockRestore();
      errorSpy.mockRestore();
      documentStub.querySelector = originalQuerySelector;
      clearStored("app-theme");
      clearStored("vueboot-color-mode");
    }
  });
});
