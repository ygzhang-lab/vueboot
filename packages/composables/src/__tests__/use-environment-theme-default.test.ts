import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nextTick } from "vue";

import { createDomStub } from "./dom-stub";

const dom = createDomStub();

let useEnvironment: typeof import("../useEnvironment").useEnvironment;

beforeAll(async () => {
  ({ useEnvironment } = await import("../useEnvironment"));
});

afterAll(async () => {
  useEnvironment().setThemeMode("auto");
  await nextTick();
  dom.restore();
});

function storage(): { getItem: (key: string) => string | null } {
  return dom.window.localStorage as {
    getItem: (key: string) => string | null;
  };
}

describe("useEnvironment 默认主题副作用", () => {
  it("默认只维护 .light / .dark，不写第三方 UI class，并使用包自己的 storage key", async () => {
    const env = useEnvironment();

    expect(env.colorMode).toBe("auto");
    expect(storage().getItem("vueboot-color-mode")).toBe("auto");
    expect(storage().getItem("h5.color-mode")).toBeNull();
    expect(dom.html.classList.contains("light")).toBe(true);
    expect(dom.html.classList.contains("van-theme-dark")).toBe(false);
    expect(dom.html.classList.contains("van-theme-light")).toBe(false);

    env.setThemeMode("dark");
    await nextTick();

    expect(storage().getItem("vueboot-color-mode")).toBe("dark");
    expect(dom.html.classList.contains("dark")).toBe(true);
    // 默认不替第三方 UI 框架写亮色 / 暗色 class
    expect(dom.html.classList.contains("van-theme-dark")).toBe(false);
    expect(dom.html.classList.contains("van-theme-light")).toBe(false);
  });
});
