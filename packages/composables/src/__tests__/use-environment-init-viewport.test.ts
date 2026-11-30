import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDomStub } from "./dom-stub";

// 模块加载时视口不可读（预渲染 / 隐藏容器），首次 useEnvironment() 之前才可读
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

afterAll(() => dom.restore());

describe("useEnvironment 首次初始化补读视口", () => {
  it("模块加载时视口为 0，初始化时补读后拿到真实宽高", () => {
    // 容器变为可见
    (dom.window as unknown as { innerWidth: number }).innerWidth = 390;
    (dom.window as unknown as { innerHeight: number }).innerHeight = 844;

    const env = useEnvironment();

    expect(env.width).toBe(390);
    expect(env.height).toBe(844);
    expect(env.isPortrait).toBe(true);
  });
});