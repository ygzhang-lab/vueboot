import { describe, expect, it, vi } from "vitest";
import { AxiosError, CanceledError } from "axios";
import type { InternalAxiosRequestConfig } from "axios";
import { createErrorNormalizer, toErrorText } from "../errors";
import type { NormalizedError } from "../types";
import { httpError, rejectionOf } from "./helpers";

const normalizer = createErrorNormalizer();

function config(): InternalAxiosRequestConfig {
  return {
    url: "/demo",
    method: "get",
    headers: {} as InternalAxiosRequestConfig["headers"],
  };
}

async function normalize(error: unknown): Promise<NormalizedError> {
  return (await rejectionOf(Promise.resolve(normalizer(error)))) as NormalizedError;
}

class BrokenBlob extends Blob {
  override text(): Promise<string> {
    return Promise.reject(new Error("read failed"));
  }
}

describe("HTTP 错误文案提取", () => {
  it.each([
    ["msg", { msg: "用 msg" }],
    ["MSG", { MSG: "用 MSG" }],
    ["message 优先", { message: "message 优先", msg: "msg 兜底" }],
  ])("支持 %s 字段", async (_name, body) => {
    const normalized = await normalize(httpError(config(), 400, body));
    expect(normalized.message).toBe(
      (body as { message?: string; msg?: string; MSG?: string }).message ??
        (body as { msg?: string }).msg ??
        (body as { MSG?: string }).MSG,
    );
  });

  it("message 为空白时回退到 msg", async () => {
    const normalized = await normalize(
      httpError(config(), 400, { message: "  ", msg: "有效文案" }),
    );
    expect(normalized.message).toBe("有效文案");
  });

  it("字符串响应体去空白后作为文案", async () => {
    const normalized = await normalize(
      httpError(config(), 400, "  服务不可用  "),
    );
    expect(normalized.message).toBe("服务不可用");
  });

  it.each([
    ["空白字符串", "   "],
    ["null", null],
    ["数组", [{ message: "x" }]],
    ["数字", 500],
    ["message 非字符串", { message: 123 }],
  ])("%s 回退状态码文案", async (_name, body) => {
    const normalized = await normalize(httpError(config(), 418, body));
    expect(normalized.message).toBe("Request failed (418)");
  });

  it("HTTP 401 信封中的业务码不会写入 code 字段", async () => {
    const normalized = await normalize(
      httpError(config(), 401, { code: 10001, message: "登录失效" }),
    );

    expect(normalized).toMatchObject({
      kind: "http",
      status: 401,
      message: "登录失效",
    });
    expect(normalized.code).toBeUndefined();
  });
});

describe("业务错误与未知错误", () => {
  it("业务错误 message 为空白时使用兜底文案", async () => {
    const error = new Error("  ");
    Object.assign(error, { __business__: true, code: "TOKEN_EXPIRED" });

    const normalized = await normalize(error);

    expect(normalized).toMatchObject({
      kind: "business",
      code: "TOKEN_EXPIRED",
      message: "Business request failed",
    });
    expect(normalized.raw).toBe(error);
  });

  it("直接抛出的字符串保留为文案", async () => {
    const normalized = await normalize("权限不足");
    expect(normalized).toMatchObject({
      kind: "unknown",
      message: "权限不足",
    });
  });

  it("空 message 的 Error 与空字符串使用兜底文案", async () => {
    expect((await normalize(new Error(""))).message).toBe("Unknown error");
    expect((await normalize("   ")).message).toBe("Unknown error");
    expect((await normalize(null)).message).toBe("Unknown error");
    expect((await normalize(undefined)).message).toBe("Unknown error");
  });

  it("属性读取抛错的 Proxy 错误归一化为 unknown 而不中断归一化", async () => {
    const hostile = new Proxy(
      {},
      {
        get() {
          throw new Error("getter boom");
        },
      },
    );

    const normalized = await normalize(hostile);

    expect(normalized.kind).toBe("unknown");
    expect(normalized.message).toBe("Unknown error");
    expect(normalized.raw).toBe(hostile);
  });

  it("AxiosError 字段读取抛错时回退为 unknown", async () => {
    const hostile = Object.defineProperty({ isAxiosError: true }, "code", {
      get() {
        throw new Error("code getter boom");
      },
    });

    const normalized = await normalize(hostile);

    expect(normalized.kind).toBe("unknown");
    expect(normalized.message).toBe("Unknown error");
  });

  it("业务错误的 config 不可枚举", async () => {
    const cfg = config();
    const error = new Error("余额不足");
    Object.defineProperty(error, "config", {
      value: cfg,
      enumerable: true,
    });
    Object.assign(error, { __business__: true, code: 4001 });

    const normalized = await normalize(error);

    expect(normalized.config).toBe(cfg);
    expect(Object.keys(normalized)).not.toContain("config");
  });

  it("对已有不可配置 config 的归一化对象不抛错", async () => {
    const cfg = config();
    const error = {
      kind: "http",
      status: 401,
      message: "登录失效",
      raw: null,
    } as NormalizedError;
    Object.defineProperty(error, "config", {
      value: cfg,
      enumerable: true,
      configurable: false,
    });

    const normalized = await normalize(error);

    expect(normalized).toBe(error);
  });
});

