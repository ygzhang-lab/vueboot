import { describe, expect, it, vi } from "vitest";

/**
 * setupEnvironment 的 options 只在首次初始化时读取；
 * 用 resetModules 取得全新模块实例，验证 Proxy / 抛错 getter 的兜底。
 */
describe("setupEnvironment 选项异常安全", () => {
  it("Proxy options 读取抛错时按默认配置初始化", async () => {
    vi.resetModules();
    const { setupEnvironment, useEnvironment } = await import(
      "../useEnvironment"
    );
    const options = new Proxy(
      {},
      {
        get() {
          throw new Error("setup options getter boom");
        },
      },
    );

    expect(() => setupEnvironment(options as never)).not.toThrow();
    expect(useEnvironment().colorMode).toBe("auto");
  });

  it("options 为数组 / 字符串 / 数字时按默认配置初始化", async () => {
    for (const options of [[], ["dark"], "dark", 42]) {
      vi.resetModules();
      const { setupEnvironment, useEnvironment } = await import(
        "../useEnvironment"
      );
      expect(() => setupEnvironment(options as never)).not.toThrow();
      expect(useEnvironment().colorMode).toBe("auto");
    }
  });

  it("revoked Proxy options 按默认配置初始化", async () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();

    vi.resetModules();
    const { setupEnvironment, useEnvironment } = await import(
      "../useEnvironment"
    );
    expect(() => setupEnvironment(proxy as never)).not.toThrow();
    expect(useEnvironment().colorMode).toBe("auto");
  });
});