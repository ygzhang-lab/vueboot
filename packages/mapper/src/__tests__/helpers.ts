import { MapperError } from "../index";

/**
 * 断言同步调用必须抛出 MapperError 并返回该错误。
 * 调用成功或其他异常类型都会显式失败，避免用例吞掉意外异常。
 */
export function mapperErrorOf(run: () => unknown): MapperError {
  let thrown: unknown;
  let threw = false;
  try {
    run();
  } catch (error) {
    thrown = error;
    threw = true;
  }
  if (!threw) {
    throw new Error("expected MapperError, but the call succeeded");
  }
  if (!(thrown instanceof MapperError)) {
    throw thrown;
  }
  return thrown;
}

/** 构造一个已撤销的 Proxy，用于覆盖 revoked Proxy 形状异常 */
export function revokedProxy<T extends object>(target: T): T {
  const { proxy, revoke } = Proxy.revocable(target, {});
  revoke();
  return proxy;
}