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
/** 安全取出 `app.config.globalProperties`；形状非法 / 读取抛错返回 null */
function readGlobalProperties(app: unknown): Record<string, unknown> | null {
  if (app === null || typeof app !== "object") return null;
  try {
    const candidate = app as App;
    const config = candidate.config;
    if (config === null || typeof config !== "object") return null;
    const globalProperties = config.globalProperties;
    if (globalProperties === null || typeof globalProperties !== "object") {
      return null;
    }
    return globalProperties as Record<string, unknown>;
  } catch {
    // Proxy / 抛错 getter：形状不可判定，按非法 app 处理
    return null;
  }
}

/** options 形状校验：null / 非对象 / 数组 / 读取形状抛错均视为未提供 */
function readPluginOptions(options: unknown): EnvironmentOptions | null {
  if (options === null || typeof options !== "object") return null;
  try {
    return Array.isArray(options) ? null : (options as EnvironmentOptions);
  } catch {
    return null;
  }
}

function warnInvalidApp(): void {
  const meta = import.meta as ImportMeta & { env?: { DEV?: boolean } };
  if (meta.env?.DEV !== true) return;
  console.warn(
    "[@vueboot/composables] ComposablesPlugin install failed: invalid app argument; installation skipped.",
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
    const globalProperties = readGlobalProperties(app);
    if (!globalProperties) {
      warnInvalidApp();
      return;
    }
    // 只在显式传合法 options 时初始化，避免无意义的 setupEnvironment(undefined)
    const opts = readPluginOptions(options);
    if (opts) setupEnvironment(opts);
    globalProperties.$env = useEnvironment();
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
