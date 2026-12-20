import { describe, expect, it } from "vitest";
import { isReactive, isReadonly, isRef, watchEffect } from "vue";

import { useEnvironment } from "../useEnvironment";

describe("useEnvironment 环境状态与主题", () => {
  it("多处调用拿到同一份单例", () => {
    expect(useEnvironment()).toBe(useEnvironment());
  });

  it("返回只读 reactive 对象，属性已解包成普通值", () => {
    const env = useEnvironment();

    expect(isReactive(env)).toBe(true);
    expect(isReadonly(env)).toBe(true);
    // 属性是值不是 ref：模板/脚本里写 env.isPortrait 即可，不能再写 .value
    expect(isRef(env.colorMode)).toBe(false);
    expect(typeof env.colorMode).toBe("string");
    expect(typeof env.isPortrait).toBe("boolean");
    expect(typeof env.isDark).toBe("boolean");
    expect(typeof env.width).toBe("number");
    expect(typeof env.setThemeMode).toBe("function");
  });

  it("setThemeMode 更新解包后的属性并触发依赖", () => {
    const env = useEnvironment();
    const seen: string[] = [];
    const stop = watchEffect(
      () => {
        seen.push(env.colorMode);
      },
      { flush: "sync" },
    );

    expect(seen).toEqual(["auto"]);

    env.setThemeMode("dark");
    expect(env.colorMode).toBe("dark");
    expect(env.isDark).toBe(true);
    expect(env.colorTheme).toBe("dark");
    // 读取解包属性同样收集依赖，effect 跟着重跑
    expect(seen).toEqual(["auto", "dark"]);

    env.setThemeMode("light");
    expect(env.isDark).toBe(false);
    expect(env.colorTheme).toBe("light");

    stop();
    env.setThemeMode("auto");
    expect(env.colorMode).toBe("auto");
  });
});
