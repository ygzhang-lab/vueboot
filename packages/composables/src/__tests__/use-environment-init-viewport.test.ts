import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nextTick } from "vue";

import { createDomStub } from "./dom-stub";

// 懒初始化：导入模块不读视口，运行时在首次 useEnvironment() 调用内创建。
// 这里让 innerWidth 的第一次读取返回 0（相当于创建运行时那一刻容器仍隐藏），
// 之后返回真实宽度，从而确定性地验证 ensureEnvironment 的首次补读。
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

/** 首次读取返回 0，之后走 dom-stub 原有 getter（保留 getInnerWidthReads 计数） */
function makeWidthUnavailableWhenRuntimeCreated(): void {
  const descriptor = Object.getOwnPropertyDescriptor(dom.window, "innerWidth");
  if (!descriptor?.get) throw new Error("dom-stub innerWidth should have a getter");
  const readWidth = descriptor.get;
  let reads = 0;
  Object.defineProperty(dom.window, "innerWidth", {
    configurable: true,
    get: () => (reads++ === 0 ? 0 : readWidth.call(dom.window)),
    set: descriptor.set,
  });
}

describe("useEnvironment 首次初始化补读视口", () => {
  it("创建运行时读到的 0 会在首次初始化时补读为真实宽度", () => {
    // 导入模块不应读取视口；一旦读到，说明还有模块顶层初始化
    expect(dom.getInnerWidthReads()).toBe(0);

    // 容器变为可见
    const win = dom.window as { innerWidth: number; innerHeight: number };
    win.innerWidth = 390;
    win.innerHeight = 844;
    makeWidthUnavailableWhenRuntimeCreated();

    const env = useEnvironment();

    expect(env.width).toBe(390);
    expect(env.height).toBe(844);
    expect(env.isPortrait).toBe(true);
    // 恰好两次读取：创建运行时一次（读到 0）、首次初始化补读一次；
    // 第一次被上面的 getter 短路、没有透传到 dom-stub，所以这里计到 1。
    // 删掉 ensureEnvironment 里的 rt.refreshViewport() 后这里会变成 0，用例失败
    expect(dom.getInnerWidthReads()).toBe(1);
  });
});
