import {
  computed,
  effectScope,
  reactive,
  readonly,
  ref,
  watch,
} from "vue";
import type { ComputedRef, EffectScope, Ref } from "vue";
import { useColorMode } from "./useColorMode";
import type { ColorMode } from "./useColorMode";
import { useEventListener } from "./useEventListener";
import { usePreferredDark } from "./useMediaQuery";
import {
  resolveOrientation,
  type Orientation,
  type OrientationSource,
} from "./orientation";

export type { Orientation, OrientationSource } from "./orientation";
export type ThemeMode = ColorMode;

export interface EnvironmentOptions {
  /**
   * 主题持久化 key，默认 `"vueboot-color-mode"`。
   * 同一 origin 上的多个应用应各自使用不同的 key，避免主题互相串。
   * 需要兼容旧版本时传 `"h5.color-mode"`。
   */
  storageKey?: string;
  /**
   * 额外的第三方 UI 暗色 class（例如 Vant 4 的 `"van-theme-dark"`）。
   *
   * 仅支持**单个 class 名**：不要带前导 `.`，不能包含空格、逗号、制表符、换行等
   * 空白 / 分隔字符；本包不会拆分或规范化该值，带 `.` / 逗号会按原样成为类名，
   * 导致选择器匹配不到。默认不写任何第三方 class；`.light` / `.dark` 始终由
   * useColorMode 维护。
   */
  darkClass?: string | null;
  /**
   * 额外的第三方 UI 亮色 class（例如 `"van-theme-light"`）。
   *
   * 约束与 `darkClass` 相同：仅支持单个 class 名，不带 `.`，不含空白 / 逗号等字符。
   * 默认不写；与 `darkClass` 不应相同。
   */
  lightClass?: string | null;
}

const DEFAULT_STORAGE_KEY = "vueboot-color-mode";

/** 模块顶层可在 SSR / node（测试）环境下安全加载，DOM 相关逻辑全部依赖此开关 */
const canUseDOM =
  typeof window !== "undefined" && typeof document !== "undefined";

/**
 * 读取已持久化的主题原始值。
 *
 * 返回 `null` 表示「确实不存在」，`undefined` 表示「读不到 / 不确定」
 * （SSR 无 DOM，或 Safari 隐私模式下访问 localStorage 抛异常）。
 * 两者必须区分：只有确定「初始化前不存在」时才允许在回滚里删除。
 */
function readStoredRawValue(storageKey: string): string | null | undefined {
  if (!canUseDOM) return undefined;
  try {
    return window.localStorage.getItem(storageKey);
  } catch {
    return undefined;
  }
}

/**
 * 初始化失败时清掉本次写入的默认值。
 *
 * `useColorMode` 的 read-time writeDefaults 会在读取阶段把 `initialValue` 写回存储，
 * 初始化若随后失败，这条记录就是残留（下次用自定义 storageKey 重试时尤其脏）。
 * 只删「初始化前不存在、失败后存在」的 key；初始化前已有值或状态未知时一律不动。
 */
function discardStorageDefaults(
  storageKey: string,
  storedBeforeInit: string | null | undefined,
  expectedDefault: string,
): void {
  if (storedBeforeInit !== null || !canUseDOM) return;
  try {
    // 仅当当前值仍是本次 writeDefaults 写入的默认值时才删除：
    // 其他标签页 / 进程在回滚窗口期写入的值不得误删（1.1.0）
    if (window.localStorage.getItem(storageKey) !== expectedDefault) return;
    window.localStorage.removeItem(storageKey);
  } catch {
    /* 存储不可用（Safari 隐私模式 / 配额异常）：没有可清理的内容 */
  }
}

/** jsdom（默认配置）/ 老 WebView 可能没有 rAF，降级用 setTimeout 合帧 */
function detectAnimationFrameSupport(): boolean {
  try {
    return typeof window.requestAnimationFrame === "function";
  } catch {
    // SSR / 受限 WebView / 抛错 getter：按不支持 rAF 处理
    return false;
  }
}

let animationFrameSupported: boolean | undefined;

/** 首次真正需要合帧时才读取 rAF，避免 import 期触碰 window 属性 */
function supportsAnimationFrame(): boolean {
  if (animationFrameSupported === undefined) {
    animationFrameSupported = detectAnimationFrameSupport();
  }
  return animationFrameSupported;
}

