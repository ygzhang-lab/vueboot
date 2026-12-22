import {
  computed,
  getCurrentInstance,
  getCurrentScope,
  ref,
  watch,
} from "vue";
import type { WritableComputedRef } from "vue";
import { useEventListener } from "./useEventListener";
import { usePreferredDark } from "./useMediaQuery";

/**
 * 内联自 VueUse 的 useColorMode：只实现本包用到的选项。
 *
 * **不实现** selector / attribute / modes / storageRef / onChanged /
 * writeDefaults=false / initOnMounted / mergeDefaults / serializer；
 * 与 VueUse 一致的行为是：
 * - storage 里存原始 "auto" / "light" / "dark" 字符串（不做 JSON 序列化）；
 * - 读取阶段发现 key 不存在时立即写回 initialValue（read-time writeDefaults，
 *   必须同步、在返回前完成，useEnvironment 的初始化回滚依赖这个时机）；
 * - storage 里只接受 `"auto"` / `"light"` / `"dark"` 三值，读到其它内容时不采用、
 *   也不改写，回落到 `initialValue`（避免未知数据穿透类型）；
 * - 维护 `<html>` 上的 `.light` / `.dark` class，切换时可选禁用过渡；
 * - 监听 `storage` 事件做跨标签页同步；其他标签页 `clear()` 后本地只重置内存，
 *   不回写 storage（storage 保持为空）。
 */

export type ColorMode = "auto" | "light" | "dark";

export interface UseColorModeOptions {
  /** 持久化 key，默认 `"vueuse-color-scheme"` */
  storageKey?: string;
  /** storage 中没有值时使用的主题，默认 `"auto"`；传入非三值时回落到 `"auto"` */
  initialValue?: ColorMode;
  /** 读到的值是否保留 `"auto"`（false 时读系统解析后的 light / dark），默认 false */
  emitAuto?: boolean;
  /** 自定义 storage 后端；不传则用 window.localStorage */
  storage?: Storage;
  /** 是否监听跨标签页的 `storage` 事件，默认 true */
  listenToStorageChanges?: boolean;
  /** 切换主题时是否临时禁用 CSS 过渡，默认 true */
  disableTransition?: boolean;
}

const DEFAULT_STORAGE_KEY = "vueuse-color-scheme";

/** 模块顶层可在 SSR / node（测试）环境下安全加载，DOM 相关逻辑全部依赖此开关 */
const canUseDOM =
  typeof window !== "undefined" && typeof document !== "undefined";

/** 三值校验：storage / JS 调用方传入的值只有这三个是合法的主题模式 */
function isColorMode(value: unknown): value is ColorMode {
  return value === "auto" || value === "light" || value === "dark";
}

/** 切换 class 期间临时注入：把整页过渡压掉，避免主题切换时颜色缓慢滚动 */
const CSS_DISABLE_TRANS =
  "*,*::before,*::after{-webkit-transition:none!important;-moz-transition:none!important;-o-transition:none!important;-ms-transition:none!important;transition:none!important}";

/** 摘掉禁过渡的临时样式；style 为空或清理失败都静默忽略 */
function removeTransitionStyle(style: HTMLStyleElement | undefined): void {
  if (!style) return;
  try {
    window.getComputedStyle(style).opacity;
  } catch {
    /* 计算样式不可用：仍然必须摘掉临时样式 */
  } finally {
    try {
      document.head.removeChild(style);
    } catch {
      /* 已被移除或 head 不可用：忽略 */
    }
  }
}

/** 无活跃 scope 时多次调用会累积监听 / watcher：dev 下在第二次起提示一次 */
let scopeLessColorModeCalls = 0;
let warnedScopeLessColorMode = false;

function warnRepeatedUnscopedUseColorMode(): void {
  const meta = import.meta as ImportMeta & { env?: { DEV?: boolean } };
  if (meta.env?.DEV !== true) return;
  if (getCurrentScope()) return;
  scopeLessColorModeCalls += 1;
  if (scopeLessColorModeCalls < 2 || warnedScopeLessColorMode) return;
  warnedScopeLessColorMode = true;
  console.warn(
    "[@vueboot/composables] useColorMode() was called multiple times without an active effectScope: matchMedia / storage listeners and watchers will accumulate and never be cleaned up. Create it once at module or app level.",
  );
}

/** 组件内创建会随卸载失效，dev 下只提示一次 */
let warnedComponentScope = false;

function warnComponentScope(): void {
  const meta = import.meta as ImportMeta & { env?: { DEV?: boolean } };
  if (meta.env?.DEV !== true) return;
  if (warnedComponentScope) return;
  warnedComponentScope = true;
  console.warn(
    "[@vueboot/composables] useColorMode() was called inside a component scope: persistence and <html> synchronization will stop after the component unmounts. " +
      "Create the instance in a module or app-level scope.",
  );
}

