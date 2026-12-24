import { describe, expect, it, vi } from "vitest";

import { useColorMode } from "../useColorMode";
import { setupEnvironment, useEnvironment } from "../useEnvironment";
import { useEventListener } from "../useEventListener";
import { resolveOrientation } from "../orientation";
import {
  compareVersion,
  detectDeviceCapabilities,
  detectTouchSupport,
  isVersionAtLeast,
  isVersionKnown,
  parseUserAgent,
  readAndroidVersionFromClientHints,
  readUserAgentSnapshot,
} from "../user-agent";
import type { ThemeMode } from "../useEnvironment";
import type { UseColorModeOptions } from "../useColorMode";
import type { UserAgentInput } from "../user-agent";

const ANDROID_TABLET =
  "Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36";

/**
 * 入参校验回归：公共导出在 JS 调用方传 null / 错误类型时
 * 不得抛意外 TypeError，按文档化兜底值处理。
 */
describe("parseUserAgent 入参校验", () => {
  it("签名允许直接传 null / undefined / 省略", () => {
    expect(parseUserAgent(null).rawUserAgent).toBe("");
    expect(parseUserAgent(undefined).rawUserAgent).toBe("");
    expect(parseUserAgent().rawUserAgent).toBe("");
  });

  it("input 为 null / undefined 时返回空快照而不是抛错", () => {
    const fromNull = parseUserAgent(null as unknown as UserAgentInput);
    const fromUndefined = parseUserAgent(undefined as unknown as UserAgentInput);

    for (const snapshot of [fromNull, fromUndefined]) {
      expect(snapshot.rawUserAgent).toBe("");
      expect(snapshot.osName).toBeNull();
      expect(snapshot.isMobile).toBe(false);
      expect(snapshot.isTablet).toBe(false);
      expect(snapshot.isDesktop).toBe(false);
      expect(snapshot.isTouch).toBe(false);
      expect(snapshot.isWeChat).toBe(false);
    }
  });

  it("userAgent 不是字符串时按空 UA 处理", () => {
    expect(
      parseUserAgent({ userAgent: 123 as unknown as string }).rawUserAgent,
    ).toBe("");
    // 空 UA 下触屏能力探查仍然有效；isWeChat 自 1.1.2 起只认 UA 标记
    expect(
      parseUserAgent({
        userAgent: null as unknown as string,
        hasWeixinBridge: true,
      }).isWeChat,
    ).toBe(false);
  });

  it("touch 只接受布尔值，错误类型回落 maxTouchPoints 推断", () => {
    const snapshot = parseUserAgent({
      userAgent: "",
      maxTouchPoints: 0,
      touch: "true" as unknown as boolean,
    });

    expect(snapshot.isTouch).toBe(false);
    expect(typeof snapshot.isTouch).toBe("boolean");
  });

  it("maxTouchPoints / screenShortSide 非数字时按 0 处理", () => {
    const touch = parseUserAgent({
      userAgent: "",
      maxTouchPoints: "5" as unknown as number,
    });
    expect(touch.isTouch).toBe(false);

    // 短边字符串不能被当成窄屏：Android 平板 UA 缺 Mobile 段，仍应判为平板
    const tablet = parseUserAgent({
      userAgent: ANDROID_TABLET,
      screenShortSide: "300" as unknown as number,
    });
    expect(tablet.isTablet).toBe(true);
    expect(tablet.isMobile).toBe(false);
  });

  it("input 的属性读取抛错时按空快照处理", () => {
    const input = new Proxy(
      {},
      {
        get() {
          throw new Error("input getter boom");
        },
      },
    );

    expect(() => parseUserAgent(input as UserAgentInput)).not.toThrow();
    expect(parseUserAgent(input as UserAgentInput).rawUserAgent).toBe("");
  });

  it("clientHints 字段类型错误时忽略提示，不抛 TypeError", () => {
    const snapshot = parseUserAgent({
      userAgent: ANDROID_TABLET,
      clientHints: {
        platform: "Android",
        platformVersion: 14 as unknown as string,
      },
    });

    // 拿不到合法 platformVersion 时回落到 UA 里的系统版本
    expect(snapshot.osVersion).toBe("13");

    expect(() =>
      parseUserAgent({
        userAgent: ANDROID_TABLET,
        clientHints: "Android" as unknown as UserAgentInput["clientHints"],
      }),
    ).not.toThrow();
  });
});

