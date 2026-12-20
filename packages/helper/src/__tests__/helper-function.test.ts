import { afterEach, describe, expect, it, vi } from "vitest";
import { debounce, throttle } from "../index";

afterEach(() => {
  vi.useRealTimers();
});

describe("debounce", () => {
  it("最后一次调用后延迟执行", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const run = debounce(fn, 100);

    run(1);
    run(2);
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(99);
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(2);
  });

  it("期间再次调用会重新计时", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const run = debounce(fn, 100);

    run("a");
    vi.advanceTimersByTime(80);
    run("b");
    vi.advanceTimersByTime(80);
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(20);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith("b");
  });

  it("默认延迟 150ms，非法延迟回退默认值，负数按 0 处理", () => {
    vi.useFakeTimers();

    const defaultFn = vi.fn();
    debounce(defaultFn)();
    vi.advanceTimersByTime(149);
    expect(defaultFn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(defaultFn).toHaveBeenCalledTimes(1);

    const fallbackFn = vi.fn();
    debounce(fallbackFn, Number.NaN)();
    vi.advanceTimersByTime(149);
    expect(fallbackFn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fallbackFn).toHaveBeenCalledTimes(1);

    const immediateFn = vi.fn();
    debounce(immediateFn, -10)("now");
    vi.advanceTimersByTime(0);
    expect(immediateFn).toHaveBeenCalledWith("now");
  });

  it("保留调用时的 this 与参数", () => {
    vi.useFakeTimers();
    const context = { base: 40 };
    let received = 0;
    const run = debounce(function (this: typeof context, value: number) {
      received = this.base + value;
    }, 10);

    run.call(context, 2);
    vi.advanceTimersByTime(10);
    expect(received).toBe(42);
  });
});

describe("throttle", () => {
  it("首次调用在时间戳为 0 时也立即执行", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const run = throttle(fn, 100);

    run("first");
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenLastCalledWith("first");
  });

  it("首次立即执行，周期内合并为最后一次", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const fn = vi.fn();
    const run = throttle(fn, 100);

    run(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenLastCalledWith(1);

    run(2);
    run(3);
    expect(fn).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenLastCalledWith(3);
  });

  it("周期结束后恢复立即执行", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const fn = vi.fn();
    const run = throttle(fn, 100);

    run(1);
    run(2);
    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(100);
    run(3);
    expect(fn).toHaveBeenCalledTimes(3);
    expect(fn).toHaveBeenLastCalledWith(3);
  });

  it("立即执行时清除 pending 尾调用，不会用旧参数重复执行", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const fn = vi.fn();
    const run = throttle(fn, 100);

    run(1); // t=1000 立即
    vi.advanceTimersByTime(50);
    run(2); // t=1050 设置尾调用
    // 只调整时钟，不推进 fake timers，让尾调用仍处于 pending
    vi.setSystemTime(1100);
    run(3); // 周期末尾，立即执行并清除 pending 尾调用
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenLastCalledWith(3);

    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("尾调用在周期末尾执行，而不是最后一次调用后满一个 delay", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const fn = vi.fn();
    const run = throttle(fn, 100);

    run(1); // t=1000 立即
    vi.advanceTimersByTime(80);
    run(2); // t=1080，剩余 20ms
    vi.advanceTimersByTime(19);
    expect(fn).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1); // t=1100 周期末尾
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenLastCalledWith(2);
  });

  it("fn 不是函数时在创建阶段抛 TypeError", () => {
    for (const fn of [null, undefined, {}, 1, Symbol("fn")]) {
      expect(() => debounce(fn as unknown as (...args: unknown[]) => void)).toThrow(
        TypeError,
      );
      expect(() => throttle(fn as unknown as (...args: unknown[]) => void)).toThrow(
        TypeError,
      );
    }
    expect(() => debounce(null as unknown as () => void)).toThrow(
      "[helper] debounce: fn must be a function",
    );
    expect(() => throttle(null as unknown as () => void)).toThrow(
      "[helper] throttle: fn must be a function",
    );
  });

  it("保留调用时的 this 与参数", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const context = { base: 60 };
    let received = 0;
    const run = throttle(function (this: typeof context, value: number) {
      received = this.base + value;
    }, 100);

    run.call(context, 2);
    expect(received).toBe(62);

    run.call(context, 3);
    vi.advanceTimersByTime(100);
    expect(received).toBe(63);
  });

  it("默认延迟 500ms，负数按 0 处理", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);

    const defaultFn = vi.fn();
    const defaultRun = throttle(defaultFn);
    defaultRun(1);
    defaultRun(2);
    expect(defaultFn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(500);
    expect(defaultFn).toHaveBeenCalledTimes(2);

    const immediateFn = vi.fn();
    const immediateRun = throttle(immediateFn, -1);
    immediateRun("a");
    immediateRun("b");
    expect(immediateFn).toHaveBeenCalledTimes(2);
    expect(immediateFn).toHaveBeenLastCalledWith("b");
  });
});
