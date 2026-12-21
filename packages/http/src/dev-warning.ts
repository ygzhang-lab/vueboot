/**
 * 仅开发环境输出的提示，用于暴露静默失败。
 *
 * 不能先检查 process 是否存在（`typeof` 守卫）再比较 `process.env.NODE_ENV`：
 * 打包器（Vite / webpack 5）只把 `process.env.NODE_ENV` 这个字面量替换成 `"production"`，
 * 不会伪造 `process` 全局。浏览器里 process 始终不存在，前面的守卫恒为 `"undefined"`，
 * 与表达式就退化成 false，dev 警告会漏进生产包。
 *
 * 这里直接读 `process.env.NODE_ENV`，把替换交给打包器；只把「process 未定义」这一种情况
 * （浏览器直接加载未打包 ESM）交给 catch 兜底，此时按非生产处理。
 * 每次调用重新求值，便于测试用 vi.stubEnv 覆盖 NODE_ENV。
 */
export function isProductionEnv(): boolean {
  try {
    // 必须保持 `process.env.NODE_ENV` 精确字面量：打包器只静态替换这一整段属性链，
    // 写成 `process ? process?.env?.NODE_ENV : ""` 会在浏览器里残留裸 `process` 引用，
    // ReferenceError 被 catch 吞掉后误判为非生产环境。
    const nodeEnv = String(process.env.NODE_ENV || "").toLowerCase();
    return nodeEnv === "production" || nodeEnv === "prod";
  } catch {
    return false;
  }
}

/** 已输出过的提示文案：同一条警告只打印一次，避免刷屏 */
const emittedWarnings = new Set<string>();

/** 清空警告去重记录。仅供单元测试使用，不通过包入口导出。 */
export function resetDevWarnings(): void {
  emittedWarnings.clear();
}

/**
 * 仅开发环境输出的提示，用于暴露静默失败。
 * - 生产构建不产生任何输出（判断见 isProductionEnv）
 * - 同一条文案只输出一次
 * - 不改变运行时行为：不抛错、不触发清理
 */
export function warnDev(message: string): void {
  if (isProductionEnv()) return;
  if (emittedWarnings.has(message)) return;
  emittedWarnings.add(message);
  if (typeof console === "undefined" || typeof console.warn !== "function")
    return;
  console.warn(`[@vueboot/http] ${message}`);
}