describe("超时 / 取消 / 网络分类", () => {
  it("ECONNABORTED / ETIMEDOUT / message 含 timeout 均归为 timeout", async () => {
    const cases = [
      new AxiosError("aborted", "ECONNABORTED", config()),
      new AxiosError("timed out", "ETIMEDOUT", config()),
      new AxiosError("socket timeout", "ERR_NETWORK", config()),
    ];
    for (const error of cases) {
      expect((await normalize(error)).kind).toBe("timeout");
    }
  });

  it("CanceledError 归为 canceled 并使用固定文案", async () => {
    const normalized = await normalize(
      new CanceledError(undefined, undefined, config()),
    );
    expect(normalized).toMatchObject({
      kind: "canceled",
      message: "Request canceled",
    });
  });

  it("无响应的普通 AxiosError 归为 network", async () => {
    const normalized = await normalize(
      new AxiosError("Network Error", "ERR_NETWORK", config()),
    );
    expect(normalized).toMatchObject({
      kind: "network",
      message: "Network error, please check your connection",
    });
    expect(normalized.status).toBeUndefined();
  });
});

describe("二进制错误体", () => {
  it("text/plain 的 Blob 解析为 JSON 后提取文案", async () => {
    const blob = new Blob([JSON.stringify({ msg: "纯文本里的 JSON" })], {
      type: "text/plain",
    });
    const normalized = await normalize(httpError(config(), 400, blob));
    expect(normalized.message).toBe("纯文本里的 JSON");
  });

  it("JSON 解析失败时把纯文本 Blob 内容当文案", async () => {
    const blob = new Blob(["服务维护中"], { type: "text/plain" });
    const normalized = await normalize(httpError(config(), 503, blob));
    expect(normalized.message).toBe("服务维护中");
  });

  it("无 type 的 Blob 同样尝试解析", async () => {
    const blob = new Blob([JSON.stringify({ message: "无类型" })]);
    const normalized = await normalize(httpError(config(), 400, blob));
    expect(normalized.message).toBe("无类型");
  });

  it("Blob 读取失败时回退状态码", async () => {
    const blob = new BrokenBlob(["x"], { type: "application/json" });
    const normalized = await normalize(httpError(config(), 500, blob));
    expect(normalized.message).toBe("Request failed (500)");
  });

  it("TypedArray 形式的 JSON 错误体可解析", async () => {
    const view = new TextEncoder().encode(
      JSON.stringify({ message: "视图错误" }),
    );
    const normalized = await normalize(httpError(config(), 400, view));
    expect(normalized.message).toBe("视图错误");
  });

  it("无法解码的 ArrayBuffer 回退状态码，不抛出解码异常", async () => {
    const buffer = new ArrayBuffer(8);
    // transfer 后原 buffer 被分离，TextDecoder 解码会抛错
    structuredClone(buffer, { transfer: [buffer] });

    const normalized = await normalize(httpError(config(), 500, buffer));
    expect(normalized.message).toBe("Request failed (500)");
  });

  it("空二进制内容回退状态码", async () => {
    const normalized = await normalize(
      httpError(config(), 400, new ArrayBuffer(0)),
    );
    expect(normalized.message).toBe("Request failed (400)");
  });

  it("TextDecoder 解码抛错时保持原始错误体并回退状态码", async () => {
    vi.stubGlobal(
      "TextDecoder",
      class {
        decode(): string {
          throw new Error("decode failed");
        }
      },
    );
    const normalized = await normalize(
      httpError(config(), 500, new ArrayBuffer(8)),
    );
    expect(normalized.message).toBe("Request failed (500)");
  });
});

