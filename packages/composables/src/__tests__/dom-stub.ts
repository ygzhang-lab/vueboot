/**
 * 最小 DOM 桩，仅供测试使用。
 *
 * vitest 配置为 node 环境；要覆盖 useEnvironment 的 DOM 副作用，
 * 必须在动态 import 模块之前把 window / document 放到全局。
 * 这里直接定义属性而不是 vi.stubGlobal，避免 `unstubGlobals` 在用例之间清掉。
 */
export interface DomStubOptions {
  innerWidth?: number;
  innerHeight?: number;
  clientWidth?: number;
  clientHeight?: number;
  screenWidth?: number;
  screenHeight?: number;
  screenType?: string;
  userAgent?: string;
  /** 设为 false 模拟 jsdom / 老 WebView 没有 requestAnimationFrame */
  supportsRaf?: boolean;
}

export interface DomStub {
  window: Record<string, unknown>;
  document: Record<string, unknown>;
  html: {
    dataset: Record<string, string>;
    style: Record<string, string>;
    classList: {
      add: (name: string) => void;
      remove: (name: string) => void;
      toggle: (name: string, force?: boolean) => void;
      contains: (name: string) => boolean;
      values: () => string[];
    };
  };
  getInnerWidthReads: () => number;
  fire: (type: string) => void;
  flushRaf: () => void;
  setScreenType: (type: string | undefined) => void;
  restore: () => void;
}

type AnyRecord = Record<string, unknown>;

function defineGlobal(name: string, value: unknown): void {
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
  });
}

export function createDomStub(options: DomStubOptions = {}): DomStub {
  const saved = new Map<string, PropertyDescriptor | undefined>();
  const save = (name: string): void => {
    if (!saved.has(name)) {
      saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    }
  };

  const classSet = new Set<string>();
  const html = {
    dataset: {} as Record<string, string>,
    style: {} as Record<string, string>,
    clientWidth: options.clientWidth ?? 800,
    clientHeight: options.clientHeight ?? 600,
    classList: {
      add: (name: string) => void classSet.add(name),
      remove: (name: string) => void classSet.delete(name),
      toggle: (name: string, force?: boolean) => {
        if (force === undefined ? !classSet.has(name) : force) classSet.add(name);
        else classSet.delete(name);
      },
      contains: (name: string) => classSet.has(name),
      values: () => [...classSet],
    },
    setAttribute: () => undefined,
  };

  class Storage {
    private readonly map = new Map<string, string>();
    getItem(key: string): string | null {
      return this.map.has(key) ? (this.map.get(key) as string) : null;
    }
    setItem(key: string, value: string): void {
      this.map.set(key, String(value));
    }
    removeItem(key: string): void {
      this.map.delete(key);
    }
  }

  class StorageEvent {
    constructor(
      public type: string,
      public init: AnyRecord = {},
    ) {}
  }

  if (typeof globalThis.Storage === "undefined") {
    save("Storage");
    defineGlobal("Storage", Storage);
  }
  if (typeof globalThis.StorageEvent === "undefined") {
    save("StorageEvent");
    defineGlobal("StorageEvent", StorageEvent);
  }

  const localStorage = new Storage();
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const frames: FrameRequestCallback[] = [];
  let frameId = 0;
  let innerWidthReads = 0;
  let innerWidth = options.innerWidth ?? 800;
  let innerHeight = options.innerHeight ?? 600;

  const documentStub = {
    documentElement: html,
    querySelector: () => html,
    createElement: () => ({
      appendChild: () => undefined,
      style: {} as AnyRecord,
      removeChild: () => undefined,
    }),
    createTextNode: () => ({}),
    head: { appendChild: () => undefined, removeChild: () => undefined },
  };

  const windowStub: AnyRecord = {
    document: documentStub,
    localStorage,
    location: { href: "http://localhost/" },
    screen: {
      width: options.screenWidth ?? 800,
      height: options.screenHeight ?? 600,
      orientation: options.screenType
        ? { type: options.screenType, angle: 0 }
        : undefined,
    },
    matchMedia: () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
    }),
    addEventListener: (type: string, cb: (event: unknown) => void) => {
      const current = listeners.get(type) ?? [];
      current.push(cb);
      listeners.set(type, current);
    },
    removeEventListener: (type: string, cb: (event: unknown) => void) => {
      const current = listeners.get(type) ?? [];
      listeners.set(
        type,
        current.filter((item) => item !== cb),
      );
    },
    dispatchEvent: () => true,
    getComputedStyle: () => ({ opacity: 0 }),
    setTimeout,
    clearTimeout,
  };

  if (options.supportsRaf !== false) {
    windowStub.requestAnimationFrame = (cb: FrameRequestCallback) => {
      frames.push(cb);
      return ++frameId;
    };
    windowStub.cancelAnimationFrame = () => undefined;
  }

  Object.defineProperty(windowStub, "innerWidth", {
    configurable: true,
    get: () => {
      innerWidthReads += 1;
      return innerWidth;
    },
    set: (value: number) => {
      innerWidth = value;
    },
  });
  Object.defineProperty(windowStub, "innerHeight", {
    configurable: true,
    get: () => innerHeight,
    set: (value: number) => {
      innerHeight = value;
    },
  });

  save("window");
  save("document");
  save("localStorage");
  save("navigator");
  defineGlobal("window", windowStub);
  defineGlobal("document", documentStub);
  defineGlobal("localStorage", localStorage);
  defineGlobal("navigator", {
    userAgent:
      options.userAgent ??
      "Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) Mobile/15E148",
    maxTouchPoints: 5,
  });

  return {
    window: windowStub,
    document: documentStub,
    html: html as unknown as DomStub["html"],
    getInnerWidthReads: () => innerWidthReads,
    fire: (type: string) => {
      for (const cb of [...(listeners.get(type) ?? [])]) cb({ type });
    },
    flushRaf: () => {
      while (frames.length > 0) {
        const cb = frames.shift();
        cb?.(performance.now());
      }
    },
    setScreenType: (type: string | undefined) => {
      (windowStub.screen as AnyRecord).orientation = type
        ? { type, angle: 0 }
        : undefined;
    },
    restore: () => {
      for (const [name, descriptor] of saved) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else delete (globalThis as AnyRecord)[name];
      }
      saved.clear();
    },
  };
}