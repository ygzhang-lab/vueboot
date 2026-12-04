/**
 * 对象工具：深拷贝与深合并。
 */

// --------------------------------------------------------------------
// 判断是否为普通对象（plain object）：原型为 `Object.prototype` 或 `null`
const funcToString = Function.prototype.toString;
// --------------------------------------------------------------------
const objectCtorString = funcToString.call(Object);
/**
 * 判断是否为普通对象（plain object）：原型为 `Object.prototype` 或 `null`。
 *
 * 以下均为 `false`：类实例、数组、函数、`Date`、`Map` / `Set` / `WeakMap` / `WeakSet`、
 * `RegExp`、`Error`、`Promise`、包装对象（`new String/Number/Boolean`）、`arguments`、
 * `Object.create({})`、被撤销的 `Proxy`。
 *
 * 以下为 `true`：`{}`、`new Object()`、`Object.create(null)`、`Object.create(Object.prototype)`、
 * 跨 realm（iframe / vm / Worker）的普通对象、带自定义 `Symbol.toStringTag` 的普通对象。
 *
 * 判断依据（按优先级）：
 * 1. `typeof !== "object"` 或 `null` → `false`
 * 2. 原型为 `null` → `true`（`Object.create(null)`）
 * 3. 原型为当前 realm 的 `Object.prototype` → `true`（标签为 `[object Arguments]`
 *    且自有 `callee` 的 `arguments` 对象除外）
 * 4. 原型自有的 `constructor` 源码与原生 `Object` 一致 → `true`（覆盖跨 realm 普通对象，
 *    同时排除 class 实例、内置对象等所有非纯对象）
 *
 * @remarks 通过 `Object.setPrototypeOf` 伪造原型的极端对象无法内省，按非纯对象处理。
 */

export function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  try {
    // 1. 排除原始类型与 null（typeof null === "object"）
    if (typeof value !== "object" || value === null) {
      return false;
    }

    const proto = Object.getPrototypeOf(value);

    // 2. 无原型：Object.create(null)，本身就是最"纯"的对象
    if (proto === null) {
      return true;
    }

    // 3. 同 realm 普通对象（字面量、new Object()、Object.create(Object.prototype)）
    //    极快且覆盖了绝大多数真实用例。
    //    `arguments` 的 [[Prototype]] 也是 Object.prototype，需按标签与自有 callee 排除。
    if (proto === Object.prototype) {
      if (
        Object.prototype.toString.call(value) === "[object Arguments]" &&
        Object.prototype.hasOwnProperty.call(value, "callee")
      ) {
        return false;
      }
      return true;
    }

    // 4. 跨 realm 普通对象：原型是另一 realm 的 Object.prototype，引用不同但语义等价。
    //    通过 constructor 的源码字符串比较绕过引用比较。
    //    对 class 实例 / 内置对象，其原型自有的 constructor 是 Class 或 Array / Date 等，
    //    Function.prototype.toString 结果必然不同于原生 Object，天然被排除。
    if (Object.prototype.hasOwnProperty.call(proto, "constructor")) {
      const Ctor = (proto as { constructor?: unknown }).constructor;
      if (
        typeof Ctor === "function" &&
        funcToString.call(Ctor) === objectCtorString
      ) {
        return true;
      }
    }

    return false;
  } catch {
    // 已撤销的 Proxy、抛错的 getter 等无法内省的极端对象
    return false;
  }
}

/**
 * 深拷贝核心：`seen` 记录已拷贝的引用，保证循环引用不会栈溢出。
 */
