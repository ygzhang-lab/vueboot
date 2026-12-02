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
export const ComposablesPlugin = {
  install(app: App, options?: EnvironmentOptions): void {
    // 只在显式传 options 时初始化，避免无意义的 setupEnvironment(undefined)
    if (options) setupEnvironment(options);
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
