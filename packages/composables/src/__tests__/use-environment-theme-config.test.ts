import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nextTick } from "vue";

import { createDomStub } from "./dom-stub";

const dom = createDomStub();

let setupEnvironment: typeof import("../useEnvironment").setupEnvironment;
let useEnvironment: typeof import("../useEnvironment").useEnvironment;

beforeAll(async () => {
  ({ setupEnvironment, useEnvironment } = await import("../useEnvironment"));

  // 必须在首次调用前配置；首个 useEnvironment() 之后配置固定
  setupEnvironment({
    storageKey: "app-theme",
    darkClass: "van-theme-dark",
    lightClass: "van-theme-light",
  });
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

describe("useEnvironment 主题配置", () => {
  it("storageKey 与第三方暗色 class 可配置", async () => {
    const env = useEnvironment();

    expect(env.colorMode).toBe("auto");
    expect(storage().getItem("app-theme")).toBe("auto");
    expect(storage().getItem("vueboot-color-mode")).toBeNull();
    expect(storage().getItem("h5.color-mode")).toBeNull();
    // auto 且系统为亮色：写 lightClass，不写 darkClass
    expect(dom.html.classList.contains("van-theme-light")).toBe(true);
    expect(dom.html.classList.contains("van-theme-dark")).toBe(false);

    env.setThemeMode("dark");
    await nextTick();

    expect(storage().getItem("app-theme")).toBe("dark");
    expect(dom.html.classList.contains("dark")).toBe(true);
    expect(dom.html.classList.contains("van-theme-dark")).toBe(true);
    expect(dom.html.classList.contains("van-theme-light")).toBe(false);

    env.setThemeMode("light");
    await nextTick();

    expect(dom.html.classList.contains("light")).toBe(true);
    expect(dom.html.classList.contains("van-theme-light")).toBe(true);
    expect(dom.html.classList.contains("van-theme-dark")).toBe(false);
  });
});
