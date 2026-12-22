import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRenderer, defineComponent, effectScope, h } from "vue";
import {
  EVENT_MANAGER_KEY,
  EventPlugin,
  createEventManager,
  eventBus,
  getActiveEventManager,
  setActiveEventManager,
  useEvent,
  useEventManager,
  useEventOnce,
  type EventManager,
  type EventPluginOptions,
} from "../index";
import { isProductionEnv, resetDevWarnings, warnDev } from "../event-bus";

/**
 * 无 DOM 的自定义渲染器：让组件在 node 环境下真实走 setup / provide / unmount，
 * 不需要引入 jsdom。
 */
const testRenderer = createRenderer({
  patchProp() {},
  insert() {},
  remove() {},
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  setText() {},
  setElementText() {},
  parentNode: () => null,
  nextSibling: () => null,
  querySelector: () => null,
  setScopeId() {},
});

/** 挂载一个只有 setup 的组件，返回 app 以便 unmount */
function mountComponent(options: EventPluginOptions, setup: () => void) {
  const app = testRenderer.createApp(
    defineComponent({
      setup() {
        setup();
        return () => h("div");
      },
    }),
  );
  app.use(EventPlugin, options);
  app.mount({});
  return app;
}

let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  // 模块级活跃指针会跨用例残留，每个用例换一个干净实例
  setActiveEventManager(createEventManager());
  // 警告去重表是模块级状态，每个用例都要重置，否则先跑的用例会把后跑的警告吞掉
  resetDevWarnings();
  // dev 警告在测试中默认静音，需要断言的用例直接检查 warnSpy
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("eventBus 门面", () => {
  it("操作当前活跃 manager 并返回卸载函数", () => {
    const handler = vi.fn();

    const off = eventBus.on("demo", handler);
    expect(eventBus.hasListeners("demo")).toBe(true);
    expect(eventBus.listenerCount("demo")).toBe(1);

    eventBus.emit("demo", 1, 2);
    expect(handler).toHaveBeenCalledWith(1, 2);

    off();
    expect(eventBus.hasListeners("demo")).toBe(false);
    expect(eventBus.listenerCount("demo")).toBe(0);
  });

  it("on / once / off / clear 都作用在活跃实例上", () => {
    const manager = createEventManager();
    setActiveEventManager(manager);
    const onceHandler = vi.fn();
    const handler = vi.fn();

    eventBus.once("demo", onceHandler);
    eventBus.emit("demo", "x");
    eventBus.emit("demo", "y");
    expect(onceHandler).toHaveBeenCalledTimes(1);

    eventBus.on("demo", handler);
    eventBus.off("demo", handler);
    eventBus.emit("demo");
    expect(handler).not.toHaveBeenCalled();

    eventBus.on("demo", handler);
    eventBus.clear("demo");
    expect(manager.listenerCount("demo")).toBe(0);
  });

  it("symbol 事件名在门面上同样可用", () => {
    const key = Symbol("demo");
    const handler = vi.fn();

    eventBus.on(key, handler);
    eventBus.emit(key, 1);
    expect(handler).toHaveBeenCalledWith(1);

    eventBus.off(key, handler);
    expect(eventBus.hasListeners(key)).toBe(false);
  });

  it("切换活跃 manager 后门面立即跟随", () => {
    const first = getActiveEventManager();
    const second = createEventManager();
    const handler = vi.fn();

    eventBus.on("demo", handler);
    setActiveEventManager(second);

    eventBus.emit("demo");
    expect(handler).not.toHaveBeenCalled();
    expect(second.listenerCount("demo")).toBe(0);

    first.emit("demo");
    expect(handler).toHaveBeenCalledTimes(1);
  });
});