function requestViewportFrame(cb: FrameRequestCallback): number {
  if (supportsAnimationFrame()) {
    try {
      return window.requestAnimationFrame(cb);
    } catch {
      // 受限 WebView 暴露 rAF 但调用抛错：降级为定时器合帧并记住降级
      animationFrameSupported = false;
    }
  }
  // performance 在极少数受限环境不可用：回退 Date.now()
  return setTimeout(() => cb(Date.now()), 16) as unknown as number;
}

function cancelViewportFrame(id: number): void {
  if (supportsAnimationFrame()) {
    try {
      window.cancelAnimationFrame(id);
      return;
    } catch {
      animationFrameSupported = false;
    }
  }
  clearTimeout(id);
}

interface ScreenOrientationSnapshot {
  type?: string;
  angle: number;
  supported: boolean;
}

/** 安全读取数值：抛错 / 非有限数字一律按 0（不可用）处理 */
function readViewportNumber(read: () => unknown): number {
  try {
    const value = read();
    return typeof value === "number" && Number.isFinite(value) && value > 0
      ? value
      : 0;
  } catch {
    return 0;
  }
}

function readViewportSize(): { width: number; height: number } {
  if (!canUseDOM) return { width: 0, height: 0 };
  let root: HTMLElement | null = null;
  try {
    root = document.documentElement ?? null;
  } catch {
    // 受限 WebView / 抛错 getter：clientWidth / clientHeight 回退不可用
    root = null;
  }
  // 0 是合法状态（预渲染、display:none 容器、隐藏 iframe、首帧），
  // 不要用 screen 的物理尺寸冒充视口：两者单位与语义都不同，
  // 混用会把方向判错。方向由 resolveOrientation 回退到 orientation API。
  return {
    width:
      readViewportNumber(() => window.innerWidth) ||
      readViewportNumber(() => root?.clientWidth) ||
      0,
    height:
      readViewportNumber(() => window.innerHeight) ||
      readViewportNumber(() => root?.clientHeight) ||
      0,
  };
}

