import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRenderer, defineComponent, h } from "vue";
import {
  EVENT_MANAGER_KEY,
  EventManager,
  EventPlugin,
  createEventManager,
  eventBus,
  getActiveEventManager,
  setActiveEventManager,
  useEvent,
  useEventManager,
  useEventOnce,
} from "../index";
import { hasOwnOption } from "../event-manager";
import { resetDevWarnings, warnDev } from "../event-bus";

/** 无 DOM 自定义渲染器，与 event-bus.test.ts 保持一致 */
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

let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  setActiveEventManager(createEventManager());
  resetDevWarnings();
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("构造选项兜底", () => {
  it("createEventManager(null) 不抛 TypeError，按默认选项工作", () => {
    const manager = createEventManager(null as any);
    const handler = vi.fn();

    manager.on("demo", handler);
    manager.emit("demo", 1);

    expect(manager).toBeInstanceOf(EventManager);
    expect(handler).toHaveBeenCalledWith(1);
  });

  it("new EventManager(undefined) 与不传参数等价", () => {
    const manager = new EventManager(undefined);
    const handler = vi.fn();

    manager.on("demo", handler);
    manager.emit("demo");

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("onError 非函数时被忽略，回落到 console.error", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const manager = createEventManager({ onError: "not-a-function" as any });

    manager.on("demo", () => {
      throw new Error("boom");
    });
    expect(() => manager.emit("demo")).not.toThrow();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("logger 缺少 error 方法时被忽略，回落到 console.error", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const manager = createEventManager({ logger: { error: "nope" } as any });

    manager.on("demo", () => {
      throw new Error("boom");
    });
    expect(() => manager.emit("demo")).not.toThrow();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it.each([["array", []], ["string", "options"], ["number", 42]] as const)(
    "options 为数组 / 空 / 基础类型（%s）时按默认选项处理",
    (_label, options) => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      const manager = createEventManager(options as any);
      const handler = vi.fn();

      manager.on("demo", handler);
      manager.emit("demo", 1);
      expect(handler).toHaveBeenCalledWith(1);

      manager.on("boom", () => {
        throw new Error("boom");
      });
      expect(() => manager.emit("boom")).not.toThrow();
      expect(spy).toHaveBeenCalledTimes(1);
    },
  );

  it("options 为读取抛错的 Proxy 时按默认选项处理", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const options = new Proxy(
      {},
      {
        get() {
          throw new Error("options getter boom");
        },
      },
    );
    const manager = createEventManager(options as any);
    const handler = vi.fn();

    manager.on("demo", handler);
    manager.emit("demo");
    expect(handler).toHaveBeenCalledTimes(1);

    manager.on("boom", () => {
      throw new Error("boom");
    });
    expect(() => manager.emit("boom")).not.toThrow();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe("setLogger 入参兜底", () => {
  it("非法 logger 被忽略，保持已配置的合法 logger", () => {
    const logger = { error: vi.fn() };
    const manager = createEventManager({ logger });

    manager.setLogger({} as any);
    manager.setLogger(null as any);

    manager.on("demo", () => {
      throw new Error("boom");
    });
    manager.emit("demo");

    expect(logger.error).toHaveBeenCalledTimes(1);
  });

  it("非法 logger 不改变默认 console.error 行为", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const manager = createEventManager();

    manager.setLogger({ error: 1 } as any);
    manager.on("demo", () => {
      throw new Error("boom");
    });
    manager.emit("demo");

    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("setLogger 遇到读取抛错的 Proxy 时保持原 logger", () => {
    const logger = { error: vi.fn() };
    const manager = createEventManager({ logger });
    const hostile = new Proxy(
      {},
      {
        get() {
          throw new Error("logger getter boom");
        },
      },
    );

    expect(() => manager.setLogger(hostile as any)).not.toThrow();
    expect(() => manager.setLogger([] as any)).not.toThrow();

    manager.on("demo", () => {
      throw new Error("boom");
    });
    manager.emit("demo");

    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});

describe("on / once / off 的 handler 兜底", () => {
  it.each([null, undefined, "handler", 42, {}])(
    "on(%p) 返回幂等空卸载函数且不注册",
    (invalid) => {
      const manager = createEventManager();
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});

      const off = manager.on("demo", invalid as any);
      expect(off).toBeTypeOf("function");
      expect(() => off()).not.toThrow();
      expect(manager.listenerCount("demo")).toBe(0);

      expect(() => manager.emit("demo")).not.toThrow();
      expect(spy).not.toHaveBeenCalled();
    },
  );

  it.each([null, "handler", 0])(
    "once(%p) 返回幂等空卸载函数且不注册",
    (invalid) => {
      const manager = createEventManager();
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});

      const off = manager.once("demo", invalid as any);
      expect(() => off()).not.toThrow();
      expect(manager.listenerCount("demo")).toBe(0);
      expect(() => manager.emit("demo")).not.toThrow();
      expect(spy).not.toHaveBeenCalled();
    },
  );

  it("off(event, 非函数) 被忽略，不清空也不误删监听器", () => {
    const manager = createEventManager();
    const handler = vi.fn();
    manager.on("demo", handler);

    manager.off("demo", null as any);
    manager.off("demo", "handler" as any);
    manager.off("demo", ({} as any));

    expect(manager.listenerCount("demo")).toBe(1);
    manager.emit("demo");
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("off(event, null) 不会按「不传 handler」清空事件", () => {
    const manager = createEventManager();
    manager.on("demo", () => {});

    manager.off("demo", null as any);

    expect(manager.listenerCount("demo")).toBe(1);
  });

  it("任意运行时事件名（含 null / undefined / 对象）不会抛错", () => {
    const manager = createEventManager();
    const handler = vi.fn();
    const objectKey = {};

    manager.on(null as any, handler);
    manager.on(undefined as any, handler);
    manager.on(objectKey as any, handler);

    expect(() => {
      manager.emit(null as any);
      manager.emit(undefined as any);
      manager.emit(objectKey as any);
      manager.listenerCount(null as any);
      manager.hasListeners(objectKey as any);
      manager.clear(null as any);
    }).not.toThrow();
    expect(handler).toHaveBeenCalledTimes(3);
  });
});

describe("eventBus 与活跃 manager 兜底", () => {
  it("活跃指针被污染后，getActiveEventManager 自动重建可用实例", () => {
    // 构造一个只在写入校验时合法、后续校验时失效的 manager：
    // 前 4 次属性读取（isEventManagerLike 读 on / once / off / emit）返回函数，
    // 之后返回 undefined，模拟模块级指针被外部污染。
    let reads = 0;
    const poisoned = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop !== "on" && prop !== "once" && prop !== "off" && prop !== "emit") {
            return undefined;
          }
          reads += 1;
          return reads <= 4 ? () => () => {} : undefined;
        },
      },
    );
    setActiveEventManager(poisoned as any);
    const rebuilt = getActiveEventManager();

    expect(rebuilt).not.toBe(poisoned);
    expect(() => eventBus.listenerCount("demo")).not.toThrow();
    expect(typeof rebuilt.on).toBe("function");
    expect(typeof rebuilt.emit).toBe("function");
  });

  it("门面传入非法 handler 时不注册也不抛错", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    const off = eventBus.on("demo", null as any);
    const offOnce = eventBus.once("demo", {} as any);

    expect(() => off()).not.toThrow();
    expect(() => offOnce()).not.toThrow();
    expect(eventBus.listenerCount("demo")).toBe(0);
    expect(() => eventBus.emit("demo")).not.toThrow();
    expect(spy).not.toHaveBeenCalled();
  });

  it.each([null, undefined, "manager", {}, { on() {}, off() {}, emit() {} }])(
    "setActiveEventManager(%p) 被忽略，门面仍指向原实例",
    (invalid) => {
      const original = getActiveEventManager();
      const handler = vi.fn();

      setActiveEventManager(invalid as any);
      expect(getActiveEventManager()).toBe(original);

      expect(() => eventBus.on("demo", handler)).not.toThrow();
      eventBus.emit("demo");
      expect(handler).toHaveBeenCalledTimes(1);
    },
  );
});

describe("useEvent / useEventOnce 入参兜底", () => {
  it("非法 handler 不注册、不抛错，返回幂等卸载函数", () => {
    const manager = createEventManager();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    const off = useEvent("demo", null as any, manager);
    const offOnce = useEventOnce("demo", "x" as any, manager);

    expect(manager.listenerCount("demo")).toBe(0);
    expect(() => off()).not.toThrow();
    expect(() => offOnce()).not.toThrow();
    manager.emit("demo");
    expect(spy).not.toHaveBeenCalled();
  });

  it("显式传入非法 manager 时回退到活跃实例并输出 dev 警告", () => {
    const active = getActiveEventManager();
    const handler = vi.fn();

    useEvent("demo", handler, {} as any);

    expect(active.listenerCount("demo")).toBe(1);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Invalid manager argument"),
    );
  });

  it("useEventOnce 传入非法 manager 时同样回退", () => {
    const active = getActiveEventManager();

    useEventOnce("demo", () => {}, "nope" as any);

    expect(active.listenerCount("demo")).toBe(1);
  });

  it("manager 传 null / undefined 时静默回退，不额外警告 manager 无效", () => {
    const active = getActiveEventManager();

    useEvent("a", () => {}, null as any);
    useEvent("b", () => {}, undefined);

    expect(active.listenerCount("a")).toBe(1);
    expect(active.listenerCount("b")).toBe(1);
    expect(warnSpy).not.toHaveBeenCalledWith(
      expect.stringContaining("Invalid manager argument"),
    );
  });

  it("useEventManager 遇到无效的 provide 值时回退到活跃实例", () => {
    const active = getActiveEventManager();
    let result: EventManager<any> | undefined;

    const app = testRenderer.createApp(
      defineComponent({
        setup() {
          result = useEventManager();
          return () => h("div");
        },
      }),
    );
    app.provide(EVENT_MANAGER_KEY, {} as any);
    app.mount({});

    expect(result).toBe(active);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Invalid EventManager provide value"),
    );
    app.unmount();
  });
});