describe("useEvent / useEventOnce 自动清理", () => {
  it("effectScope 销毁时自动卸载 useEvent 注册的监听器", () => {
    const manager = createEventManager();
    const handler = vi.fn();
    const scope = effectScope();

    const off = scope.run(() => useEvent("demo", handler, manager));
    expect(off).toBeTypeOf("function");
    expect(manager.listenerCount("demo")).toBe(1);

    manager.emit("demo", "payload");
    expect(handler).toHaveBeenCalledWith("payload");

    scope.stop();
    expect(manager.listenerCount("demo")).toBe(0);
  });

  it("手动提前 off 后 scope 销毁不报错也不误删其他监听", () => {
    const manager = createEventManager();
    const handler = vi.fn();
    const other = vi.fn();
    const scope = effectScope();

    const off = scope.run(() => useEvent("demo", handler, manager));
    manager.on("demo", other);
    off?.();
    expect(manager.listenerCount("demo")).toBe(1);

    expect(() => scope.stop()).not.toThrow();
    expect(manager.listenerCount("demo")).toBe(1);
  });

  it("无 scope 时退化为手动模式，监听保留直到手动 off", () => {
    const manager = createEventManager();
    const handler = vi.fn();

    const off = useEvent("demo", handler, manager);
    manager.emit("demo");
    expect(handler).toHaveBeenCalledTimes(1);

    off();
    expect(manager.listenerCount("demo")).toBe(0);
  });

  it("useEventOnce 只触发一次，scope 销毁后无残留", () => {
    const manager = createEventManager();
    const handler = vi.fn();
    const scope = effectScope();

    scope.run(() => useEventOnce("demo", handler, manager));
    manager.emit("demo", 1);
    manager.emit("demo", 2);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(manager.listenerCount("demo")).toBe(0);

    expect(() => scope.stop()).not.toThrow();
  });

  it("useEventOnce 未触发时随 scope 销毁卸载", () => {
    const manager = createEventManager();
    const scope = effectScope();

    scope.run(() => useEventOnce("demo", () => {}, manager));
    expect(manager.listenerCount("demo")).toBe(1);

    scope.stop();
    expect(manager.listenerCount("demo")).toBe(0);
  });

  it("同一 handler 被多个 scope 复用时各自独立，一方卸载不影响另一方", () => {
    const manager = createEventManager();
    const handler = vi.fn();
    const scopeA = effectScope();
    const scopeB = effectScope();

    scopeA.run(() => useEvent("demo", handler, manager));
    scopeB.run(() => useEvent("demo", handler, manager));
    // useEvent 每次独立包装，不做 Set 去重
    expect(manager.listenerCount("demo")).toBe(2);

    manager.emit("demo", 1);
    expect(handler).toHaveBeenCalledTimes(2);

    scopeA.stop();
    expect(manager.listenerCount("demo")).toBe(1);
    manager.emit("demo", 2);
    expect(handler).toHaveBeenCalledTimes(3);

    scopeB.stop();
    expect(manager.listenerCount("demo")).toBe(0);
  });

  it("两个组件复用同一 handler，卸载其中一个不影响另一个", () => {
    const manager = createEventManager();
    const handler = vi.fn();

    const appA = mountComponent({ manager }, () => {
      useEvent("demo", handler);
    });
    const appB = mountComponent({ manager }, () => {
      useEvent("demo", handler);
    });

    expect(manager.listenerCount("demo")).toBe(2);
    appA.unmount();
    expect(manager.listenerCount("demo")).toBe(1);

    manager.emit("demo", "still-alive");
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith("still-alive");

    appB.unmount();
    expect(manager.listenerCount("demo")).toBe(0);
  });

  it("useEventOnce 复用同一 handler 时每个实例各触发一次", () => {
    const manager = createEventManager();
    const handler = vi.fn();
    const scopeA = effectScope();
    const scopeB = effectScope();

    scopeA.run(() => useEventOnce("demo", handler, manager));
    scopeB.run(() => useEventOnce("demo", handler, manager));
    expect(manager.listenerCount("demo")).toBe(2);

    manager.emit("demo");
    expect(handler).toHaveBeenCalledTimes(2);
    expect(manager.listenerCount("demo")).toBe(0);

    scopeA.stop();
    scopeB.stop();
  });

  it("useEventOnce 手动 off 后不会再触发", () => {
    const manager = createEventManager();
    const handler = vi.fn();

    const off = useEventOnce("demo", handler, manager);
    expect(manager.listenerCount("demo")).toBe(1);
    off();
    manager.emit("demo");

    expect(handler).not.toHaveBeenCalled();
    expect(manager.listenerCount("demo")).toBe(0);
  });

  it("useEvent 注册的监听不能用原 handler 通过 manager.off 卸载（需用返回值）", () => {
    const manager = createEventManager();
    const handler = vi.fn();
    const scope = effectScope();

    const off = scope.run(() => useEvent("demo", handler, manager))!;
    manager.off("demo", handler);
    expect(manager.listenerCount("demo")).toBe(1);

    off();
    expect(manager.listenerCount("demo")).toBe(0);
    scope.stop();
  });

  it("显式传入 manager 时不使用活跃实例", () => {
    const explicit = createEventManager();
    const scope = effectScope();
    const handler = vi.fn();

    scope.run(() => useEvent("demo", handler, explicit));
    eventBus.emit("demo");
    expect(handler).not.toHaveBeenCalled();

    explicit.emit("demo");
    expect(handler).toHaveBeenCalledTimes(1);
    scope.stop();
  });

  it("空字符串事件名在 useEvent 中正常工作，且与其他事件名互不影响", () => {
    const manager = createEventManager();
    const emptyHandler = vi.fn();
    const otherHandler = vi.fn();
    const scope = effectScope();

    scope.run(() => useEvent("", emptyHandler, manager));
    scope.run(() => useEvent("demo", otherHandler, manager));

    manager.emit("", "empty");
    expect(emptyHandler).toHaveBeenCalledWith("empty");
    expect(otherHandler).not.toHaveBeenCalled();

    scope.stop();
    expect(manager.listenerCount("")).toBe(0);
  });

  it("useEventOnce 随 scope 销毁卸载时不经过 off 的全表反查", () => {
    const manager = createEventManager();
    const offSpy = vi.spyOn(manager, "off");
    const scope = effectScope();

    for (let index = 0; index < 20; index += 1) {
      scope.run(() => useEventOnce("demo", () => {}, manager));
    }
    expect(manager.listenerCount("demo")).toBe(20);

    scope.stop();
    expect(offSpy).not.toHaveBeenCalled();
    expect(manager.listenerCount("demo")).toBe(0);
  });
});

