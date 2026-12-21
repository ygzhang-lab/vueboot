# @vueboot/helper — 颜色工具专题

← [VueBoot](../../../README.md) · [@vueboot/helper 使用指南（README）](../README.md) · [接口参考（API）](./API.md#颜色函数050-新增)

自 `0.5.0` 新增的一组零依赖纯函数（`src/color.ts`），跨包独立可用；所有函数对非法入参做运行时兜底，不抛错。完整签名与版本见 [API](./API.md#颜色函数050-新增)。

## 支持范围与通用约定

| 项目 | 规则 |
| --- | --- |
| 输入格式 | HEX（3/4/6/8 位，可省略 `#`）、`rgb()` / `rgba()`（0-255 或百分比，逗号 / 空格 / 斜杠分隔；通道须为完整 CSS 数字，支持小数与指数） |
| 不支持 | 命名色、`hsl()`、`transparent`、`color()`；`12px` / `0x10` 等带单位或十六进制写法视为非法 |
| alpha | 全部忽略，输出不保留 alpha |
| RGB 对象 | `{ r, g, b }`：`parseColor` / `rgbToHex` / `rgbToOklch` 与 `oklchToRgb` 正常路径使用 0-1；`colorToRgb` 输出 0-255；`fallback` 对象按 0-255 解释 |
| OKLCH 对象 | `{ l, c, h }`，L/C 为 0-1 量级，H 0-360 |
| 非法入参 | 不抛错：字符串入口使用 `fallback`，对象转换使用同类型 `fallback`，评估函数使用 `fallback` 或 `null` |
| fallback | 自身非法时回退到该函数的默认值（黑色 / `#000000` / `0` / `null`） |

## 解析与格式化

```ts
import { parseColor, isValidColor, colorToRgb, colorToHex, rgbToHex } from "@vueboot/helper";

parseColor("#f00"); // { r: 1, g: 0, b: 0 }（内部 0-1）
isValidColor("rgb(1,2,3)"); // true
colorToRgb("rgb(0, 128, 255)"); // { r: 0, g: 128, b: 255 }
colorToHex("#ABC"); // "#aabbcc"
rgbToHex({ r: 0.5, g: 0.5, b: 0.5 }); // "#808080"
```

边界：

- `parseColor` 对非字符串、空串、非法长度、非法数字或非法 alpha 写法返回 `null`；合法 alpha 仅校验格式并被忽略；
- 越界通道被钳制（`rgb(300, -20, 0)` → 红）；
- `rgbToHex` 输入须为有限数值的 `{ r, g, b }`，通道钳制到 `[0, 1]` 后四舍五入；输出 6 位小写 HEX；
- `colorToRgb` / `colorToHex` 的 `fallback` 可为颜色字符串或 0-255 RGB 对象；自身非法时回退默认值；
- `isRGB` / `isOklch` 对已撤销 Proxy 与抛错 getter 做 `try/catch`；`rgbToOklch` 的 `fallback` 在字段二次读取抛错时回退黑色（`1.0.0`）。

## 色彩空间转换

```ts
import { rgbToOklch, oklchToRgb } from "@vueboot/helper";

rgbToOklch({ r: 1, g: 0, b: 0 });
// { l: ≈0.627955, c: ≈0.257683, h: ≈29.233885 }
oklchToRgb({ l: 0.5, c: 0.4, h: 0 }); // 输出钳制到 [0,1] 的 sRGB
```

- sRGB ↔ OKLab / OKLCH 矩阵取自 Ottosson 2020，与 CSS Color 4 一致；
- `rgbToOklch` 不钳制输入通道，越界输入会得到越界的 L / C；自 `1.1.0` 起若有限输入在内部幂 / 矩阵运算中溢出导致输出非有限（`NaN` / `Infinity`），返回 `fallback`（默认黑色），不再返回 `NaN`；
- `oklchToRgb` 正常路径输出钳制到 `[0, 1]`；自 `1.1.0` 起极大有限输入（如 `l = 1e308`）计算溢出为 `NaN` 时走 `fallback` 分支（返回 0-255 量纲的 fallback），保证输出有限；需要保持色相时调整函数内部先按 local MINDE 做色域映射，再把映射结果交给 `oklchToRgb` 输出；
- 无彩色（C ≈ 0）的 H 由 `atan2(0, 0)` 得到 0，没有色彩学意义；
- 当前边界：`oklchToRgb` 正常路径返回 0-1 通道，非法入参命中数字 `fallback`（字符串或 RGB 对象）时返回 0-255 通道；该不一致待后续 minor 统一，传入 `fallback` 时请留意当前返回量级。

## 调整：亮度、饱和度与单通道

```ts
import { adjustLightness, adjustSaturation, adjustRed, adjustGreen, adjustBlue } from "@vueboot/helper";

adjustLightness("#ff0000", 50); // "#ffa191"
adjustSaturation("#335577", 50); // "#0052a5"
adjustRed("#808080", 100); // "#ff8080"
```

`amount` 语义不同，使用时按「比例」而非固定步长理解：

- **亮度**：-100~100，表示向纯黑 / 纯白推进的比例；`+50` 走完当前到白色剩余距离的一半；触及两端直接返回 `#ffffff` / `#000000`；
- **饱和度**：-100~100，增色向 `MAX_CHROMA = 0.4` 的剩余空间按比例逼近，减色线性归零；灰色（C < 1e-3）增饱和返回原色，不凭空着色；
- **单通道**（`adjustRed` / `adjustGreen` / `adjustBlue`）：`+100` 将该通道推向 255、`-100` 推向 0，按剩余空间比例计算，其余通道不变；
- `amount` 超出 ±100 按 ±100 处理；`NaN` / `Infinity` / 无法转数字的值（如 `Symbol`）视为 0（保持原色）；
- 调整后超出 sRGB 色域时按 CSS Color 4 local MINDE（ΔEOK ≤ 0.02）二分收缩 C，保持 L / H；增饱和时以原色 C 作下界，避免越调越灰；
- 无效颜色返回 `fallback`（默认 `#000000`）；alpha 丢弃，输出 6 位小写 HEX。

## 读取与评估

```ts
import { getLightness, invertColor, getContrastRatio, getDeltaE } from "@vueboot/helper";

getLightness("#808080"); // 60 —— OKLab L × 100，不是 WCAG 相对亮度
invertColor("#123456"); // "#edcba9"
getContrastRatio("#777777", "#ffffff"); // ≈ 4.478
getDeltaE("#ff0000", "#ff0101"); // ≈ 0.083
```

- `getLightness` 的 `fallback` 非有限数（含 `NaN` / `Infinity`）时按 `0`；
- `invertColor` 逐通道取补（`255 - channel`），不支持部分反色权重，alpha 丢弃；
- `getContrastRatio`：WCAG 2.x 对比度 1~21，顺序无关；相对亮度线性化断点用 WCAG 的 `0.03928`（与 sRGB 的 `0.04045` 不同，不可复用）；参考阈值 AA 正文 4.5 / 大字 3，AAA 正文 7 / 大字 4.5；
- `getDeltaE`：CIEDE2000 ΔE*00（kL = kC = kH = 1），在 D65 CIELAB 中计算；解读：`< 1` 几乎不可辨，`1~2` 受过训练可辨，`2~10` 明显，`> 10` 差异大；
- 两者任一颜色非法时返回 `fallback`（默认 `null`）；`fallback` 传 `NaN` / `Infinity` 仍返回 `null`。

## 落地推荐与适配边界

- 主题色生成（悬停 / 按下变体）适合用 `adjustLightness` / `adjustSaturation`，比 HSL 线性加减更符合感知；
- 文本与背景对比度合规检查用 `getContrastRatio`；不要用 `getLightness` 做合规判断；
- 颜色替换差异评估（如设计规范校验）用 `getDeltaE`；
- 需要保留 alpha、命名色、`hsl()` 或其它色彩空间时，先在应用层转换或使用完整色彩库；
- 颜色工具是纯计算，不读写 DOM、不解析 CSS 变量；`var(--color)` 等需要在业务层解析后再传入；
- 注意通道量级：`colorToRgb` 输出 0-255 对象，而 `rgbToHex` / `rgbToOklch` 按 0-1 解释输入，二者不要直接串接（需要时先除以 255 归一化）。