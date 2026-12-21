import { describe, expect, it } from "vitest";
import * as helper from "../index";
import type { Oklch, RGB } from "../color";
import {
  adjustBlue,
  adjustGreen,
  adjustLightness,
  adjustRed,
  adjustSaturation,
  colorToHex,
  colorToRgb,
  getContrastRatio,
  getDeltaE,
  getLightness,
  invertColor,
  isValidColor,
  oklchToRgb,
  parseColor,
  rgbToHex,
  rgbToOklch,
} from "../color";

describe("parseColor", () => {
  it("解析 3 / 4 / 6 / 8 位 HEX，可省略 #", () => {
    const red = { r: 1, g: 0, b: 0 };
    expect(parseColor("#f00")).toEqual(red);
    expect(parseColor("f00")).toEqual(red);
    expect(parseColor("#f00f")).toEqual(red); // 4 位 alpha 被忽略
    expect(parseColor("#ff0000")).toEqual(red);
    expect(parseColor("ff0000")).toEqual(red);
    expect(parseColor("#ff000080")).toEqual(red); // 8 位 alpha 被忽略
    expect(parseColor("#ABC")).toEqual({
      r: 170 / 255,
      g: 187 / 255,
      b: 204 / 255,
    });
  });

  it("HEX 忽略首尾空白且大小写不敏感", () => {
    expect(parseColor("  #FF0000  ")).toEqual({ r: 1, g: 0, b: 0 });
  });

  it("解析 rgb() / rgba()，兼容逗号、空格与斜杠", () => {
    expect(parseColor("rgb(255, 0, 0)")).toEqual({ r: 1, g: 0, b: 0 });
    expect(parseColor("rgba(255,0,0,0.5)")).toEqual({ r: 1, g: 0, b: 0 });
    expect(parseColor("RGB(0 0 255)")).toEqual({ r: 0, g: 0, b: 1 });
    expect(parseColor("rgb(255 0 0 / 50%)")).toEqual({ r: 1, g: 0, b: 0 });
    expect(parseColor("rgb( 255 , 0 , 0 )")).toEqual({ r: 1, g: 0, b: 0 });
  });

  it("支持百分比、指数写法并钳制越界通道", () => {
    expect(parseColor("rgb(100%, 0%, 50%)")).toEqual({ r: 1, g: 0, b: 0.5 });
    expect(parseColor("rgb(300, -20, 0)")).toEqual({ r: 1, g: 0, b: 0 });
    expect(parseColor("rgb(150%, -10%, 0%)")).toEqual({ r: 1, g: 0, b: 0 });
    expect(parseColor("rgb(1e2, 0, 0)")!.r).toBeCloseTo(100 / 255, 6);
  });

  it("非法输入返回 null", () => {
    const invalid: unknown[] = [
      "",
      "   ",
      "#",
      "#12345", // 5 位
      "#1234567", // 7 位
      "#gg0000",
      "rgb(1,2)",
      "rgb(1,2,3,4,5)", // 分量超过 3 通道 + alpha
      "rgb()",
      "rgb(a, b, c)",
      "rgb(12px, 0, 0)", // 带单位
      "rgb(0x10, 0, 0)", // 十六进制
      "rgba(255, 0, 0, abc)", // 非法 alpha
      "hsl(0, 100%, 50%)",
      "transparent",
      123,
      null,
      undefined,
      {},
      [],
      Symbol("color"),
    ];
    for (const value of invalid) {
      expect(parseColor(value)).toBeNull();
    }
  });
});

describe("isValidColor", () => {
  it("与 parseColor 结果一致", () => {
    expect(isValidColor("#fff")).toBe(true);
    expect(isValidColor("rgb(1,2,3)")).toBe(true);
    expect(isValidColor("nope")).toBe(false);
    expect(isValidColor("")).toBe(false);
  });

  it("非字符串输入返回 false，不抛错", () => {
    expect(isValidColor(123 as unknown as string)).toBe(false);
    expect(isValidColor(null as unknown as string)).toBe(false);
  });
});