describe("EventPlugin.install 入参兜底", () => {
  it("app 为 null / 数组 / 残缺对象时不抛错", () => {
    expect(() => EventPlugin.install(null as any)).not.toThrow();
    expect(() => EventPlugin.install(undefined as any)).not.toThrow();
    expect(() => EventPlugin.install([] as any)).not.toThrow();
    expect(() => EventPlugin.install({} as any)).not.toThrow();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("invalid app argument"),
    );
  });

  it("options 为 null 时按默认选项安装", () => {
    const app = testRenderer.createApp(
      defineComponent({ setup: () => () => h("div") }),
    );

    expect(() => app.use(EventPlugin, null as any)).not.toThrow();
    expect(app._context.provides[EVENT_MANAGER_KEY]).toBe(
      getActiveEventManager(),
    );
    app.mount({});
    app.unmount();
  });

  it("manager 选项非法时回退到活跃实例并输出警告", () => {
    const active = getActiveEventManager();
    let injected: EventManager<any> | undefined;

    const app = testRenderer.createApp(
      defineComponent({
        setup() {
          injected = useEventManager();
          return () => h("div");
        },
      }),
    );
    app.use(EventPlugin, { manager: {} as any, isolate: true });
    app.mount({});

    expect(injected).toBe(active);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Invalid manager option"),
    );
    app.unmount();
  });

  it("logger 选项非法时不抛错且保留 console.error 兜底", () => {
    const app = testRenderer.createApp(
      defineComponent({ setup: () => () => h("div") }),
    );
    const manager = createEventManager();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() =>
      app.use(EventPlugin, { manager, logger: { error: 1 } as any }),
    ).not.toThrow();
    app.mount({});

    manager.on("demo", () => {
      throw new Error("boom");
    });
    expect(() => manager.emit("demo")).not.toThrow();
    expect(spy).toHaveBeenCalledTimes(1);

    app.unmount();
  });

  it("logger 的 error getter 抛错时不中断安装并保留 console.error 兜底", () => {
    const app = testRenderer.createApp(
      defineComponent({ setup: () => () => h("div") }),
    );
    const manager = createEventManager();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const hostileLogger = {
      get error(): never {
        throw new Error("logger getter boom");
      },
    };

    expect(() =>
      app.use(EventPlugin, { manager, logger: hostileLogger as any }),
    ).not.toThrow();
    app.mount({});

    manager.on("demo", () => {
      throw new Error("boom");
    });
    expect(() => manager.emit("demo")).not.toThrow();
    expect(spy).toHaveBeenCalledTimes(1);

    app.unmount();
  });

  it("manager 选项为数组或读取抛错的 Proxy 时回退活跃实例并告警", () => {
    const active = getActiveEventManager();
    const hostile = new Proxy(
      {},
      {
        get() {
          throw new Error("manager getter boom");
        },
      },
    );

    for (const invalid of [[], hostile]) {
      resetDevWarnings();
      const app = testRenderer.createApp(
        defineComponent({ setup: () => () => h("div") }),
      );
      expect(() =>
        app.use(EventPlugin, { manager: invalid as any, isolate: true }),
      ).not.toThrow();
      expect(app._context.provides[EVENT_MANAGER_KEY]).toBe(active);
      app.mount({});
      app.unmount();
    }

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Invalid manager option"),
    );
  });

  it("isolate 只有严格 true 才生效", () => {
    const active = getActiveEventManager();
    const custom = createEventManager();

    const app = testRenderer.createApp(
      defineComponent({ setup: () => () => h("div") }),
    );
    app.use(EventPlugin, { manager: custom, isolate: "false" as any });
    app.mount({});

    // 非布尔真值不视为隔离，活跃指针同步为 custom
    expect(getActiveEventManager()).toBe(custom);
    expect(getActiveEventManager()).not.toBe(active);
    app.unmount();
  });
});

