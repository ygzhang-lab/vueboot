import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { effectScope, isRef, nextTick } from "vue";

import { createDomStub } from "./dom-stub";

// prefersDark 为运行期可变状态：matchMedia 初值 false，由 fireMediaQuery 驱动变化
const dom = createDomStub({ prefersDark: false });

let useMediaQuery: typeof import("../useMediaQuery").useMediaQuery;
let usePreferredDark: typeof import("../useMediaQuery").usePreferredDark;

beforeAll(async () => {
  ({ useMediaQuery, usePreferredDark } = await import("../useMediaQuery"));
});

afterAll(() => dom.restore());

describe("usePreferredDark 系统暗色偏好", () => {
  it("初值来自 matchMedia，且返回的是 ref", () => {
    const scope = effectScope();
    try {
      const dark = scope.run(() => usePreferredDark());
      if (!dark) throw new Error("usePreferredDark did not return a value");

      expect(isRef(dark)).toBe(true);
      expect(dark.value).toBe(false);
    } finally {
      scope.stop();
    }
  });

  it("matchMedia 变化后响应式更新", async () => {
    const scope = effectScope();
    try {
      const dark = scope.run(() => usePreferredDark());
      if (!dark) throw new Error("usePreferredDark did not return a value");

      dom.fireMediaQuery(true);
      await nextTick();
      expect(dark.value).toBe(true);

      dom.fireMediaQuery(false);
      await nextTick();
      expect(dark.value).toBe(false);
    } finally {
      scope.stop();
    }
  });

  it("多个实例都会收到同一批 matchMedia 变化", async () => {
    const scope = effectScope();
    try {
      // 每个实例各自持有一个 MediaQueryList，只派发最后一个会漏掉前一个
      const first = scope.run(() => usePreferredDark());
      const second = scope.run(() => usePreferredDark());
      if (!first || !second) throw new Error("usePreferredDark did not return a value");

      expect(first.value).toBe(false);
      expect(second.value).toBe(false);

      dom.fireMediaQuery(true);
      await nextTick();

      expect(first.value).toBe(true);
      expect(second.value).toBe(true);
    } finally {
      scope.stop();
    }
  });

  it("matchMedia 不可用时退化为恒 false", () => {
    const originalMatchMedia = dom.window.matchMedia;
    dom.window.matchMedia = undefined;

    const scope = effectScope();
    try {
      const query = scope.run(() =>
        useMediaQuery("(prefers-color-scheme: dark)"),
      );
      if (!query) throw new Error("useMediaQuery did not return a value");

      expect(query.value).toBe(false);
    } finally {
      scope.stop();
      dom.window.matchMedia = originalMatchMedia;
    }
  });
});

describe("无作用域重复调用告警（1.1.0）", () => {
  it("无活跃 effectScope 时多次调用 usePreferredDark 会告警", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      usePreferredDark();
      usePreferredDark();

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          "usePreferredDark() / useMediaQuery() was called multiple times without an active effectScope",
        ),
      );
    } finally {
      warnSpy.mockRestore();
    }
  });
});