/** Web Storage 形状：三个方法都是函数；属性读取异常按非法处理 */
function isStorageLike(value: unknown): value is Storage {
  if (value === null || typeof value !== "object") return false;
  try {
    if (Array.isArray(value)) return false;
    const store = value as Partial<Storage>;
    return (
      typeof store.getItem === "function" &&
      typeof store.setItem === "function" &&
      typeof store.removeItem === "function"
    );
  } catch {
    // Proxy / 抛错 getter / revoked Proxy：按非法后端处理
    return false;
  }
}

/** 解析 storage 后端：自定义优先，否则读 window.localStorage（无 DOM / 访问抛错时为 undefined） */
function resolveStorage(custom: Storage | undefined): Storage | undefined {
  if (custom !== undefined) {
    // 自定义后端形状不合法时按「不可用」处理，避免请求期才抛原生 TypeError
    return isStorageLike(custom) ? custom : undefined;
  }
  if (!canUseDOM) return undefined;
  try {
    return window.localStorage;
  } catch {
    // Safari 隐私模式 / 受限 WebView：读取 localStorage 本身可能抛错
    return undefined;
  }
}

/**
 * 响应式主题模式，写回 storage 并同步 `<html>` 的 `.light` / `.dark`。
 *
 * 无 DOM（SSR / node）时整条链路不监听、不抛错：写入只改内存。
 * 唯一允许向外抛的是 `document.querySelector("html")` 与随后的 classList 操作，
 * storage / getComputedStyle / 临时 style 注入 / StorageEvent 构造全部 try/catch。
 *
 * @param options 主题选项；`null` / 非对象按默认配置处理
 * @returns 可写主题 ref；赋值只接受 `"auto"` / `"light"` / `"dark"`
 */