describe("组件内 inject 与生命周期", () => {
  it("组件卸载时自动卸载插件提供的 manager 上的监听器", () => {
    const manager = createEventManager();
    const handler = vi.fn();

    const app = mountComponent({ manager }, () => {
      useEvent("demo", handler);
    });

    expect(manager.listenerCount("demo")).toBe(1);
    manager.emit("demo", "hi");
    expect(handler).toHaveBeenCalledWith("hi");

    app.unmount();
    expect(manager.listenerCount("demo")).toBe(0);
  });

  it("组件内 useEventManager 返回插件通过 provide 注入的实例", () => {
    const manager = createEventManager();
    let injected: EventManager<any> | undefined;

    const app = mountComponent({ manager }, () => {
      injected = useEventManager();
    });

    expect(injected).toBe(manager);
    expect(app.config.globalProperties.$event).toBe(manager);
    expect(app._context.provides[EVENT_MANAGER_KEY]).toBe(manager);
    app.unmount();
  });

  it("多个 app 各自独立，互不串事件", () => {
    const managerA = createEventManager();
    const managerB = createEventManager();
    const handlerA = vi.fn();
    const handlerB = vi.fn();

    const appA = mountComponent({ manager: managerA }, () => {
      useEvent("demo", handlerA);
    });
    const appB = mountComponent({ manager: managerB }, () => {
      useEvent("demo", handlerB);
    });

    managerA.emit("demo", "a");
    expect(handlerA).toHaveBeenCalledWith("a");
    expect(handlerB).not.toHaveBeenCalled();

    managerB.emit("demo", "b");
    expect(handlerB).toHaveBeenCalledWith("b");

    appA.unmount();
    expect(managerA.listenerCount("demo")).toBe(0);
    expect(managerB.listenerCount("demo")).toBe(1);
    appB.unmount();
  });

  it("useEventManager 在组件外回退到活跃实例", () => {
    const active = getActiveEventManager();
    expect(useEventManager()).toBe(active);
  });
});

