import { describe, expect, it } from "vitest";

import { parseUserAgent } from "../user-agent";

describe("parseUserAgent 长输入", () => {
  it("重复 Opera 的长 UA 线性完成，不触发二次回溯", () => {
    // 96 KB：修复前该输入约需 1 秒，修复后应保持在毫秒级；
    // 阈值留足慢速 CI 余量，同时仍能捕获二次回溯
    const userAgent = "Opera ".repeat(16_000);

    const start = performance.now();
    const result = parseUserAgent({ userAgent });
    const elapsed = performance.now() - start;

    expect(result.osName).toBeNull();
    expect(elapsed).toBeLessThan(500);
  });
});
