import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createDomStub } from "./dom-stub";

// jsdom 默认 / 老 WebView 没有 requestAnimationFrame
const dom = createDomStub({ supportsRaf: false });

let useEnvironment: typeof import("../useEnvironment").useEnvironment;

beforeAll(async () => {
  ({ useEnvironment } = await import("../useEnvironment"));
});

afterAll(() => dom.restore());

describe("useEnvironment resize 合帧降级", () => {
  it("没有 requestAnimationFrame 时回退到 setTimeout，仍然合帧且不抛错", () => {
    useEnvironment();
    expect(dom.window.requestAnimationFrame).toBeUndefined();

    vi.useFakeTimers();
    try {
      const before = dom.getInnerWidthReads();

      expect(() => {
        // 同一帧内连续 resize：后一次要清掉前一次的定时器
        dom.fire("resize");
        dom.fire("resize");
      }).not.toThrow();
      expect(dom.getInnerWidthReads()).toBe(before);

      vi.advanceTimersByTime(16);
      expect(dom.getInnerWidthReads()).toBe(before + 1);

      vi.advanceTimersByTime(500);
      expect(dom.getInnerWidthReads()).toBe(before + 1);
    } finally {
      vi.useRealTimers();
    }
  });
});