describe("EventPlugin", () => {
  it("传入 manager 时默认同步为活跃实例，eventBus 与注入一致", () => {
    const custom = createEventManager();
    const handler = vi.fn();
    custom.on("demo", handler);
    let injected: EventManager<any> | undefined;

    const app = mountComponent({ manager: custom }, () => {
      injected = useEventManager();
    });

    expect(injected).toBe(custom);
    expect(getActiveEventManager()).toBe(custom);

    eventBus.emit("demo", 1);
    expect(handler).toHaveBeenCalledWith(1);
    app.unmount();
  });

  it("isolate: true 时不污染活跃指针，门面仍指向原实例", () => {
    const active = getActiveEventManager();
    const custom = createEventManager();
    const customHandler = vi.fn();
    custom.on("demo", customHandler);
    let injected: EventManager<any> | undefined;

    const app = mountComponent({ manager: custom, isolate: true }, () => {
      injected = useEventManager();
    });

    expect(injected).toBe(custom);
    expect(getActiveEventManager()).toBe(active);

    eventBus.emit("demo");
    expect(customHandler).not.toHaveBeenCalled();
    app.unmount();
  });

  it("manager.setLogger 自身抛错时不中断插件安装", () => {
    const partial = {
      on: () => () => {},
      once: () => () => {},
      off: () => {},
      emit: () => {},
      setLogger: () => {
        throw new Error("setLogger boom");
      },
    };
    let provided: unknown;

    const app = testRenderer.createApp(
      defineComponent({
        setup() {
          provided = useEventManager();
          return () => h("div");
        },
      }),
    );
    expect(() =>
      app.use(EventPlugin, {
        manager: partial as any,
        logger: { error: vi.fn() },
        isolate: true,
      }),
    ).not.toThrow();
    app.mount({});
    // 残缺适配器由 useEventManager 补齐辅助方法（1.1.0），不再返回原始残缺点对象
    expect(provided).toBeDefined();
    expect(typeof (provided as EventManager<any>).clear).toBe("function");
    expect(typeof (provided as EventManager<any>).listenerCount).toBe("function");
    app.unmount();
  });

  it("logger 选项会注入到 manager，handler 异常走 logger", () => {
    const logger = { error: vi.fn() };
    const manager = createEventManager();
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const app = mountComponent({ manager, logger }, () => {});
    manager.on("demo", () => {
      throw new Error("boom");
    });
    manager.emit("demo");

    expect(logger.error).toHaveBeenCalledWith(
      '[EventManager] Listener error for "demo":',
      expect.any(Error),
    );
    expect(consoleSpy).not.toHaveBeenCalled();
    app.unmount();
  });

  it("不传 manager 时复用活跃实例", () => {
    const active = getActiveEventManager();
    let injected: EventManager<any> | undefined;

    const app = mountComponent({}, () => {
      injected = useEventManager();
    });

    expect(injected).toBe(active);
    app.unmount();
  });

  it("组件内未 provide EventManager 时提示回退全局实例", () => {
    const app = testRenderer.createApp(
      defineComponent({
        setup() {
          useEventManager();
          return () => h("div");
        },
      }),
    );
    app.mount({});

    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("EventPlugin"));
    app.unmount();
  });

  it("未安装插件时 setup 内回退到活跃实例也能工作", () => {
    const active = getActiveEventManager();
    const handler = vi.fn();

    const app = testRenderer.createApp(
      defineComponent({
        setup() {
          useEvent("demo", handler);
          return () => h("div");
        },
      }),
    );
    app.mount({});

    expect(active.listenerCount("demo")).toBe(1);
    active.emit("demo", 1);
    expect(handler).toHaveBeenCalledWith(1);

    app.unmount();
    expect(active.listenerCount("demo")).toBe(0);
  });
});