describe("异常安全的形状守卫", () => {
  it("setActiveEventManager 遇到抛错 getter 的 manager 时静默忽略", () => {
    const original = getActiveEventManager();
    const hostile = new Proxy(
      {},
      {
        get() {
          throw new Error("getter boom");
        },
      },
    );

    expect(() => setActiveEventManager(hostile as any)).not.toThrow();
    expect(getActiveEventManager()).toBe(original);
  });

  it("logger 的 error getter 抛错时被忽略并回落 console.error", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const logger = {
      get error(): never {
        throw new Error("getter boom");
      },
    };
    const manager = createEventManager({ logger: logger as any });

    manager.on("demo", () => {
      throw new Error("handler boom");
    });

    expect(() => manager.emit("demo")).not.toThrow();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("EventPlugin.install 读取 app 属性抛错时跳过安装并告警", () => {
    const app = new Proxy(
      {},
      {
        get() {
          throw new Error("getter boom");
        },
      },
    );

    expect(() => EventPlugin.install(app as any)).not.toThrow();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("invalid app argument"),
    );
  });

  it("app._instance 读取抛错时按未挂载处理", () => {
    const app = {
      provide: () => {},
      config: { globalProperties: {} },
      get _instance(): never {
        throw new Error("_instance getter boom");
      },
    };

    expect(() => EventPlugin.install(app as any)).not.toThrow();
  });

  it("options 读取抛错时按空选项安装", () => {
    const app = testRenderer.createApp(
      defineComponent({ setup: () => () => h("div") }),
    );
    const options = new Proxy(
      {},
      {
        get() {
          throw new Error("options getter boom");
        },
      },
    );

    expect(() =>
      app.use(EventPlugin, options as any),
    ).not.toThrow();
    app.mount({});
    app.unmount();
  });

  it("manager.setLogger getter 抛错时忽略 logger 选项", () => {
    const app = testRenderer.createApp(
      defineComponent({ setup: () => () => h("div") }),
    );
    const partial = {
      on: () => () => {},
      once: () => () => {},
      off: () => {},
      emit: () => {},
    };
    Object.defineProperty(partial, "setLogger", {
      get() {
        throw new Error("setLogger getter boom");
      },
    });

    expect(() =>
      app.use(EventPlugin, {
        manager: partial as any,
        logger: { error: vi.fn() },
        isolate: true,
      }),
    ).not.toThrow();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("setLogger"),
    );
    app.mount({});
    app.unmount();
  });

  it("manager 形状完整但缺少 setLogger 时忽略 logger 选项", () => {
    const app = testRenderer.createApp(
      defineComponent({ setup: () => () => h("div") }),
    );
    const partial = {
      on: () => () => {},
      once: () => () => {},
      off: () => {},
      emit: () => {},
    };

    expect(() =>
      app.use(EventPlugin, {
        manager: partial as any,
        logger: { error: vi.fn() },
        isolate: true,
      }),
    ).not.toThrow();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("setLogger"),
    );
    app.mount({});
    app.unmount();
  });
});