function readLegacyOrientation(): number | undefined {
  if (!canUseDOM) return undefined;
  try {
    const value = (window as Window & { orientation?: unknown }).orientation;
    return typeof value === "number" && Number.isFinite(value)
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * 部分 iOS WebView 上 screen.orientation 可能不存在或为 undefined，
 * 直接读取会抛错，因此这里必须 try/catch 并允许返回 unsupported。
 */
function readScreenOrientation(): ScreenOrientationSnapshot {
  if (!canUseDOM) return { type: undefined, angle: 0, supported: false };
  try {
    const orientation = window.screen?.orientation as
      | ScreenOrientation
      | undefined;
    if (orientation && typeof orientation.type === "string") {
      const rawAngle: unknown = orientation.angle;
      return {
        type: orientation.type,
        angle:
          typeof rawAngle === "number" && Number.isFinite(rawAngle)
            ? rawAngle
            : 0,
        supported: true,
      };
    }
  } catch {
    /* 忽略：交给 window.orientation / viewport 兜底 */
  }
  return { type: undefined, angle: 0, supported: false };
}

type ColorModeRef = ReturnType<typeof useColorMode>;

/**
 * 主题相关状态在首次初始化时创建，因为 storageKey / darkClass 只能在
 * 首次调用前配置。
 */
let colorMode: ColorModeRef | undefined;
let isDark: ComputedRef<boolean> | undefined;
let darkThemeClass: string | undefined;
let lightThemeClass: string | undefined;

let stopEnvironmentWatch: (() => void) | undefined;
let environmentScope: EffectScope | undefined;

/**
 * 视口 / 方向 / 媒体查询运行时。
 *
 * 全部推迟到首次调用时创建：模块顶层一旦直接调用 ref / effectScope / 事件监听，
 * 打包器就无法证明模块无副作用，未使用的导出会被整段保留。
 */
interface EnvironmentRuntime {
  mediaScope: EffectScope;
  preferredDark: ComputedRef<boolean>;
  viewport: Ref<{ width: number; height: number }>;
  screenOrientation: Ref<ScreenOrientationSnapshot>;
  screenType: ComputedRef<string | undefined>;
  angle: ComputedRef<number>;
  orientationSupported: ComputedRef<boolean>;
  legacyWindowOrientation: Ref<number | undefined>;
  viewportWidth: ComputedRef<number>;
  viewportHeight: ComputedRef<number>;
  resolved: ComputedRef<ReturnType<typeof resolveOrientation>>;
  resolvedOrientation: ComputedRef<Orientation>;
  orientationSource: ComputedRef<OrientationSource>;
  isPortrait: ComputedRef<boolean>;
  refreshViewport: () => void;
}

let runtime: EnvironmentRuntime | undefined;

function createEnvironmentRuntime(): EnvironmentRuntime {
  // detached scope：`preferredDark` 的 matchMedia 监听与下面的 window 监听都挂在它上面。
  // 必须显式创建 detached scope：否则 useEventListener 里的 onScopeDispose 会把监听绑到
  // 「首次调用方」的组件 scope，组件一卸载监听就被摘掉，而 runtime / initialized 仍然缓存。
  const mediaScope = effectScope(true);
  const preferredDark =
    mediaScope.run(() => usePreferredDark()) ?? computed(() => false);

  // 读值仍在创建时执行一次；预渲染 / 隐藏容器读到的 0 由 ensureEnvironment 的补读修正
  const viewport = ref(readViewportSize());
  const screenOrientation = ref<ScreenOrientationSnapshot>(
    readScreenOrientation(),
  );
  const screenType = computed(() => screenOrientation.value.type);
  const angle = computed(() => screenOrientation.value.angle);
  const orientationSupported = computed(
    () => screenOrientation.value.supported,
  );

  const legacyWindowOrientation = ref<number | undefined>(
    readLegacyOrientation(),
  );

  const viewportWidth = computed(() => viewport.value.width);
  const viewportHeight = computed(() => viewport.value.height);

  const resolved = computed(() =>
    resolveOrientation({
      screenType: screenType.value,
      legacyWindowOrientation: legacyWindowOrientation.value,
      width: viewportWidth.value,
      height: viewportHeight.value,
    }),
  );
  const resolvedOrientation = computed(() => resolved.value.value);
  const orientationSource = computed(() => resolved.value.source);
  const isPortrait = computed(() => resolvedOrientation.value === "portrait");

  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  let viewportFrame: number | undefined;

  function refreshViewport(): void {
    viewport.value = readViewportSize();
    legacyWindowOrientation.value = readLegacyOrientation();
    screenOrientation.value = readScreenOrientation();
  }

  function refreshOrientation(): void {
    // 先立即读取；iOS 的 orientationchange 可能早于尺寸更新，再延迟一拍补读
    refreshViewport();
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refreshViewport, 120);
  }

  /**
   * resize 会连续触发（拖动窗口、地址栏收起、软键盘弹出），
   * 用 rAF 合帧，每帧最多读一次布局；
   * 120ms 补读只对 orientationchange / pageshow 有意义，不要挂在 resize 上。
   */
  function refreshViewportOnNextFrame(): void {
    if (!canUseDOM) return;
    if (viewportFrame !== undefined) {
      cancelViewportFrame(viewportFrame);
    }
    viewportFrame = requestViewportFrame(() => {
      viewportFrame = undefined;
      refreshViewport();
    });
  }

  // 监听必须注册在 detached mediaScope 内：useEventListener 会随 scope 释放自动摘除，
  // 所以不需要额外的 stops 数组；绑定到调用方组件 scope 会导致卸载后监听消失。
  mediaScope.run(() => {
    if (!canUseDOM) return;
    useEventListener(window, "orientationchange", refreshOrientation, {
      passive: true,
    });
    useEventListener(window, "resize", refreshViewportOnNextFrame, {
      passive: true,
    });
    useEventListener(window, "pageshow", refreshOrientation, { passive: true });
    let visualViewport: EventTarget | null = null;
    try {
      visualViewport = (window.visualViewport ?? null) as EventTarget | null;
    } catch {
      // 受限 WebView / 抛错 getter：按 visualViewport 不存在处理
      visualViewport = null;
    }
    if (visualViewport) {
      useEventListener(visualViewport, "resize", refreshViewportOnNextFrame, {
        passive: true,
      });
    }
  });

  if (canUseDOM) {
    // HMR 重新执行本模块时摘掉旧监听，避免回调和定时器越叠越多
    const hot = (
      import.meta as ImportMeta & {
        hot?: { dispose: (cb: () => void) => void };
      }
    ).hot;
    hot?.dispose(() => {
      // 每一步单独容错：前一步异常不得跳过后续清理（1.1.0）
      try {
        if (refreshTimer) clearTimeout(refreshTimer);
      } catch {
        /* 忽略清理异常 */
      }
      refreshTimer = undefined;
      if (viewportFrame !== undefined) {
        try {
          cancelViewportFrame(viewportFrame);
        } catch {
          /* 忽略清理异常 */
        }
        viewportFrame = undefined;
      }
      // watch 可能在首次 useEnvironment() 后才创建，这里一并停掉，避免 HMR 残留旧状态
      try {
        stopEnvironmentWatch?.();
      } catch {
        /* 忽略清理异常 */
      }
      try {
        environmentScope?.stop();
      } catch {
        /* 忽略清理异常 */
      }
      // preferredDark 的 matchMedia 监听与 window 监听都挂在 mediaScope 上，随它一并摘除
      try {
        mediaScope.stop();
      } catch {
        /* 忽略清理异常 */
      }
      stopEnvironmentWatch = undefined;
      environmentScope = undefined;
    });
  }

  return {
    mediaScope,
    preferredDark,
    viewport,
    screenOrientation,
    screenType,
    angle,
    orientationSupported,
    legacyWindowOrientation,
    viewportWidth,
    viewportHeight,
    resolved,
    resolvedOrientation,
    orientationSource,
    isPortrait,
    refreshViewport,
  };
}

function getRuntime(): EnvironmentRuntime {
  return (runtime ??= createEnvironmentRuntime());
}

let initialized = false;

/** 主题 class 切换失败的 dev 告警只输出一次 */
let warnedThemeClassToggle = false;

function warnDevMeta(message: string): void {
  const meta = import.meta as ImportMeta & { env?: { DEV?: boolean } };
  if (meta.env?.DEV !== true) return;
  console.warn(message);
}

/** 应用主题与屏幕方向到 document.root 属性 */
function applyEnvironment(): void {
  if (!canUseDOM || !isDark) return;
  const rt = getRuntime();
  let root: HTMLElement | null = null;
  try {
    root = document.documentElement ?? null;
  } catch {
    // 受限 WebView / 抛错 getter：跳过 <html> 属性写入，不影响状态初始化
    root = null;
  }
  if (root) {
    // 每项 DOM 写入独立容错：受限 WebView 的 Proxy DOM 缺 dataset / style / classList
    // 或读写抛错时降级跳过该项，不得中断初始化或 watcher（1.1.0）
    const dark = isDark.value;
    try {
      root.dataset.theme = dark ? "dark" : "light";
    } catch {
      /* 跳过该项 */
    }
    try {
      root.dataset.orientation = rt.resolvedOrientation.value;
    } catch {
      /* 跳过该项 */
    }
    try {
      root.dataset.orientationSource = rt.orientationSource.value;
    } catch {
      /* 跳过该项 */
    }
    try {
      root.style.colorScheme = dark ? "dark" : "light";
    } catch {
      /* 跳过该项 */
    }
    // 默认不写第三方 UI 的亮色 / 暗色 class；Vant 等项目按需配置
    const toggleClass = (name: string, active: boolean): void => {
      try {
        root!.classList.toggle(name, active);
      } catch {
        // classList 缺失 / 非法 class 名（空白等）：降级跳过，不中断 watcher 队列
        if (!warnedThemeClassToggle) {
          warnedThemeClassToggle = true;
          warnDevMeta(
            "[@vueboot/composables] Failed to toggle theme class on <html>; verify lightClass / darkClass is a valid single class name without whitespace.",
          );
        }
      }
    };
    if (darkThemeClass) toggleClass(darkThemeClass, dark);
    if (lightThemeClass && lightThemeClass !== darkThemeClass) {
      toggleClass(lightThemeClass, !dark);
    }
  }
}

function ensureEnvironment(options?: EnvironmentOptions | null): void {
  if (initialized) return;

  // JS 调用方可能传 null / 非对象 / 字段类型错误：按缺省配置处理。
  // class 名本身仍原样交给 classList.toggle，这里只过滤非字符串 / 空值。
  // 逐字段读取：单个字段 getter 抛错只当该字段未提供；形状守卫抛错按空配置处理。
  const opts: EnvironmentOptions = {};
  try {
    if (
      options !== null &&
      options !== undefined &&
      typeof options === "object" &&
      !Array.isArray(options)
    ) {
      const record = options as unknown as Record<string, unknown>;
      const read = (key: keyof EnvironmentOptions): unknown => {
        try {
          return record[key];
        } catch {
          return undefined;
        }
      };
      opts.storageKey = read("storageKey") as string | undefined;
      opts.darkClass = read("darkClass") as string | null | undefined;
      opts.lightClass = read("lightClass") as string | null | undefined;
    }
  } catch {
    // 形状守卫本身抛错（例如 revoked Proxy）：按缺省配置处理
  }
  const rt = getRuntime();
  const storageKey =
    typeof opts.storageKey === "string" && opts.storageKey
      ? opts.storageKey
      : DEFAULT_STORAGE_KEY;
  // useColorMode 的 read-time writeDefaults 在读取阶段就会写入 initialValue，
  // 初始化一旦失败这条记录会留在 storage 里，先记下原始值以便回滚时还原。
  const storedBeforeInit = readStoredRawValue(storageKey);
  darkThemeClass =
    typeof opts.darkClass === "string" && opts.darkClass
      ? opts.darkClass
      : undefined;
  lightThemeClass =
    typeof opts.lightClass === "string" && opts.lightClass
      ? opts.lightClass
      : undefined;
  // 1.x 保持原样传给 classList.toggle（不 trim / 不拆分），只做 dev 告警提醒
  if (
    (darkThemeClass && /\s/.test(darkThemeClass)) ||
    (lightThemeClass && /\s/.test(lightThemeClass))
  ) {
    warnDevMeta(
      "[@vueboot/composables] lightClass / darkClass contains whitespace; classList.toggle will reject it and the class will not be applied. Pass a single class name without spaces.",
    );
  }

  // 运行时创建时读到的视口可能已经过期（预渲染、隐藏容器、首帧 0），
  // 首次初始化补读一次，避免 width / height 一直停在旧值直到下一次 resize。
  rt.refreshViewport();

  // watcher 与 useColorMode 的内部 watch 都必须属于模块而不是首次调用方：
  // 若在组件 setup() 里直接调用，组件卸载（路由切换 / v-if / HMR）会停掉它们，
  // 而 initialized 又阻止重建，导致主题与方向属性永久冻结。
  // detached scope 的生命周期由模块自己管理。
  environmentScope = effectScope(true);
  try {
    environmentScope.run(() => {
      const mode = useColorMode({
        storageKey,
        initialValue: "auto",
        emitAuto: true,
      });
      const dark = computed(() =>
        mode.value === "auto" ? rt.preferredDark.value : mode.value === "dark",
      );
      const theme = computed<"light" | "dark">(() =>
        dark.value ? "dark" : "light",
      );

      colorMode = mode;
      isDark = dark;
      state = createEnvironmentState(mode, dark, theme);

      stopEnvironmentWatch = watch(
        [
          mode,
          dark,
          theme,
          rt.resolved,
          rt.viewportWidth,
          rt.viewportHeight,
          rt.legacyWindowOrientation,
          rt.screenOrientation,
          rt.angle,
        ],
        applyEnvironment,
        { immediate: true },
      );
    });
  } catch (error) {
    // 初始化失败必须回滚：否则 initialized 已置位而 state 不存在，
    // 之后每次调用都会失败且无法重试（受限 WebView 的 querySelector 抛错即可触发）。
    environmentScope.stop();
    environmentScope = undefined;
    colorMode = undefined;
    isDark = undefined;
    state = undefined;
    stopEnvironmentWatch = undefined;
    darkThemeClass = undefined;
    lightThemeClass = undefined;
    discardStorageDefaults(storageKey, storedBeforeInit, "auto");
    throw error;
  }

  initialized = true;
}

/** 首次初始化之后再配置不会生效；只在 dev 下提示，避免使用方以为配置已应用 */
function warnIgnoredOptions(): void {
  const meta = import.meta as ImportMeta & { env?: { DEV?: boolean } };
  if (meta.env?.DEV !== true) return;
  console.warn(
    "[@vueboot/composables] setupEnvironment() was called after the first useEnvironment(): " +
      "options were ignored. Call setupEnvironment(options) first at the application entry.",
  );
}

/**
 * 初始化主题与屏幕方向。
 *
 * 必须在首次 `useEnvironment()` 之前调用才能生效；首次初始化后配置固定。
 * 主题默认持久化在 `vueboot-color-mode`，auto 跟随系统；
 * 默认只维护 `.light` / `.dark` class，第三方 UI 的亮色 / 暗色 class
 * 通过 `lightClass` / `darkClass` 配置；两者都只接受单个 class 名
 * （不带 `.`，不含空格 / 逗号等字符）。
 *
 * @param options 首次初始化配置；`null` / 非对象按默认配置处理，
 *   非字符串 / 空的 key 与 class 名被忽略
 * @returns 无返回值；重复调用不会重新配置
 *
 * @example
 * setupEnvironment({
 *   storageKey: "my-app-color-mode",
 *   lightClass: "van-theme-light",
 *   darkClass: "van-theme-dark",
 * });
 */
export function setupEnvironment(
  options?: EnvironmentOptions | null,
): void {
  if (initialized) {
    if (options) warnIgnoredOptions();
    return;
  }
  ensureEnvironment(options);
}

function setThemeMode(mode: ThemeMode): void {
  if (!colorMode) return;
  // 非法值（JS 调用方绕过类型，或 undefined / null）直接忽略，保持当前主题；
  // 与 useColorMode setter 的「非法写入忽略」保持一致，不能静默落到 light。
  if (mode !== "auto" && mode !== "light" && mode !== "dark") return;
  colorMode.value = mode;
}

/**
 * 只读环境状态，属性已经是解包后的值。
 *
 * 与 `useUserAgent` 一致：内部 ref / computed 在属性访问时自动解包，
 * 模板里直接写 `env.isPortrait`，脚本里也不要再写 `.value`。
 */
export interface EnvironmentState {
  readonly colorMode: ThemeMode;
  readonly isDark: boolean;
  readonly colorTheme: "light" | "dark";
  readonly isPortrait: boolean;
  readonly orientation: string | undefined;
  readonly resolvedOrientation: Orientation;
  readonly orientationSource: OrientationSource;
  readonly orientationSupported: boolean;
  readonly angle: number;
  readonly width: number;
  readonly height: number;
  readonly setThemeMode: (mode: ThemeMode) => void;
}

function createEnvironmentState(
  colorModeRef: ColorModeRef,
  isDarkRef: ComputedRef<boolean>,
  colorThemeRef: ComputedRef<"light" | "dark">,
): EnvironmentState {
  const rt = getRuntime();
  return readonly(
    reactive({
      // useColorMode 的 ref 类型比 ThemeMode 宽，这里收窄为公共类型
      colorMode: computed<ThemeMode>(() => colorModeRef.value as ThemeMode),
      isDark: isDarkRef,
      colorTheme: colorThemeRef,
      isPortrait: rt.isPortrait,
      orientation: rt.screenType,
      resolvedOrientation: rt.resolvedOrientation,
      orientationSource: rt.orientationSource,
      orientationSupported: rt.orientationSupported,
      angle: rt.angle,
      width: rt.viewportWidth,
      height: rt.viewportHeight,
      setThemeMode,
    }),
  );
}

/** 模块级单例：主题与方向是全局事实，首次初始化时创建，多处调用共享 */
let state: EnvironmentState | undefined;

/**
 * 主题与屏幕方向状态（只读 reactive，模板里属性自动解包）。
 *
 * @example
 * const env = useEnvironment();
 * env.colorMode;                  // "auto" | "light" | "dark"，不需要 .value
 * env.isPortrait;                 // boolean
 * env.setThemeMode("dark");       // 写入口只有这一个
 *
 * 主题配置（storageKey / darkClass）请使用 `setupEnvironment(options)`，
 * 且必须在首次调用前执行。
 *
 * @returns 模块级只读环境状态单例（多次调用返回同一对象）
 */
export function useEnvironment(): EnvironmentState {
  ensureEnvironment();
  if (!state) throw new Error("useEnvironment initialization failed: environment state was not created");
  return state;
}
