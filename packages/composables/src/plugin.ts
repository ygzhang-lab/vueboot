import type { App } from "vue";
import { setupEnvironment, useEnvironment } from "./useEnvironment";
import type { EnvironmentOptions, EnvironmentState } from "./useEnvironment";
import { useColorMode } from "./useColorMode";
import { useEventListener } from "./useEventListener";
import { usePreferredDark } from "./useMediaQuery";

/**
 * composables 的 Vue 插件（写法与 EventPlugin 一致）。
 *
 * 安装即初始化：`app.use(ComposablesPlugin, options)` 里的 options 只能在安装时给，
 * 等价于在应用入口最先调用 `setupEnvironment(options)`（完全没传 options 时不做这次
 * 无意义的调用，交给 useEnvironment 的懒初始化用默认配置）；随后把环境状态挂到
 * `$env`（已声明到 ComponentCustomProperties）。
 *
 * 三个内联函数（useColorMode / usePreferredDark / useEventListener）同时作为插件方法
 * 与 index.ts 的具名导出，便于按需从任一路径取用。
 */
function isAppLike(app: unknown): app is App {
  if (app === null || typeof app !== "object") return false;
  try {
    const candidate = app as App;
    return (
      candidate.config != null &&
      typeof candidate.config === "object" &&
      candidate.config.globalProperties != null &&
      typeof candidate.config.globalProperties === "object"
    );
  } catch {
    // Proxy / 抛错 getter：形状不可判定，按非法 app 处理
    return false;
  }
}

function warnInvalidApp(): void {
  const meta = import.meta as ImportMeta & { env?: { DEV?: boolean } };
  if (meta.env?.DEV !== true) return;
  console.warn(
    "[@vueboot/composables] ComposablesPlugin 安装失败：app 参数无效，已跳过安装。",
  );
}

export const ComposablesPlugin = {
  /**
   * 安装插件：初始化环境并把 `$env` 挂到 `globalProperties`。
   *
   * @param app Vue 应用实例；缺少 `config.globalProperties` 时跳过安装并告警
   * @param options 环境配置；`null` / 非对象按默认配置处理
   */
  install(app: App, options?: EnvironmentOptions | null): void {
    if (!isAppLike(app)) {
      warnInvalidApp();
      return;
    }
    // 只在显式传合法 options 时初始化，避免无意义的 setupEnvironment(undefined)
    const opts =
      options !== null && typeof options === "object" && !Array.isArray(options)
        ? options
        : undefined;
    if (opts) setupEnvironment(opts);
    app.config.globalProperties.$env = useEnvironment();
  },
  useColorMode,
  usePreferredDark,
  useEventListener,
};

// 扩展组件实例类型，使模板 / 选项式 API 中的 $env 有类型
declare module "vue" {
  interface ComponentCustomProperties {
    $env: EnvironmentState;
  }
}