describe("once / off 的既有语义（回归固定）", () => {
  it("同一 handler 多次 once 会注册多份，每次触发都执行", () => {
    const manager = createEventManager();
    const handler = vi.fn();

    manager.once("demo", handler);
    manager.once("demo", handler);
    expect(manager.listenerCount("demo")).toBe(2);

    manager.emit("demo");
    expect(handler).toHaveBeenCalledTimes(2);
    expect(manager.listenerCount("demo")).toBe(0);
  });

  it("on 与 once 注册同一 handler 后，off(event, handler) 全部移除", () => {
    const manager = createEventManager();
    const handler = vi.fn();

    manager.on("demo", handler);
    manager.once("demo", handler);
    manager.off("demo", handler);

    expect(manager.listenerCount("demo")).toBe(0);
  });

  it("undefined 事件名：clear(undefined) 清空全部，off(undefined) 只删 undefined 键", () => {
    const manager = createEventManager();
    const handler = vi.fn();
    const other = vi.fn();
    manager.on(undefined as any, handler);
    manager.on("demo", other);

    // clear() / clear(undefined) 都清空全部，无法只清 undefined 键
    manager.clear(undefined);
    expect(manager.listenerCount(undefined as any)).toBe(0);
    expect(manager.listenerCount("demo")).toBe(0);

    manager.on(undefined as any, handler);
    manager.on("demo", other);
    // off(undefined) 只删除键为 undefined 的监听器，不影响其他事件
    manager.off(undefined as any);
    expect(manager.listenerCount(undefined as any)).toBe(0);
    expect(manager.listenerCount("demo")).toBe(1);

    // 传具体 handler 时可以定向 off undefined 键
    manager.on(undefined as any, handler);
    manager.off(undefined as any, handler);
    expect(manager.listenerCount(undefined as any)).toBe(0);
  });
});

