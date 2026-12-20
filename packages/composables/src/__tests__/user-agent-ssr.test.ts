import { describe, expect, it, vi } from "vitest";

import { readUserAgentSnapshot } from "../user-agent";

describe("readUserAgentSnapshot SSR 边界", () => {
  it("Node 自带 navigator 但没有 window / document 时仍返回空快照", () => {
    vi.stubGlobal("navigator", {
      userAgent: "Node.js/22",
      maxTouchPoints: 0,
    });

    // vitest node 环境：navigator 可以被 stub，window / document 不存在
    expect(typeof window).toBe("undefined");
    expect(typeof document).toBe("undefined");

    const snapshot = readUserAgentSnapshot();

    expect(snapshot.rawUserAgent).toBe("");
    expect(snapshot.osName).toBeNull();
    expect(snapshot.browserName).toBeNull();
    expect(snapshot.isMobile).toBe(false);
    expect(snapshot.isTablet).toBe(false);
    expect(snapshot.isDesktop).toBe(false);
  });
});