describe("resolveOrientation 入参校验", () => {
  it("签名允许省略尺寸并直接传 null / 部分字段", () => {
    expect(resolveOrientation({ screenType: "landscape-primary" })).toEqual({
      value: "landscape",
      source: "screen",
    });
    expect(resolveOrientation(null)).toEqual({
      value: "portrait",
      source: "fallback",
    });
    expect(resolveOrientation(undefined)).toEqual({
      value: "portrait",
      source: "fallback",
    });
  });

  it("input 为 null / undefined 时走 fallback", () => {
    expect(
      resolveOrientation(null as unknown as Parameters<typeof resolveOrientation>[0]),
    ).toEqual({ value: "portrait", source: "fallback" });
    expect(
      resolveOrientation(
        undefined as unknown as Parameters<typeof resolveOrientation>[0],
      ),
    ).toEqual({ value: "portrait", source: "fallback" });
  });

  it("input 属性读取抛错时走 fallback", () => {
    const input = new Proxy(
      {},
      {
        get() {
          throw new Error("orientation getter boom");
        },
      },
    );

    expect(() =>
      resolveOrientation(input as Parameters<typeof resolveOrientation>[0]),
    ).not.toThrow();
    expect(
      resolveOrientation(input as Parameters<typeof resolveOrientation>[0]),
    ).toEqual({ value: "portrait", source: "fallback" });
  });

  it("NaN / Infinity 尺寸视为视口不可用，回退 orientation API", () => {
    expect(
      resolveOrientation({
        screenType: "landscape-primary",
        width: Number.NaN,
        height: 800,
      }),
    ).toEqual({ value: "landscape", source: "screen" });

    expect(
      resolveOrientation({
        screenType: "landscape-primary",
        width: 800,
        height: Number.POSITIVE_INFINITY,
      }),
    ).toEqual({ value: "landscape", source: "screen" });
  });

  it("尺寸类型不是数字时不参与比较，最终回退 fallback", () => {
    expect(
      resolveOrientation({
        width: "390" as unknown as number,
        height: "844" as unknown as number,
      }),
    ).toEqual({ value: "portrait", source: "fallback" });
    expect(
      resolveOrientation({
        width: undefined as unknown as number,
        height: undefined as unknown as number,
      }),
    ).toEqual({ value: "portrait", source: "fallback" });
  });

  it("合法数字尺寸的既有语义不变", () => {
    expect(resolveOrientation({ width: 390, height: 844 })).toEqual({
      value: "portrait",
      source: "viewport",
    });
    expect(resolveOrientation({ width: 844, height: 390 })).toEqual({
      value: "landscape",
      source: "viewport",
    });
  });
});

describe("版本工具入参校验", () => {
  it("null / undefined / 空串按 0 处理（既有契约）", () => {
    expect(compareVersion(null, undefined)).toBe(0);
    expect(compareVersion("", null)).toBe(0);
    expect(isVersionKnown(null)).toBe(false);
    expect(isVersionKnown("")).toBe(false);
  });

  it("错误类型不会让 String() 抛 TypeError，按未知版本处理", () => {
    const noPrototype = Object.create(null) as unknown as string;
    const symbol = Symbol("version") as unknown as string;

    expect(() => compareVersion(noPrototype, "1")).not.toThrow();
    expect(compareVersion(noPrototype, "1")).toBe(-1);
    expect(isVersionKnown(noPrototype)).toBe(false);

    expect(() => compareVersion(symbol, "1")).not.toThrow();
    expect(isVersionKnown(symbol)).toBe(false);
    expect(isVersionAtLeast(symbol, null)).toBe(true);
  });

  it("合法字符串 / 数字的比较结果不变", () => {
    expect(compareVersion("16.5", "16.4")).toBe(1);
    expect(compareVersion("13", "13.0.0")).toBe(0);
    expect(compareVersion(14, "13.9")).toBe(1);
    expect(isVersionKnown("16.5")).toBe(true);
  });
});