describe("toErrorText 边界", () => {
  it.each([
    [{ kind: "http", message: "无权限", raw: null }, "无权限"],
    [{ message: "   " }, "Request failed, please try again later"],
    [{ message: "" }, "Request failed, please try again later"],
    [new Error(""), "Request failed, please try again later"],
    [{}, "Request failed, please try again later"],
    [undefined, "Request failed, please try again later"],
    [42, "Request failed, please try again later"],
  ])("%# → %s", (error, expected) => {
    expect(toErrorText(error)).toBe(expected);
  });
});
describe("异常对象属性读取兜底加固", () => {
  it("safeAxiosRaw 读取属性抛错时只保留最小标识", async () => {
    const error = httpError(config(), 500, { message: "boom" });
    Object.defineProperty(error, "status", {
      get() {
        throw new Error("status getter boom");
      },
    });

    const normalized = await normalize(error);

    expect(normalized.kind).toBe("http");
    expect(normalized.raw).toEqual({ isAxiosError: true });
  });
  it("toErrorText 读取抛错 Proxy / 抛错 message getter 时回落默认文案", () => {
    const proxy = new Proxy(
      {},
      {
        get() {
          throw new Error("getter boom");
        },
      },
    );
    const broken = new Error("x");
    Object.defineProperty(broken, "message", {
      get() {
        throw new Error("message getter boom");
      },
    });

    expect(toErrorText(proxy)).toBe("Request failed, please try again later");
    expect(toErrorText(broken)).toBe("Request failed, please try again later");
  });

  it("__business__ getter 抛错的 Error 归一化为 unknown 而不是透出异常", async () => {
    const error = new Error("boom business");
    Object.defineProperty(error, "__business__", {
      get() {
        throw new Error("flag getter boom");
      },
    });

    const normalized = await normalize(error);

    expect(normalized.kind).toBe("unknown");
    expect(normalized.message).toBe("boom business");
  });

  it("业务错误字段 getter 抛错时回落 unknown 且不抛出", async () => {
    const error = Object.assign(new Error("biz"), { __business__: true });
    Object.defineProperty(error, "code", {
      get() {
        throw new Error("code getter boom");
      },
    });

    const normalized = await normalize(error);

    expect(normalized.kind).toBe("unknown");
  });
});

describe("raw 脱敏", () => {
  const SECRET = "SUPER-SECRET-TOKEN";

  function authedConfig(): InternalAxiosRequestConfig {
    return {
      url: "/demo",
      method: "get",
      headers: {
        Authorization: `Bearer ${SECRET}`,
        Accept: "application/json",
      } as unknown as InternalAxiosRequestConfig["headers"],
    };
  }

  it.each([
    ["http", () => httpError(authedConfig(), 500, { message: "炸了" })],
    [
      "network",
      () => new AxiosError("Network Error", "ERR_NETWORK", authedConfig()),
    ],
    [
      "timeout",
      () => new AxiosError("timeout", "ECONNABORTED", authedConfig()),
    ],
    ["canceled", () => new CanceledError(undefined, authedConfig())],
  ])("%s 分支的 raw 不携带 Authorization", async (kind, make) => {
    const normalized = await normalize(make());

    expect(normalized.kind).toBe(kind);
    expect(JSON.stringify(normalized)).not.toContain(SECRET);
    expect(JSON.stringify(normalized)).not.toContain("Authorization");
    const raw = normalized.raw as {
      config?: unknown;
      request?: unknown;
      response?: { config?: unknown };
    };
    expect(raw.config).toBeUndefined();
    expect(raw.request).toBeUndefined();
    expect(raw.response?.config).toBeUndefined();
    // config 仍可被代码读取，只是不可枚举
    expect(normalized.config).toBeDefined();
    expect(Object.keys(normalized)).not.toContain("config");
  });

  it("HTTP 错误保留 raw.response.data 契约", async () => {
    const body = { message: "服务不可用" };
    const normalized = await normalize(httpError(authedConfig(), 503, body));

    expect(
      (normalized.raw as { response: { data: unknown } }).response.data,
    ).toBe(body);
  });
});
