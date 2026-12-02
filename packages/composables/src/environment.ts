/**
 * 环境子路径入口：只提供主题 / 横竖屏 / 视口状态。
 *
 * 从主入口 `@vueboot/composables` 引入时，打包器会把未用到的模块摇掉；
 * 这个入口只是给需要显式窄入口（或不想解析 UA）的项目一个明确路径。
 */
export { setupEnvironment, useEnvironment } from "./useEnvironment";
export type {
  EnvironmentOptions,
  EnvironmentState,
  ThemeMode,
} from "./useEnvironment";
