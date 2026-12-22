/**
 * 会话存储适配器：localStorage / sessionStorage 持久化 + 跨 tab 通知。
 *
 * - 写入带 `_savedAt`，超过 maxAgeMs（默认 30 天）视为无效
 * - 持久化三种策略：same 整个快照（含 refreshToken）写主 key / omit 快照剔除
 *   refreshToken，refreshToken 交给 httpOnly cookie / separate refreshToken
 *   单独写 refreshKey（默认 `${key}.rt`）
 * - serializer 可注入自定义序列化（如加密），默认纯 JSON
 * - 两个同名 storage 不同物：本文件的 SessionStorageOptions.storage 是原生
 *   Web Storage 实例；SessionOptions.storage 才是 read / write / subscribe 适配器
 * - 无 localStorage（SSR、隐私模式）时静默降级为不持久化
 * - subscribe 监听 storage 事件，仅在其他 tab 写入时触发
 */
import type { SessionStorage, TokenSnapshot } from "./types";

export type RefreshTokenStrategy = "same" | "omit" | "separate";

/** 一次落盘的 payload：主 key 是完整快照，separate 的 refresh key 只含 refreshToken */
export type PersistedTokenPayload = Partial<TokenSnapshot> & {
  /** 写入时间，用于 maxAgeMs 判定 */
  _savedAt: number;
};

/**
 * 序列化接口，参考 pinia-plugin-persistedstate：
 * - 默认 jsonTokenSerializer
 * - 加解密交给业务实现（serialize 加密、deserialize 解密）
 * - 必须同步：storage 事件需要在回调里同步反序列化
 */
export interface TokenSerializer {
  /** 返回字符串；无法序列化的值必须抛错，不得返回 `undefined` */
  serialize(value: PersistedTokenPayload): string;
  /** 存储层始终传入字符串 */
  deserialize(raw: string): unknown;
}

/**
 * 内置 JSON 序列化器的公开签名：`deserialize` 额外接受任意值并安全返回
 * `undefined`，便于 JS 调用方直接传 `null` / `undefined`。
 * 自定义 `TokenSerializer` 仍按 `deserialize(raw: string)` 实现即可。
 */
export interface JsonTokenSerializer extends TokenSerializer {
  deserialize(raw: unknown): unknown;
}

/**
 * 默认 token 序列化器：JSON 编解码。
 *
 * - `serialize` 始终返回字符串；`undefined` / 函数 / Symbol / 循环引用抛 `TypeError`
 * - `deserialize` 接收任意值；非字符串返回 `undefined`，非法 JSON 抛 `SyntaxError`
 */
export const jsonTokenSerializer: JsonTokenSerializer = {
  serialize: (value) => {
    const text = JSON.stringify(value);
    // JSON.stringify 对 undefined / 函数 / Symbol 返回 undefined（而非字符串），
    // 违反 serialize 的 string 契约；显式抛错，避免 undefined 流入存储层。
    if (typeof text !== "string") {
      throw new TypeError("[http] token serializer cannot serialize this value");
    }
    return text;
  },
  // 契约允许任意入参；JS 调用方传 null / undefined / Symbol 时按「无数据」
  // 返回 undefined，而不是让 JSON.parse 抛出难以定位的异常。
  deserialize: (raw) =>
    typeof raw === "string" ? JSON.parse(raw) : undefined,
};

export interface SessionStorageOptions {
  /** 主 key，默认 'app.auth' */
  key?: string;
  /** separate 策略下 refreshToken 的 key，默认 `${key}.rt` */
  refreshKey?: string;
  /**
   * 底层 Web Storage 实例（`localStorage` / `sessionStorage` 均可传），
   * 与 `SessionOptions.storage`（`SessionStorage` 适配器）同名但不同物。
   * 不传时取 `localStorage`；取不到（SSR、隐私模式）则静默降级为不持久化。
   */
  storage?: Storage;
  /** 持久化兜底有效期，默认 30 天；0 表示不校验 */
  maxAgeMs?: number;
  /** 默认 'same' */
  strategy?: RefreshTokenStrategy;
  /** 自定义序列化（加密） */
  serializer?: TokenSerializer;
}

type Persisted = TokenSnapshot & { _savedAt?: number };

const DEFAULT_MAX_AGE_MS = 30 * 24 * 3600 * 1000;
/** 允许的时钟偏移上界；超过视为篡改 / 时钟回拨异常 */
const FUTURE_SKEW_MS = 60_000;

