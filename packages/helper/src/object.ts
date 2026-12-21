/**
 * 对象工具：深拷贝与深合并。
 */

// --------------------------------------------------------------------
// 判断是否为普通对象（plain object）：原型为 `Object.prototype` 或 `null`
const funcToString = Function.prototype.toString;
// --------------------------------------------------------------------
const objectCtorString = funcToString.call(Object);

/**
 * 不可克隆的宿主对象标签：它们没有可复制的自有数据，克隆结果会成为不可用的伪实例，
 * 因此按引用返回。`Object.prototype.toString` 的标签，对跨 realm 同样有效。
 */
const nonCloneableTags = [
  "[object WeakMap]",
  "[object WeakSet]",
  "[object WeakRef]",
  "[object Promise]",
  "[object FinalizationRegistry]",
];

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
 * 3. `arguments` → `false`（同 realm 与跨 realm 都排除）
 * 4. 原型为当前 realm 的 `Object.prototype` → `true`
 * 5. 原型自有的 `constructor` 源码与原生 `Object` 一致 → `true`（覆盖跨 realm 普通对象，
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

    // 3. `arguments`（同 realm 与跨 realm）的 [[Prototype]] 都是某 realm 的 Object.prototype，
    //    标签为 `[object Arguments]`。严格模式下 `callee` 是抛错的访问器，但仍是自有属性，
    //    因此可以先做一次廉价的 hasOwnProperty 检查，再调用 toString。
    if (
      Object.prototype.hasOwnProperty.call(value, "callee") &&
      Object.prototype.toString.call(value) === "[object Arguments]"
    ) {
      return false;
    }

    // 4. 同 realm 普通对象（字面量、new Object()、Object.create(Object.prototype)）
    //    极快且覆盖了绝大多数真实用例
    if (proto === Object.prototype) {
      return true;
    }

    // 5. 跨 realm 普通对象：原型是另一 realm 的 Object.prototype，引用不同但语义等价。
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
 * 克隆 `ArrayBuffer` / `SharedArrayBuffer`，登记到 `seen` 以保证共享同一 buffer 的
 * 多个视图在拷贝后仍共享同一份数据。
 */
function cloneArrayBuffer(
  input: ArrayBufferLike,
  seen: WeakMap<object, unknown>,
): unknown {
  const source = input as unknown as {
    slice?: (start?: number, end?: number) => unknown;
  };
  const copy =
    typeof source.slice === "function" ? source.slice(0) : (input as object);
  seen.set(input as object, copy);
  return copy;
}

type CloneAssign = (value: unknown) => void;
type CloneTask = () => void;

/**
 * 迭代版深拷贝核心：用显式任务栈代替递归，深层嵌套不会触发调用栈溢出（1.1.0）。
 *
 * 语义与递归实现保持一致：`seen` 处理循环引用，保留原型链，
 * 用 `defineProperty` 写入自有 `__proto__`，不可克隆宿主对象按引用返回。
 */
