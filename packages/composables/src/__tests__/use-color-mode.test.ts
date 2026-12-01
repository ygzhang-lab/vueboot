import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { effectScope, nextTick } from "vue";

import { createDomStub } from "./dom-stub";

const dom = createDomStub();

let useColorMode: typeof import("../useColorMode").useColorMode;

/** 用例用到的 storage key，结束时统一清掉，避免串到下一个用例 */
const STORAGE_KEYS = ["t", "existing", "plain", "raw", "bad"];

function storage(): Storage {
  return dom.window.localStorage as Storage;
}

beforeAll(async () => {
  ({ useColorMode } = await import("../useColorMode"));
});

afterEach(() => {
  // 主题 class 与 storage 都是全局副作用，用例之间必须还原
  dom.html.classList.remove("light");
  dom.html.classList.remove("dark");
  for (const key of STORAGE_KEYS) storage().removeItem(key);
});

afterAll(() => dom.restore());

describe("useColorMode", () => {
  it("storage 为空时在读取阶段同步写回 initialValue", () => {
    const scope = effectScope();
    try {
      // emitAuto 才能读到 storage 里的原始值（默认返回解析后的 light / dark）
      const mode = scope.run(() =>
        useColorMode({ storageKey: "t", initialValue: "auto", emitAuto: true }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");

      // read-time writeDefaults：必须在返回前完成，useEnvironment 的回滚依赖这个时机
      expect(storage().getItem("t")).toBe("auto");
      expect(mode.value).toBe("auto");
    } finally {
      scope.stop();
    }
  });

  it("storage 已有值时不被 initialValue 覆盖", () => {
    storage().setItem("existing", "dark");

    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "existing", initialValue: "auto" }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");

      expect(mode.value).toBe("dark");
      expect(storage().getItem("existing")).toBe("dark");
    } finally {
      scope.stop();
    }
  });

  it("auto 跟随系统：系统暗色时写 .dark 并移除 .light", async () => {
    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "t", initialValue: "auto" }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");

      // 系统亮色：创建时立即写 light
      expect(dom.html.classList.contains("light")).toBe(true);

      dom.fireMediaQuery(true);
      await nextTick();

      expect(dom.html.classList.contains("dark")).toBe(true);
      expect(dom.html.classList.contains("light")).toBe(false);
    } finally {
      scope.stop();
    }
  });

  it("写入主题时持久化并切换 <html> class", async () => {
    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "plain", initialValue: "auto" }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");

      mode.value = "dark";
      await nextTick();

      expect(mode.value).toBe("dark");
      expect(storage().getItem("plain")).toBe("dark");
      expect(dom.html.classList.contains("dark")).toBe(true);
      expect(dom.html.classList.contains("light")).toBe(false);
    } finally {
      scope.stop();
    }
  });

  it("emitAuto 读回 storage 里的原始 auto，而不是解析后的 light", () => {
    const scope = effectScope();
    try {
      const plain = scope.run(() =>
        useColorMode({ storageKey: "plain", initialValue: "auto" }),
      );
      const raw = scope.run(() =>
        useColorMode({
          storageKey: "raw",
          initialValue: "auto",
          emitAuto: true,
        }),
      );
      if (!plain || !raw) throw new Error("useColorMode 未返回值");

      expect(plain.value).toBe("light");
      expect(raw.value).toBe("auto");
    } finally {
      scope.stop();
    }
  });

  it("storage 事件跨标签同步，并按 key / storageArea 过滤", () => {
    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "t", initialValue: "auto", emitAuto: true }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");
      expect(mode.value).toBe("auto");

      dom.fire("storage", {
        key: "t",
        newValue: "light",
        storageArea: storage(),
      });
      expect(mode.value).toBe("light");

      // key 不匹配：忽略
      dom.fire("storage", {
        key: "other",
        newValue: "dark",
        storageArea: storage(),
      });
      expect(mode.value).toBe("light");

      // storageArea 不匹配：忽略
      dom.fire("storage", { key: "t", newValue: "dark", storageArea: {} });
      expect(mode.value).toBe("light");
    } finally {
      scope.stop();
    }
  });

  it("其他标签页 clear（key 为 null）时回到 initialValue", async () => {
    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "t", initialValue: "auto", emitAuto: true }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");

      mode.value = "dark";
      await nextTick();
      expect(mode.value).toBe("dark");

      // 真实场景：另一个标签页先 clear()（storage 被清空），再派发 key 为 null 的事件
      storage().removeItem("t");
      dom.fire("storage", { key: null, newValue: null, storageArea: storage() });

      expect(mode.value).toBe("auto");
      // 让回写的 watcher 在 scope 停止前跑完
      await nextTick();
      // 本地只重置内存，不把 initialValue 写回 storage
      expect(storage().getItem("t")).toBeNull();
    } finally {
      scope.stop();
    }
  });

  it("initialValue 本身非法时回落到 auto", () => {
    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({
          storageKey: "t",
          // 绕过类型检查模拟 JS 调用方传入非法主题
          initialValue: "purple" as "auto",
        }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");

      expect(mode.value).toBe("light");
      expect(storage().getItem("t")).toBe("auto");
    } finally {
      scope.stop();
    }
  });

  it("storage 存量非法值时回落 initialValue 且不改写未知数据", () => {
    storage().setItem("bad", "blue");

    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "bad", initialValue: "auto" }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");

      // auto 在系统亮色下解析为 light
      expect(mode.value).toBe("light");
      // 不 clobber 未知数据
      expect(storage().getItem("bad")).toBe("blue");
      expect(dom.html.classList.contains("light")).toBe(true);
      expect(dom.html.classList.contains("dark")).toBe(false);
    } finally {
      scope.stop();
    }
  });

  it("setter 传入非法值时被忽略，不写进 storage", async () => {
    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "plain", initialValue: "light" }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");

      // 绕过类型检查模拟 JS 调用方传入非法值
      (mode as { value: string }).value = "purple";
      await nextTick();

      expect(mode.value).toBe("light");
      expect(storage().getItem("plain")).toBe("light");
    } finally {
      scope.stop();
    }
  });

  it("getComputedStyle 抛错时主题仍生效且临时样式不残留", async () => {
    const originalGetComputedStyle = dom.window.getComputedStyle;
    dom.window.getComputedStyle = () => {
      throw new Error("getComputedStyle 不可用");
    };

    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "t", initialValue: "light" }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");

      mode.value = "dark";
      await nextTick();

      expect(dom.html.classList.contains("dark")).toBe(true);
      // 临时 <style> 必须在 finally 里摘掉，不能永久禁用全站过渡
      expect(dom.headChildren().length).toBe(0);
    } finally {
      scope.stop();
      dom.window.getComputedStyle = originalGetComputedStyle;
      storage().removeItem("t");
    }
  });

  it("切换主题时注入禁过渡样式并在同一帧内清理", async () => {
    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "t", initialValue: "light" }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");

      const before = dom.createdStyles.length;
      mode.value = "dark";
      await nextTick();

      expect(dom.html.classList.contains("dark")).toBe(true);
      expect(dom.createdStyles.length).toBe(before + 1);
      const style = dom.createdStyles[dom.createdStyles.length - 1];
      expect(style?.text).toContain("transition:none!important");
      // 临时样式必须摘掉，不能残留在 head 里
      expect(dom.headChildren().length).toBe(0);
    } finally {
      scope.stop();
    }
  });

  it("disableTransition: false 时直接切 class，不注入临时样式", async () => {
    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({
          storageKey: "t",
          initialValue: "light",
          disableTransition: false,
        }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");

      const before = dom.createdStyles.length;
      mode.value = "dark";
      await nextTick();

      expect(dom.html.classList.contains("dark")).toBe(true);
      expect(dom.createdStyles.length).toBe(before);
      expect(dom.headChildren().length).toBe(0);
    } finally {
      scope.stop();
    }
  });

  it("临时样式注入失败时仍切换 class，且不向外抛错", async () => {
    const originalCreateElement = dom.document.createElement;
    dom.document.createElement = () => {
      throw new Error("createElement blocked");
    };

    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "t", initialValue: "light" }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");

      expect(() => {
        mode.value = "dark";
      }).not.toThrow();
      await nextTick();

      expect(dom.html.classList.contains("dark")).toBe(true);
      expect(dom.html.classList.contains("light")).toBe(false);
      expect(dom.headChildren().length).toBe(0);
    } finally {
      dom.document.createElement = originalCreateElement;
      scope.stop();
    }
  });

  it("访问 window.localStorage 抛错时退化为纯内存模式", async () => {
    const descriptor = Object.getOwnPropertyDescriptor(
      dom.window,
      "localStorage",
    );
    Object.defineProperty(dom.window, "localStorage", {
      configurable: true,
      get() {
        throw new Error("localStorage blocked");
      },
    });

    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "t", initialValue: "dark" }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");

      expect(mode.value).toBe("dark");
      expect(dom.html.classList.contains("dark")).toBe(true);
    } finally {
      scope.stop();
      if (descriptor) {
        Object.defineProperty(dom.window, "localStorage", descriptor);
      }
    }
  });

  it("storage.getItem 抛错时按 initialValue 启动", () => {
    const originalGetItem = storage().getItem;
    storage().getItem = () => {
      throw new Error("getItem blocked");
    };

    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "t", initialValue: "light" }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");

      expect(mode.value).toBe("light");
      expect(dom.html.classList.contains("light")).toBe(true);
    } finally {
      storage().getItem = originalGetItem;
      scope.stop();
    }
  });

  it("自定义 storage 后端：读写都落在传入的 Storage 上", async () => {
    const map = new Map<string, string>();
    const custom = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
      removeItem: (key: string) => void map.delete(key),
    } as unknown as Storage;

    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({
          storageKey: "t",
          initialValue: "auto",
          emitAuto: true,
          storage: custom,
        }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");

      // read-time writeDefaults 写入的是自定义 storage
      expect(map.get("t")).toBe("auto");
      expect(storage().getItem("t")).toBeNull();

      mode.value = "dark";
      await nextTick();
      expect(map.get("t")).toBe("dark");
    } finally {
      scope.stop();
    }
  });

  it("storage 事件：newValue 为 null / 非法值时回到 initialValue，相同值跳过", () => {
    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "t", initialValue: "auto", emitAuto: true }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");

      dom.fire("storage", {
        key: "t",
        newValue: "dark",
        storageArea: storage(),
      });
      expect(mode.value).toBe("dark");

      // 相同值：直接跳过，不触发回写
      dom.fire("storage", {
        key: "t",
        newValue: "dark",
        storageArea: storage(),
      });
      expect(mode.value).toBe("dark");

      // 其他标签页 removeItem：newValue 为 null，回到 initialValue
      dom.fire("storage", {
        key: "t",
        newValue: null,
        storageArea: storage(),
      });
      expect(mode.value).toBe("auto");

      // 非法存量值不能被采用
      dom.fire("storage", {
        key: "t",
        newValue: "purple",
        storageArea: storage(),
      });
      expect(mode.value).toBe("auto");
    } finally {
      scope.stop();
    }
  });

  it("querySelector 找不到 html 时不写 class，也不抛错", () => {
    const originalQuerySelector = dom.document.querySelector;
    dom.document.querySelector = () => null;

    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "t", initialValue: "dark" }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");

      expect(mode.value).toBe("dark");
      expect(dom.html.classList.contains("dark")).toBe(false);
      expect(dom.html.classList.contains("light")).toBe(false);
    } finally {
      scope.stop();
      dom.document.querySelector = originalQuerySelector;
    }
  });

  it("matchMedia 不可用时 auto 降级为 light 且不抛错", () => {
    const originalMatchMedia = dom.window.matchMedia;
    dom.window.matchMedia = undefined;

    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "t", initialValue: "auto" }),
      );
      if (!mode) throw new Error("useColorMode 未返回值");

      expect(mode.value).toBe("light");
      expect(dom.html.classList.contains("light")).toBe(true);
      expect(dom.html.classList.contains("dark")).toBe(false);
    } finally {
      scope.stop();
      dom.window.matchMedia = originalMatchMedia;
    }
  });
});
