/**
 * HTTP 请求子路径入口：响应式风格 `useHttp` 与 Promise 风格 `useHttpPromise`
 * （`useSyncHttp` 为 1.x 兼容别名，已标注 `@deprecated`）。
 *
 * 与主题 / UA 状态不同，这里不进入主入口：axios 类型只在本子路径的类型声明中引用，
 * 未安装 axios 的项目从主入口导入时不受影响。
 */
export { setupHttp, useHttp, useHttpPromise, useSyncHttp } from "./useHttp";
export type {
  HttpRequestHandle,
  HttpRequestStatus,
  UseHttp,
  UseHttpPromise,
  UseHttpPromiseOptions,
  UseHttpOptions,
  UseHttpReactiveConfig,
  UseHttpRequestConfig,
  UseSyncHttp,
  UseSyncHttpOptions,
} from "./useHttp";