/* ============================================================
 *  零依赖颜色工具函数
 *
 *  输入范围
 *  - HEX：3/4/6/8 位，可省略 #；4/8 位的 alpha 会被忽略
 *  - rgb() / rgba()：0-255 或百分比，兼容逗号/空格/斜杠分隔
 *  - 不支持命名色、hsl()、transparent（与 Color.js / culori 的完整
 *    CSS 解析不同，保持零依赖与固定体积）
 *
 *  色彩空间
 *  - sRGB ↔ OKLab ↔ OKLCH：矩阵取自 Ottosson 2020，与 CSS Color 4 一致
 *  - sRGB ↔ CIELAB（D65）：用于 CIEDE2000 色差
 *  - 内部通道统一归一化到 [0, 1]，公开 RGB 接口为 0-255
 *
 *  色域映射
 *  - 采用 CSS Color 4 的 local MINDE 二分（与 culori `toGamut`、
 *    Color.js `toGamutCSS` 同源）：保持 L/H，二分收缩 C，
 *    以 ΔEOK ≤ 0.02 作为"感知可接受"的停止条件。
 *  - 与纯 in-gamut 二分不同，它能跨过 sRGB 在 OKLCH 中的非凸边界
 *    （典型如纯蓝色相），不会把高饱和颜色错误降到低饱和区。
 *
 *  约定
 *  - 所有 adjust* / invertColor / colorToHex 均输出 6 位小写 HEX，
 *    **alpha 会被丢弃**（color2k 的 toHex 会保留 #rrggbbaa）
 *  - 无效颜色走 fallback 参数，而不是抛错（color2k 抛 ColorError）
 * ============================================================ */

export interface RGB {
  r: number;
  g: number;
  b: number;
}
export interface Oklch {
  l: number;
  c: number;
  h: number;
}
export type ColorFallback = RGB | string;

/**
 * 数值钳制到 [min, max]，默认 [0, 1]。
 * 对 NaN 不做特殊处理（会传播），调用方需保证输入有限。
 */
const clamp = (v: number, min = 0, max = 1): number =>
  Math.min(max, Math.max(min, v));

/* ============================================================
 *  1. 颜色解析
 * ============================================================ */

/** CSS 数字文法：整数 / 小数 / 指数，允许正负号；不接受单位与十六进制 */
const CSS_NUMBER = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i;

/**
 * 解析颜色字符串为 sRGB 对象（通道 0~1）。
 *
 * 支持：
 * - HEX：3/4/6/8 位，可省略 `#`，大小写不敏感；
 * - `rgb()` / `rgba()`：0-255 或百分比，兼容逗号、空格与斜杠分隔，
 *   例如 `rgb(255, 0, 0)`、`rgb(255 0 0 / 50%)`。通道必须是完整的
 *   CSS 数字（支持小数与指数），`12px` / `0x10` 等带单位或十六进制写法返回 `null`。
 *
 * 不支持：命名色、`hsl()`、`transparent`、`color()` 等 CSS 格式。
 * 越界通道会被钳制（`rgb(300, -10, 0)` → 红）；alpha 只校验格式、
 * 不参与计算结果。
 * 解析失败（含非字符串、空串、非法长度、非法数字或 alpha）返回 `null`，不抛错。
 */