function cloneValue(input: unknown, seen: WeakMap<object, unknown>): unknown {
  if (input === null || typeof input !== "object") return input;

  const cached = seen.get(input);
  if (cached !== undefined) return cached;

  const tag = Object.prototype.toString.call(input);
  if (
    tag === "[object Boolean]" ||
    tag === "[object Number]" ||
    tag === "[object String]" ||
    tag === "[object Symbol]" ||
    tag === "[object BigInt]"
  ) {
    try {
      return Object((input as { valueOf(): unknown }).valueOf());
    } catch {
      // valueOf 被改写为抛错的包装对象：按引用返回，不向外抛错
      return input;
    }
  }

  if (input instanceof Date) return new Date(input.getTime());

  if (input instanceof RegExp) {
    const regExp = new RegExp(input.source, input.flags);
    regExp.lastIndex = input.lastIndex;
    return regExp;
  }

  if (input instanceof Map) {
    const result = new Map<unknown, unknown>();
    seen.set(input, result);
    input.forEach((value, key) => {
      result.set(cloneValue(key, seen), cloneValue(value, seen));
    });
    return result;
  }

  if (input instanceof Set) {
    const result = new Set<unknown>();
    seen.set(input, result);
    input.forEach((value) => {
      result.add(cloneValue(value, seen));
    });
    return result;
  }

  const isArray = Array.isArray(input);
  const result: Record<PropertyKey, unknown> | unknown[] = isArray
    ? []
    : Object.create(Object.getPrototypeOf(input));
  seen.set(input, result);

  Reflect.ownKeys(input).forEach((key) => {
    if (isArray && key === "length") return;
    if (!Object.prototype.hasOwnProperty.call(input, key)) return;
    (result as Record<PropertyKey, unknown>)[key] = cloneValue(
      (input as Record<PropertyKey, unknown>)[key],
      seen,
    );
  });

  return result;
}

/**
 * 深拷贝对象 / 数组，返回与源数据无共享引用的新值。
 *
 * 支持循环引用、`Date`、`RegExp`、`Map`、`Set`、包装对象与 `Object.create(null)`；
 * 保留原型链；函数按引用原样返回（不克隆函数体）。类型化数组、`ArrayBuffer`
 * 等未被特殊处理的宿主对象按普通对象处理，不保证可用。已撤销的 Proxy、
 * 抛错的 getter 等无法内省的极端值按引用返回，不抛错。
 */
export function deepClone<T>(value: T): T {
  try {
    return cloneValue(value, new WeakMap()) as T;
  } catch {
    // 已撤销的 Proxy、抛错的 getter 等无法内省的极端值：按引用返回
    return value;
  }
}

/**
 * 可作为深合并目标的值：原型为 `Object.prototype` 或 `null` 的对象。
 */
function isMergeableObject(
  value: unknown,
): value is Record<PropertyKey, unknown> {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === null || proto === Object.prototype;
}

function mergeInto(
  target: Record<PropertyKey, unknown>,
  source: Record<PropertyKey, unknown>,
): void {
  Reflect.ownKeys(source).forEach((key) => {
    // 跳过 __proto__，避免 source 携带该自有键时改写目标对象的原型链
    if (key === "__proto__") return;
    if (!Object.prototype.hasOwnProperty.call(source, key)) return;
    const sourceValue = source[key];
    const targetValue = target[key];
    if (isMergeableObject(targetValue) && isMergeableObject(sourceValue)) {
      mergeInto(targetValue, sourceValue);
    } else {
      target[key] = deepClone(sourceValue);
    }
  });
}

/**
 * 深度合并普通对象，返回新对象，不修改任何入参。
 *
 * 后传入的属性覆盖先传入的；只有**两侧都是普通对象**时才递归合并，
 * 数组、`Date`、`Map`、`Set` 等值整体覆盖（并深拷贝）。没有参数时返回 `{}`。
 * 值为 `null` / 非对象的入参会被忽略；`__proto__` 键会被跳过，防止原型污染。
 * 无法枚举的极端入参（已撤销的 Proxy、抛错的 getter）会被忽略，不抛错。
 */
export function deepMerge<T extends Record<PropertyKey, unknown>>(
  ...sources: Array<Partial<T>>
): T {
  const result: Record<PropertyKey, unknown> = {};
  sources.forEach((source) => {
    if (source === null || typeof source !== "object") return;
    try {
      mergeInto(result, source as Record<PropertyKey, unknown>);
    } catch {
      // 已撤销的 Proxy、抛错的 getter 等无法枚举的入参：忽略该来源
    }
  });
  return result as T;
}