describe("useColorMode 入参校验（SSR / 无 DOM）", () => {
  it("options 为 null / 非对象时按默认配置启动，不抛错", () => {
    expect(() =>
      useColorMode(null as unknown as UseColorModeOptions),
    ).not.toThrow();
    expect(() =>
      useColorMode("bad" as unknown as UseColorModeOptions),
    ).not.toThrow();

    const mode = useColorMode(null as unknown as UseColorModeOptions);
    // 无 DOM 时系统偏好恒 false，默认非 emitAuto 返回解析后的 light
    expect(mode.value).toBe("light");
  });

  it("签名允许直接传 null，且 setupEnvironment(null) 不抛错", () => {
    expect(() => useColorMode(null)).not.toThrow();
    expect(() => setupEnvironment(null)).not.toThrow();
  });

  it("自定义 storage 后端不可用时按 initialValue 启动，不抛错", () => {
    const mode = useColorMode({
      storageKey: "invalid-storage",
      initialValue: "light",
      storage: {} as unknown as Storage,
    });

    expect(mode.value).toBe("light");
  });

  it("options 属性读取抛错时按默认配置启动", () => {
    const options = new Proxy(
      {},
      {
        get() {
          throw new Error("options getter boom");
        },
      },
    );

    expect(() =>
      useColorMode(options as UseColorModeOptions),
    ).not.toThrow();
    expect(useColorMode(options as UseColorModeOptions).value).toBe("light");
  });

  it("布尔选项只认严格 boolean，非法值回退默认", () => {
    const mode = useColorMode({
      emitAuto: "false" as unknown as boolean,
    });

    // emitAuto 默认 false：非法值不能按真值处理返回 "auto"
    expect(mode.value).toBe("light");
    expect(
      useColorMode({ emitAuto: false, initialValue: "dark" }).value,
    ).toBe("dark");
  });

  it("自定义 storage 读取方法抛错时按不可用处理", () => {
    const storage = new Proxy(
      {},
      {
        get() {
          throw new Error("storage getter boom");
        },
      },
    );

    expect(() =>
      useColorMode({
        storageKey: "invalid-storage-getter",
        initialValue: "dark",
        storage: storage as Storage,
      }),
    ).not.toThrow();
    expect(
      useColorMode({
        storageKey: "invalid-storage-getter",
        initialValue: "dark",
        storage: storage as Storage,
      }).value,
    ).toBe("dark");
  });

  it("非法写入被忽略（既有契约）", () => {
    const mode = useColorMode({
      storageKey: "invalid-write",
      initialValue: "dark",
    });

    expect(() => {
      mode.value = "purple" as unknown as "dark";
    }).not.toThrow();
    expect(mode.value).toBe("dark");
  });
});

describe("setThemeMode 值校验", () => {
  it("非法值被忽略，保持当前主题", () => {
    const env = useEnvironment();
    try {
      env.setThemeMode("dark");
      expect(env.colorMode).toBe("dark");

      env.setThemeMode("purple" as unknown as ThemeMode);
      expect(env.colorMode).toBe("dark");

      env.setThemeMode(undefined as unknown as ThemeMode);
      expect(env.colorMode).toBe("dark");
    } finally {
      // 模块级单例必须还原，避免污染同进程内的其他调用方
      env.setThemeMode("auto");
    }
  });
});

describe("useEventListener 入参校验", () => {
  it("event 非空字符串 / listener 非函数时不注册，返回 noop", () => {
    const addEventListener = vi.fn();
    const removeEventListener = vi.fn();
    const target = {
      addEventListener,
      removeEventListener,
    } as unknown as EventTarget;

    const stopEvent = useEventListener(target, "" as string, () => {});
    const stopNullEvent = useEventListener(
      target,
      null as unknown as string,
      () => {},
    );
    const stopListener = useEventListener(
      target,
      "test",
      null as unknown as () => void,
    );

    expect(addEventListener).not.toHaveBeenCalled();
    expect(() => stopEvent()).not.toThrow();
    expect(() => stopNullEvent()).not.toThrow();
    expect(() => stopListener()).not.toThrow();
    expect(removeEventListener).not.toHaveBeenCalled();
  });

  it("target 的属性读取抛错时降级为 noop", () => {
    const target = new Proxy(
      {},
      {
        get() {
          throw new Error("target getter boom");
        },
      },
    ) as unknown as EventTarget;

    let stop: (() => void) | undefined;
    expect(() => {
      stop = useEventListener(target, "test", () => {});
    }).not.toThrow();
    expect(typeof stop).toBe("function");
    expect(() => stop?.()).not.toThrow();
  });

  it("listener 不是函数时降级为 noop，不抛错", () => {
    // 模拟 DOM 对非法 listener 抛 TypeError 的行为
    const target = {
      addEventListener: () => {
        throw new TypeError("listener must be a function");
      },
      removeEventListener: () => undefined,
    } as unknown as EventTarget;
    let stop: (() => void) | undefined;

    expect(() => {
      stop = useEventListener(target, "test", null as unknown as () => void);
    }).not.toThrow();

    expect(typeof stop).toBe("function");
    expect(() => stop?.()).not.toThrow();
  });
});

