import { describe, expect, it } from "vitest";
import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import {
  createUnwrapInterceptor,
  isResponseCode,
  type ResponseUnwrapOptions,
} from "../plugins/unwrap";
import { rejectionOf } from "./helpers";

function config(
  overrides: Partial<InternalAxiosRequestConfig> = {},
): InternalAxiosRequestConfig {
  return {
    url: "/demo",
    method: "get",
    headers: {} as InternalAxiosRequestConfig["headers"],
    ...overrides,
  };
}

function response(
  data: unknown,
  overrides: Partial<InternalAxiosRequestConfig> = {},
): AxiosResponse {
  return {
    data,
    status: 200,
    statusText: "OK",
    headers: {},
    config: config(overrides),
  };
}

function unwrapOf(options: ResponseUnwrapOptions = {}) {
  const interceptor = createUnwrapInterceptor(options);
  return async (res: AxiosResponse): Promise<AxiosResponse> =>
    (await interceptor(res)) as AxiosResponse;
}

function capture(run: () => Promise<unknown>): Promise<unknown> {
  return rejectionOf(run());
}

describe("默认信封解码", () => {
  const unwrap = unwrapOf();

  it("code 0 / 200（含字符串）视为成功并替换 data", async () => {
    const zero = await unwrap(
      response({ code: 0, message: "ok", data: { id: 1 } }),
    );
    expect(zero.data).toEqual({ id: 1 });
    expect(zero.envelope).toEqual({ code: 0, message: "ok" });

    const numeric = await unwrap(response({ code: 200, data: "done" }));
    expect(numeric.data).toBe("done");

    const stringZero = await unwrap(response({ code: "0", data: [] }));
    expect(stringZero.data).toEqual([]);

    const stringNumeric = await unwrap(response({ code: "200", data: null }));
    expect(stringNumeric.data).toBeNull();
  });

  it("兼容 CODE / MSG / DATA 大写字段", async () => {
    const res = await unwrap(
      response({ CODE: "200", MSG: "ok", DATA: [1, 2] }),
    );

    expect(res.data).toEqual([1, 2]);
    expect(res.envelope).toEqual({ code: "200", message: "ok" });
  });

  it("envelope 元数据不可枚举，不影响响应结构", async () => {
    const res = await unwrap(response({ code: 0, message: "ok", data: 1 }));

    expect(Object.keys(res)).not.toContain("envelope");
    expect(JSON.parse(JSON.stringify(res))).not.toHaveProperty("envelope");
  });

  it("业务失败：抛带标记的错误，保留 code / message / raw / config", async () => {
    const res = response({
      code: 4001,
      msg: "余额不足",
      data: { balance: 0 },
    });
    const error = (await capture(() => unwrap(res))) as Error & {
      __business__?: boolean;
      code?: unknown;
      raw?: unknown;
      config?: InternalAxiosRequestConfig;
    };

    expect(error.__business__).toBe(true);
    expect(error.code).toBe(4001);
    expect(error.message).toBe("余额不足");
    expect(error.raw).toEqual({
      code: 4001,
      msg: "余额不足",
      data: { balance: 0 },
    });
    expect(error.config).toBe(res.config);
    // config 不可枚举，避免序列化泄露 Authorization
    expect(Object.keys(error)).not.toContain("config");
  });

  it("业务失败文案为空白时使用兜底文案", async () => {
    const error = (await capture(() =>
      unwrap(response({ code: 5000, message: "   " })),
    )) as Error;

    expect(error.message).toBe("Business request failed");
  });

  it("data 为 null 时保留 null，缺省时为 undefined", async () => {
    const withNull = await unwrap(response({ code: 0, data: null }));
    expect(withNull.data).toBeNull();

    const withoutData = await unwrap(response({ code: 0 }));
    expect(withoutData.data).toBeUndefined();
  });

  it("code / message 为 null 时继续尝试候选键，data 的 null 仍是业务值", async () => {
    const res = await unwrap(
      response({
        code: null,
        CODE: 0,
        message: null,
        msg: "ok",
        data: 1,
      }),
    );
    expect(res.data).toBe(1);
    expect(res.envelope).toEqual({ code: 0, message: "ok" });

    const nullData = await unwrap(
      response({ code: 0, data: null, DATA: { fallback: true } }),
    );
    expect(nullData.data).toBeNull();
  });

  it("code / message 为 undefined 时继续尝试候选键", async () => {
    const res = await unwrap(
      response({
        code: undefined,
        CODE: "200",
        message: undefined,
        MSG: "ok",
        data: { id: 2 },
      }),
    );

    expect(res.data).toEqual({ id: 2 });
    expect(res.envelope).toEqual({ code: "200", message: "ok" });
  });

  it("重复处理同一个响应对象不会重复解包", async () => {
    const res = response({ code: 0, data: { id: 1 } });

    const first = await unwrap(res);
    const second = await unwrap(first);

    expect(second).toBe(first);
    expect(second.data).toEqual({ id: 1 });
    expect(second.envelope).toEqual({ code: 0, message: undefined });
  });
});