export function parseColor(input: unknown): RGB | null {
  if (typeof input !== "string") return null;
  const str = input.trim();
  if (!str) return null;

  // ---- HEX 分支 ----
  const hexMatch = /^#?([0-9a-fA-F]+)$/.exec(str);
  if (hexMatch) {
    let hex = hexMatch[1]!;
    // 3 位(#rgb) / 4 位(#rgba) 展开为 6 位 / 8 位
    if (hex.length === 3 || hex.length === 4) {
      hex = hex
        .split("")
        .map((c) => c + c)
        .join("");
    }
    // 仅接受 6 位(RGB) 与 8 位(RGBA)，其余长度视为非法
    if (hex.length !== 6 && hex.length !== 8) return null;
    return {
      r: parseInt(hex.slice(0, 2), 16) / 255,
      g: parseInt(hex.slice(2, 4), 16) / 255,
      b: parseInt(hex.slice(4, 6), 16) / 255,
    };
  }

  // ---- rgb() / rgba() 分支 ----
  const rgbMatch = /^rgba?\(([^)]*)\)$/i.exec(str);
  if (rgbMatch) {
    // 兼容逗号、空格、斜杠分隔（含 CSS4 语法 rgb(r g b / a)）
    const parts = rgbMatch[1]!.split(/[\s,/]+/).filter(Boolean);
    // CSS 只允许 3 个通道 + 可选 alpha；多余分量视为非法
    if (parts.length < 3 || parts.length > 4) return null;

    const channels = parts.slice(0, 3).map((token) => {
      const t = token.trim();
      if (!t) return null;
      const isPct = t.endsWith("%");
      // 去掉百分号后必须是完整 CSS 数字，拒绝 "12px" / "0x10" 等
      const numeric = isPct ? t.slice(0, -1) : t;
      if (!CSS_NUMBER.test(numeric)) return null;
      const num = Number(numeric);
      // 百分比映射到 [0,1]；绝对数值按 0-255 映射到 [0,1]
      const normalized = isPct ? num / 100 : num / 255;
      return clamp(normalized);
    });

    if (channels.some((c) => c === null)) return null;
    // 第 4 个分量是 alpha：本函数忽略它，但非法写法仍应拒绝
    if (parts.length === 4) {
      const alpha = parts[3]!;
      const numeric = alpha.endsWith("%")
        ? alpha.slice(0, -1)
        : alpha;
      if (!CSS_NUMBER.test(numeric)) return null;
    }
    return { r: channels[0]!, g: channels[1]!, b: channels[2]! };
  }

  return null;
}

/* ============================================================
 *  2. sRGB ↔ OKLab ↔ OKLCH
 *  矩阵来自 Ottosson 2020，与 CSS Color 4 规范一致
 * ============================================================ */

/**
 * sRGB 分量线性化（去除 gamma 编码）。
 * 断点 0.04045 来自 IEC 61966-2-1；WCAG 使用的是 0.03928，见
 * {@link relativeLuminance}，两者不可混用。
 */