describe("detectDeviceCapabilities 入参校验", () => {
  it("navigator.maxTouchPoints 非数字时回落 0", () => {
    vi.stubGlobal("navigator", { maxTouchPoints: "5" });

    expect(detectDeviceCapabilities().maxTouchPoints).toBe(0);
  });

  it("字符串 maxTouchPoints 时 touch 与归一化结果一致", () => {
    vi.stubGlobal("navigator", { maxTouchPoints: "5" });

    const capabilities = detectDeviceCapabilities();
    expect(capabilities.maxTouchPoints).toBe(0);
    expect(capabilities.touch).toBe(false);
  });
});

describe("detectTouchSupport 入参边界", () => {
  it("字符串 maxTouchPoints 不被当成有触屏", () => {
    vi.stubGlobal("navigator", { maxTouchPoints: "5" });

    expect(detectTouchSupport()).toBe(false);
  });

  it("maxTouchPoints getter 抛错时能力探查不抛错", () => {
    vi.stubGlobal("navigator", {
      get maxTouchPoints(): number {
        throw new Error("maxTouchPoints getter boom");
      },
    });

    expect(() => detectTouchSupport()).not.toThrow();
    expect(detectTouchSupport()).toBe(false);

    const capabilities = detectDeviceCapabilities();
    expect(capabilities.maxTouchPoints).toBe(0);
    expect(capabilities.touch).toBe(false);
  });

  it("navigator 为 null 时能力探查不抛错", () => {
    vi.stubGlobal("navigator", null);

    expect(() => detectDeviceCapabilities()).not.toThrow();
    expect(detectDeviceCapabilities().maxTouchPoints).toBe(0);
    expect(detectDeviceCapabilities().hasIOSStandalone).toBe(false);
  });

  it("standalone / screen / 微信桥读取抛错时按不可用处理", () => {
    vi.stubGlobal(
      "navigator",
      new Proxy(
        {},
        {
          has() {
            throw new Error("has trap boom");
          },
        },
      ),
    );
    vi.stubGlobal(
      "window",
      new Proxy(
        {},
        {
          get() {
            throw new Error("window getter boom");
          },
          has() {
            throw new Error("window has trap boom");
          },
        },
      ),
    );

    expect(() => detectDeviceCapabilities()).not.toThrow();
    const capabilities = detectDeviceCapabilities();
    expect(capabilities.hasIOSStandalone).toBe(false);
    expect(capabilities.screenShortSide).toBe(0);
    expect(capabilities.hasWeixinBridge).toBe(false);
  });
});

describe("readAndroidVersionFromClientHints 异常安全", () => {
  it("userAgentData getter 抛错时 resolve null", async () => {
    vi.stubGlobal("navigator", {
      get userAgentData(): never {
        throw new Error("userAgentData getter boom");
      },
    });

    await expect(readAndroidVersionFromClientHints()).resolves.toBeNull();
  });
});