describe("非信封响应原样透出", () => {
  const unwrap = unwrapOf();

  it.each([
    ["null", null],
    ["数组", [1, 2, 3]],
    ["字符串", "plain text"],
    ["数字", 42],
    ["布尔", true],
    ["无 code 对象", { data: { id: 1 } }],
    ["code 为布尔", { code: true, data: 1 }],
    ["code 为 null", { code: null, data: 1 }],
    ["code 为对象", { code: { value: 0 }, data: 1 }],
  ])("%s 不参与解包", async (_name, body) => {
    const res = await unwrap(response(body));

    expect(res.data).toBe(body);
    expect(res.envelope).toBeUndefined();
  });

  it("二进制 / 流响应跳过解包", async () => {
    const cases: unknown[] = [
      new Blob(["x"], { type: "image/png" }),
      new Uint8Array([1, 2, 3]),
      new Uint8Array([1, 2, 3]).buffer,
      new ReadableStream(),
    ];
    for (const body of cases) {
      const res = await unwrap(response(body));
      expect(res.data).toBe(body);
      expect(res.envelope).toBeUndefined();
    }
  });

  it("声明 responseType 时即使响应体像信封也跳过", async () => {
    for (const responseType of ["blob", "arraybuffer", "stream"] as const) {
      const body = { code: 0, data: "should-stay" };
      const res = await unwrap(response(body, { responseType }));
      expect(res.data).toBe(body);
      expect(res.envelope).toBeUndefined();
    }
  });

  it("skipUnwrap 强制跳过", async () => {
    const body = { code: 0, data: "raw" };
    const res = await unwrap(response(body, { skipUnwrap: true }));

    expect(res.data).toBe(body);
    expect(res.envelope).toBeUndefined();
  });
});

describe("自定义字段与适配器", () => {
  it("字段名支持单个键与候选数组", async () => {
    const unwrap = unwrapOf({
      fields: {
        code: "status",
        message: ["errorMessage", "err"],
        data: ["payload", "result"],
      },
    });

    const res = await unwrap(
      response({
        status: 0,
        err: "ok",
        result: { id: 7 },
      }),
    );

    expect(res.data).toEqual({ id: 7 });
    expect(res.envelope).toEqual({ code: 0, message: "ok" });
  });

  it("自定义 isSuccess 决定成功边界", async () => {
    const unwrap = unwrapOf({ isSuccess: (code) => code === "OK" });

    const ok = await unwrap(response({ code: "OK", data: 1 }));
    expect(ok.data).toBe(1);

    const error = (await capture(() =>
      unwrap(response({ code: "ERR", message: "失败" })),
    )) as Error;
    expect(error.message).toBe("失败");
  });

  it("adapter 返回 null 表示不是信封", async () => {
    const unwrap = unwrapOf({ adapter: () => null });
    const body = { status: 0, payload: 1 };

    const res = await unwrap(response(body));

    expect(res.data).toBe(body);
    expect(res.envelope).toBeUndefined();
  });

  it("adapter 可解码任意结构", async () => {
    const unwrap = unwrapOf({
      adapter: (body) => {
        const raw = body as { state?: string; result?: unknown };
        if (!raw.state) return null;
        return {
          code: raw.state === "ok" ? 0 : 1,
          message: raw.state,
          data: raw.result,
        };
      },
    });

    const ok = await unwrap(response({ state: "ok", result: { id: 1 } }));
    expect(ok.data).toEqual({ id: 1 });
    expect(ok.envelope?.message).toBe("ok");

    const error = (await capture(() =>
      unwrap(response({ state: "fail", result: null })),
    )) as Error;
    expect(error.message).toBe("fail");
  });

  it("adapter 返回非法 code 时明确报错", async () => {
    const unwrap = unwrapOf({
      adapter: () => ({ code: undefined as unknown as number }),
    });

    await expect(unwrap(response({ code: 0 }))).rejects.toThrow(
      "[response-unwrap]",
    );
  });

  it("adapter 自身抛错时原样向上传播", async () => {
    const unwrap = unwrapOf({
      adapter: () => {
        throw new Error("adapter boom");
      },
    });

    await expect(unwrap(response({ code: 0 }))).rejects.toThrow("adapter boom");
  });
});

describe("unwrap 选项脏值兜底", () => {
  it("options 为 null 时使用默认信封", async () => {
    const unwrap = unwrapOf(null as unknown as ResponseUnwrapOptions);
    const res = await unwrap(response({ code: 0, data: "ok" }));

    expect(res.data).toBe("ok");
  });

  it("fields 的 key 类型非法时回落到默认字段", async () => {
    const unwrap = unwrapOf({
      fields: { code: 42 as unknown as string },
    });

    const res = await unwrap(response({ code: 0, data: "ok" }));
    expect(res.data).toBe("ok");
  });

  it("候选键数组里混入非字符串时忽略，不影响后续候选键", async () => {
    const unwrap = unwrapOf({
      fields: { message: [123 as unknown as string, "msg"] },
    });

    await expect(unwrap(response({ code: 1, msg: "失败原因" }))).rejects.toThrow(
      "失败原因",
    );
  });

  it("isSuccess 不是函数时回落到默认成功码", async () => {
    const unwrap = unwrapOf({
      isSuccess: "x" as unknown as ResponseUnwrapOptions["isSuccess"],
    });

    const res = await unwrap(response({ code: 0, data: "ok" }));
    expect(res.data).toBe("ok");
  });

  it("adapter 不是函数时忽略，按默认信封解包", async () => {
    const unwrap = unwrapOf({
      adapter: 1 as unknown as ResponseUnwrapOptions["adapter"],
    });

    const res = await unwrap(response({ code: 0, data: "ok" }));
    expect(res.data).toBe("ok");
  });
});

describe("isResponseCode", () => {
  it("只接受数字与字符串", () => {
    expect(isResponseCode(0)).toBe(true);
    expect(isResponseCode("0")).toBe(true);
    expect(isResponseCode(Number.NaN)).toBe(true);
    expect(isResponseCode(null)).toBe(false);
    expect(isResponseCode(undefined)).toBe(false);
    expect(isResponseCode({})).toBe(false);
    expect(isResponseCode(true)).toBe(false);
  });
});
