/**
 * 函数工具：防抖与节流。
 *
 * 这两个函数返回带内部状态的闭包，本身不产生模块级状态或求值副作用。
 */

function normalizeDelay(delay: number, fallback: number): number {
  if (!Number.isFinite(delay)) return fallback;
  return delay < 0 ? 0 : delay;
}

/**
 * 防抖：在最后一次调用后延迟 `delay` 毫秒执行 `fn`，期间再次调用会重新计时。
 *
 * `delay` 默认 150；非有限值回退到默认值，负数按 0 处理。返回值保留调用时
 * 的 `this` 与参数。`fn` 不是函数时在创建阶段抛 `TypeError`。
 */
export function debounce<T extends (...args: any[]) => any>(
  fn: T,
  delay = 150,
): (...args: Parameters<T>) => void {
  if (typeof fn !== "function") {
    throw new TypeError("[helper] debounce: fn must be a function");
  }
  const wait = normalizeDelay(delay, 150);
  let timer: ReturnType<typeof setTimeout> | undefined;

  return function (this: unknown, ...args: Parameters<T>): void {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      fn.apply(this, args);
    }, wait);
  };
}

/**
 * 节流：立即执行首次调用，周期内的后续调用延迟到周期末尾执行最后一次。
 *
 * `delay` 默认 500；非有限值回退到默认值，负数按 0 处理。返回值保留调用时
 * 的 `this` 与参数。`fn` 不是函数时在创建阶段抛 `TypeError`。
 */
export function throttle<T extends (...args: any[]) => any>(
  fn: T,
  delay = 500,
): (...args: Parameters<T>) => void {
  if (typeof fn !== "function") {
    throw new TypeError("[helper] throttle: fn must be a function");
  }
  const wait = normalizeDelay(delay, 500);
  // -Infinity 保证首次调用无论当前时间戳（含假定时器的 0）都走立即执行分支
  let start = Number.NEGATIVE_INFINITY;
  let timer: ReturnType<typeof setTimeout> | undefined;

  return function (this: unknown, ...args: Parameters<T>): void {
    const now = Date.now();
    const remaining = wait - (now - start);
    if (remaining > 0) {
      // 尾调用在周期末尾（start + wait）执行，参数取最后一次调用
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(() => {
        start = Date.now();
        timer = undefined;
        fn.apply(this, args);
      }, remaining);
    } else {
      // 立即执行前必须清掉 pending 尾调用，否则到期后会重复执行一次
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      start = now;
      fn.apply(this, args);
    }
  };
}