export function createSessionStorage(
  options: SessionStorageOptions = {},
): SessionStorage {
  const key = options.key ?? "app.auth";
  const refreshKey = options.refreshKey ?? `${key}.rt`;
  const refreshKeyDistinct = refreshKey !== key;
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
  const strategy = options.strategy ?? "same";
  const serializer = options.serializer ?? jsonTokenSerializer;

  const getStore = (): Storage | null => {
    if (options.storage) return options.storage;
    try {
      return typeof localStorage !== "undefined" ? localStorage : null;
    } catch {
      return null;
    }
  };

  /** maxAgeMs > 0 时必须带合法写入时间；明显在未来（时钟篡改）同样视为过期 */
  const isFresh = (savedAt: unknown): boolean => {
    if (maxAgeMs <= 0) return true;
    if (typeof savedAt !== "number" || !Number.isFinite(savedAt)) return false;
    const now = Date.now();
    // 允许 60s 时钟偏移，超过则直接判无效，避免未来时间戳长期生效
    if (savedAt > now + FUTURE_SKEW_MS) return false;
    return now - savedAt <= maxAgeMs;
  };

  const parse = (raw: string | null): Persisted | null => {
    if (!raw) return null;
    try {
      const parsed = serializer.deserialize(raw) as Persisted | null;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return null;
      }
      if (!isFresh(parsed._savedAt)) return null;
      return parsed;
    } catch {
      // 解密失败 / 格式损坏一律视为无数据
      return null;
    }
  };

  const encode = (value: PersistedTokenPayload): string =>
    serializer.serialize(value);

  /** 对外只暴露 TokenSnapshot，_savedAt 属于存储内部元数据 */
  const toSnapshot = (persisted: Persisted): TokenSnapshot => {
    const snapshot = { ...persisted };
    delete snapshot._savedAt;
    return snapshot;
  };

  /** separate 策略下把独立 key 中的 refreshToken 合并进主快照 */
  const withSeparateToken = (
    main: Persisted,
    store: Storage,
  ): Persisted => {
    if (strategy !== "separate") return main;
    const rt = parse(store.getItem(refreshKey));
    if (rt?.refreshToken) {
      main.refreshToken = rt.refreshToken;
      main.refreshExpiresAt = rt.refreshExpiresAt;
    }
    return main;
  };

  /** 读取主快照；separate 策略下合并 / 回退独立 refresh key */
  const readFrom = (store: Storage): TokenSnapshot | null => {
    const main = parse(store.getItem(key));
    if (!main) {
      // separate 策略下 refreshToken 可能比主 key 活得更久
      if (strategy !== "separate") return null;
      const orphanRt = parse(store.getItem(refreshKey));
      if (!orphanRt?.refreshToken) return null;
      return {
        refreshToken: orphanRt.refreshToken,
        refreshExpiresAt: orphanRt.refreshExpiresAt,
        tokenType: "Bearer",
        version: 0,
      };
    }
    return toSnapshot(withSeparateToken(main, store));
  };

  return {
    read() {
      const store = getStore();
      if (!store) return null;
      try {
        return readFrom(store);
      } catch {
        return null;
      }
    },

    write(snapshot) {
      const store = getStore();
      if (!store) return;
      try {
        if (!snapshot) {
          store.removeItem(key);
          if (refreshKeyDistinct) store.removeItem(refreshKey);
          return;
        }
        const savedAt = Date.now();
        if (strategy !== "separate" || !refreshKeyDistinct) {
          // same / omit 都只写主 key；omit 直接剔除 refreshToken
          const payload = { ...snapshot };
          if (strategy === "omit") {
            delete payload.refreshToken;
            delete payload.refreshExpiresAt;
          }
          store.setItem(key, encode({ ...payload, _savedAt: savedAt }));
          if (refreshKeyDistinct) store.removeItem(refreshKey);
          return;
        }
        const { refreshToken, refreshExpiresAt, ...rest } = snapshot;
        store.setItem(key, encode({ ...rest, _savedAt: savedAt }));
        if (refreshToken) {
          store.setItem(
            refreshKey,
            encode({ refreshToken, refreshExpiresAt, _savedAt: savedAt }),
          );
        } else {
          store.removeItem(refreshKey);
        }
      } catch {
        /* 配额满 / 隐私模式静默降级 */
      }
    },

    subscribe(listener) {
      if (typeof window === "undefined") return () => {};
      const handler = (event: StorageEvent) => {
        // key 为 null 表示其他 tab 调用了 storage.clear()
        if (event.key !== null && event.key !== key && event.key !== refreshKey) {
          return;
        }
        const store = getStore();
        // localStorage / sessionStorage 可能使用同一个 key：
        // 只处理本适配器绑定的存储区域，避免被另一区域的同名写入误触发
        // storageArea 为 null（无法判定来源区域）或与绑定存储不一致时忽略；
        // undefined 仅出现在缺少 source 的测试 / 桩事件中，按不校验处理
        if (
          store &&
          event.storageArea !== undefined &&
          event.storageArea !== store
        ) {
          return;
        }
        try {
          // 与其他 tab 的读取语义保持一致（含 separate 的遗留 refresh key）
          if (!store) {
            listener(null);
            return;
          }
          listener(readFrom(store));
        } catch {
          /* 存储不可读时忽略本次同步 */
        }
      };
      window.addEventListener("storage", handler);
      return () => window.removeEventListener("storage", handler);
    },
  };
}