describe("开发期警告", () => {
  it("useEvent 在 EffectScope 外调用会提示不会自动清理", () => {
    const manager = createEventManager();
    useEvent("demo", () => {}, manager);

    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("EffectScope"));
  });

  it("useEventOnce 在 EffectScope 外调用同样提示", () => {
    const manager = createEventManager();
    useEventOnce("demo", () => {}, manager);

    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("EffectScope"));
  });

  it("非浏览器环境未开启 isolate 时提示 SSR 隔离", () => {
    // vitest node 环境没有 window，等同 SSR
    const app = testRenderer.createApp(
      defineComponent({
        setup() {
          return () => h("div");
        },
      }),
    );
    app.use(EventPlugin, { manager: createEventManager() });

    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("isolate"));
    app.mount({});
    app.unmount();
  });

  it("mount 之后再安装插件会提示事件可能丢失", () => {
    const app = testRenderer.createApp(
      defineComponent({
        setup() {
          return () => h("div");
        },
      }),
    );
    app.mount({});
    app.use(EventPlugin, { manager: createEventManager() });

    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("mount"));
    app.unmount();
  });
});

describe("开发期警告的生产判断", () => {
  it("NODE_ENV=production 时不输出任何警告", () => {
    vi.stubEnv("NODE_ENV", "production");
    const manager = createEventManager();

    useEvent("demo", () => {}, manager);

    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("同一条警告只输出一次", () => {
    const manager = createEventManager();

    useEvent("demo", () => {}, manager);
    useEvent("demo", () => {}, manager);

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("[@vueboot/event]"),
    );
  });

  it("访问 process.env 抛错时不崩溃，并按非生产处理", () => {
    const descriptor = Object.getOwnPropertyDescriptor(process, "env");
    try {
      Object.defineProperty(process, "env", {
        configurable: true,
        get() {
          throw new Error("process.env is unavailable");
        },
      });

      expect(() => isProductionEnv()).not.toThrow();
      expect(isProductionEnv()).toBe(false);
      expect(() => warnDev("hint when process.env is unavailable")).not.toThrow();
    } finally {
      // 还原被改写的全局属性，避免污染同文件后续用例
      if (descriptor) Object.defineProperty(process, "env", descriptor);
    }

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("hint when process.env is unavailable"),
    );
  });

  it("console.warn 缺失时静默忽略，不抛错", () => {
    const originalWarn = console.warn;
    try {
      (console as { warn?: unknown }).warn = undefined;
      expect(() => warnDev("hint when console.warn is missing")).not.toThrow();
    } finally {
      console.warn = originalWarn;
    }
  });
});

describe("安全加固：自定义适配器返回值与隔离告警（1.1.0）", () => {
  it("useEvent / useEventOnce 对非法卸载返回值回退幂等空函数", () => {
    resetDevWarnings();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const manager = {
      on: () => undefined,
      once: () => 42,
      off: () => {},
      emit: () => {},
    } as any;
    const scope = effectScope();
    let offEvent: (() => void) | undefined;
    let offOnce: (() => void) | undefined;
    scope.run(() => {
      offEvent = useEvent("demo", () => {}, manager);
      offOnce = useEventOnce("demo", () => {}, manager);
    });

    expect(typeof offEvent).toBe("function");
    expect(typeof offOnce).toBe("function");
    expect(() => scope.stop()).not.toThrow();
    expect(() => offEvent?.()).not.toThrow();
    expect(() => offOnce?.()).not.toThrow();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("invalid unsubscribe value"),
    );
  });

  it("运行时存在 window 时安装插件不输出非浏览器提示", () => {
    vi.stubGlobal("window", {});
    try {
      resetDevWarnings();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const app = testRenderer.createApp(
        defineComponent({ setup: () => () => h("div") }),
      );
      app.use(EventPlugin);
      app.mount({});
      expect(warn).not.toHaveBeenCalledWith(
        expect.stringContaining("Non-browser environment"),
      );
      app.unmount();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("isolate: true 但未传独立 manager 时告警仍共享活跃实例", () => {
    resetDevWarnings();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const active = getActiveEventManager();
    const app = testRenderer.createApp(
      defineComponent({ setup: () => () => h("div") }),
    );
    app.use(EventPlugin, { isolate: true });
    app.mount({});
    expect(app._context.provides[EVENT_MANAGER_KEY]).toBe(active);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("without a dedicated manager"),
    );
    app.unmount();
  });
});