function cloneValueIterative(root: unknown): unknown {
  const seen = new WeakMap<object, unknown>();
  const stack: CloneTask[] = [];
  let result: unknown;

  const scheduleClone = (input: unknown, assign: CloneAssign): void => {
    if (input === null || typeof input !== "object") {
      assign(input);
      return;
    }

    const cached = seen.get(input);
    if (cached !== undefined) {
      assign(cached);
      return;
    }

    const tag = Object.prototype.toString.call(input);
    if (
      tag === "[object Boolean]" ||
      tag === "[object Number]" ||
      tag === "[object String]" ||
      tag === "[object Symbol]" ||
      tag === "[object BigInt]"
    ) {
      try {
        assign(Object((input as { valueOf(): unknown }).valueOf()));
      } catch {
        // valueOf 被改写为抛错的包装对象：按引用返回，不向外抛错
        assign(input);
      }
      return;
    }

    if (tag === "[object Date]") {
      assign(new Date((input as Date).getTime()));
      return;
    }

    if (tag === "[object RegExp]") {
      const source = input as RegExp;
      const regExp = new RegExp(source.source, source.flags);
      regExp.lastIndex = source.lastIndex;
      assign(regExp);
      return;
    }

    if (tag === "[object Map]") {
      const source = input as Map<unknown, unknown>;
      const shell = new Map<unknown, unknown>();
      seen.set(input, shell);
      assign(shell);
      const entries: Array<[unknown, unknown]> = [];
      source.forEach((value, key) => {
        entries.push([key, value]);
      });
      for (let i = entries.length - 1; i >= 0; i -= 1) {
        const [key, value] = entries[i]!;
        stack.push(() => {
          const keySlot: { value: unknown } = { value: undefined };
          const valueSlot: { value: unknown } = { value: undefined };
          stack.push(() => {
            shell.set(keySlot.value, valueSlot.value);
          });
          stack.push(() => {
            scheduleClone(value, (cloned) => {
              valueSlot.value = cloned;
            });
          });
          stack.push(() => {
            scheduleClone(key, (cloned) => {
              keySlot.value = cloned;
            });
          });
        });
      }
      return;
    }

    if (tag === "[object Set]") {
      const source = input as Set<unknown>;
      const shell = new Set<unknown>();
      seen.set(input, shell);
      assign(shell);
      const values: unknown[] = [];
      source.forEach((value) => {
        values.push(value);
      });
      for (let i = values.length - 1; i >= 0; i -= 1) {
        const value = values[i];
        stack.push(() => {
          const valueSlot: { value: unknown } = { value: undefined };
          stack.push(() => {
            shell.add(valueSlot.value);
          });
          stack.push(() => {
            scheduleClone(value, (cloned) => {
              valueSlot.value = cloned;
            });
          });
        });
      }
      return;
    }

    // 二进制数据：正向克隆，避免伪实例与共享可变 buffer
    if (ArrayBuffer.isView(input)) {
      const viewInput = input as ArrayBufferView;
      const bufferSlot: { value: unknown } = { value: undefined };
      stack.push(() => {
        try {
          const buffer = bufferSlot.value as ArrayBuffer;
          let view: ArrayBufferView;
          if (Object.prototype.toString.call(viewInput) === "[object DataView]") {
            const dataView = viewInput as DataView;
            view = new DataView(buffer, dataView.byteOffset, dataView.byteLength);
          } else {
            const Ctor = (
              viewInput as unknown as {
                constructor: new (
                  buffer: ArrayBuffer,
                  byteOffset: number,
                  length?: number,
                ) => ArrayBufferView;
              }
            ).constructor;
            view = new Ctor(
              buffer,
              viewInput.byteOffset,
              (viewInput as unknown as { length: number }).length,
            );
          }
          seen.set(input, view);
          assign(view);
        } catch {
          // 自定义子类等无法按标准签名重建的视图：按引用返回
          seen.set(input, input);
          assign(input);
        }
      });
      stack.push(() => {
        scheduleClone(viewInput.buffer, (cloned) => {
          bufferSlot.value = cloned;
        });
      });
      return;
    }
    if (tag === "[object ArrayBuffer]" || tag === "[object SharedArrayBuffer]") {
      const copy = cloneArrayBuffer(input as ArrayBufferLike, seen);
      assign(copy);
      return;
    }

    // 没有可复制自有数据的宿主对象：克隆出来会是不能调用的伪实例，按引用返回
    if (nonCloneableTags.includes(tag)) {
      assign(input);
      return;
    }

    const isArray = Array.isArray(input);
    const shell: Record<PropertyKey, unknown> | unknown[] = isArray
      ? []
      : Object.create(Object.getPrototypeOf(input));
    seen.set(input, shell);
    if (isArray) {
      (shell as unknown[]).length = (input as unknown[]).length;
    }
    assign(shell);

    const keys = Reflect.ownKeys(input);
    for (let index = keys.length - 1; index >= 0; index -= 1) {
      const key = keys[index]!;
      if (isArray && key === "length") continue;
      if (!Object.prototype.hasOwnProperty.call(input, key)) continue;
      stack.push(() => {
        const valueSlot: { value: unknown } = { value: undefined };
        stack.push(() => {
          // 用 defineProperty 写入数据属性：键名为 "__proto__" 时不会触发原型 setter
          Object.defineProperty(shell, key, {
            value: valueSlot.value,
            writable: true,
            enumerable: true,
            configurable: true,
          });
        });
        stack.push(() => {
          scheduleClone(
            (input as Record<PropertyKey, unknown>)[key],
            (cloned) => {
              valueSlot.value = cloned;
            },
          );
        });
      });
    }
  };

  stack.push(() => {
    scheduleClone(root, (cloned) => {
      result = cloned;
    });
  });
  while (stack.length > 0) {
    stack.pop()!();
  }
  return result;
}

