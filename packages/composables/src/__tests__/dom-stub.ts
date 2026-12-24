/**
 * 最小 DOM 桩，仅供测试使用。
 *
 * vitest 配置为 node 环境；要覆盖 useEnvironment 的 DOM 副作用，
 * 必须在动态 import 模块之前把 window / document 放到全局。
 * 这里直接定义属性而不是 vi.stubGlobal，避免 `unstubGlobals` 在用例之间清掉。
 *
 * matchMedia 注册表、head / style 注入记录与带 payload 的事件派发用于
 * useColorMode 断言：matchMedia 降级、storage 跨标签同步、切换主题时的禁过渡样式。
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
  /** 模拟系统是否偏好暗色：作为每个 matchMedia 结果的初始 matches，默认 false */
  prefersDark?: boolean;
}

/** document.createElement("style") 造出的节点：text 是通过 appendChild 写入的样式文本 */
export interface DomStyleNode {
  text: string;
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
  /** 触发 window 上的监听；带 event 时派发对象为 `{ type, ...event }` */
  fire: (type: string, event?: Record<string, unknown>) => void;
  /** 触发 document 上的监听（如 visibilitychange） */
  fireDocument: (type: string, event?: Record<string, unknown>) => void;
  /** 把所有已登记的 MediaQueryList 的 matches 设为该值并依次触发 change 回调 */
  fireMediaQuery: (matches: boolean) => void;
  /** 按创建顺序记录的 style 节点（每次切换主题注入一次临时样式） */
  createdStyles: DomStyleNode[];
  /** 当前 document.head 的子节点列表（快照） */
  headChildren: () => unknown[];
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
  const documentListeners = new Map<string, Array<(event: unknown) => void>>();
  // 按 id 保存 rAF 回调：cancelAnimationFrame 要真的摘掉，才能模拟「同帧合并」
  const frames = new Map<number, FrameRequestCallback>();
  const createdStyles: DomStyleNode[] = [];
  const headChildren: unknown[] = [];
  let frameId = 0;
  let innerWidthReads = 0;
  let innerWidth = options.innerWidth ?? 800;
  let innerHeight = options.innerHeight ?? 600;

  type MediaQueryListener = (event: { matches: boolean }) => void;
  /** 每次 matchMedia 调用都登记一个独立 MQL：多实例场景要各自收到 change 回调 */
  const mediaQueryLists: Array<{
    setMatches: (matches: boolean) => void;
    emit: (matches: boolean) => void;
  }> = [];

  const createMediaQueryList = (query: string): AnyRecord => {
    const state = { matches: options.prefersDark === true };
    const changeListeners = new Set<MediaQueryListener>();
    const mql: AnyRecord = {
      media: query,
      addEventListener: (type: string, cb: MediaQueryListener) => {
        if (type === "change") changeListeners.add(cb);
      },
      removeEventListener: (type: string, cb: MediaQueryListener) => {
        if (type === "change") changeListeners.delete(cb);
      },
      addListener: (cb: MediaQueryListener) => {
        changeListeners.add(cb);
      },
      removeListener: (cb: MediaQueryListener) => {
        changeListeners.delete(cb);
      },
    };
    // matches 必须是可读属性：fireMediaQuery 之后要能读到新值
    Object.defineProperty(mql, "matches", {
      enumerable: true,
      get: () => state.matches,
    });
    mediaQueryLists.push({
      setMatches: (matches: boolean) => {
        state.matches = matches;
      },
      emit: (matches: boolean) => {
        for (const cb of [...changeListeners]) cb({ matches });
      },
    });
    return mql;
  };

  const documentStub = {
    documentElement: html,
    visibilityState: "visible",
    addEventListener: (type: string, cb: (event: unknown) => void) => {
      const current = documentListeners.get(type) ?? [];
      current.push(cb);
      documentListeners.set(type, current);
    },
    removeEventListener: (type: string, cb: (event: unknown) => void) => {
      const current = documentListeners.get(type) ?? [];
      documentListeners.set(
        type,
        current.filter((item) => item !== cb),
      );
    },
    querySelector: () => html,
    createElement: (tagName: string): AnyRecord => {
      if (String(tagName).toLowerCase() === "style") {
        const node: {
          style: AnyRecord;
          text: string;
          appendChild: (child: unknown) => void;
        } = {
          style: {},
          text: "",
          appendChild: (child) => {
            // useColorMode 只往 style 里塞一个文本节点，同步记下即可
            node.text = String(
              (child as { textContent?: unknown } | null)?.textContent ?? "",
            );
          },
        };
        createdStyles.push(node);
        return node;
      }
      return {
        appendChild: () => undefined,
        style: {} as AnyRecord,
        removeChild: () => undefined,
      };
    },
    createTextNode: (text: string) => ({ textContent: String(text) }),
    head: {
      appendChild: (node: unknown) => {
        headChildren.push(node);
      },
      removeChild: (node: unknown) => {
        const index = headChildren.indexOf(node);
        if (index >= 0) headChildren.splice(index, 1);
      },
    },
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
    matchMedia: createMediaQueryList,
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
      frameId += 1;
      frames.set(frameId, cb);
      return frameId;
    };
    windowStub.cancelAnimationFrame = (id: number) => {
      frames.delete(id);
    };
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
    fire: (type: string, event?: Record<string, unknown>) => {
      const payload = event ? { type, ...event } : { type };
      for (const cb of [...(listeners.get(type) ?? [])]) cb(payload);
    },
    fireDocument: (type: string, event?: Record<string, unknown>) => {
      const payload = event ? { type, ...event } : { type };
      for (const cb of [...(documentListeners.get(type) ?? [])]) cb(payload);
    },
    fireMediaQuery: (matches: boolean) => {
      for (const mql of mediaQueryLists) {
        mql.setMatches(matches);
        mql.emit(matches);
      }
    },
    createdStyles,
    headChildren: () => [...headChildren],
    flushRaf: () => {
      while (frames.size > 0) {
        const [id, cb] = frames.entries().next().value as [
          number,
          FrameRequestCallback,
        ];
        frames.delete(id);
        cb(performance.now());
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