describe("warnDev 自身健壮性", () => {
  it("非字符串消息（symbol / 抛错 toString）不会抛错", () => {
    expect(() => warnDev(Symbol("hint") as any)).not.toThrow();
    expect(() =>
      warnDev({
        toString() {
          throw new Error("toString boom");
        },
      } as any),
    ).not.toThrow();
  });

  it("console.warn 自身抛错不会冒泡", () => {
    warnSpy.mockImplementation(() => {
      throw new Error("warn down");
    });

    expect(() => warnDev("hint when console throws")).not.toThrow();
  });
});

describe("安全加固：残缺 manager、原型污染与安装异常（1.1.0）", () => {
  it("只实现 4 个核心方法的 manager 通过门面调用辅助方法时回落默认值", () => {
    const partial = {
      on: vi.fn(() => () => {}),
      once: vi.fn(() => () => {}),
      off: vi.fn(),
      emit: vi.fn(),
    };
    setActiveEventManager(partial as any);

    expect(() => eventBus.clear()).not.toThrow();
    expect(eventBus.listenerCount("demo")).toBe(0);
    expect(eventBus.hasListeners("demo")).toBe(false);
    expect(typeof eventBus.on("demo", () => {})).toBe("function");
    expect(typeof eventBus.once("demo", () => {})).toBe("function");
    expect(() => eventBus.off("demo")).not.toThrow();
    expect(() => eventBus.emit("demo")).not.toThrow();
  });

  it("useEventManager 为注入的残缺 manager 补齐辅助方法", () => {
    let injected: EventManager<any> | undefined;
    const partial = {
      on: () => () => {},
      once: () => () => {},
      off: () => {},
      emit: () => {},
    };
    const app = testRenderer.createApp(
      defineComponent({
        setup() {
          injected = useEventManager();
          return () => h("div");
        },
      }),
    );
    app.provide(EVENT_MANAGER_KEY, partial as any);
    app.mount({});

    expect(injected).toBeDefined();
    expect(() => injected?.clear()).not.toThrow();
    expect(injected?.listenerCount("demo")).toBe(0);
    expect(injected?.hasListeners("demo")).toBe(false);
    app.unmount();
  });

  it("原型污染时继承的 onError / logger / manager / isolate 不生效", () => {
    const proto = Object.prototype as any;
    const inheritedOnError = vi.fn();
    const inheritedLogger = { error: vi.fn() };
    const inheritedManager = {
      on: () => () => {},
      once: () => () => {},
      off: () => {},
      emit: () => {},
      clear: () => {},
      listenerCount: () => 99,
      hasListeners: () => true,
    };
    proto.onError = inheritedOnError;
    proto.logger = inheritedLogger;
    proto.manager = inheritedManager;
    proto.isolate = true;
    try {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const manager = createEventManager();
      manager.on("demo", () => {
        throw new Error("boom");
      });
      manager.emit("demo");
      expect(inheritedOnError).not.toHaveBeenCalled();
      expect(inheritedLogger.error).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledTimes(1);

      const activeBefore = getActiveEventManager();
      const custom = createEventManager();
      const app = testRenderer.createApp(
        defineComponent({ setup: () => () => h("div") }),
      );
      app.use(EventPlugin, { manager: custom });
      app.mount({});
      // 继承的 isolate=true 不得阻止活跃指针更新，继承的 manager 不得覆盖显式 manager
      expect(getActiveEventManager()).toBe(custom);
      expect(app._context.provides[EVENT_MANAGER_KEY]).toBe(custom);
      expect(activeBefore).not.toBe(custom);
      app.unmount();
    } finally {
      delete proto.onError;
      delete proto.logger;
      delete proto.manager;
      delete proto.isolate;
    }
  });

  it("app.provide 抛错时不切换活跃指针且不抛出", () => {
    const active = getActiveEventManager();
    const custom = createEventManager();
    const app = {
      provide() {
        throw new Error("provide boom");
      },
      config: { globalProperties: {} },
    };

    expect(() =>
      EventPlugin.install(app as any, { manager: custom }),
    ).not.toThrow();
    expect(getActiveEventManager()).toBe(active);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("app.provide"),
    );
  });

  it("globalProperties 冻结时告警且不抛出，provide 仍生效", () => {
    const custom = createEventManager();
    const provides: Record<PropertyKey, unknown> = {};
    const app = {
      provide(key: PropertyKey, value: unknown) {
        provides[key] = value;
      },
      config: { globalProperties: Object.freeze({}) },
    };

    expect(() =>
      EventPlugin.install(app as any, { manager: custom, isolate: true }),
    ).not.toThrow();
    expect(provides[EVENT_MANAGER_KEY]).toBe(custom);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("$event"),
    );
  });
});

