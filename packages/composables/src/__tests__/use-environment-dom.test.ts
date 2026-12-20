import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick } from "vue";

import { createDomStub } from "./dom-stub";

const dom = createDomStub({
  screenWidth: 390,
  screenHeight: 844,
  screenType: "portrait-primary",
});

let useEnvironment: typeof import("../useEnvironment").useEnvironment;

beforeAll(async () => {
  // 必须在 DOM 桩就位后动态导入：模块顶层仍会确定 canUseDOM，监听在首次调用时才注册
  ({ useEnvironment } = await import("../useEnvironment"));
});

afterAll(async () => {
  // 模块级单例还原，避免 --no-isolate 下串用
  useEnvironment().setThemeMode("auto");
  await nextTick();
  dom.restore();
});

describe("useEnvironment 的 DOM 生命周期", () => {
  it("首次在组件 scope 内调用后，scope 停止不会冻结环境 watcher", async () => {
    const scope = effectScope();
    const env = scope.run(() => useEnvironment());
    if (!env) throw new Error("useEnvironment did not return a value");

    await nextTick();
    expect(dom.html.dataset.theme).toBe("light");
    expect(dom.html.classList.contains("light")).toBe(true);

    env.setThemeMode("dark");
    await nextTick();
    expect(dom.html.dataset.theme).toBe("dark");
    expect(dom.html.classList.contains("dark")).toBe(true);
    // 默认不写第三方 UI 的暗色 class
    expect(dom.html.classList.contains("van-theme-dark")).toBe(false);

    // 等价于使用 useEnvironment() 的组件卸载
    scope.stop();

    env.setThemeMode("light");
    await nextTick();
    // watcher 属于模块而不是首次调用方，卸载后仍要同步 <html>
    expect(dom.html.dataset.theme).toBe("light");
    expect(dom.html.classList.contains("light")).toBe(true);
    expect(dom.html.classList.contains("van-theme-dark")).toBe(false);
  });

  it("resize 通过 rAF 合帧，只在回调里读取一次视口", async () => {
    vi.useFakeTimers();
    try {
      const before = dom.getInnerWidthReads();

      dom.fire("resize");
      // 同步阶段不应读取布局
      expect(dom.getInnerWidthReads()).toBe(before);

      dom.flushRaf();
      expect(dom.getInnerWidthReads()).toBe(before + 1);

      // resize 不再额外安排 120ms 补读
      vi.advanceTimersByTime(500);
      expect(dom.getInnerWidthReads()).toBe(before + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("orientationchange 仍立即读取并在 120ms 后补读", () => {
    vi.useFakeTimers();
    try {
      const before = dom.getInnerWidthReads();

      dom.fire("orientationchange");
      expect(dom.getInnerWidthReads()).toBe(before + 1);

      vi.advanceTimersByTime(120);
      expect(dom.getInnerWidthReads()).toBe(before + 2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("连续 orientationchange 只保留最后一次 120ms 补读", () => {
    vi.useFakeTimers();
    try {
      const before = dom.getInnerWidthReads();

      dom.fire("orientationchange");
      dom.fire("orientationchange");
      expect(dom.getInnerWidthReads()).toBe(before + 2);

      vi.advanceTimersByTime(120);
      // 第一次的定时器已被清除，只补读一次
      expect(dom.getInnerWidthReads()).toBe(before + 3);
    } finally {
      vi.useRealTimers();
    }
  });
});
