import { afterAll, describe, expect, it, vi } from "vitest";

import { createDomStub } from "./dom-stub";

// 0.4.0 的 sideEffects: false 依赖「导入模块不触碰 DOM」。
// 这里对整个入口做回归：导入后不读视口、不注册 window 监听、不探测媒体查询、不写 head。
const dom = createDomStub();

afterAll(() => dom.restore());

describe("导入包入口不产生 DOM 副作用", () => {
  it("导入 ../index 后没有视口读取、监听、媒体查询与 head 写入", async () => {
    const listeners: string[] = [];
    const originalAddEventListener = dom.window.addEventListener as (
      type: string,
      cb: (event: unknown) => void,
    ) => void;
    dom.window.addEventListener = (type: string, cb: (event: unknown) => void) => {
      listeners.push(type);
      originalAddEventListener.call(dom.window, type, cb);
    };

    const mediaQueries: string[] = [];
    const originalMatchMedia = dom.window.matchMedia as (query: string) => unknown;
    dom.window.matchMedia = (query: string) => {
      mediaQueries.push(query);
      return originalMatchMedia.call(dom.window, query);
    };

    let rafReads = 0;
    const originalRaf = dom.window.requestAnimationFrame as (
      cb: FrameRequestCallback,
    ) => number;
    Object.defineProperty(dom.window, "requestAnimationFrame", {
      configurable: true,
      get() {
        rafReads += 1;
        return originalRaf;
      },
    });

    // 确保导入发生在全新的模块实例上，不受其他用例的模块缓存影响
    vi.resetModules();
    const mod = await import("../index");

    expect(dom.getInnerWidthReads()).toBe(0);
    expect(listeners).toEqual([]);
    expect(mediaQueries).toEqual([]);
    expect(rafReads).toBe(0);
    expect(dom.createdStyles).toEqual([]);
    expect(dom.headChildren()).toEqual([]);

    // 阳性对照：真的初始化一次，探针必须能捕获副作用，否则上面的空断言没有意义
    mod.setupEnvironment();
    expect(listeners).toContain("orientationchange");
    expect(listeners).toContain("resize");
    expect(mediaQueries).toContain("(prefers-color-scheme: dark)");
  });
});