describe("安全加固覆盖率补充（1.1.0）", () => {
  it("hasOwnOption 对读取属性描述符抛错的 Proxy 返回 false", () => {
    const hostile = new Proxy(
      {},
      {
        getOwnPropertyDescriptor() {
          throw new Error("descriptor boom");
        },
      },
    );
    expect(hasOwnOption(hostile, "logger")).toBe(false);
    expect(hasOwnOption(null, "logger")).toBe(false);
    expect(hasOwnOption(undefined, "logger")).toBe(false);
    expect(() => createEventManager(hostile as any)).not.toThrow();
  });

  it("插件选项自有 getter 抛错时按空选项安装", () => {
    const app = testRenderer.createApp(
      defineComponent({ setup: () => () => h("div") }),
    );
    const options = Object.defineProperty({}, "manager", {
      enumerable: true,
      get() {
        throw new Error("own manager getter boom");
      },
    });
    expect(() => app.use(EventPlugin, options as any)).not.toThrow();
    app.unmount();
  });

  it("残缺 manager 的 listenerCount / hasListeners 抛错或返回非数字时回落默认值", () => {
    const throwing = {
      on: () => () => {},
      once: () => () => {},
      off: () => {},
      emit: () => {},
      listenerCount: () => {
        throw new Error("count boom");
      },
      hasListeners: () => {
        throw new Error("has boom");
      },
    };
    setActiveEventManager(throwing as any);
    expect(eventBus.listenerCount("demo")).toBe(0);
    expect(eventBus.hasListeners("demo")).toBe(false);

    const nonNumber = {
      on: () => () => {},
      once: () => () => {},
      off: () => {},
      emit: () => {},
      listenerCount: () => "not-a-number",
      hasListeners: () => false,
    };
    setActiveEventManager(nonNumber as any);
    expect(eventBus.listenerCount("demo")).toBe(0);
  });

  it("部分辅助方法存在时分别调用原实现 / 兜底并支持 setLogger 委托", () => {
    const setLogger = vi.fn();
    const partial = {
      on: () => () => {},
      once: () => () => {},
      off: () => {},
      emit: () => {},
      clear: vi.fn(),
      listenerCount: () => 3,
      setLogger,
    };
    // 只有 hasListeners 缺失：clear / listenerCount 应调用原实现，hasListeners 回落 false
    setActiveEventManager(partial as any);
    const normalized = getActiveEventManager();
    expect(() => eventBus.clear("demo")).not.toThrow();
    expect(partial.clear).toHaveBeenCalledWith("demo");
    expect(eventBus.listenerCount("demo")).toBe(3);
    expect(eventBus.hasListeners("demo")).toBe(false);
    normalized.setLogger({ error: vi.fn() });
    expect(setLogger).toHaveBeenCalledTimes(1);
    // 同一残缺实例缓存复用
    expect(getActiveEventManager()).toBe(normalized);
  });

  it("window 读取抛错时安装插件按非浏览器处理且不抛出", () => {
    resetDevWarnings();
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      get() {
        throw new Error("window getter boom");
      },
    });
    try {
      const app = testRenderer.createApp(
        defineComponent({ setup: () => () => h("div") }),
      );
      expect(() => app.use(EventPlugin)).not.toThrow();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining("Non-browser environment detected"),
      );
      app.unmount();
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "window", descriptor);
      else delete (globalThis as any).window;
    }
  });
});
