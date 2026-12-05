import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDomStub } from "./dom-stub";

/** Android 微信：首次快照应命中微信 / Android，并触发 UA-CH 补写 */
const ANDROID_WECHAT =
  "Mozilla/5.0 (Linux; Android 10; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 XWEB/1310001 MMWEBSDK/20240802 MicroMessenger/8.0.50.2701(0x2800323D) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const dom = createDomStub({ userAgent: ANDROID_WECHAT });

let useUserAgent: typeof import("../useUserAgent").useUserAgent;

/** UA-CH 补写经过数层 await，跑几轮微任务即可落地 */
async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

beforeAll(async () => {
  // 首次 getSnapshot() 时读取 UA-CH；必须在 useUserAgent() 之前就位
  (globalThis.navigator as unknown as Record<string, unknown>).userAgentData = {
    platform: "Android",
    getHighEntropyValues: async () => ({ platformVersion: "14.0.0" }),
  };
  ({ useUserAgent } = await import("../useUserAgent"));
});

afterAll(async () => {
  dom.restore();
  // 模块级快照单例还原为空快照，避免 --no-isolate 下串用
  await useUserAgent().refreshUserAgent();
});

describe("useUserAgent 首次初始化（有 window）", () => {
  it("首次解析快照、异步补写 UA-CH，并通过 pageshow 重新解析", async () => {
    const userAgent = useUserAgent();

    expect(userAgent.isAndroid).toBe(true);
    expect(userAgent.isWeChat).toBe(true);
    // UA 里是 Chromium 冻结的 "10"，真实版本来自 UA-CH
    expect(userAgent.osVersion).toBe("10");

    await flushMicrotasks();
    expect(userAgent.osVersion).toBe("14");

    // 桌面 / 移动模式切换或 BFCache 恢复：pageshow 后重新解析
    (globalThis.navigator as unknown as Record<string, unknown>).userAgent =
      IPHONE_SAFARI;
    dom.fire("pageshow");

    expect(userAgent.isIOS).toBe(true);
    expect(userAgent.isWeChat).toBe(false);
    expect(userAgent.osVersion).toBe("17.0");
  });
});
