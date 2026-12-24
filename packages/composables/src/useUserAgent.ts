import { computed, effectScope, reactive, readonly, shallowRef } from "vue";
import type { ShallowRef } from "vue";
import { useEventListener } from "./useEventListener";
import {
  compareVersion,
  detectDeviceCapabilities,
  isVersionAtLeast,
  isVersionKnown,
  readAndroidVersionFromClientHints,
  readUserAgentSnapshot,
} from "./user-agent";
import type { UserAgentSnapshot } from "./user-agent";

export type {
  BrowserName,
  DeviceCapabilities,
  InAppWebViewName,
  KernelName,
  OSName,
  UserAgentSnapshot,
} from "./user-agent";
export {
  compareVersion,
  detectDeviceCapabilities,
  isVersionAtLeast,
  isVersionKnown,
};

let snapshotRef: ShallowRef<UserAgentSnapshot> | undefined;

/** UA 命中 MicroMessenger 但尚未检测到桥接时，等待 WeixinJSBridgeReady 的时长 */
const WEIXIN_BRIDGE_TIMEOUT = 3000;

/** 取消当前进行中的微信桥接复核（清定时器 + 摘监听），避免旧探测覆盖新刷新 */
let cancelWeixinBridgeProbe: (() => void) | undefined;

/**
 * 首次取快照时才解析 UA 并注册监听，避免 import 期副作用，让打包器能按导出摇树。
 *
 * UA 在页面生命周期内基本不变：首次解析后，仅在 `pageshow`（BFCache / 返回）、
 * 回到前台（`visibilitychange`）、重新聚焦（`focus`）时重读；后两者先比较原始 UA，
 * 只有变化才替换快照。
 *
 * 用 `shallowRef`：快照整体替换、不深响应，既能保持对象身份（UA-CH 补写时靠它
 * 判断快照有没有被新的刷新替换），也省掉一层无意义的 reactive 代理。
 */
function getSnapshot(): ShallowRef<UserAgentSnapshot> {
  if (snapshotRef) return snapshotRef;
  snapshotRef = shallowRef(readUserAgentSnapshot());
  // 监听与 UA-CH 首次补写只在首次取快照时做；必须放在 detached effectScope 里，
  // 否则 useEventListener 的 onScopeDispose 会绑到「首次调用方」的组件 scope，
  // 组件卸载后 pageshow 监听被摘掉，而快照单例仍被缓存。
  const scope = effectScope(true);
  scope.run(() => {
    if (typeof window === "undefined") return;
    // 首屏快照刚解析过，这里只补 UA-CH 的 Android 版本（异步，不阻塞首屏）
    void applyOsVersionHints(snapshotRef!.value);
    // UA 命中 MicroMessenger 时异步复核微信桥接（不阻塞首屏）
    verifyWeixinBridge(snapshotRef!.value);
    const stops: Array<() => void> = [
      useEventListener(window, "pageshow", refreshUserAgent, {
        passive: true,
      }),
      // 重新聚焦（切回标签页、从后台恢复等）：UA 可能被容器改写
      useEventListener(window, "focus", () => {
        void refreshUserAgentIfChanged();
      }),
    ];
    if (typeof document !== "undefined") {
      stops.push(
        useEventListener(document, "visibilitychange", () => {
          let visible = false;
          try {
            visible = document.visibilityState === "visible";
          } catch {
            visible = false;
          }
          if (visible) void refreshUserAgentIfChanged();
        }),
      );
    }
    // HMR 重新执行本模块时摘掉旧监听，避免回调越叠越多
    const hot = (
      import.meta as ImportMeta & { hot?: { dispose: (cb: () => void) => void } }
    ).hot;
    hot?.dispose(() => {
      cancelWeixinBridgeProbe?.();
      for (const stop of stops) stop();
    });
  });
  return snapshotRef;
}

/**
 * 用 UA-CH 补写被冻结的 Android 版本（Chromium 110+ 的 UA 里是固定 "10"）。
 *
 * 只改 `osVersion` 一个字段，其余仍以 UA 快照为准。
 */
async function applyOsVersionHints(current: UserAgentSnapshot): Promise<void> {
  if (!current.isAndroid) return;
  const hinted = await readAndroidVersionFromClientHints();
  if (!hinted) return;
  const snapshot = getSnapshot();
  // 等待期间快照可能已被新一次刷新替换；只有原始 UA 未变（同一份解析，可能被
  // 桥接复核补写过 isWeChat）才合并写入，避免覆盖其它异步补写
  if (snapshot.value.rawUserAgent !== current.rawUserAgent) return;
  snapshot.value = { ...snapshot.value, osVersion: hinted };
}

/**
 * 重新解析 UA。
 *
 * 桌面/移动模式切换、BFCache 恢复后 UA 可能变化；解析完再用 UA-CH 补一次 Android 版本。
 */
