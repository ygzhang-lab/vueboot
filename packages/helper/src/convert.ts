/**
 * 转换工具：把任意值转换为布尔值。
 */

const DEFAULT_TRUE_STRINGS = ["true", "1", "t", "on", "yes", "y"];
const DEFAULT_FALSE_STRINGS = ["false", "0", "f", "off", "no", "n"];

/**
 * 把任意值转换为布尔值，常用于环境变量、查询参数等字符串配置。
 *
 * - 布尔值原样返回；
 * - `null` / `undefined` / `""` / `0` / `NaN` / `0n` 为 `false`；
 * - 其它非零数字为 `true`；
 * - 字符串先 `trim` 再转小写，命中 `falseStrings` 为 `false`、命中
 *   `trueStrings` 为 `true`；都不命中（含仅空白字符串 `" "`）时为 `true`；
 * - 包装对象递归取 `valueOf()`；函数、Symbol、普通对象为 `true`。
 *
 * `falseStrings` 的优先级高于 `trueStrings`。
 */
export function toBool(
  value: unknown,
  trueStrings: readonly string[] = DEFAULT_TRUE_STRINGS,
  falseStrings: readonly string[] = DEFAULT_FALSE_STRINGS,
): boolean {
  if (typeof value === "boolean") return value;
  if (!value) return false;

  if (typeof value === "number") {
    return value !== 0 && !Number.isNaN(value);
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (falseStrings.includes(normalized)) return false;
    if (trueStrings.includes(normalized)) return true;
    return true;
  }

  if (typeof value === "object" && value !== null) {
    // Object.create(null) 没有 valueOf，需先判断再调用
    const valueOf = (value as { valueOf?: unknown }).valueOf;
    if (typeof valueOf === "function") {
      const primitive = (valueOf as () => unknown).call(value);
      if (typeof primitive !== "object" && primitive !== value) {
        return toBool(primitive, trueStrings, falseStrings);
      }
    }
    return true;
  }

  return true;
}
