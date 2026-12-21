import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { deepClone, deepMerge, isPlainObject } from "../index";

describe("deepClone", () => {
  it("原始值与函数按原样返回", () => {
    expect(deepClone(1)).toBe(1);
    expect(deepClone("a")).toBe("a");
    expect(deepClone(null)).toBe(null);
    const fn = () => undefined;
    expect(deepClone(fn)).toBe(fn);
  });

  it("深拷贝普通对象与数组且不共享引用", () => {
    const source = { a: 1, nested: { b: [1, 2, { c: 3 }] } };
    const clone = deepClone(source);
    expect(clone).toEqual(source);
    expect(clone).not.toBe(source);
    expect(clone.nested).not.toBe(source.nested);
    expect(clone.nested.b).not.toBe(source.nested.b);
    expect(clone.nested.b[2]).not.toBe(source.nested.b[2]);
  });

  it("支持 Date、RegExp、Map 与 Set", () => {
    const date = new Date("2024-01-02T03:04:05.000Z");
    const regExp = /foo/gi;
    regExp.lastIndex = 2;
    const map = new Map<string, unknown>([["k", { v: 1 }]]);
    const set = new Set<unknown>([{ v: 1 }]);

    const dateClone = deepClone(date);
    expect(dateClone).not.toBe(date);
    expect(dateClone.getTime()).toBe(date.getTime());

    const regExpClone = deepClone(regExp);
    expect(regExpClone).not.toBe(regExp);
    expect(regExpClone.source).toBe(regExp.source);
    expect(regExpClone.flags).toBe(regExp.flags);
    expect(regExpClone.lastIndex).toBe(2);

    const mapClone = deepClone(map);
    expect(mapClone).not.toBe(map);
    expect(mapClone.get("k")).not.toBe(map.get("k"));
    expect(mapClone.get("k")).toEqual({ v: 1 });

    const setClone = deepClone(set);
    expect(setClone).not.toBe(set);
    expect([...setClone][0]).not.toBe([...set][0]);
  });

  it("保留原型链与无原型对象", () => {
    class Point {
      constructor(public x: number) {}
    }
    const clone = deepClone(new Point(1));
    expect(clone).toBeInstanceOf(Point);
    expect(clone.x).toBe(1);

    const bare = Object.create(null) as Record<string, number>;
    bare.a = 1;
    const bareClone = deepClone(bare);
    expect(Object.getPrototypeOf(bareClone)).toBe(null);
    expect(bareClone.a).toBe(1);
  });

  it("支持循环引用", () => {
    const source: Record<string, unknown> = { a: 1 };
    source.self = source;
    const clone = deepClone(source);
    expect(clone.self).toBe(clone);
    expect(clone.a).toBe(1);
  });

  it("克隆 TypedArray、ArrayBuffer 与 DataView", () => {
    const typed = new Uint8Array([1, 2, 3]);
    const typedClone = deepClone(typed);
    expect(typedClone).toBeInstanceOf(Uint8Array);
    expect([...typedClone]).toEqual([1, 2, 3]);
    expect(typedClone).not.toBe(typed);
    expect(typedClone.buffer).not.toBe(typed.buffer);

    const buffer = new ArrayBuffer(4);
    new Uint8Array(buffer)[0] = 7;
    const bufferClone = deepClone(buffer);
    expect(bufferClone).not.toBe(buffer);
    expect(new Uint8Array(bufferClone)[0]).toBe(7);

    const dataView = new DataView(new ArrayBuffer(8), 2, 4);
    const dataViewClone = deepClone(dataView);
    expect(dataViewClone).toBeInstanceOf(DataView);
    expect(dataViewClone.byteOffset).toBe(2);
    expect(dataViewClone.byteLength).toBe(4);
  });

  it("共享同一 buffer 的多个视图在克隆后仍共享", () => {
    const buffer = new ArrayBuffer(4);
    const source = { a: new Uint8Array(buffer), b: new Uint16Array(buffer) };
    const clone = deepClone(source);
    expect(clone.a.buffer).toBe(clone.b.buffer);
    expect(clone.a.buffer).not.toBe(buffer);
  });

  it("空稀疏数组保留 length", () => {
    const clone = deepClone(new Array(5));
    expect(clone.length).toBe(5);
    expect(Object.keys(clone)).toEqual([]);
  });

  it("不可克隆的宿主对象按引用返回", () => {
    const weakMap = new WeakMap();
    const weakSet = new WeakSet();
    const promise = Promise.resolve(1);
    expect(deepClone(weakMap)).toBe(weakMap);
    expect(deepClone(weakSet)).toBe(weakSet);
    expect(deepClone(promise)).toBe(promise);
  });

  it("跨 realm 的 Date / Map 仍按内置类型克隆", () => {
    const date = runInNewContext("new Date(0)") as Date;
    const dateClone = deepClone(date);
    expect(dateClone).toBeInstanceOf(Date);
    expect(dateClone.getTime()).toBe(0);

    const map = runInNewContext("new Map([[1, 2]])") as Map<number, number>;
    const mapClone = deepClone(map);
    expect(mapClone).toBeInstanceOf(Map);
    expect(mapClone.get(1)).toBe(2);
  });

  it("跨 realm 的 DataView 保留 byteOffset / byteLength 并转为当前 realm 实例", () => {
    const view = runInNewContext(
      "new DataView(new ArrayBuffer(8), 2, 4)",
    ) as DataView;
    const clone = deepClone(view);
    expect(clone).toBeInstanceOf(DataView);
    expect(clone.byteOffset).toBe(2);
    expect(clone.byteLength).toBe(4);
    expect(clone.buffer).not.toBe(view.buffer);
  });

  it("无法内省的极端值按引用返回，不抛错", () => {
    const { proxy, revoke } = Proxy.revocable({ a: 1 }, {});
    revoke();
    expect(() => deepClone(proxy)).not.toThrow();
    expect(deepClone(proxy)).toBe(proxy);

    const throwingValueOf = new Number(1);
    throwingValueOf.valueOf = () => {
      throw new Error("boom");
    };
    expect(() => deepClone(throwingValueOf)).not.toThrow();
    expect(deepClone(throwingValueOf)).toBe(throwingValueOf);

    const source: Record<string, unknown> = {};
    Object.defineProperty(source, "x", {
      enumerable: true,
      get() {
        throw new Error("getter boom");
      },
    });
    expect(() => deepClone(source)).not.toThrow();
    expect(deepClone(source)).toBe(source);
  });

  it("多个视图共享的 SharedArrayBuffer 同样克隆", () => {
    const buffer = new SharedArrayBuffer(4);
    new Uint8Array(buffer)[0] = 9;
    const clone = deepClone(buffer);
    expect(clone).not.toBe(buffer);
    expect(new Uint8Array(clone)[0]).toBe(9);
  });

  it("自定义 TypedArray 子类无法重建时按引用返回", () => {
    const view = new Uint8Array([1, 2]);
    Object.defineProperty(view, "constructor", {
      value: class BrokenView {
        constructor() {
          throw new Error("cannot rebuild");
        }
      },
    });
    expect(() => deepClone(view)).not.toThrow();
    expect(deepClone(view)).toBe(view);
  });

  it("伪造 ArrayBuffer 标签且缺少 slice 时按引用返回", () => {
    const fake = { [Symbol.toStringTag]: "ArrayBuffer" };
    expect(deepClone(fake)).toBe(fake);
  });

  it("跳过 ownKeys 列出但并非自有属性的键", () => {
    const proxy = new Proxy(
      {},
      {
        ownKeys: () => ["ghost"],
        getOwnPropertyDescriptor: () => undefined,
      },
    );
    expect(deepClone(proxy)).toEqual({});
  });

  it("自有 __proto__ 键复制为数据属性，不改变拷贝后的原型链", () => {
    const source = JSON.parse('{"__proto__":{"polluted":true},"a":1}') as Record<
      string,
      unknown
    >;
    const clone = deepClone(source);
    expect(Object.getPrototypeOf(clone)).toBe(Object.prototype);
    expect(Object.prototype.hasOwnProperty.call(clone, "__proto__")).toBe(true);
    expect(Object.getOwnPropertyDescriptor(clone, "__proto__")).toMatchObject({
      writable: true,
      enumerable: true,
      configurable: true,
      value: { polluted: true },
    });
    expect("polluted" in clone).toBe(false);
  });
});