function refreshUserAgent(): Promise<void> {
  const snapshot = getSnapshot();
  const current = readUserAgentSnapshot();
  snapshot.value = current;
  const hints = applyOsVersionHints(current);
  // 不等待桥接复核的 3 秒超时，后台补写 isWeChat；返回的 Promise 仍只等 UA-CH 补写
  verifyWeixinBridge(current);
  return hints;
}

/** 当前是否已注入微信桥接（与 `user-agent.ts` 的 `hasWeixinBridge` 探查口径一致） */
function hasWeixinBridgeNow(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return "WeixinJSBridge" in window || "__wxjs_environment" in window;
  } catch {
    return false;
  }
}

/**
 * 复核 UA 命中的微信容器是否真的注入了 JSBridge。
 *
 * - 非候选（`isWeChat === false`，即 UA 不含 `MicroMessenger`）：直接返回，不挂监听；
 * - 已有桥接（`WeixinJSBridge` / `__wxjs_environment`）：保持 `true`，不等待；
 * - 尚无桥接：监听 `document` 的 `WeixinJSBridgeReady`，3 秒超时仍未就绪则把
 *   快照的 `isWeChat` 补写为 `false`；事件先到时保持 `true` 并清理定时器。
 *
 * 每次调用先取消上一次未完成的探测，且只有快照仍指向本次结果时才允许补写。
 */
function verifyWeixinBridge(current: UserAgentSnapshot): void {
  cancelWeixinBridgeProbe?.();
  cancelWeixinBridgeProbe = undefined;
  if (!current.isWeChat) return;
  if (hasWeixinBridgeNow()) return;
  if (typeof document === "undefined") return;

  let settled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let removeReadyListener: (() => void) | undefined;

  const cleanup = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    removeReadyListener?.();
    removeReadyListener = undefined;
    if (cancelWeixinBridgeProbe === cancel) cancelWeixinBridgeProbe = undefined;
  };
  const cancel = (): void => {
    if (settled) return;
    settled = true;
    cleanup();
  };
  const onBridgeReady = (): void => {
    if (settled) return;
    settled = true;
    cleanup();
  };
  const onTimeout = (): void => {
    if (settled) return;
    settled = true;
    cleanup();
    const snapshot = getSnapshot();
    // 快照可能已被 UA-CH 补写替换但原始 UA 未变（同一份解析）；合并写入，不覆盖其它字段
    if (
      snapshot.value.rawUserAgent === current.rawUserAgent &&
      snapshot.value.isWeChat
    ) {
      snapshot.value = { ...snapshot.value, isWeChat: false };
    }
  };

  // 手动注册而不是复用 useEventListener：避免在调用方组件 scope 内调用
  // refreshUserAgent() 时监听被绑定到该组件，卸载后提前摘除。
  try {
    const listener = onBridgeReady as EventListener;
    document.addEventListener("WeixinJSBridgeReady", listener);
    removeReadyListener = () => {
      try {
        document.removeEventListener("WeixinJSBridgeReady", listener);
      } catch {
        /* 移除失败没有补救手段：忽略 */
      }
    };
  } catch {
    // 受限 WebView / 无 addEventListener：退化为只等超时
  }
  timer = setTimeout(onTimeout, WEIXIN_BRIDGE_TIMEOUT);
  cancelWeixinBridgeProbe = cancel;
}

/**
 * 读取当前原始 UA；读取失败（navigator 缺失 / getter 抛错 / 非字符串）返回 `null`，
 * 调用方据此跳过刷新，不能当成空 UA 去覆盖已有快照。
 */
function readRawUserAgent(): string | null {
  if (typeof navigator === "undefined") return null;
  try {
    const raw: unknown = navigator.userAgent;
    return typeof raw === "string" ? raw : null;
  } catch {
    return null;
  }
}

/**
 * 仅在 UA 字符串与当前快照不同时才刷新。
 *
 * 浏览器没有 UA 变更事件，只能在回到前台 / 重新聚焦时主动重读比较；
 * 未变化时直接返回，避免无条件替换快照触发整棵响应式依赖。
 */
function refreshUserAgentIfChanged(): Promise<void> {
  const snapshot = getSnapshot();
  const raw = readRawUserAgent();
  if (raw === null) return Promise.resolve();
  if (raw === snapshot.value.rawUserAgent) {
    // UA 未变：若上次桥接复核超时把 isWeChat 置为 false，但桥接现已就绪，再复核一次
    if (
      /MicroMessenger/i.test(raw) &&
      !snapshot.value.isWeChat &&
      hasWeixinBridgeNow()
    ) {
      return refreshUserAgent();
    }
    return Promise.resolve();
  }
  return refreshUserAgent();
}

/**
 * UA 状态。
 *
 * 用 `reactive` 包一层：内部 `computed` 在属性访问时自动解包，
 * 所以 `userAgent.isWeChat` 直接拿到 boolean，模板里写 `userAgent.isWeChat` 即可，
 * 不需要也不要再写 `.value`。外层套 `readonly` 保证只读。
 */