function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** 线性分量 → sRGB（施加 gamma 编码），与 {@link srgbToLinear} 互逆 */
function linearToSrgb(c: number): number {
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/**
 * sRGB → OKLab（Ottosson 2020）。
 * 输入允许越界通道：用于色域映射时比较"未 clip 的候选"与 clip 后颜色。
 * 与 culori / Color.js 使用同一组矩阵系数。
 */
function rgbToOklab(rgb: RGB): { L: number; a: number; b: number } {
  const r = srgbToLinear(rgb.r);
  const g = srgbToLinear(rgb.g);
  const b = srgbToLinear(rgb.b);

  // 线性 sRGB → LMS（锥体响应近似）
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  // 立方根压缩，再投影到 OKLab
  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  return {
    L: 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    a: 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  };
}

/**
 * OKLab → sRGB（逆变换，**不钳制**）。
 * 保留越界分量供色域判定使用；需要合法输出时请用 {@link oklchToRgb}。
 */
function oklabToRgbRaw(lab: { L: number; a: number; b: number }): RGB {
  const l_ = lab.L + 0.3963377774 * lab.a + 0.2158037573 * lab.b;
  const m_ = lab.L - 0.1055613458 * lab.a - 0.0638541728 * lab.b;
  const s_ = lab.L - 0.0894841775 * lab.a - 1.291485548 * lab.b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const b = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  return {
    r: linearToSrgb(r),
    g: linearToSrgb(g),
    b: linearToSrgb(b),
  };
}

/** OKLab → sRGB（逆变换；输出钳制到 [0,1]） */
function oklabToRgb(lab: { L: number; a: number; b: number }): RGB {
  const raw = oklabToRgbRaw(lab);
  return {
    r: clamp(raw.r),
    g: clamp(raw.g),
    b: clamp(raw.b),
  };
}

/** OKLCH → OKLab（极坐标转直角坐标） */
function oklchToOklab(oklch: Oklch): { L: number; a: number; b: number } {
  const hr = (oklch.h * Math.PI) / 180;
  return {
    L: oklch.l,
    a: oklch.c * Math.cos(hr),
    b: oklch.c * Math.sin(hr),
  };
}

/** OKLCH → sRGB（不钳制，供色域映射内部使用） */
function oklchToRgbRaw(oklch: Oklch): RGB {
  return oklabToRgbRaw(oklchToOklab(oklch));
}

/**
 * sRGB → OKLCH（L: 0~1，C: 0~0.4+，H: 0~360）。
 *
 * - 输入必须是 `{ r, g, b }` 且三通道均为有限数值，否则返回 `fallback`；
 * - 预期通道范围为 [0,1]；越界输入会得到越界的 L/C（函数不钳制）；
 * - 无彩色（C ≈ 0）的 H 由 `atan2(0, 0)` 得到 0，没有色彩学意义。
 *
 * @param fallback 非法输入时返回的值，默认黑色 `{ l: 0, c: 0, h: 0 }`
 */
function resolveOklchFallback(fallback: unknown): Oklch {
  if (!isOklch(fallback)) return { l: 0, c: 0, h: 0 };
  try {
    return { l: fallback.l, c: fallback.c, h: fallback.h };
  } catch {
    // 两次读取之间抛错的 getter / 已撤销的 Proxy
    return { l: 0, c: 0, h: 0 };
  }
}

export function rgbToOklch(
  rgb: RGB,
  fallback: Oklch = { l: 0, c: 0, h: 0 },
): Oklch {
  if (!isRGB(rgb)) {
    return resolveOklchFallback(fallback);
  }
  const lab = rgbToOklab(rgb);
  const c = Math.sqrt(lab.a * lab.a + lab.b * lab.b);
  let h = (Math.atan2(lab.b, lab.a) * 180) / Math.PI;
  if (h < 0) h += 360;
  const result = { l: lab.L, c, h };
  // 极大有限输入在 gamma / 立方根 / 矩阵运算中可能溢出为 Infinity - Infinity → NaN，
  // 输出非有限值时走 fallback，保证调用方不会拿到 NaN（1.1.0）
  if (
    !Number.isFinite(result.l) ||
    !Number.isFinite(result.c) ||
    !Number.isFinite(result.h)
  ) {
    return resolveOklchFallback(fallback);
  }
  return result;
}

/**
 * OKLCH → sRGB（输出钳制到 [0,1]）。
 *
 * - 输入必须是 `{ l, c, h }` 且三通道均为有限数值，否则返回 `fallback`；
 * - 超色域的 C 会被逐通道截断；需要保持色相时应先做感知色域映射
 *   （内部 {@link clampOklchToSrgb}）。
 *
 * @param fallback 非法输入时返回的 0-255 RGB 或颜色字符串，
 *                 默认黑色 `{ r: 0, g: 0, b: 0 }`
 */
export function oklchToRgb(
  oklch: Oklch,
  fallback: ColorFallback = { r: 0, g: 0, b: 0 },
): RGB {
  if (!isOklch(oklch)) {
    return toPublicRgb(resolveRGBFallback(fallback, { r: 0, g: 0, b: 0 }));
  }
  const result = oklabToRgb(oklchToOklab(oklch));
  // 极大有限输入可能溢出为 NaN（Infinity - Infinity）：走 fallback，保证输出有限（1.1.0）
  if (
    !Number.isFinite(result.r) ||
    !Number.isFinite(result.g) ||
    !Number.isFinite(result.b)
  ) {
    return toPublicRgb(resolveRGBFallback(fallback, { r: 0, g: 0, b: 0 }));
  }
  return result;
}

/* ============================================================
 *  3. 色域映射
 * ============================================================ */

/**
 * sRGB 色域判定容差，取值与 Color.js `inGamut` 默认 epsilon 一致。
 * OKLab ↔ sRGB 矩阵往返存在约 1e-4 量级的数值误差，此类误差由
 * local MINDE 的 ΔEOK 条件兜底，无需在这里放宽。
 */
const GAMUT_TOLERANCE = 0.000075;

/** CSS Color 4 local MINDE 的感知阈值（ΔEOK） */
const JND_OK = 0.02;

/** 二分收敛阈值，CSS Color 4 / Color.js 均取 1e-4 */
const GAMUT_EPSILON = 1e-4;

/** 判断（未钳制的）sRGB 分量是否严格落在色域内 */
function isRgbInGamut(rgb: RGB): boolean {
  return [rgb.r, rgb.g, rgb.b].every(
    (v) => v >= -GAMUT_TOLERANCE && v <= 1 + GAMUT_TOLERANCE,
  );
}

/** 逐通道钳制到 [0,1]，即 CSS Color 4 的 clip() */
function clipRgb(rgb: RGB): RGB {
  return { r: clamp(rgb.r), g: clamp(rgb.g), b: clamp(rgb.b) };
}

/** OKLab 欧氏距离 ΔEOK；CSS Color 4 色域映射使用的感知差 */
function deltaEOK(
  a: { L: number; a: number; b: number },
  b: { L: number; a: number; b: number },
): number {
  return Math.hypot(a.L - b.L, a.a - b.a, a.b - b.b);
}

/**
 * 候选颜色是否可接受：
 * - 严格在 sRGB 色域内；或
 * - 与 clip 后颜色的 ΔEOK ≤ 0.02（肉眼已不可分辨）。
 */
function isAcceptable(candidate: Oklch): boolean {
  const raw = oklchToRgbRaw(candidate);
  if (isRgbInGamut(raw)) return true;
  return deltaEOK(oklchToOklab(candidate), rgbToOklab(clipRgb(raw))) <= JND_OK;
}

/**
 * 在 OKLCH 中保持 L 与 H 不变，收缩 C 至 sRGB 可接受范围。
 *
 * 算法对应 CSS Color 4 的 local MINDE（与 culori `toGamut`、
 * Color.js `toGamutCSS` 同源）：
 * 1. 候选按通道 clip，得到色域内的参照色；
 * 2. 若候选在色域内，或与参照色的 ΔEOK ≤ 0.02，则向上二分；
 * 3. 否则向下二分。
 *
 * 相比只检查 in-gamut，感知条件能跨过 sRGB 在 OKLCH 中的非凸边界
 * （典型如纯蓝色相沿 C 轴存在"洞"），避免高饱和颜色被错误降到低饱和区。
 *
 * @param oklch 目标颜色
 * @param hintC 原色 C（可选）。增饱和时作为二分下界，保证结果不会
 *              比原色更灰。
 */
function clampOklchToSrgb(oklch: Oklch, hintC?: number): Oklch {
  // L 触及两端时色度必然为 0
  if (oklch.l >= 1) return { l: 1, c: 0, h: 0 };
  if (oklch.l <= 0) return { l: 0, c: 0, h: 0 };
  if (isAcceptable(oklch)) return oklch;

  let low = 0;
  // 原色 C 已知可接受：以它为下界，避免增饱和反而降低色度
  if (
    hintC !== undefined &&
    hintC > 0 &&
    hintC < oklch.c &&
    isAcceptable({ ...oklch, c: hintC })
  ) {
    low = hintC;
  }
  let high = oklch.c;
  let best = { ...oklch, c: low };

  while (high - low > GAMUT_EPSILON) {
    const mid = (low + high) / 2;
    const candidate = { ...oklch, c: mid };
    if (isAcceptable(candidate)) {
      low = mid;
      best = candidate;
    } else {
      high = mid;
    }
  }
  return best;
}

/* ============================================================
 *  4. HEX 格式化
 * ============================================================ */

/**
 * sRGB 对象 → "#rrggbb"（小写）。
 *
 * - 输入必须是 `{ r, g, b }` 且三通道均为有限数值，否则返回 `fallback`；
 * - 通道钳制到 [0,1] 后四舍五入，超色域颜色会被安全序列化；
 * - 只输出 6 位，**不包含 alpha**（与 color2k 的 `toHex` 不同，
 *   后者在非完全不透明时输出 `#rrggbbaa`）。
 *
 * @param fallback 非法输入时返回的颜色，默认 `#000000`
 */
export function rgbToHex(
  rgb: RGB,
  fallback: ColorFallback = "#000000",
): string {
  if (!isRGB(rgb)) return resolveHexFallback(fallback);
  const h = (v: number) =>
    Math.round(clamp(v) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${h(rgb.r)}${h(rgb.g)}${h(rgb.b)}`;
}

/* ============================================================
 *  5. 内部兜底与规范化
 * ============================================================ */

/**
 * 判断是否为合法 RGB 对象。
 * 只要求三个通道都是有限数值；不检查范围（序列化时会钳制）。
 */
function isRGB(input: unknown): input is RGB {
  if (!input || typeof input !== "object") return false;
  try {
    const { r, g, b } = input as Record<string, unknown>;
    return [r, g, b].every(
      (n) => typeof n === "number" && Number.isFinite(n),
    );
  } catch {
    // 已撤销的 Proxy、抛错的 getter 等无法内省的极端对象
    return false;
  }
}

/** 判断是否为合法 OKLCH 对象（l/c/h 均为有限数值） */
function isOklch(input: unknown): input is Oklch {
  if (!input || typeof input !== "object") return false;
  try {
    const { l, c, h } = input as Record<string, unknown>;
    return [l, c, h].every(
      (n) => typeof n === "number" && Number.isFinite(n),
    );
  } catch {
    return false;
  }
}

/** 内部 0-1 的 RGB → 公开的 0-255 整数 RGB */
function toPublicRgb(rgb: RGB): RGB {
  return {
    r: Math.round(rgb.r * 255),
    g: Math.round(rgb.g * 255),
    b: Math.round(rgb.b * 255),
  };
}

/**
 * 将外部 RGB 对象（通道 0-255）规范化到内部 0-1 表示。
 * 三个通道必须都是有限数值；越界值被钳制；非法输入返回 null。
 * 注意：与 `parseColor` 的字符串输入不同，这里不接受百分比。
 */
function normalizeRGB(input: unknown): RGB | null {
  if (!isRGB(input)) return null;
  try {
    return {
      r: clamp(input.r / 255),
      g: clamp(input.g / 255),
      b: clamp(input.b / 255),
    };
  } catch {
    // getter 在两次访问之间抛错的极端对象
    return null;
  }
}

/**
 * 解析 RGB 形式的兜底值（内部 0-1 表示）。
 * 字符串按 {@link parseColor} 解析，对象按 0-255 处理；
 * 两种形式都失败时回退到 `def`。
 */
function resolveRGBFallback(fb: ColorFallback | undefined, def: RGB): RGB {
  if (typeof fb === "string") return parseColor(fb) ?? def;
  return normalizeRGB(fb) ?? def;
}

/**
 * 解析 HEX 形式的兜底值，统一规范化为 6 位小写。
 * 字符串或 RGB 对象均先解析为颜色；失败时回退到 `def`。
 */
function resolveHexFallback(
  fb: ColorFallback | undefined,
  def = "#000000",
): string {
  if (typeof fb === "string") {
    const p = parseColor(fb);
    return p ? rgbToHex(p) : def;
  }
  const rgb = normalizeRGB(fb);
  return rgb ? rgbToHex(rgb) : def;
}

/**
 * 将任意输入收敛到 -100~100 的强度值。
 *
 * 非有限数（NaN / Infinity）、无法转数字的值，以及 `Number()` 会抛错的
 * 输入（如 Symbol）一律归零；超出范围的数值钳制到 ±100。
 */
function normalizeAmount(amount: unknown): number {
  let n: number;
  try {
    n = Number(amount);
  } catch {
    return 0;
  }
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(-100, n));
}

/* ============================================================
 *  6. 公开 API
 * ============================================================ */

/**
 * 1) 校验颜色是否合法。
 *
 * 等价于 `parseColor(color) !== null`，支持范围见 {@link parseColor}。
 * 接受 `unknown`：非字符串、空串、非法格式一律返回 `false`，不抛错。
 * 与 colord 的 `isValid` 语义一致。
 */
export function isValidColor(color: unknown): boolean {
  return parseColor(color) !== null;
}

/**
 * 2) 转 RGB（0-255 整数）。
 *
 * - 合法颜色：返回 `{ r, g, b }`，通道已四舍五入；
 * - 无效颜色：使用 `fallback`，可为颜色字符串或 0-255 的 RGB 对象；
 *   fallback 自身非法时回退为黑色。
 *
 * 与 color2k 的 `parseToRgba` 不同，越界通道会被钳制，而不是原样返回。
 */
export function colorToRgb(
  color: string,
  fallback: ColorFallback = { r: 0, g: 0, b: 0 },
): RGB {
  const p = parseColor(color);
  return toPublicRgb(p ?? resolveRGBFallback(fallback, { r: 0, g: 0, b: 0 }));
}

/**
 * 3) 转 HEX（`#rrggbb`，小写）。
 *
 * 输入可以是任意 {@link parseColor} 支持的写法（包括 3 位 HEX、
 * `rgb()`），输出统一规范化为 6 位；无效颜色使用 `fallback`，
 * fallback 自身非法时回退为 `#000000`。alpha 会被丢弃。
 */
export function colorToHex(
  color: string,
  fallback: ColorFallback = "#000000",
): string {
  const p = parseColor(color);
  return p ? rgbToHex(p) : resolveHexFallback(fallback);
}

/**
 * 4) 调整亮度（OKLCH 的 L 通道，感知均匀）。
 *
 * `amount` 语义：-100 ~ 100，表示**向纯黑 / 纯白推进的比例**，
 * 而不是 L 的绝对增量。例如 `+50` 表示走完当前到白色剩余距离的一半。
 * 这样对已经很亮的颜色不会因线性相加而直接饱和，调色更可控；
 * 与 tinycolor / color2k / colord 在 HSL 中线性加减 `amount` 的做法不同。
 *
 * `amount` 超出范围按 ±100 处理，NaN / Infinity 视为 0（保持原色）。
 * 无效颜色返回 `fallback`；alpha 会被丢弃。
 */
export function adjustLightness(
  color: string,
  amount: number,
  fallback: ColorFallback = "#000000",
): string {
  const rgb = parseColor(color);
  if (!rgb) return resolveHexFallback(fallback);

  const oklch = rgbToOklch(rgb);
  const amt = normalizeAmount(amount);
  const l = oklch.l;
  // 正数向 1 逼近，负数向 0 逼近，避免硬截断
  oklch.l = clamp(l + (amt / 100) * (amt >= 0 ? 1 - l : l));

  // 亮度触及两端时色度必然为 0，直接返回纯白 / 纯黑
  if (oklch.l >= 1 - 1e-9) return "#ffffff";
  if (oklch.l <= 1e-9) return "#000000";

  return rgbToHex(oklchToRgb(clampOklchToSrgb(oklch)));
}

/** 视为无彩色的色度阈值（约 1 个 8-bit 通道级，视觉上不可分辨） */
const ACHROMATIC_C = 1e-3;

/** sRGB 中 OKLCH 色度的工程近似上限；实际上限随 L/H 变化 */
const MAX_CHROMA = 0.4;

/**
 * 5) 调整饱和度（OKLCH 的 C 通道）。
 *
 * `amount` 语义：-100 ~ 100。
 * - 增色：向 `MAX_CHROMA` 的剩余空间按比例逼近；
 * - 减色：按比例线性回到 0。
 * 因此相同 amount 在不同颜色上的观感不完全对称，这一点与
 * tinycolor / color2k 的 HSL 线性加减、chroma.js 的固定 LCH 步长
 * （`C += 18 * amount`）都不同，使用时以"比例"而非常量理解。
 *
 * 灰色（C < 1e-3）没有可定义的色相，增色会凭空产生色偏，直接保持原色；
 * HSL 系库通常会让灰色变红。
 *
 * 增色后若超出 sRGB 色域，会保持 L/H 收缩 C（local MINDE），
 * 并以原色 C 作下界，避免"越调越灰"。无效颜色返回 `fallback`。
 */
export function adjustSaturation(
  color: string,
  amount: number,
  fallback: ColorFallback = "#000000",
): string {
  const rgb = parseColor(color);
  if (!rgb) return resolveHexFallback(fallback);

  const oklch = rgbToOklch(rgb);
  const amt = normalizeAmount(amount);
  const c0 = oklch.c;
  if (amt > 0 && c0 < ACHROMATIC_C) return rgbToHex(rgb);

  oklch.c = Math.min(
    MAX_CHROMA,
    Math.max(0, c0 + (amt / 100) * (amt >= 0 ? MAX_CHROMA - c0 : c0)),
  );

  return rgbToHex(oklchToRgb(clampOklchToSrgb(oklch, c0)));
}

/**
 * R/G/B 单通道调整的内部实现。
 *
 * 语义为 sRGB 通道上的"剩余空间比例"调整，
 * `+100` 推向 255、`-100` 推向 0，其余通道保持不变。
 * 不追求感知均匀性；主流库（tinycolor / color2k / colord）没有等价的
 * 单通道 API，需要时通常通过 `set()` 或 `rgb()` 对象自行修改。
 */
function adjustChannel(
  color: string,
  amount: number,
  fallback: ColorFallback,
  ch: "r" | "g" | "b",
): string {
  const rgb = parseColor(color);
  if (!rgb) return resolveHexFallback(fallback);

  const amt = normalizeAmount(amount);
  const cur = rgb[ch];
  // 按剩余空间比例调整，防止越界跳变
  rgb[ch] = clamp(cur + (amt / 100) * (amt >= 0 ? 1 - cur : cur));
  return rgbToHex(rgb);
}

/**
 * 6) 调整 R 通道：`+100` 推向 255、`-100` 推向 0，按剩余空间比例计算，
 * 其余通道不变。无效颜色返回 `fallback`；alpha 会被丢弃。
 */
export function adjustRed(
  color: string,
  amount: number,
  fallback: ColorFallback = "#000000",
): string {
  return adjustChannel(color, amount, fallback, "r");
}

/**
 * 7) 调整 G 通道，语义同 {@link adjustRed}。
 */
export function adjustGreen(
  color: string,
  amount: number,
  fallback: ColorFallback = "#000000",
): string {
  return adjustChannel(color, amount, fallback, "g");
}

/**
 * 8) 调整 B 通道，语义同 {@link adjustRed}。
 */
export function adjustBlue(
  color: string,
  amount: number,
  fallback: ColorFallback = "#000000",
): string {
  return adjustChannel(color, amount, fallback, "b");
}

/**
 * 9) 获取感知亮度（OKLCH 的 L，映射到 0~100）。
 *
 * 0 = 黑，100 = 白；`#808080` 约为 60（不是 50）。
 * 注意这是 OKLab 的感知亮度，与 WCAG 相对亮度（{@link getContrastRatio}
 * 内部使用）不是同一个量；不要用它做合规判断。
 *
 * 无效颜色返回 `fallback`；fallback 非有限数时按 0 处理。
 */
export function getLightness(color: string, fallback = 0): number {
  const p = parseColor(color);
  if (!p) return Number.isFinite(fallback) ? fallback : 0;
  return Math.round(rgbToOklch(p).l * 100);
}

/**
 * 10) 获取反色（R/G/B 分别取补，等价于 `255 - channel`）。
 *
 * 与 color2k 的 `invert` 计算一致，但本函数不支持 `weight`
 * （部分反色）参数，也不保留 alpha。无效颜色返回 `fallback`。
 */
export function invertColor(
  color: string,
  fallback: ColorFallback = "#000000",
): string {
  const p = parseColor(color);
  if (!p) return resolveHexFallback(fallback);
  return rgbToHex({ r: 1 - p.r, g: 1 - p.g, b: 1 - p.b });
}

/* ============================================================
 *  7. WCAG 对比度
 * ============================================================ */

/**
 * 相对亮度（WCAG 2.x 定义）。
 *
 * 系数（0.2126 / 0.7152 / 0.0722）与 OKLab 的亮度矩阵不同，不可混用；
 * 线性化断点是 WCAG 的 0.03928（不是 sRGB 的 0.04045）。
 * 仅用于对比度合规判断，不用于调色。
 */
function relativeLuminance(rgb: RGB): number {
  // WCAG 的线性化断点与 sRGB 略有不同，不能直接复用 srgbToLinear
  const linear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return (
    0.2126 * linear(rgb.r) + 0.7152 * linear(rgb.g) + 0.0722 * linear(rgb.b)
  );
}

/**
 * 11) 计算两色 WCAG 2.x 对比度（1~21，顺序无关）。
 *
 * 公式与 culori `contrast`、color2k `getContrast` 一致：
 * 相对亮度使用 WCAG 的 0.03928 断点（注意不是 sRGB 的 0.04045），
 * 比值 = (较亮 + 0.05) / (较暗 + 0.05)。
 *
 * 参考阈值：AA 正文 4.5、大字 3；AAA 正文 7、大字 4.5。
 * alpha 会被忽略；任一颜色非法时返回 `fallback`（默认 `null`）。
 *
 * @param fallback 非法输入时的返回值；传 `NaN` / `Infinity` 仍按 `null` 处理
 */
export function getContrastRatio(
  color1: string,
  color2: string,
  fallback: number | null = null,
): number | null {
  const a = parseColor(color1);
  const b = parseColor(color2);
  if (!a || !b) {
    return typeof fallback === "number" && Number.isFinite(fallback)
      ? fallback
      : null;
  }

  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/* ============================================================
 *  8. CIEDE2000 色差
 * ============================================================ */

/**
 * sRGB → CIELAB（D65 白点，2° 观察者）。
 * 矩阵与 Color.js 的 `lab` 空间一致；用于 CIEDE2000，不用于调色。
 */
function rgbToLab(rgb: RGB): { L: number; a: number; b: number } {
  const r = srgbToLinear(rgb.r);
  const g = srgbToLinear(rgb.g);
  const b = srgbToLinear(rgb.b);

  // 线性 sRGB → XYZ(D65)
  const x = 0.4124564 * r + 0.3575761 * g + 0.1804375 * b;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = 0.0193339 * r + 0.119192 * g + 0.9503041 * b;

  // D65 参考白
  const xn = 0.95047;
  const yn = 1.0;
  const zn = 1.08883;

  // CIE 标准分段函数
  const f = (t: number) =>
    t > 0.008856 ? Math.cbrt(t) : (903.3 * t + 16) / 116;

  const fx = f(x / xn);
  const fy = f(y / yn);
  const fz = f(z / zn);

  return {
    L: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

/**
 * CIEDE2000 ΔE*00（kL = kC = kH = 1）。
 *
 * 实现要点（与 Color.js `deltaE/deltaE2000.js` 逐项核对）：
 * - 先用 G 因子修正 a 轴，再计算 C' 与 h'；
 * - 色相差沿最短弧（±180°）；
 * - 平均色相角需处理跨 0°/360°：和 < 360 加 360，和 ≥ 360 减 360；
 * - RT 交叉项仅在蓝紫区（h ≈ 275°）显著。
 */
function deltaE2000(
  lab1: { L: number; a: number; b: number },
  lab2: { L: number; a: number; b: number },
): number {
  const { L: L1, a: a1, b: b1 } = lab1;
  const { L: L2, a: a2, b: b2 } = lab2;

  // --- 预处理：计算 C、G 因子与修正后的 a' ---
  const C1 = Math.sqrt(a1 * a1 + b1 * b1);
  const C2 = Math.sqrt(a2 * a2 + b2 * b2);
  const Cbar = (C1 + C2) / 2;
  const G =
    0.5 *
    (1 - Math.sqrt(Math.pow(Cbar, 7) / (Math.pow(Cbar, 7) + Math.pow(25, 7))));

  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;

  const C1p = Math.sqrt(a1p * a1p + b1 * b1);
  const C2p = Math.sqrt(a2p * a2p + b2 * b2);

  // 色相角（0~360）
  const h1p = ((Math.atan2(b1, a1p) * 180) / Math.PI + 360) % 360;
  const h2p = ((Math.atan2(b2, a2p) * 180) / Math.PI + 360) % 360;

  // --- 差值 ---
  const dLp = L2 - L1;
  const dCp = C2p - C1p;

  // 色相差：沿最短路径（±180° 以内）
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp * Math.PI) / 360);

  // --- 加权项 ---
  const Lbarp = (L1 + L2) / 2;
  const Cbarp = (C1p + C2p) / 2;

  // 平均色相：无色度时退化为两色相之和，否则取环形平均
  let hbarp = h1p + h2p;
  if (C1p * C2p !== 0) {
    // 跨 0°/360° 时选较短弧：和 < 360 加 360，和 ≥ 360 减 360
    if (Math.abs(h1p - h2p) > 180) hbarp += hbarp < 360 ? 360 : -360;
    hbarp /= 2;
  }

  const T =
    1 -
    0.17 * Math.cos(((hbarp - 30) * Math.PI) / 180) +
    0.24 * Math.cos((2 * hbarp * Math.PI) / 180) +
    0.32 * Math.cos(((3 * hbarp + 6) * Math.PI) / 180) -
    0.2 * Math.cos(((4 * hbarp - 63) * Math.PI) / 180);

  const dTheta = 30 * Math.exp(-Math.pow((hbarp - 275) / 25, 2));
  const RC =
    2 * Math.sqrt(Math.pow(Cbarp, 7) / (Math.pow(Cbarp, 7) + Math.pow(25, 7)));
  const SL =
    1 +
    (0.015 * Math.pow(Lbarp - 50, 2)) / Math.sqrt(20 + Math.pow(Lbarp - 50, 2));
  const SC = 1 + 0.045 * Cbarp;
  const SH = 1 + 0.015 * Cbarp * T;
  const RT = -Math.sin((2 * dTheta * Math.PI) / 180) * RC;

  // --- 合成 ---
  return Math.sqrt(
    Math.pow(dLp / SL, 2) +
      Math.pow(dCp / SC, 2) +
      Math.pow(dHp / SH, 2) +
      RT * (dCp / SC) * (dHp / SH),
  );
}

/**
 * 12) 计算两色 CIEDE2000 色差 ΔE*00。
 *
 * 参数 kL = kC = kH = 1，在 D65 白点的 CIELAB 中计算；实现已与
 * Color.js `deltaE2000` 逐项核对，包括跨 0°/360° 色相的平均角处理。
 *
 * 解读：<1 几乎不可辨；1~2 受过训练可辨；2~10 明显；>10 差异大。
 * alpha 会被忽略；任一颜色非法时返回 `fallback`（默认 `null`）。
 *
 * @param fallback 非法输入时的返回值；传 `NaN` / `Infinity` 仍按 `null` 处理
 */
export function getDeltaE(
  color1: string,
  color2: string,
  fallback: number | null = null,
): number | null {
  const a = parseColor(color1);
  const b = parseColor(color2);
  if (!a || !b) {
    return typeof fallback === "number" && Number.isFinite(fallback)
      ? fallback
      : null;
  }
  return deltaE2000(rgbToLab(a), rgbToLab(b));
}
