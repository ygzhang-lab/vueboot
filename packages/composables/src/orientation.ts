export type Orientation = "portrait" | "landscape";
export type OrientationSource =
  | "screen"
  | "window.orientation"
  | "viewport"
  | "fallback";

export interface OrientationInput {
  screenType?: string;
  legacyWindowOrientation?: number;
  width: number;
  height: number;
}

export interface OrientationResult {
  value: Orientation;
  source: OrientationSource;
}

function fromScreenType(type: unknown): Orientation | undefined {
  if (
    type === "portrait-primary" ||
    type === "portrait-secondary" ||
    type === "portrait"
  ) {
    return "portrait";
  }
  if (
    type === "landscape-primary" ||
    type === "landscape-secondary" ||
    type === "landscape"
  ) {
    return "landscape";
  }
  return undefined;
}

function fromLegacy(value: unknown): Orientation | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.abs(value) === 90 || Math.abs(value) === 270
    ? "landscape"
    : "portrait";
}

function fromViewport(width: unknown, height: unknown): Orientation | undefined {
  // 只认有限数字：错误类型 / NaN / Infinity 视为「视口不可用」，
  // 否则 `height >= width` 的隐式比较会把 undefined / NaN 误判成横屏。
  if (typeof width !== "number" || typeof height !== "number") return undefined;
  if (!Number.isFinite(width) || !Number.isFinite(height)) return undefined;
  if (width <= 0 || height <= 0) return undefined;
  return height >= width ? "portrait" : "landscape";
}

/**
 * 横竖屏判定：
 * - viewport 可用时以其为准，但会优先复用与之一致的 orientation API 来源；
 * - orientation API 与 viewport 冲突时使用 viewport。
 *
 * 原因：iOS / 微信 H5 和部分 WebView 会出现 screen.orientation.type 长期停留在
 * landscape-primary，但实际 window.innerWidth/innerHeight 是正确的竖屏尺寸。
 * 因此不能无条件信任 orientation API。
 *
 * 入参来自 JS 调用方：`input` 为 null / 非对象，或 `width` / `height`
 * 不是有限数字时，该读数按「不可用」处理，最终回落到 `fallback`，不抛 TypeError。
 *
 * @param input 方向读数；尺寸可省略，全部不可用时返回竖屏 `fallback`
 * @returns 方向值与采用的来源
 *
 * @example
 * ```ts
 * resolveOrientation({ width: 390, height: 844 }); // { value: "portrait", source: "viewport" }
 * resolveOrientation({ screenType: "landscape-primary" }); // { value: "landscape", source: "screen" }
 * ```
 */
export function resolveOrientation(
  input?: Partial<OrientationInput> | null,
): OrientationResult {
  let source: Partial<OrientationInput> = {};
  try {
    if (input !== null && input !== undefined && typeof input === "object") {
      source = {
        screenType: input.screenType,
        legacyWindowOrientation: input.legacyWindowOrientation,
        width: input.width,
        height: input.height,
      };
    }
  } catch {
    // Proxy / 抛错 getter：按全部读数不可用处理
    source = {};
  }
  const screenValue = fromScreenType(source.screenType);
  const legacyValue = fromLegacy(source.legacyWindowOrientation);
  const viewportValue = fromViewport(source.width, source.height);

  if (viewportValue) {
    if (screenValue === viewportValue) {
      return { value: viewportValue, source: "screen" };
    }
    if (legacyValue === viewportValue) {
      return { value: viewportValue, source: "window.orientation" };
    }
    return { value: viewportValue, source: "viewport" };
  }

  if (screenValue) return { value: screenValue, source: "screen" };
  if (legacyValue) return { value: legacyValue, source: "window.orientation" };
  // 三条读数都不可用：竖屏只是猜测，标记为 fallback 以便排查现场
  return { value: "portrait", source: "fallback" };
}