function createUserAgentState() {
  const snapshot = getSnapshot();
  return readonly(reactive({
    /** 原始 UA 字符串（`navigator.userAgent` 快照） */
    userAgent: computed(() => snapshot.value.rawUserAgent),
    isAndroid: computed(() => snapshot.value.isAndroid),
    isIOS: computed(() => snapshot.value.isIOS),
    isHarmony: computed(() => snapshot.value.isHarmony),
    isIPad: computed(() => snapshot.value.isIPad),
    /** iPhone（iOS 且非 iPad）；安卓设备恒为 false */
    isIPhone: computed(() => snapshot.value.isIPhone),
    /** 操作系统名称（Android / iOS / iPadOS / HarmonyOS / Windows / macOS / ChromeOS / Linux） */
    osName: computed(() => snapshot.value.osName),
    /** 设备品牌名（Apple / Samsung / Huawei / Xiaomi / Google / vivo / OPPO / OnePlus 等） */
    deviceBrand: computed(() => snapshot.value.deviceBrand),
    isMobile: computed(() => snapshot.value.isMobile),
    isTablet: computed(() => snapshot.value.isTablet),
    isDesktop: computed(() => snapshot.value.isDesktop),
    isTouch: computed(() => snapshot.value.isTouch),
    isChrome: computed(() => snapshot.value.isChrome),
    isSafari: computed(() => snapshot.value.isSafari),
    isEdge: computed(() => snapshot.value.isEdge),
    isFirefox: computed(() => snapshot.value.isFirefox),
    isWeChat: computed(() => snapshot.value.isWeChat),
    isAlipay: computed(() => snapshot.value.isAlipay),
    /** 今日头条 App / 百度 App 内置浏览器 */
    isToutiao: computed(() => snapshot.value.isToutiao),
    isBaidu: computed(() => snapshot.value.isBaidu),
    /** 手机 QQ App 内置浏览器 */
    isQQ: computed(() => snapshot.value.isQQ),
    /** 各 App 版本 */
    wechatVersion: computed(() => snapshot.value.wechatVersion),
    alipayVersion: computed(() => snapshot.value.alipayVersion),
    toutiaoVersion: computed(() => snapshot.value.toutiaoVersion),
    baiduVersion: computed(() => snapshot.value.baiduVersion),
    qqVersion: computed(() => snapshot.value.qqVersion),
    /** 实际 WebView 内核名与版本（App 壳会给出 xweb / tbs / uws / ttwebview / t7） */
    kernelName: computed(() => snapshot.value.kernelName),
    kernelVersion: computed(() => snapshot.value.kernelVersion),
    /** iOS 上 Chrome / Edge / Firefox 都是 WebKit，内核判断只看这三个 */
    isWebKit: computed(() => snapshot.value.isWebKit),
    isBlink: computed(() => snapshot.value.isBlink),
    isGecko: computed(() => snapshot.value.isGecko),
    /** 是否 Chromium 系（含 Chromium 套壳与 Android WebView），与品牌布尔不冲突 */
    isChromium: computed(() => snapshot.value.isChromium),
    /** 系统版本，所有平台共用（Android / iOS / iPadOS / HarmonyOS / Windows / macOS / ChromeOS） */
    osVersion: computed(() => snapshot.value.osVersion),
    /** 实际浏览器 / WebView（chrome / safari / edge / opera / samsung / uc / qqbrowser / xweb / tbs …）与版本 */
    browserName: computed(() => snapshot.value.browserName),
    browserVersion: computed(() => snapshot.value.browserVersion),
    refreshUserAgent,
    compareVersion,
    isVersionAtLeast,
    isVersionKnown,
  }));
}

/** 只读 UA 状态，属性已经是解包后的值 */
export type UserAgentState = ReturnType<typeof createUserAgentState>;

/** 模块级单例：UA 是全局事实，多处调用共享同一份响应式状态 */
let state: UserAgentState | undefined;

function getState(): UserAgentState {
  return (state ??= createUserAgentState());
}

/**
 * 基于 UA 的运行环境状态（只读 reactive，模板里属性自动解包）。
 *
 * 版本号形如 "16.5" / "13"，无法识别时为 null。
 *
 * @example
 * const userAgent = useUserAgent();
 * userAgent.isWeChat;            // boolean，不需要 .value
 * userAgent.osVersion;           // string | null
 * await userAgent.refreshUserAgent();
 *
 * // 属性是解包后的值，不要解构、不要再写 .value；
 * // watch 必须传 getter：watch(() => userAgent.isWeChat, cb)
 *
 * @returns 模块级只读 UA 状态单例（多次调用返回同一对象）
 */
export function useUserAgent(): UserAgentState {
  return getState();
}
