import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { effectScope } from "vue";

import { createDomStub } from "./dom-stub";

const dom = createDomStub();

let useEventListener: typeof import("../useEventListener").useEventListener;

/** dom-stub 的 window 只有 add / removeEventListener，按 EventTarget 使用 */
function windowTarget(): EventTarget {
  return dom.window as unknown as EventTarget;
}

beforeAll(async () => {
  ({ useEventListener } = await import("../useEventListener"));
});

afterAll(() => dom.restore());

describe("useEventListener", () => {
  it("scope 内注册的监听随 scope 停止自动摘除", () => {
    let hits = 0;
    const scope = effectScope();
    try {
      scope.run(() =>
        useEventListener(windowTarget(), "resize", () => {
          hits += 1;
        }),
      );

      dom.fire("resize");
      expect(hits).toBe(1);
    } finally {
      scope.stop();
    }

    // scope 释放等价于组件卸载：监听必须已经摘掉
    dom.fire("resize");
    expect(hits).toBe(1);
  });

  it("无 scope 时由返回的 stop 手动摘除", () => {
    let hits = 0;
    const stop = useEventListener(windowTarget(), "resize", () => {
      hits += 1;
    });

    dom.fire("resize");
    expect(hits).toBe(1);

    stop();
    dom.fire("resize");
    expect(hits).toBe(1);
  });

  it("stop 幂等：连续调用 3 次不抛错且只移除一次", () => {
    let hits = 0;
    const stop = useEventListener(windowTarget(), "resize", () => {
      hits += 1;
    });

    dom.fire("resize");
    expect(hits).toBe(1);

    expect(() => {
      stop();
      stop();
      stop();
    }).not.toThrow();

    dom.fire("resize");
    expect(hits).toBe(1);
  });

  it("target.addEventListener 抛错时降级为 noop，不向外抛", () => {
    const target = {
      addEventListener: () => {
        throw new Error("受限 WebView");
      },
      removeEventListener: () => undefined,
    } as unknown as EventTarget;

    let stop: (() => void) | undefined;
    expect(() => {
      stop = useEventListener(target, "resize", () => undefined);
    }).not.toThrow();

    expect(typeof stop).toBe("function");
    expect(() => stop?.()).not.toThrow();
  });

  it("target 为空时返回可调用的 noop，不会注册任何监听", () => {
    let hits = 0;
    const listener = (): void => {
      hits += 1;
    };

    const stopNull = useEventListener(null, "resize", listener);
    const stopUndefined = useEventListener(undefined, "resize", listener);

    expect(typeof stopNull).toBe("function");
    expect(typeof stopUndefined).toBe("function");
    expect(() => {
      stopNull();
      stopUndefined();
    }).not.toThrow();

    dom.fire("resize");
    expect(hits).toBe(0);
  });
});
