import { describe, expect, it } from "vitest";
import { nextTick } from "vue";

import { useColorMode } from "../useColorMode";
import { useEventListener } from "../useEventListener";
import { usePreferredDark } from "../useMediaQuery";

/**
 * 本文件**不安装任何 DOM 桩**（node 环境没有 window / document），
 * 用来验证三个内联函数在 SSR 下的降级：不监听、不抛错、写入只改内存。
 */
describe("composables 的 SSR 安全", () => {
  it("前提：node 环境没有全局 window", () => {
    expect(typeof window).toBe("undefined");
  });

  it("useColorMode 在无 DOM 时可读可写且不抛错", async () => {
    // 默认返回解析后的 light / dark；emitAuto 才能读到 storage 里的原始值
    expect(
      useColorMode({ storageKey: "t", initialValue: "auto" }).value,
    ).toBe("light");

    const mode = useColorMode({
      storageKey: "t",
      initialValue: "auto",
      emitAuto: true,
    });
    expect(mode.value).toBe("auto");

    mode.value = "dark";
    await nextTick();
    expect(mode.value).toBe("dark");
  });

  it("useColorMode 在无 DOM 下使用自定义 storage 写入不抛错", async () => {
    const map = new Map<string, string>();
    const custom = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
      removeItem: (key: string) => void map.delete(key),
    } as unknown as Storage;
    const mode = useColorMode({
      storageKey: "ssr-custom",
      initialValue: "light",
      emitAuto: true,
      storage: custom,
    });

    mode.value = "dark";
    await nextTick();
    expect(mode.value).toBe("dark");
    expect(map.get("ssr-custom")).toBe("dark");
  });

  it("usePreferredDark 在无 DOM 时恒为 false", () => {
    expect(usePreferredDark().value).toBe(false);
  });

  it("useEventListener 在没有 target 时返回可调用的 noop", () => {
    const stop = useEventListener(undefined, "storage", () => undefined);

    expect(typeof stop).toBe("function");
    expect(() => stop()).not.toThrow();
  });
});
