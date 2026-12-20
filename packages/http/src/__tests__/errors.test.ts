import { describe, expect, it } from "vitest";
import { AxiosError, CanceledError } from "axios";
import type { InternalAxiosRequestConfig } from "axios";
import { createErrorNormalizer, toErrorText } from "../errors";
import { httpError, rejectionOf } from "./helpers";

const normalizer = createErrorNormalizer();

function config(): InternalAxiosRequestConfig {
  return {
    url: "/demo",
    method: "get",
    headers: {} as InternalAxiosRequestConfig["headers"],
  };
}

async function normalize(error: unknown) {
  return (await rejectionOf(
    Promise.resolve(normalizer(error)),
  )) as ReturnType<typeof asNormalized>;
}

function asNormalized() {
  return {} as {
    kind: string;
    status?: number;
    code?: number | string;
    message: string;
    config?: InternalAxiosRequestConfig;
  };
}

describe("错误归一化", () => {
  it("HTTP 错误取后端 message", async () => {
    const normalized = await normalize(
      httpError(config(), 403, { message: "无权限" }),
    );
    expect(normalized).toMatchObject({
      kind: "http",
      status: 403,
      message: "无权限",
    });
  });

  it("HTTP 错误无 message 时使用状态码兜底", async () => {
    const normalized = await normalize(httpError(config(), 500));
    expect(normalized.message).toBe("Request failed (500)");
  });

  it("blob 错误体可解析出 JSON 后端文案", async () => {
    const blob = new Blob(
      [JSON.stringify({ code: 4003, message: "登录状态已失效" })],
      { type: "application/json" },
    );
    const normalized = await normalize(httpError(config(), 401, blob));
    expect(normalized).toMatchObject({
      kind: "http",
      status: 401,
      message: "登录状态已失效",
    });
  });

  it("arraybuffer 错误体只在能解析 JSON 时采用，否则回退状态码", async () => {
    const json = new TextEncoder().encode(JSON.stringify({ msg: "无权限" }));
    const parsed = await normalize(httpError(config(), 403, json.buffer));
    expect(parsed.message).toBe("无权限");

    const binary = new Uint8Array([0xff, 0x00, 0x01]).buffer;
    const fallback = await normalize(httpError(config(), 500, binary));
    expect(fallback.message).toBe("Request failed (500)");
  });

  it("二进制错误体（图片）不会把乱码当文案", async () => {
    const image = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], {
      type: "image/png",
    });
    const normalized = await normalize(httpError(config(), 400, image));
    expect(normalized.message).toBe("Request failed (400)");
  });

  it("业务错误保留 code", async () => {
    const error = new Error("余额不足");
    Object.assign(error, {
      __business__: true,
      code: 4001,
      raw: { code: 4001, message: "余额不足" },
    });
    const normalized = await normalize(error);
    expect(normalized).toMatchObject({
      kind: "business",
      code: 4001,
      message: "余额不足",
    });
  });

  it("超时 / 取消 / 网络错误分类", async () => {
    const timeout = new AxiosError("timeout", "ECONNABORTED", config());
    expect((await normalize(timeout)).kind).toBe("timeout");

    const canceled = new CanceledError(undefined, undefined, config());
    expect((await normalize(canceled)).kind).toBe("canceled");

    const network = new AxiosError("Network Error", "ERR_NETWORK", config());
    expect((await normalize(network)).kind).toBe("network");
  });

  it("归一化幂等", async () => {
    const once = await normalize(httpError(config(), 401));
    expect(await normalize(once)).toBe(once);
  });

  it("config 不可枚举，避免序列化泄露 Authorization", async () => {
    const normalized = await normalize(httpError(config(), 401));
    expect(normalized.config).toBeDefined();
    expect(JSON.stringify(normalized)).not.toContain("Authorization");
  });

  it("toErrorText 提取可展示文案", () => {
    expect(toErrorText({ kind: "http", message: "无权限", raw: null })).toBe(
      "无权限",
    );
    expect(toErrorText(new Error("boom"))).toBe("boom");
    expect(toErrorText(null)).toBe("Request failed, please try again later");
  });
});
