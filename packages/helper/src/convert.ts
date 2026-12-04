/**
 * 转换工具：把任意值转换为布尔值。
 */

const DEFAULT_TRUE_STRINGS = ["true", "1", "t", "on", "yes", "y"];
const DEFAULT_FALSE_STRINGS = ["false", "0", "f", "off", "no", "n"];

/** 列表项按 `trim` + 小写后与已归一化的字符串比较，忽略大小写与首尾空白。 */
function matches(list: readonly string[], normalized: string): boolean {
  return list.some(
    (item) => typeof item === "string" && item.trim().toLowerCase() === normalized,
  );
}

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
 * `falseStrings` 的优先级高于 `trueStrings`。两个列表不是数组时回退到默认列表，
 * 列表项按 `trim` + 小写比较（`["NO"]` 与 `"no"` 等价）。
 * 有 `valueOf` 的对象（含 `Date`）按返回值递归转换，例如 `new Date(0)` → `false`。
 * `valueOf` 访问或调用抛错时按普通对象处理（`true`），不向外抛错。
 */
export function toBool(
  value: unknown,
  trueStrings: readonly string[] = DEFAULT_TRUE_STRINGS,
  falseStrings: readonly string[] = DEFAULT_FALSE_STRINGS,
): boolean {
  // 运行期可能收到非数组：回退默认列表，避免 `.includes` 抛 TypeError
  const trueList: readonly string[] = Array.isArray(trueStrings)
    ? trueStrings
    : DEFAULT_TRUE_STRINGS;
  const falseList: readonly string[] = Array.isArray(falseStrings)
    ? falseStrings
    : DEFAULT_FALSE_STRINGS;

  if (typeof value === "boolean") return value;
  if (!value) return false;

  if (typeof value === "number") {
    return value !== 0 && !Number.isNaN(value);
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (matches(falseList, normalized)) return false;
    if (matches(trueList, normalized)) return true;
    return true;
  }

  if (typeof value === "object" && value !== null) {
    // Object.create(null) 没有 valueOf；getter 或调用本身也可能抛错
    let valueOf: unknown;
    try {
      valueOf = (value as { valueOf?: unknown }).valueOf;
    } catch {
      return true;
    }
    if (typeof valueOf === "function") {
      let primitive: unknown;
      try {
        primitive = (valueOf as () => unknown).call(value);
      } catch {
        return true;
      }
      if (typeof primitive !== "object" && primitive !== value) {
        return toBool(primitive, trueList, falseList);
      }
    }
    return true;
  }

  return true;
}
