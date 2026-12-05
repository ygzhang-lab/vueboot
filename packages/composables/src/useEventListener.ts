import { getCurrentScope, onScopeDispose } from "vue";

/**
 * 静态 target 版本的事件监听（内联自 VueUse 的 useEventListener）。
 *
 * - 只接受已经确定的 EventTarget，**不支持** ref / toValue target：本包内都是
 *   window / visualViewport / MediaQueryList 这类现成对象，调用方负责在 target
 *   就绪后再调用。
 * - 注册失败（SSR、受限 WebView、只读属性）统一降级为 noop，不抛错。
 * - scope 自动清理 + 手动 stop：有活跃 effectScope 时随 scope 释放自动摘除
 *   （useEnvironment 在初始化失败时会 stop 内部 detached scope，必须能摘掉监听）；
 *   没有 scope 时只依赖返回的 stop。这里必须先 getCurrentScope() 判断，不能裸调
 *   onScopeDispose()（无 scope 时 Vue 会告警）。
 * - 返回的 stop 幂等：重复调用只移除一次监听。
 *
 * @param target 已就绪的 EventTarget；`null` / 不可注册时返回 noop
 * @param event 非空事件名字符串；非法值返回 noop
 * @param listener 事件回调；非函数返回 noop
 * @param options `addEventListener` 的可选参数
 * @returns 幂等卸载函数
 */
export function useEventListener<E extends Event = Event>(
  target: EventTarget | null | undefined,
  event: string,
  listener: (event: E) => void,
  options?: boolean | AddEventListenerOptions,
): () => void {
  const noop = (): void => undefined;
  // 非空字符串事件名 + 函数 listener 是注册的前提；其余情况按「没有需要清理的
  // 监听」处理，保持与空 target / 注册失败一致的 noop 契约，不抛错。
  if (typeof event !== "string" || !event) return noop;
  if (typeof listener !== "function") return noop;
  if (!target) return noop;
  let canListen = false;
  try {
    canListen = typeof target.addEventListener === "function";
  } catch {
    // Proxy / 抛错 getter：形状不可判定，按不可注册处理
    return noop;
  }
  if (!canListen) return noop;
  const el = target;

  try {
    el.addEventListener(event, listener as EventListener, options);
  } catch {
    // SSR / 受限 WebView：注册失败按「没有需要清理的监听」处理
    return noop;
  }

  let stopped = false;
  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    try {
      el.removeEventListener(event, listener as EventListener, options);
    } catch {
      /* 移除失败没有补救手段：忽略 */
    }
  };

  if (getCurrentScope()) onScopeDispose(stop);

  return stop;
}
