import { computed, reactive, readonly, shallowRef } from "vue";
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

/**
 * UA 在页面生命周期内基本不变，启动时解析一次，BFCache 恢复时重读。
 *
 * 用 `shallowRef`：快照整体替换、不深响应，既能保持对象身份（UA-CH 补写时靠它
 * 判断快照有没有被新的刷新替换），也省掉一层无意义的 reactive 代理。
 */
const snapshot = shallowRef(readUserAgentSnapshot());

/**
 * 用 UA-CH 补写被冻结的 Android 版本（Chromium 110+ 的 UA 里是固定 "10"）。
 *
 * 只改 `osVersion` 一个字段，其余仍以 UA 快照为准。
 */
async function applyOsVersionHints(current: UserAgentSnapshot): Promise<void> {
  if (!current.isAndroid) return;
  const hinted = await readAndroidVersionFromClientHints();
  // 等待期间快照可能已被新一次刷新替换，只在它仍是本次结果时补写
  if (!hinted || snapshot.value !== current) return;
  snapshot.value = { ...current, osVersion: hinted };
}

/**
 * 重新解析 UA。
 *
 * 桌面/移动模式切换、BFCache 恢复后 UA 可能变化；解析完再用 UA-CH 补一次 Android 版本。
 */
function refreshUserAgent(): Promise<void> {
  const current = readUserAgentSnapshot();
  snapshot.value = current;
  return applyOsVersionHints(current);
}

if (typeof window !== "undefined") {
  // 首屏快照已在模块初始化时解析过，这里只补 UA-CH 的 Android 版本（异步，不阻塞首屏）
  void applyOsVersionHints(snapshot.value);
  const stopPageshow = useEventListener(window, "pageshow", refreshUserAgent, {
    passive: true,
  });
  // HMR 重新执行本模块时摘掉旧监听，避免 pageshow 回调越叠越多
  const hot = (
    import.meta as ImportMeta & { hot?: { dispose: (cb: () => void) => void } }
  ).hot;
  hot?.dispose(stopPageshow);
}

/**
 * 环境状态。
 *
 * 用 `reactive` 包一层：内部 `computed` 在属性访问时自动解包，
 * 所以 `userAgent.isWeChat` 直接拿到 boolean，模板里写 `userAgent.isWeChat` 即可，
 * 不需要也不要再写 `.value`。
 */
function createUserAgentState() {
  return reactive({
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
  });
}

/** 模块级单例：UA 是全局事实，多处调用共享同一份响应式状态 */
const state = readonly(createUserAgentState());

/** 只读 UA 状态，属性已经是解包后的值 */
export type UserAgentState = typeof state;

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
 */
export function useUserAgent(): UserAgentState {
  return state;
}