describe("colorToRgb / colorToHex", () => {
  it("转换合法颜色", () => {
    expect(colorToRgb("#ff0000")).toEqual({ r: 255, g: 0, b: 0 });
    expect(colorToRgb("rgb(0, 128, 255)")).toEqual({ r: 0, g: 128, b: 255 });
    expect(colorToHex("#ABC")).toBe("#aabbcc");
    expect(colorToHex("rgb(255, 0, 0)")).toBe("#ff0000");
  });

  it("非法颜色使用字符串兜底", () => {
    expect(colorToRgb("nope", "#00ff00")).toEqual({ r: 0, g: 255, b: 0 });
    expect(colorToHex("nope", "#00ff00")).toBe("#00ff00");
  });

  it("非法颜色使用 RGB 对象兜底（0-255）", () => {
    expect(colorToRgb("nope", { r: 1, g: 2, b: 3 })).toEqual({ r: 1, g: 2, b: 3 });
    expect(colorToHex("nope", { r: 255, g: 0, b: 128 })).toBe("#ff0080");
  });

  it("兜底值自身非法时回退到黑色", () => {
    expect(colorToRgb("nope", "also-nope")).toEqual({ r: 0, g: 0, b: 0 });
    expect(colorToRgb("nope")).toEqual({ r: 0, g: 0, b: 0 });
    expect(colorToHex("nope", "also-nope")).toBe("#000000");
    expect(colorToHex("nope")).toBe("#000000");
  });
});

describe("rgbToHex", () => {
  it("序列化为小写 #rrggbb 并四舍五入", () => {
    expect(rgbToHex({ r: 1, g: 0, b: 0 })).toBe("#ff0000");
    expect(rgbToHex({ r: 0.5, g: 0.5, b: 0.5 })).toBe("#808080");
    expect(rgbToHex({ r: 0.2, g: 0.4, b: 0.6 })).toBe("#336699");
  });

  it("钳制越界分量", () => {
    expect(rgbToHex({ r: -1, g: 2, b: 0.5 })).toBe("#00ff80");
    expect(rgbToHex({ r: 255, g: 0, b: 0 })).toBe("#ff0000");
  });

  it("非有限数值走 fallback，不输出非法字符", () => {
    expect(rgbToHex({ r: NaN, g: Infinity, b: -Infinity })).toBe("#000000");
    expect(rgbToHex({ r: NaN, g: 0.5, b: 0 })).toBe("#000000");
    expect(rgbToHex({ r: NaN, g: 0.5, b: 0 }, "#00ff00")).toBe("#00ff00");
  });
});