export function useColorMode(
  options: UseColorModeOptions | null = {},
): WritableComputedRef<ColorMode> {
  if (getCurrentInstance()) warnComponentScope();
  warnRepeatedUnscopedUseColorMode();

  // JS 调用方可能传 null / 非对象：按空配置处理（与不传 options 等价），
  // 不让解构直接抛 TypeError。逐字段读取：单个字段 getter 抛错只丢弃该字段；
  // Proxy ownKeys / Array.isArray 等形状异常整体按空配置处理。
  const opts: UseColorModeOptions = {};
  try {
    if (
      options !== null &&
      options !== undefined &&
      typeof options === "object" &&
      !Array.isArray(options)
    ) {
      const record = options as unknown as Record<string, unknown>;
      const read = (key: keyof UseColorModeOptions): unknown => {
        try {
          return record[key];
        } catch {
          return undefined;
        }
      };
      opts.storageKey = read("storageKey") as string | undefined;
      opts.initialValue = read("initialValue") as ColorMode | undefined;
      opts.emitAuto = read("emitAuto") as boolean | undefined;
      opts.storage = read("storage") as Storage | undefined;
      opts.listenToStorageChanges = read("listenToStorageChanges") as
        | boolean
        | undefined;
      opts.disableTransition = read("disableTransition") as
        | boolean
        | undefined;
    }
  } catch {
    // 形状守卫本身抛错（例如 revoked Proxy）：按空配置处理
  }
  const initialValueOption = opts.initialValue;
  // 布尔选项只认严格 boolean，非法值回退默认，避免 "false" 被当成 true
  const emitAuto = typeof opts.emitAuto === "boolean" ? opts.emitAuto : false;
  const listenToStorageChanges =
    typeof opts.listenToStorageChanges === "boolean"
      ? opts.listenToStorageChanges
      : true;
  const disableTransition =
    typeof opts.disableTransition === "boolean" ? opts.disableTransition : true;
  // 非字符串 / 空字符串 key 回落到默认值，避免把非法 key 写进 storage
  const storageKey =
    typeof opts.storageKey === "string" && opts.storageKey
      ? opts.storageKey
      : DEFAULT_STORAGE_KEY;

  const initial = isColorMode(initialValueOption) ? initialValueOption : "auto";

  const storage = resolveStorage(opts.storage);

  /**
   * 同步读取已持久化的主题。
   *
   * 只接受原始 "auto" / "light" / "dark" 字符串；读到其它内容时不采用、也不改写
   * storage（不覆盖未知数据），回落到 initial。
   * `null` 表示首次使用：立即写回 initial（read-time writeDefaults）。
   */
  function readStored(): ColorMode {
    if (!storage) return initial;
    try {
      const raw = storage.getItem(storageKey);
      if (raw !== null) return isColorMode(raw) ? raw : initial;
      try {
        storage.setItem(storageKey, initial);
      } catch {
        /* 配额 / 隐私模式：写不进去也照常用 initialValue 启动 */
      }
      return initial;
    } catch {
      // 存储读不到：按 initialValue 启动，不打扰使用方
      return initial;
    }
  }

  /** 内存中的主题；storage 可用时与之双向同步 */
  const store = ref<ColorMode>(readStored());

  const preferredDark = usePreferredDark();
  const system = computed<"light" | "dark">(() =>
    preferredDark.value ? "dark" : "light",
  );
  const state = computed<"light" | "dark">(() =>
    store.value === "auto" ? system.value : store.value,
  );

  /**
   * 从其他标签页同步过来的值；消费一次后清空。
   * 没有它的话，`clear()` 后本地把 initialValue 写回 storage，会撤销别的标签页的清空。
   */
  let pendingExternalValue: ColorMode | undefined;

  /**
   * 写回 storage：值本身就是原始字符串，旧值相同就跳过。
   * 写入成功后派发合成 storage 事件，同文档内的其他监听者据此刷新；
   * StorageEvent 构造器缺失或抛错一律吞掉，整段都不允许抛到使用方。
   */
  function write(): void {
    if (pendingExternalValue !== undefined) {
      const pending = pendingExternalValue;
      pendingExternalValue = undefined;
      // 与外部事件写入的值相同：这一次是我们自己同步过来的，不再回写 storage
      if (store.value === pending) return;
    }
    if (!storage) return;
    try {
      const oldValue = storage.getItem(storageKey);
      if (oldValue === store.value) return;
      storage.setItem(storageKey, store.value);
      try {
        window.dispatchEvent(
          new StorageEvent("storage", {
            key: storageKey,
            oldValue,
            newValue: store.value,
            storageArea: storage,
          }),
        );
      } catch {
        /* 老 WebView 没有 StorageEvent 构造器：跨标签同步退化为不派发 */
      }
    } catch {
      /* 存储不可用（配额 / 隐私模式）：写入失败不回抛 */
    }
  }

  watch(store, write, { flush: "pre" });

  if (listenToStorageChanges && canUseDOM && storage) {
    const target = storage;
    useEventListener<StorageEvent>(window, "storage", (event) => {
      if (event.storageArea !== target) return;
      // 其他标签页 clear()：回到初始值；这一次不回写 storage（storage 保持为空）
      if (event.key === null) {
        pendingExternalValue = initial;
        store.value = initial;
        return;
      }
      if (event.key !== storageKey) return;
      const next =
        event.newValue == null
          ? initial
          : isColorMode(event.newValue)
            ? event.newValue
            : initial;
      // 本文件写入时派发的合成事件会回流到这里，相同值直接跳过，避免回写风暴
      if (next === store.value) return;
      pendingExternalValue = next;
      store.value = next;
    });
  }

  /**
   * 把 `.light` / `.dark` 写到 `<html>`。
   *
   * `document.querySelector("html")` 故意裸调：受限 WebView 抛错时让异常同步上抛，
   * useEnvironment 依赖这条路径回滚初始化（既有测试覆盖），不要包 try/catch。
   * 过渡禁用只是装饰性副作用，其中任何异常都必须吞掉。
   */
  function apply(resolved: "light" | "dark"): void {
    if (!canUseDOM) return;
    const el = document.querySelector("html");
    if (!el) return;
    const classList = el.classList;
    if (!classList) return;

    const add = resolved === "dark" ? "dark" : "light";
    const remove = resolved === "dark" ? "light" : "dark";

    if (!disableTransition) {
      classList.add(add);
      classList.remove(remove);
      return;
    }

    // 注入全局 transition:none → 同一帧内切 class → 强制一次重排 → 移除临时样式
    let style: HTMLStyleElement | undefined;
    try {
      style = document.createElement("style");
      style.appendChild(document.createTextNode(CSS_DISABLE_TRANS));
      document.head.appendChild(style);
    } catch {
      // 样式注入失败就退化成「带过渡地切换」，不影响 class 本身的正确性
      style = undefined;
    }

    try {
      classList.add(add);
      classList.remove(remove);
    } finally {
      // classList 抛错时异常要照常向上抛，但临时样式必须摘掉，否则全站过渡被永久禁用
      removeTransitionStyle(style);
    }
  }

  watch(state, apply, { flush: "post", immediate: true });

  return computed<ColorMode>({
    get: () => (emitAuto ? store.value : state.value),
    set: (value) => {
      if (!isColorMode(value)) return;
      store.value = value;
    },
  });
}
