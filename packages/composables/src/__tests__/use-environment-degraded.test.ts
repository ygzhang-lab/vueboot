import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nextTick } from "vue";

import { createDomStub } from "./dom-stub";

const dom = createDomStub({ screenType: undefined });
const windowStub = dom.window as Record<string, unknown>;
const storage = windowStub.localStorage as Storage;

// 受限 WebView：window.orientation 读取抛错，应回退到 viewport 判定
Object.defineProperty(windowStub, "orientation", {
  configurable: true,
  get() {
    throw new Error("orientation blocked");
  },
});

// visualViewport 存在时也要监听它的 resize（软键盘 / 缩放场景）
type ResizeHandler = () => void;
let visualViewportHandler: ResizeHandler | undefined;
windowStub.visualViewport = {
  addEventListener(type: string, handler: ResizeHandler) {
    if (type === "resize") visualViewportHandler = handler;
  },
  removeEventListener() {
    /* 目录不依赖摘除，保留最小桩 */
  },
};

// Safari 隐私模式 / 受限 WebView：storage 可以写，但读取抛错
const originalGetItem = storage.getItem;
storage.getItem = () => {
  throw new Error("storage blocked");
};

let useEnvironment: typeof import("../useEnvironment").useEnvironment;

beforeAll(async () => {
  ({ useEnvironment } = await import("../useEnvironment"));
});

afterAll(async () => {
  useEnvironment().setThemeMode("auto");
  await nextTick();
  storage.getItem = originalGetItem;
  dom.restore();
});

describe("useEnvironment 降级路径", () => {
  it("storage 读取失败时仍能初始化，主题回落到 auto / light", () => {
    const env = useEnvironment();

    expect(env.colorMode).toBe("auto");
    expect(env.isDark).toBe(false);
    expect(env.colorTheme).toBe("light");
    expect(dom.html.classList.contains("light")).toBe(true);
  });

  it("screen.orientation 与 window.orientation 都不可用时以视口判定方向", () => {
    const env = useEnvironment();

    expect(env.orientationSupported).toBe(false);
    expect(env.orientation).toBeUndefined();
    expect(env.width).toBe(800);
    expect(env.height).toBe(600);
    expect(env.resolvedOrientation).toBe("landscape");
    expect(env.orientationSource).toBe("viewport");
  });

  it("visualViewport.resize 同样通过 rAF 合帧读取视口", () => {
    useEnvironment();
    expect(typeof visualViewportHandler).toBe("function");

    const before = dom.getInnerWidthReads();
    visualViewportHandler?.();
    expect(dom.getInnerWidthReads()).toBe(before);

    dom.flushRaf();
    expect(dom.getInnerWidthReads()).toBe(before + 1);
  });

  it("同一帧内多次 resize 只保留最后一次读取", () => {
    useEnvironment();
    const before = dom.getInnerWidthReads();

    dom.fire("resize");
    dom.fire("resize");
    dom.flushRaf();

    expect(dom.getInnerWidthReads()).toBe(before + 1);
  });
});