describe("readUserAgentSnapshot 入参边界", () => {
  it("navigator.userAgent 读取抛错时返回空快照", () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("document", {});
    vi.stubGlobal("navigator", {
      get userAgent(): string {
        throw new Error("userAgent getter boom");
      },
      maxTouchPoints: 0,
    });

    expect(() => readUserAgentSnapshot()).not.toThrow();
    expect(readUserAgentSnapshot().rawUserAgent).toBe("");
  });

  it("navigator.userAgent 非字符串时按空 UA 处理，能力探查结果保留", () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("document", {});
    vi.stubGlobal("navigator", {
      userAgent: 123,
      maxTouchPoints: 5,
    });

    const snapshot = readUserAgentSnapshot();
    expect(snapshot.rawUserAgent).toBe("");
    expect(snapshot.osName).toBeNull();
    // 能力探查不依赖 UA，仍应保留
    expect(snapshot.isTouch).toBe(true);
  });

  it("parseUserAgent 输入为数组时不抛错且按空快照处理", () => {
    expect(parseUserAgent([] as unknown as UserAgentInput).rawUserAgent).toBe(
      "",
    );
    expect(
      parseUserAgent(
        ["Mozilla/5.0"] as unknown as UserAgentInput,
      ).rawUserAgent,
    ).toBe("");
  });

  it("resolveOrientation 输入为数组时按全部读数不可用处理", () => {
    expect(
      resolveOrientation(
        [390, 844] as unknown as Parameters<typeof resolveOrientation>[0],
      ),
    ).toEqual({ value: "portrait", source: "fallback" });
  });

  it("clientHints 字段 getter 抛错时回落到 UA 版本", () => {
    const hints = {
      get platformVersion(): never {
        throw new Error("platformVersion getter boom");
      },
    };

    expect(() =>
      parseUserAgent({
        userAgent: ANDROID_TABLET,
        clientHints: hints as UserAgentInput["clientHints"],
      }),
    ).not.toThrow();
    expect(
      parseUserAgent({
        userAgent: ANDROID_TABLET,
        clientHints: hints as UserAgentInput["clientHints"],
      }).osVersion,
    ).toBe("13");
  });

  it("clientHints 为 null 时忽略提示并回落到 UA 版本", () => {
    const snapshot = parseUserAgent({
      userAgent: ANDROID_TABLET,
      clientHints: null as unknown as UserAgentInput["clientHints"],
    });

    expect(snapshot.osVersion).toBe("13");
  });
});

describe("全局 navigator 缺失时的能力探查", () => {
  it("detectTouchSupport / detectDeviceCapabilities / readAndroidVersionFromClientHints 安全降级", async () => {
    vi.stubGlobal("navigator", undefined);
    vi.stubGlobal("window", undefined);

    expect(detectTouchSupport()).toBe(false);
    const capabilities = detectDeviceCapabilities();
    expect(capabilities).toEqual({
      maxTouchPoints: 0,
      touch: false,
      hasIOSStandalone: false,
      screenShortSide: 0,
      hasWeixinBridge: false,
    });
    await expect(readAndroidVersionFromClientHints()).resolves.toBeNull();
  });
});

describe("数组冒充对象与 revoked Proxy 输入的兜底", () => {
  it("带白名单字段的数组不会被当成合法 input", () => {
    const fakeUaInput = Object.assign(["x"], {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    });
    expect(
      parseUserAgent(fakeUaInput as unknown as UserAgentInput).rawUserAgent,
    ).toBe("");

    const fakeOrientation = Object.assign([], { width: 844, height: 390 });
    expect(
      resolveOrientation(
        fakeOrientation as unknown as Parameters<typeof resolveOrientation>[0],
      ),
    ).toEqual({ value: "portrait", source: "fallback" });
  });

  it("revoked Proxy 作为 input 时不透出原生 TypeError", () => {
    const uaRevoked = Proxy.revocable({}, {});
    uaRevoked.revoke();
    expect(() =>
      parseUserAgent(uaRevoked.proxy as unknown as UserAgentInput),
    ).not.toThrow();
    expect(
      parseUserAgent(uaRevoked.proxy as unknown as UserAgentInput).rawUserAgent,
    ).toBe("");

    const orientationRevoked = Proxy.revocable({}, {});
    orientationRevoked.revoke();
    expect(() =>
      resolveOrientation(
        orientationRevoked.proxy as unknown as Parameters<
          typeof resolveOrientation
        >[0],
      ),
    ).not.toThrow();
    expect(
      resolveOrientation(
        orientationRevoked.proxy as unknown as Parameters<
          typeof resolveOrientation
        >[0],
      ),
    ).toEqual({ value: "portrait", source: "fallback" });
  });
});