/**
 * 深拷贝对象 / 数组，返回与源数据无共享引用的新值。
 *
 * 支持循环引用、`Date`、`RegExp`、`Map`、`Set`、包装对象、`TypedArray`、
 * `ArrayBuffer` / `SharedArrayBuffer`、`DataView` 与 `Object.create(null)`；
 * 保留原型链；函数按引用原样返回（不克隆函数体）。
 *
 * `WeakMap` / `WeakSet` / `WeakRef` / `Promise` / `FinalizationRegistry` 没有可复制的
 * 自有数据，按引用返回；class 实例只复制自有属性，不复制私有字段与内部槽。
 * 已撤销的 Proxy、抛错的 getter 等无法内省的极端值按引用返回，不抛错。
 * 使用显式任务栈迭代实现，深层嵌套（数千层）不会触发调用栈溢出（1.1.0）。
 */
export function deepClone<T>(value: T): T {
  try {
    return cloneValueIterative(value) as T;
  } catch {
    // 已撤销的 Proxy、抛错的 getter 等无法内省的极端值：按引用返回
    return value;
  }
}

/**
 * 可作为深合并目标的值：普通对象（含跨 realm 与 `Object.create(null)`）。
 */
function isMergeableObject(
  value: unknown,
): value is Record<PropertyKey, unknown> {
  return isPlainObject(value);
}

/**
 * 记录已经处理过的 `(source, target)` 组合，避免 source 与 target 双侧循环引用时无限递归。
 */
function mergeInto(
  target: Record<PropertyKey, unknown>,
  source: Record<PropertyKey, unknown>,
  seen: WeakMap<object, WeakSet<object>>,
): void {
  let targets = seen.get(source);
  if (targets === undefined) {
    targets = new WeakSet();
    seen.set(source, targets);
  } else if (targets.has(target)) {
    return;
  }
  targets.add(target);

  Reflect.ownKeys(source).forEach((key) => {
    // 跳过 __proto__，避免 source 携带该自有键时改写目标对象的原型链
    if (key === "__proto__") return;
    if (!Object.prototype.hasOwnProperty.call(source, key)) return;
    const sourceValue = source[key];
    const targetValue = target[key];
    if (isMergeableObject(targetValue) && isMergeableObject(sourceValue)) {
      mergeInto(targetValue, sourceValue, seen);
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
 * 值为 `null` / 非普通对象的入参会被忽略；`__proto__` 键会被跳过，防止原型污染。
 * 双侧循环引用不会栈溢出。无法枚举的极端入参（已撤销的 Proxy、抛错的 getter）
 * 会被忽略，不抛错。
 */
export function deepMerge<T extends Record<PropertyKey, unknown>>(
  ...sources: Array<Partial<T>>
): T {
  const result: Record<PropertyKey, unknown> = {};
  sources.forEach((source) => {
    try {
      if (!isMergeableObject(source)) return;
      mergeInto(result, source, new WeakMap());
    } catch {
      // 已撤销的 Proxy、抛错的 getter 等无法枚举的入参：忽略该来源
    }
  });
  return result as T;
}