describe("deepMerge", () => {
  it("没有参数时返回空对象", () => {
    expect(deepMerge()).toEqual({});
  });

  it("后传入的属性覆盖先传入的并递归合并普通对象", () => {
    const result = deepMerge<Record<string, unknown>>(
      { a: 1, nested: { x: 1, y: 2 } },
      { a: 2, nested: { y: 3 } },
    );
    expect(result).toEqual({ a: 2, nested: { x: 1, y: 3 } });
  });

  it("数组整体覆盖且不与入参共享引用", () => {
    const first = { list: [1, 2], nested: { a: { b: 1 } } };
    const result = deepMerge<Record<string, unknown>>(first, { list: [3] });
    expect(result.list).toEqual([3]);
    expect(result.list).not.toBe(first.list);
    expect(result.nested).not.toBe(first.nested);
  });

  it("不修改入参", () => {
    const first = { nested: { x: 1 } };
    const second = { nested: { y: 2 } };
    deepMerge<Record<string, unknown>>(first, second);
    expect(first).toEqual({ nested: { x: 1 } });
    expect(second).toEqual({ nested: { y: 2 } });
  });

  it("null 入参被忽略", () => {
    const result = deepMerge<Record<string, unknown>>(
      null as unknown as Record<string, unknown>,
      { a: 1 },
    );
    expect(result).toEqual({ a: 1 });
  });

  it("忽略无法枚举的入参（已撤销的 Proxy / 抛错 getter），不抛错", () => {
    const { proxy, revoke } = Proxy.revocable({ a: 1 }, {});
    revoke();
    expect(() => deepMerge(proxy)).not.toThrow();
    expect(deepMerge<Record<string, unknown>>(proxy, { b: 2 })).toEqual({ b: 2 });

    const source: Record<string, unknown> = {};
    Object.defineProperty(source, "x", {
      enumerable: true,
      get() {
        throw new Error("getter boom");
      },
    });
    expect(() => deepMerge(source, { b: 2 })).not.toThrow();
    expect(deepMerge<Record<string, unknown>>(source, { b: 2 })).toEqual({ b: 2 });
  });

  it("顶层非普通对象入参被忽略", () => {
    expect(
      deepMerge([1, 2] as unknown as Record<string, unknown>, { a: 1 }),
    ).toEqual({ a: 1 });
    expect(
      deepMerge(new Date() as unknown as Record<string, unknown>, { b: 2 }),
    ).toEqual({ b: 2 });
  });

  it("双侧循环引用不会栈溢出", () => {
    const first: Record<string, unknown> = { a: 1 };
    first.self = first;
    const second: Record<string, unknown> = { a: 2 };
    second.self = second;
    expect(() => deepMerge(first, second)).not.toThrow();
  });

  it("跳过 __proto__ 键，避免原型污染", () => {
    const source = JSON.parse(
      '{"__proto__":{"polluted":true},"a":1}',
    ) as Record<string, unknown>;
    const result = deepMerge<Record<string, unknown>>(source);
    expect(result.a).toBe(1);
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
    expect("polluted" in result).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("读取 getter 抛错时保留已合并的前序键，跳过后续键", () => {
    const source: Record<string, unknown> = { a: 1 };
    Object.defineProperty(source, "boom", {
      enumerable: true,
      get() {
        throw new Error("getter boom");
      },
    });
    Object.defineProperty(source, "after", {
      enumerable: true,
      value: 3,
    });
    expect(deepMerge<Record<string, unknown>>(source, { b: 2 })).toEqual({
      a: 1,
      b: 2,
    });
  });

  it("跳过 ownKeys 列出但并非自有属性的键", () => {
    const proxy = new Proxy(
      {},
      {
        ownKeys: () => ["ghost"],
        getOwnPropertyDescriptor: () => undefined,
      },
    );
    expect(deepMerge<Record<string, unknown>>(proxy, { b: 2 })).toEqual({ b: 2 });
  });
});

describe("isPlainObject", () => {
  class Point {
    constructor(public x: number) {}
  }

  it("接受普通对象与无原型对象", () => {
    expect(isPlainObject({})).toBe(true);
    expect(isPlainObject({ a: 1 })).toBe(true);
    expect(isPlainObject(new Object())).toBe(true);
    expect(isPlainObject(Object.create(null))).toBe(true);
    expect(isPlainObject(Object.create(Object.prototype))).toBe(true);
  });

  it("接受跨 realm 的普通对象与带自定义 Symbol.toStringTag 的普通对象", () => {
    const crossRealm = runInNewContext("({ a: 1 })") as Record<string, unknown>;
    expect(isPlainObject(crossRealm)).toBe(true);

    const tagged = { [Symbol.toStringTag]: "Custom" };
    expect(isPlainObject(tagged)).toBe(true);
  });

  it("拒绝数组、类实例与其它对象", () => {
    expect(isPlainObject(null)).toBe(false);
    expect(isPlainObject(undefined)).toBe(false);
    expect(isPlainObject([])).toBe(false);
    expect(isPlainObject(new Point(1))).toBe(false);
    expect(isPlainObject(Object.create({ a: 1 }))).toBe(false);
    expect(isPlainObject(new Date())).toBe(false);
    expect(isPlainObject(/a/)).toBe(false);
    expect(isPlainObject(new Map())).toBe(false);
    expect(isPlainObject(new Set())).toBe(false);
    expect(isPlainObject(new WeakMap())).toBe(false);
    expect(isPlainObject(new WeakSet())).toBe(false);
    expect(isPlainObject(new Error("x"))).toBe(false);
    expect(isPlainObject(Promise.resolve())).toBe(false);
    expect(isPlainObject(new String("a"))).toBe(false);
    expect(isPlainObject(new Number(1))).toBe(false);
    expect(isPlainObject(new Boolean(true))).toBe(false);
    expect(isPlainObject(() => undefined)).toBe(false);
    expect(isPlainObject("a")).toBe(false);
    expect(isPlainObject(1)).toBe(false);
  });

  it("对 arguments 与已撤销的 Proxy 返回 false，不抛错", () => {
    function getArguments(..._args: unknown[]): IArguments {
      return arguments;
    }
    expect(isPlainObject(getArguments(1))).toBe(false);

    const crossArgs = runInNewContext("(function(){ return arguments; })(1, 2)");
    expect(isPlainObject(crossArgs)).toBe(false);

    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    expect(() => isPlainObject(proxy)).not.toThrow();
    expect(isPlainObject(proxy)).toBe(false);
  });
});

describe("deepClone 深嵌套与迭代实现（1.1.0）", () => {
  it("数千层嵌套仍返回独立副本而不是原对象", () => {
    let source: Record<string, unknown> = { leaf: 1 };
    for (let i = 0; i < 5000; i += 1) {
      source = { next: source };
    }
    const clone = deepClone(source);
    let allDistinct = clone !== source;
    let cursor: Record<string, unknown> = clone as Record<string, unknown>;
    let sourceCursor: Record<string, unknown> = source;
    for (let i = 0; i < 5000; i += 1) {
      if (cursor.next === sourceCursor.next) allDistinct = false;
      cursor = cursor.next as Record<string, unknown>;
      sourceCursor = sourceCursor.next as Record<string, unknown>;
    }
    expect(allDistinct).toBe(true);
    expect(cursor.leaf).toBe(1);
  });

  it("deepMerge 对深嵌套非合并值也返回独立副本", () => {
    let nested: Record<string, unknown> = { leaf: 1 };
    for (let i = 0; i < 3000; i += 1) {
      nested = { next: nested };
    }
    const merged = deepMerge({}, { nested });
    expect(merged.nested).not.toBe(nested);
    expect(
      (merged.nested as Record<string, unknown>).next,
    ).not.toBe(nested.next);
  });

  it("迭代实现保持 Map / Set 元素的插入顺序与深拷贝", () => {
    const map = new Map<unknown, unknown>([
      ["a", { v: 1 }],
      ["b", { v: 2 }],
    ]);
    const mapClone = deepClone(map);
    expect([...mapClone.keys()]).toEqual(["a", "b"]);
    expect(mapClone.get("a")).not.toBe(map.get("a"));

    const set = new Set([{ v: 1 }, { v: 2 }]);
    const setClone = deepClone(set);
    expect([...setClone].map((item) => (item as { v: number }).v)).toEqual([1, 2]);
  });
});
