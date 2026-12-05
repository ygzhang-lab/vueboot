import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nextTick } from "vue";

import { createDomStub } from "./dom-stub";

// 隐藏容器 / 预渲染 / 首帧：innerWidth 与 clientWidth 都是 0，
// 但 screen 给出了 390×844 的物理尺寸。
const dom = createDomStub({
  innerWidth: 0,
  innerHeight: 0,
  clientWidth: 0,
  clientHeight: 0,
  screenWidth: 390,
  screenHeight: 844,
  screenType: "portrait-primary",
});

let useEnvironment: typeof import("../useEnvironment").useEnvironment;

beforeAll(async () => {
  ({ useEnvironment } = await import("../useEnvironment"));
});

afterAll(async () => {
  useEnvironment().setThemeMode("auto");
  await nextTick();
  dom.restore();
});

describe("useEnvironment 视口不可用", () => {
  it("视口为 0 时不回退 screen 物理尺寸", () => {
    const env = useEnvironment();

    // 0 是合法的“视口读不到”状态，screen 尺寸不能冒充 width / height
    expect(env.width).toBe(0);
    expect(env.height).toBe(0);
    // 方向仍可回退到 screen.orientation
    expect(env.resolvedOrientation).toBe("portrait");
    expect(env.orientationSource).toBe("screen");
    expect(env.isPortrait).toBe(true);
  });
});
