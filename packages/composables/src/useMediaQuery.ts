import { computed, getCurrentScope, onScopeDispose, shallowRef } from "vue";
import type { ComputedRef } from "vue";
import { useEventListener } from "./useEventListener";

/** 模块顶层可在 SSR / node（测试）环境下安全加载，DOM 相关逻辑全部依赖此开关 */
const canUseDOM =
  typeof window !== "undefined" && typeof document !== "undefined";

/** 无活跃 scope 时多次调用会累积 matchMedia 监听：dev 下在第二次起提示一次 */
let scopeLessMediaQueryCalls = 0;
let warnedScopeLessMediaQuery = false;

function warnRepeatedUnscopedMediaQuery(): void {
  const meta = import.meta as ImportMeta & { env?: { DEV?: boolean } };
  if (meta.env?.DEV !== true) return;
  if (getCurrentScope()) return;
  scopeLessMediaQueryCalls += 1;
  if (scopeLessMediaQueryCalls < 2 || warnedScopeLessMediaQuery) return;
  warnedScopeLessMediaQuery = true;
  console.warn(
    "[@vueboot/composables] usePreferredDark() / useMediaQuery() was called multiple times without an active effectScope: matchMedia listeners will accumulate and never be cleaned up. Create it once at module or app level.",
  );
}

/** 不可用 / 检测失败时统一返回恒 false 的只读值 */
function createFalseRef(): ComputedRef<boolean> {
  return computed(() => false);
}

/** 安全读取属性：Proxy / 抛错 getter 按 undefined 处理 */
function safeRead<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

/** 创建 MediaQueryList；无 DOM / 无 matchMedia / 非法 query / 读取抛错一律返回 undefined */
function createMediaQueryList(query: string): MediaQueryList | undefined {
  if (!canUseDOM) return undefined;
  try {
    const matchMedia = window.matchMedia;
    if (typeof matchMedia !== "function") return undefined;
    return matchMedia.call(window, query);
  } catch {
    // 受限 WebView / 抛错 getter / 非法 query：降级为恒 false，不影响调用方初始化
    return undefined;
  }
}

/**
 * 响应式媒体查询（内联自 VueUse 的 useMediaQuery，只保留本包用到的部分）。
 *
 * 只接受字符串 query：不支持 toValue(query)、ssrWidth 推断与 CSS 单位解析；
 * 无 DOM / 无 matchMedia / 非法 query 时恒为 false。
 */
export function useMediaQuery(query: string): ComputedRef<boolean> {
  warnRepeatedUnscopedMediaQuery();
  const mql = createMediaQueryList(query);
  if (!mql) return createFalseRef();

  const matches = shallowRef(Boolean(safeRead(() => mql.matches)));
  const handler = (event: MediaQueryListEvent): void => {
    matches.value = Boolean(event.matches);
  };

  const hasAddEventListener =
    safeRead(() => typeof mql.addEventListener === "function") === true;
  if (hasAddEventListener) {
    useEventListener(mql, "change", handler, { passive: true });
  } else if (
    safeRead(() => typeof mql.addListener === "function") === true
  ) {
    // 老 Safari 只有 addListener：有 scope 时随 scope 释放摘除，否则交给页面生命周期
    const legacy = mql;
    try {
      legacy.addListener(handler);
      if (getCurrentScope())
        onScopeDispose(() => {
          try {
            legacy.removeListener(handler);
          } catch {
            /* 移除失败没有补救手段：忽略 */
          }
        });
    } catch {
      /* 注册失败：保持初始值 */
    }
  }

  return computed(() => matches.value);
}

/**
 * 系统是否偏好暗色，等价 `useMediaQuery("(prefers-color-scheme: dark)")`。
 *
 * @returns 只读布尔 ref；SSR / 无 `matchMedia` 时恒为 `false`
 */
export function usePreferredDark(): ComputedRef<boolean> {
  return useMediaQuery("(prefers-color-scheme: dark)");
}