describe("rgbToOklch / oklchToRgb", () => {
  it("关键色相与色度符合 CSS Color 4 参考值", () => {
    const red = rgbToOklch({ r: 1, g: 0, b: 0 });
    expect(red.l).toBeCloseTo(0.627955, 5);
    expect(red.c).toBeCloseTo(0.257683, 5);
    expect(red.h).toBeCloseTo(29.233885, 4);

    const blue = rgbToOklch({ r: 0, g: 0, b: 1 });
    expect(blue.l).toBeCloseTo(0.452014, 5);
    expect(blue.c).toBeCloseTo(0.313214, 5);
    expect(blue.h).toBeCloseTo(264.052021, 4);

    const green = rgbToOklch({ r: 0, g: 1, b: 0 });
    expect(green.l).toBeCloseTo(0.86644, 5);
    expect(green.c).toBeCloseTo(0.294827, 5);
    expect(green.h).toBeCloseTo(142.495339, 4);
  });

  it("黑白灰的亮度边界", () => {
    expect(rgbToOklch({ r: 0, g: 0, b: 0 }).l).toBeCloseTo(0, 6);
    expect(rgbToOklch({ r: 1, g: 1, b: 1 }).l).toBeCloseTo(1, 6);
    const gray = rgbToOklch({ r: 0.5, g: 0.5, b: 0.5 });
    expect(gray.l).toBeCloseTo(0.598181, 5);
    expect(gray.c).toBeLessThan(1e-6);
  });

  it("OKLCH 往返不损失 8-bit 精度", () => {
    const colors = [
      "#ff0000",
      "#00ff00",
      "#0000ff",
      "#123456",
      "#fedcba",
      "#808080",
      "#ffffff",
      "#000000",
      "#7f3fbf",
      "#00ffff",
      "#ff00ff",
    ];
    for (const color of colors) {
      const parsed = parseColor(color)!;
      expect(rgbToHex(oklchToRgb(rgbToOklch(parsed)))).toBe(color);
    }
  });

  it("oklchToRgb 输出钳制到 [0,1]", () => {
    const outOfGamut = oklchToRgb({ l: 0.5, c: 0.4, h: 0 });
    for (const v of [outOfGamut.r, outOfGamut.g, outOfGamut.b]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(oklchToRgb({ l: 2, c: 0, h: 0 })).toEqual({ r: 1, g: 1, b: 1 });
  });
});

describe("adjustLightness", () => {
  it("+100 / -100 触及纯白与纯黑", () => {
    for (const color of ["#ff0000", "#00ff00", "#0000ff", "#123456"]) {
      expect(adjustLightness(color, 100)).toBe("#ffffff");
      expect(adjustLightness(color, -100)).toBe("#000000");
    }
  });

  it("amount 为 0 时保持原色", () => {
    for (const color of ["#ff0000", "#123456", "#808080", "#ffffff"]) {
      expect(adjustLightness(color, 0)).toBe(color);
    }
  });

  it("按 direction 变亮 / 变暗", () => {
    expect(adjustLightness("#ff0000", 50)).toBe("#ffa191");
    expect(adjustLightness("#ff0000", -50)).toBe("#690000");
    expect(getLightness(adjustLightness("#335577", 30))).toBeGreaterThan(
      getLightness("#335577"),
    );
    expect(getLightness(adjustLightness("#335577", -30))).toBeLessThan(
      getLightness("#335577"),
    );
  });

  it("超范围 amount 收敛到 ±100，NaN 视为 0", () => {
    expect(adjustLightness("#ff0000", 150)).toBe("#ffffff");
    expect(adjustLightness("#ff0000", -150)).toBe("#000000");
    expect(adjustLightness("#ff0000", NaN)).toBe("#ff0000");
    expect(adjustLightness("#ff0000", Infinity)).toBe("#ff0000");
  });

  it("无效颜色返回兜底值", () => {
    expect(adjustLightness("nope", 50, "#123456")).toBe("#123456");
    expect(adjustLightness("nope", 50, { r: 255, g: 0, b: 0 })).toBe("#ff0000");
    expect(adjustLightness("nope", 50)).toBe("#000000");
    expect(adjustLightness("nope", 50, "also-nope")).toBe("#000000");
  });
});

describe("adjustSaturation", () => {
  it("-100 去色为同亮度灰色", () => {
    expect(adjustSaturation("#ff0000", -100)).toBe("#888888");
    expect(rgbToOklch(parseColor(adjustSaturation("#ff0000", -100))!).c).toBeLessThan(
      1e-6,
    );
  });

  it("已饱和的主色增色不会漂移", () => {
    expect(adjustSaturation("#ff0000", 100)).toBe("#ff0000");
    expect(adjustSaturation("#00ff00", 100)).toBe("#00ff00");
    // 回归：纯蓝色相在 OKLCH 中沿 C 轴非单调，不能被误降到低饱和区。
    // local MINDE 允许 ≤ JND 的量化微调，因此用感知色差而不是逐位相等断言。
    for (const amount of [100, 50]) {
      const result = adjustSaturation("#0000ff", amount);
      expect(getDeltaE("#0000ff", result)!).toBeLessThan(0.2);
    }
    expect(adjustSaturation("#0000ff", 1)).toBe("#0000ff");
  });

  it("提升低饱和颜色的色度，并保持 L/H 稳定", () => {
    const before = rgbToOklch(parseColor("#335577")!);
    const result = adjustSaturation("#335577", 50);
    const after = rgbToOklch(parseColor(result)!);
    expect(after.c).toBeGreaterThan(before.c);
    // local MINDE 只收缩 C；8-bit 量化会让低饱和颜色的 H 有数度抖动
    expect(Math.abs(after.l - before.l)).toBeLessThan(0.02);
    expect(Math.abs(after.h - before.h)).toBeLessThan(10);
    expect(result).toBe("#0052a5");
  });

  it("无彩色无法增饱和，保持原色", () => {
    expect(adjustSaturation("#808080", 100)).toBe("#808080");
    expect(adjustSaturation("#808080", 50)).toBe("#808080");
    expect(adjustSaturation("#808080", -100)).toBe("#808080");
    expect(adjustSaturation("#ffffff", 100)).toBe("#ffffff");
    expect(adjustSaturation("#000000", 100)).toBe("#000000");
    // 纯白 / 纯黑在 L 两端，降饱和仍保持原色
    expect(adjustSaturation("#ffffff", -50)).toBe("#ffffff");
    expect(adjustSaturation("#000000", -50)).toBe("#000000");
  });

  it("amount 为 0 / NaN 时保持原色", () => {
    expect(adjustSaturation("#335577", 0)).toBe("#335577");
    expect(adjustSaturation("#335577", NaN)).toBe("#335577");
  });

  it("无效颜色返回兜底值", () => {
    expect(adjustSaturation("nope", 50, "#123456")).toBe("#123456");
    expect(adjustSaturation("nope", 50)).toBe("#000000");
  });
});

describe("adjustRed / adjustGreen / adjustBlue", () => {
  it("分别只调整单个通道", () => {
    expect(adjustRed("#808080", 100)).toBe("#ff8080");
    expect(adjustRed("#808080", -100)).toBe("#008080");
    expect(adjustGreen("#808080", 100)).toBe("#80ff80");
    expect(adjustGreen("#808080", -100)).toBe("#800080");
    expect(adjustBlue("#808080", 100)).toBe("#8080ff");
    expect(adjustBlue("#808080", -100)).toBe("#808000");
  });

  it("amount 为 0 / NaN 时保持原色", () => {
    expect(adjustRed("#123456", 0)).toBe("#123456");
    expect(adjustGreen("#123456", NaN)).toBe("#123456");
    expect(adjustBlue("#123456", Infinity)).toBe("#123456");
  });

  it("无效颜色返回兜底值", () => {
    expect(adjustRed("nope", 50, "#00ff00")).toBe("#00ff00");
    expect(adjustGreen("nope", 50, { r: 0, g: 0, b: 255 })).toBe("#0000ff");
    expect(adjustBlue("nope", 50)).toBe("#000000");
  });
});

describe("getLightness", () => {
  it("黑白为 0 / 100，主色为 OKLab L 的百分比", () => {
    expect(getLightness("#000000")).toBe(0);
    expect(getLightness("#ffffff")).toBe(100);
    expect(getLightness("#808080")).toBe(60);
    expect(getLightness("#ff0000")).toBe(63);
    expect(getLightness("#00ff00")).toBe(87);
    expect(getLightness("#0000ff")).toBe(45);
  });

  it("无效颜色返回兜底值，非有限兜底归零", () => {
    expect(getLightness("nope")).toBe(0);
    expect(getLightness("nope", 42)).toBe(42);
    expect(getLightness("nope", NaN)).toBe(0);
    expect(getLightness("nope", Infinity)).toBe(0);
  });
});

describe("invertColor", () => {
  it("逐通道取补", () => {
    expect(invertColor("#000000")).toBe("#ffffff");
    expect(invertColor("#ffffff")).toBe("#000000");
    expect(invertColor("#123456")).toBe("#edcba9");
  });

  it("两次取补回到原色", () => {
    for (const color of ["#123456", "#ff0000", "#808080", "#abcdef"]) {
      expect(invertColor(invertColor(color))).toBe(color);
    }
  });

  it("无效颜色返回兜底值", () => {
    expect(invertColor("nope", "#00ff00")).toBe("#00ff00");
    expect(invertColor("nope", { r: 0, g: 0, b: 255 })).toBe("#0000ff");
    expect(invertColor("nope")).toBe("#000000");
  });
});

describe("getContrastRatio", () => {
  it("黑白对比度为 21，同色为 1", () => {
    expect(getContrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 6);
    expect(getContrastRatio("#ff0000", "#ff0000")).toBeCloseTo(1, 6);
  });

  it("与参数顺序无关，且支持不同写法", () => {
    const a = getContrastRatio("#777777", "#ffffff");
    expect(a).toBeCloseTo(4.478089, 5);
    expect(getContrastRatio("#ffffff", "#777777")!).toBeCloseTo(a!, 10);
    expect(getContrastRatio("#777", "rgb(255,255,255)")!).toBeCloseTo(a!, 10);
  });

  it("任一颜色无效返回 null", () => {
    expect(getContrastRatio("nope", "#ffffff")).toBeNull();
    expect(getContrastRatio("#ffffff", "nope")).toBeNull();
  });
});

describe("getDeltaE", () => {
  it("同色色差为 0", () => {
    expect(getDeltaE("#ff0000", "#ff0000")).toBe(0);
    expect(getDeltaE("#123456", "#123456")).toBe(0);
  });

  it("白黑色差接近 100，相近颜色小于 1", () => {
    expect(getDeltaE("#ffffff", "#000000")!).toBeCloseTo(100, 4);
    expect(getDeltaE("#ff0000", "#ff0101")!).toBeCloseTo(0.082924, 4);
  });

  it("对称", () => {
    const pairs = [
      ["#ff0000", "#00ff00"],
      ["#0000ff", "#ffffff"],
      ["#123456", "#fedcba"],
      ["#ff00e0", "#ff3000"],
    ] as const;
    for (const [a, b] of pairs) {
      expect(getDeltaE(a, b)!).toBeCloseTo(getDeltaE(b, a)!, 10);
    }
  });

  it("跨 0°/360° 色相的回归基准", () => {
    // 该色对触发平均色相角 ≥ 360 的分支，修复前 RT 项存在偏差
    expect(getDeltaE("#ff00e0", "#ff3000")!).toBeCloseTo(41.433555, 4);
  });

  it("任一颜色无效返回 null", () => {
    expect(getDeltaE("nope", "#ffffff")).toBeNull();
    expect(getDeltaE("#ffffff", "nope")).toBeNull();
  });
});

describe("入参类型兜底与 fallback", () => {
  it("rgbToHex 对非法 RGB 返回 fallback", () => {
    expect(rgbToHex(null as unknown as RGB)).toBe("#000000");
    expect(rgbToHex(undefined as unknown as RGB)).toBe("#000000");
    expect(rgbToHex({} as RGB)).toBe("#000000");
    expect(rgbToHex(null as unknown as RGB, "#123456")).toBe("#123456");
    expect(rgbToHex(null as unknown as RGB, "nope")).toBe("#000000");
    // 合法输入忽略 fallback
    expect(rgbToHex({ r: 0, g: 0, b: 0 }, "#123456")).toBe("#000000");
  });

  it("rgbToOklch 对非法 RGB 返回 fallback", () => {
    expect(rgbToOklch(null as unknown as RGB)).toEqual({ l: 0, c: 0, h: 0 });
    expect(rgbToOklch({} as RGB, { l: 0.5, c: 0.1, h: 120 })).toEqual({
      l: 0.5,
      c: 0.1,
      h: 120,
    });
    // fallback 自身非法时回退到黑色
    expect(rgbToOklch(null as unknown as RGB, {} as Oklch)).toEqual({
      l: 0,
      c: 0,
      h: 0,
    });
  });

  it("oklchToRgb 对非法 OKLCH 返回 fallback", () => {
    expect(oklchToRgb(null as unknown as Oklch)).toEqual({ r: 0, g: 0, b: 0 });
    expect(oklchToRgb({} as Oklch, "#00ff00")).toEqual({ r: 0, g: 255, b: 0 });
    expect(oklchToRgb(null as unknown as Oklch, { r: 1, g: 2, b: 3 })).toEqual({
      r: 1,
      g: 2,
      b: 3,
    });
  });

  it("字符串入口对非字符串输入同样走 fallback", () => {
    expect(colorToRgb(null as unknown as string, "#00ff00")).toEqual({
      r: 0,
      g: 255,
      b: 0,
    });
    expect(colorToHex(123 as unknown as string, "#00ff00")).toBe("#00ff00");
    expect(invertColor(null as unknown as string, "#00ff00")).toBe("#00ff00");
    expect(adjustLightness(null as unknown as string, 50, "#00ff00")).toBe(
      "#00ff00",
    );
    expect(adjustSaturation(null as unknown as string, 50, "#00ff00")).toBe(
      "#00ff00",
    );
    expect(adjustRed(null as unknown as string, 50, "#00ff00")).toBe("#00ff00");
    expect(getLightness(null as unknown as string, 42)).toBe(42);
  });

  it("amount 为 Symbol 等不可转换值时保持原色", () => {
    const sym = Symbol("amount") as unknown as number;
    expect(adjustLightness("#ff0000", sym)).toBe("#ff0000");
    expect(adjustSaturation("#ff0000", sym)).toBe("#ff0000");
    expect(adjustRed("#ff0000", sym)).toBe("#ff0000");
  });

  it("Object.create(null) / Symbol 等极端入参走兜底", () => {
    const bare = Object.create(null) as Record<string, unknown>;
    expect(parseColor(bare)).toBeNull();
    expect(isValidColor(bare)).toBe(false);
    expect(rgbToHex(bare as unknown as RGB)).toBe("#000000");
    expect(rgbToOklch(bare as unknown as RGB)).toEqual({ l: 0, c: 0, h: 0 });
    expect(oklchToRgb(bare as unknown as Oklch)).toEqual({ r: 0, g: 0, b: 0 });
    expect(colorToRgb(Symbol("c") as unknown as string, "#00ff00")).toEqual({
      r: 0,
      g: 255,
      b: 0,
    });
    expect(getContrastRatio(Symbol("a") as unknown as string, "#fff")).toBeNull();
    expect(getDeltaE("#fff", Symbol("b") as unknown as string)).toBeNull();
  });

  it("已撤销的 Proxy 与抛错 getter 不会抛原生错误", () => {
    const { proxy, revoke } = Proxy.revocable({ r: 1, g: 2, b: 3 }, {});
    revoke();

    expect(() => rgbToOklch(proxy as unknown as RGB)).not.toThrow();
    expect(rgbToOklch(proxy as unknown as RGB)).toEqual({ l: 0, c: 0, h: 0 });
    expect(() => oklchToRgb(proxy as unknown as Oklch)).not.toThrow();
    expect(oklchToRgb(proxy as unknown as Oklch)).toEqual({ r: 0, g: 0, b: 0 });
    expect(() => rgbToHex(proxy as unknown as RGB)).not.toThrow();
    expect(rgbToHex(proxy as unknown as RGB)).toBe("#000000");

    const getterThrows = Object.defineProperty({ g: 0, b: 0 }, "r", {
      get() {
        throw new Error("getter boom");
      },
    });
    expect(() => rgbToOklch(getterThrows as unknown as RGB)).not.toThrow();
    expect(rgbToOklch(getterThrows as unknown as RGB)).toEqual({
      l: 0,
      c: 0,
      h: 0,
    });
  });

  it("对比度与色差的 fallback 只接受有限数值", () => {
    expect(getContrastRatio("nope", "#ffffff", 1)).toBe(1);
    expect(getContrastRatio("nope", "#ffffff", 42)).toBe(42);
    expect(getContrastRatio("nope", "#ffffff", NaN)).toBeNull();
    expect(getContrastRatio("nope", "#ffffff", Infinity)).toBeNull();
    expect(getDeltaE("nope", "#ffffff", 0)).toBe(0);
    expect(getDeltaE("nope", "#ffffff", 12.5)).toBe(12.5);
    expect(getDeltaE("nope", "#ffffff", NaN)).toBeNull();
  });

  it("对象 fallback 非法或字段读取抛错时回退默认值", () => {
    expect(colorToRgb("nope", {} as unknown as RGB)).toEqual({
      r: 0,
      g: 0,
      b: 0,
    });
    expect(colorToHex("nope", {} as unknown as RGB)).toBe("#000000");
    expect(oklchToRgb(null as unknown as Oklch, {} as unknown as RGB)).toEqual({
      r: 0,
      g: 0,
      b: 0,
    });
    expect(rgbToHex(null as unknown as RGB, {} as unknown as RGB)).toBe(
      "#000000",
    );

    // isRGB 首次读取通过、规范化时第二次读取抛错
    let reads = 0;
    const flaky = Object.defineProperties(
      {},
      {
        r: {
          get() {
            reads += 1;
            if (reads > 1) throw new Error("r boom");
            return 1;
          },
        },
        g: { value: 2 },
        b: { value: 3 },
      },
    ) as unknown as RGB;
    expect(() => colorToRgb("nope", flaky)).not.toThrow();
    expect(colorToRgb("nope", flaky)).toEqual({ r: 0, g: 0, b: 0 });

    // isOklch 首次读取通过、复制 fallback 时再次读取抛错
    let lReads = 0;
    const flakyOklch = Object.defineProperties(
      {},
      {
        l: {
          get() {
            lReads += 1;
            if (lReads > 1) throw new Error("l boom");
            return 0.5;
          },
        },
        c: { value: 0.1 },
        h: { value: 120 },
      },
    ) as unknown as Oklch;
    expect(() => rgbToOklch(null as unknown as RGB, flakyOklch)).not.toThrow();
    expect(rgbToOklch(null as unknown as RGB, flakyOklch)).toEqual({
      l: 0,
      c: 0,
      h: 0,
    });
  });
});

describe("包入口导出", () => {
  it("颜色工具从 @vueboot/helper 主入口可用", () => {
    expect(helper.parseColor("#fff")).toEqual({ r: 1, g: 1, b: 1 });
    const expected = [
      "isValidColor",
      "colorToRgb",
      "colorToHex",
      "rgbToHex",
      "rgbToOklch",
      "oklchToRgb",
      "adjustLightness",
      "adjustSaturation",
      "adjustRed",
      "adjustGreen",
      "adjustBlue",
      "getLightness",
      "invertColor",
      "getContrastRatio",
      "getDeltaE",
    ] as const;
    for (const name of expected) {
      expect(typeof helper[name]).toBe("function");
    }
  });
});
describe("颜色转换极大数值兜底（1.1.0）", () => {
  it("rgbToOklch 溢出时返回 fallback 而不是 NaN", () => {
    expect(rgbToOklch({ r: 1e200, g: 0, b: 0 })).toEqual({
      l: 0,
      c: 0,
      h: 0,
    });
    expect(
      rgbToOklch({ r: 1e200, g: 0, b: 0 }, { l: 1, c: 2, h: 3 }),
    ).toEqual({ l: 1, c: 2, h: 3 });
  });

  it("oklchToRgb 溢出时返回 fallback（含字符串 fallback）", () => {
    expect(oklchToRgb({ l: 1e308, c: 1, h: 0 })).toEqual({
      r: 0,
      g: 0,
      b: 0,
    });
    expect(oklchToRgb({ l: 1e308, c: 1, h: 0 }, "#00ff00")).toEqual({
      r: 0,
      g: 255,
      b: 0,
    });
  });
});
