import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick } from "vue";

import { createDomStub } from "./dom-stub";

const dom = createDomStub();

let useColorMode: typeof import("../useColorMode").useColorMode;

/** 用例用到的 storage key，结束时统一清掉，避免串到下一个用例 */
const STORAGE_KEYS = [
  "t",
  "existing",
  "plain",
  "raw",
  "bad",
  "vueuse-color-scheme",
  "warn-unscoped-a",
  "warn-unscoped-b",
];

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

describe("useColorMode 主题模式与持久化", () => {
  it("storage 为空时在读取阶段同步写回 initialValue", () => {
    const scope = effectScope();
    try {
      // emitAuto 才能读到 storage 里的原始值（默认返回解析后的 light / dark）
      const mode = scope.run(() =>
        useColorMode({ storageKey: "t", initialValue: "auto", emitAuto: true }),
      );
      if (!mode) throw new Error("useColorMode did not return a value");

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
      if (!mode) throw new Error("useColorMode did not return a value");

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
      if (!mode) throw new Error("useColorMode did not return a value");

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
      if (!mode) throw new Error("useColorMode did not return a value");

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
      if (!plain || !raw) throw new Error("useColorMode did not return a value");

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
      if (!mode) throw new Error("useColorMode did not return a value");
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
      if (!mode) throw new Error("useColorMode did not return a value");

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
      if (!mode) throw new Error("useColorMode did not return a value");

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
      if (!mode) throw new Error("useColorMode did not return a value");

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
      if (!mode) throw new Error("useColorMode did not return a value");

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
      throw new Error("getComputedStyle is unavailable");
    };

    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "t", initialValue: "light" }),
      );
      if (!mode) throw new Error("useColorMode did not return a value");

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
      if (!mode) throw new Error("useColorMode did not return a value");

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
      if (!mode) throw new Error("useColorMode did not return a value");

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
      if (!mode) throw new Error("useColorMode did not return a value");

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
      if (!mode) throw new Error("useColorMode did not return a value");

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
      if (!mode) throw new Error("useColorMode did not return a value");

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
      if (!mode) throw new Error("useColorMode did not return a value");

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
      if (!mode) throw new Error("useColorMode did not return a value");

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
      if (!mode) throw new Error("useColorMode did not return a value");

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
      if (!mode) throw new Error("useColorMode did not return a value");

      expect(mode.value).toBe("light");
      expect(dom.html.classList.contains("light")).toBe(true);
      expect(dom.html.classList.contains("dark")).toBe(false);
    } finally {
      scope.stop();
      dom.window.matchMedia = originalMatchMedia;
    }
  });

  it("options 为数组 / 原始值 / revoked Proxy 时按默认配置启动", () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();

    for (const options of [[], "dark", 42, proxy]) {
      const scope = effectScope();
      try {
        const mode = scope.run(() => useColorMode(options as never));
        if (!mode) throw new Error("useColorMode did not return a value");
        expect(mode.value).toBe("light");
      } finally {
        scope.stop();
      }
    }
  });

  it("options 单个字段 getter 抛错只丢弃该字段，其余选项继续生效", () => {
    const options = {
      get storageKey(): string {
        throw new Error("storageKey boom");
      },
      initialValue: "dark" as const,
      emitAuto: true,
    };

    const scope = effectScope();
    try {
      const mode = scope.run(() => useColorMode(options as never));
      if (!mode) throw new Error("useColorMode did not return a value");

      expect(mode.value).toBe("dark");
      // storageKey 不可用 → 回落默认 key，initialValue 仍被写回
      expect(storage().getItem("vueuse-color-scheme")).toBe("dark");
    } finally {
      scope.stop();
    }
  });

  it("storageKey 非字符串 / 空串时回落默认 key", () => {
    for (const storageKey of ["", 123, null]) {
      const scope = effectScope();
      try {
        const mode = scope.run(() =>
          useColorMode({
            storageKey: storageKey as string,
            initialValue: "dark",
          }),
        );
        if (!mode) throw new Error("useColorMode did not return a value");
        expect(storage().getItem("vueuse-color-scheme")).toBe("dark");
        storage().removeItem("vueuse-color-scheme");
      } finally {
        scope.stop();
      }
    }
  });

  it("自定义 storage 不是 Web Storage 形状时按不可用处理", () => {
    for (const storage of [
      "bad",
      1,
      [],
      {},
      { getItem: () => null },
      { getItem: () => null, setItem: () => undefined },
    ]) {
      const scope = effectScope();
      try {
        const mode = scope.run(() =>
          useColorMode({
            storageKey: "t",
            initialValue: "dark",
            storage: storage as unknown as Storage,
          }),
        );
        if (!mode) throw new Error("useColorMode did not return a value");
        expect(mode.value).toBe("dark");
        expect(dom.html.classList.contains("dark")).toBe(true);
      } finally {
        scope.stop();
      }
    }
  });

  it("listenToStorageChanges 非严格 boolean 回退默认 true，false 时忽略 storage 事件", () => {
    const scope = effectScope();
    try {
      const enabled = scope.run(() =>
        useColorMode({
          storageKey: "t",
          initialValue: "auto",
          emitAuto: true,
          listenToStorageChanges: "no" as unknown as boolean,
        }),
      );
      if (!enabled) throw new Error("useColorMode did not return a value");
      dom.fire("storage", {
        key: "t",
        newValue: "dark",
        storageArea: storage(),
      });
      expect(enabled.value).toBe("dark");

      const disabled = scope.run(() =>
        useColorMode({
          storageKey: "t",
          initialValue: "auto",
          emitAuto: true,
          listenToStorageChanges: false,
        }),
      );
      if (!disabled) throw new Error("useColorMode did not return a value");
      dom.fire("storage", {
        key: "t",
        newValue: "light",
        storageArea: storage(),
      });
      expect(disabled.value).toBe("auto");
    } finally {
      scope.stop();
    }
  });

  it("read-time writeDefaults 写入失败时仍用 initialValue 启动", () => {
    const custom = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota exceeded");
      },
      removeItem: () => undefined,
    } as unknown as Storage;

    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({
          storageKey: "t",
          initialValue: "dark",
          storage: custom,
        }),
      );
      if (!mode) throw new Error("useColorMode did not return a value");
      expect(mode.value).toBe("dark");
    } finally {
      scope.stop();
    }
  });

  it("持久化写入失败（setItem / getItem 抛错）不向外抛错，内存状态仍更新", async () => {
    let mode: ReturnType<typeof useColorMode> | undefined;
    const custom = {
      getItem: () => {
        throw new Error("read blocked");
      },
      setItem: () => {
        throw new Error("write blocked");
      },
      removeItem: () => undefined,
    } as unknown as Storage;

    const scope = effectScope();
    try {
      mode = scope.run(() =>
        useColorMode({
          storageKey: "t",
          initialValue: "light",
          storage: custom,
        }),
      );
      if (!mode) throw new Error("useColorMode did not return a value");
      expect(mode.value).toBe("light");

      expect(() => {
        mode!.value = "dark";
      }).not.toThrow();
      await nextTick();
      expect(mode.value).toBe("dark");
      expect(dom.html.classList.contains("dark")).toBe(true);
    } finally {
      scope.stop();
    }
  });

  it("外部 storage 事件同步后、本地在回写前再次修改时照常回写最新值", async () => {
    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "t", initialValue: "auto", emitAuto: true }),
      );
      if (!mode) throw new Error("useColorMode did not return a value");

      // 外部事件先改内存（paused 回写），紧接着本地写入不同值
      dom.fire("storage", {
        key: "t",
        newValue: "light",
        storageArea: storage(),
      });
      mode.value = "dark";
      await nextTick();

      expect(mode.value).toBe("dark");
      expect(storage().getItem("t")).toBe("dark");
    } finally {
      scope.stop();
    }
  });

  it("querySelector 返回的节点缺少 classList 时跳过 class 写入且不抛错", () => {
    const originalQuerySelector = dom.document.querySelector;
    dom.document.querySelector = () => ({});

    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "t", initialValue: "dark" }),
      );
      if (!mode) throw new Error("useColorMode did not return a value");
      expect(mode.value).toBe("dark");
      expect(dom.html.classList.contains("dark")).toBe(false);
    } finally {
      scope.stop();
      dom.document.querySelector = originalQuerySelector;
    }
  });

  it("临时样式 appendChild 抛错时仍切换 class 且不向外抛错", () => {
    const head = dom.document.head as { appendChild: (node: unknown) => void };
    const originalAppendChild = head.appendChild;
    head.appendChild = () => {
      throw new Error("head blocked");
    };

    const scope = effectScope();
    try {
      expect(() => {
        scope.run(() =>
          useColorMode({ storageKey: "t", initialValue: "dark" }),
        );
      }).not.toThrow();
      expect(dom.html.classList.contains("dark")).toBe(true);
      expect(dom.html.classList.contains("light")).toBe(false);
    } finally {
      head.appendChild = originalAppendChild;
      scope.stop();
    }
  });

  it("临时样式 removeChild 抛错时主题切换不向外抛错", async () => {
    const head = dom.document.head as { removeChild: (node: unknown) => void };
    const originalRemoveChild = head.removeChild;
    const headSizeBefore = dom.headChildren().length;
    head.removeChild = () => {
      throw new Error("remove blocked");
    };

    const scope = effectScope();
    try {
      const mode = scope.run(() =>
        useColorMode({ storageKey: "t", initialValue: "light" }),
      );
      if (!mode) throw new Error("useColorMode did not return a value");

      expect(() => {
        mode.value = "dark";
      }).not.toThrow();
      await nextTick();
      expect(dom.html.classList.contains("dark")).toBe(true);
    } finally {
      // 移除失败会按契约留在 head 里，结束后手动清掉，避免污染后续用例
      head.removeChild = originalRemoveChild;
      while (dom.headChildren().length > headSizeBefore) {
        originalRemoveChild(dom.headChildren().at(-1));
      }
      scope.stop();
    }
  });

  it("StorageEvent 构造抛错时持久化成功且不向外抛错", async () => {
    vi.stubGlobal(
      "StorageEvent",
      class {
        constructor() {
          throw new Error("StorageEvent unsupported");
        }
      },
    );
    try {
      const scope = effectScope();
      try {
        const mode = scope.run(() =>
          useColorMode({ storageKey: "t", initialValue: "light", emitAuto: true }),
        );
        if (!mode) throw new Error("useColorMode did not return a value");

        mode.value = "dark";
        await nextTick();
        expect(storage().getItem("t")).toBe("dark");
        expect(mode.value).toBe("dark");
      } finally {
        scope.stop();
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("无作用域重复调用告警（1.1.0）", () => {
  it("无活跃 effectScope 时多次调用 useColorMode 会告警", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      useColorMode({ storageKey: "warn-unscoped-a", initialValue: "auto" });
      useColorMode({ storageKey: "warn-unscoped-b", initialValue: "auto" });

      const messages = warnSpy.mock.calls.map((call) => String(call[0] ?? ""));
      expect(
        messages.some((message) =>
          message.includes(
            "useColorMode() was called multiple times without an active effectScope",
          ),
        ),
      ).toBe(true);
    } finally {
      warnSpy.mockRestore();
    }
  });
});
