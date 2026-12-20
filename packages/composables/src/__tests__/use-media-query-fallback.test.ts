import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { effectScope, nextTick } from "vue";

import { createDomStub } from "./dom-stub";

const dom = createDomStub({ prefersDark: false });

let useMediaQuery: typeof import("../useMediaQuery").useMediaQuery;

beforeAll(async () => {
  ({ useMediaQuery } = await import("../useMediaQuery"));
});

afterAll(() => dom.restore());

type ChangeHandler = (event: { matches: boolean }) => void;

/** 老 Safari 的 MediaQueryList：只有 addListener / removeListener */
function installLegacyMatchMedia(initialMatches: boolean): {
  fire: (matches: boolean) => void;
  removed: () => boolean;
} {
  let matches = initialMatches;
  let listener: ChangeHandler | undefined;
  let removed = false;

  dom.window.matchMedia = () => ({
    get matches() {
      return matches;
    },
    addListener(handler: ChangeHandler) {
      listener = handler;
    },
    removeListener(handler: ChangeHandler) {
      if (handler === listener) removed = true;
    },
  });

  return {
    fire(next: boolean) {
      matches = next;
      listener?.({ matches: next });
    },
    removed: () => removed,
  };
}

describe("useMediaQuery 降级路径", () => {
  it("matchMedia 抛错时恒 false 且不抛", () => {
    const original = dom.window.matchMedia;
    dom.window.matchMedia = () => {
      throw new Error("restricted WebView does not support this query");
    };

    const scope = effectScope();
    try {
      const query = scope.run(() =>
        useMediaQuery("(prefers-color-scheme: dark)"),
      );
      if (!query) throw new Error("useMediaQuery did not return a value");

      expect(query.value).toBe(false);
    } finally {
      scope.stop();
      dom.window.matchMedia = original;
    }
  });

  it("只有 addListener 的旧实现仍能跟踪变化，并在 scope 停止时摘除", async () => {
    const original = dom.window.matchMedia;
    const legacy = installLegacyMatchMedia(false);

    const scope = effectScope();
    try {
      const query = scope.run(() =>
        useMediaQuery("(prefers-color-scheme: dark)"),
      );
      if (!query) throw new Error("useMediaQuery did not return a value");

      expect(query.value).toBe(false);

      legacy.fire(true);
      await nextTick();
      expect(query.value).toBe(true);

      legacy.fire(false);
      await nextTick();
      expect(query.value).toBe(false);
    } finally {
      scope.stop();
      dom.window.matchMedia = original;
    }

    expect(legacy.removed()).toBe(true);
  });

  it("无 scope 时只在 matchMediaList 上注册，不调用 onScopeDispose", () => {
    const original = dom.window.matchMedia;
    const legacy = installLegacyMatchMedia(true);

    try {
      // 没有活动 scope：注册后不挂 scope 清理，也不应产生 Vue 警告
      const query = useMediaQuery("(prefers-color-scheme: dark)");
      expect(query.value).toBe(true);

      legacy.fire(false);
      expect(query.value).toBe(false);
    } finally {
      dom.window.matchMedia = original;
    }
  });

  it("两种注册方法都不存在时保持初始值，不抛错", () => {
    const original = dom.window.matchMedia;
    dom.window.matchMedia = () => ({ matches: true });

    try {
      const query = useMediaQuery("(prefers-color-scheme: dark)");
      expect(query.value).toBe(true);
    } finally {
      dom.window.matchMedia = original;
    }
  });

  it("addListener 自身抛错时保持初始值且不抛", () => {
    const original = dom.window.matchMedia;
    dom.window.matchMedia = () => ({
      matches: true,
      addListener() {
        throw new Error("registration rejected");
      },
      removeListener() {
        /* noop */
      },
    });

    const scope = effectScope();
    try {
      const query = scope.run(() =>
        useMediaQuery("(prefers-color-scheme: dark)"),
      );
      if (!query) throw new Error("useMediaQuery did not return a value");

      expect(query.value).toBe(true);
    } finally {
      scope.stop();
      dom.window.matchMedia = original;
    }
  });

  it("window.matchMedia 属性读取抛错时恒为 false 且不抛错", () => {
    const descriptor = Object.getOwnPropertyDescriptor(dom.window, "matchMedia");
    Object.defineProperty(dom.window, "matchMedia", {
      configurable: true,
      get() {
        throw new Error("matchMedia getter blocked");
      },
    });

    const scope = effectScope();
    try {
      const query = scope.run(() =>
        useMediaQuery("(prefers-color-scheme: dark)"),
      );
      if (!query) throw new Error("useMediaQuery did not return a value");
      expect(query.value).toBe(false);
    } finally {
      scope.stop();
      if (descriptor) {
        Object.defineProperty(dom.window, "matchMedia", descriptor);
      }
    }
  });

  it("MediaQueryList 的 matches / addEventListener / addListener 属性读取抛错时降级", () => {
    const original = dom.window.matchMedia;
    const cases: Array<() => unknown> = [
      () => ({
        get matches(): boolean {
          throw new Error("matches blocked");
        },
        addEventListener() {},
        removeEventListener() {},
      }),
      () => ({
        matches: true,
        get addEventListener(): unknown {
          throw new Error("addEventListener blocked");
        },
        get addListener(): unknown {
          throw new Error("addListener blocked");
        },
      }),
      () => ({
        matches: false,
        get addEventListener(): unknown {
          throw new Error("addEventListener blocked");
        },
        addListener() {
          throw new Error("legacy add blocked");
        },
        removeListener() {},
      }),
    ];

    try {
      for (const createMql of cases) {
        dom.window.matchMedia = createMql;
        const scope = effectScope();
        try {
          const query = scope.run(() =>
            useMediaQuery("(prefers-color-scheme: dark)"),
          );
          if (!query) throw new Error("useMediaQuery did not return a value");
          expect(typeof query.value).toBe("boolean");
        } finally {
          scope.stop();
        }
      }
    } finally {
      dom.window.matchMedia = original;
    }
  });
});