/**
 * 格式化工具：金额、大写人民币、字节数与 K / W 展示。
 */

import { assertPrecision } from "./assert";
import { isNumeric } from "./validation";

/**
 * 按精度向上舍入，不钳制到安全整数范围。
 *
 * 展示用的大数（如 `1e300 B`）不应被 `toCeil` 的「安全整数」语义截断成
 * `MAX_SAFE_INTEGER`；乘法溢出为 `Infinity` 时回退原值。
 */
function ceilByPrecision(value: number, precision: number): number {
  const factor = 10 ** precision;
  const result = Math.ceil(value * factor) / factor;
  return Number.isFinite(result) ? result : value;
}

/** 按精度向下舍入，不钳制到安全整数范围；语义同 `ceilByPrecision`。 */
function floorByPrecision(value: number, precision: number): number {
  const factor = 10 ** precision;
  const result = Math.floor(value * factor) / factor;
  return Number.isFinite(result) ? result : value;
}

/** 给整数部分插入千分位逗号。 */
function groupThousands(value: string): string {
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * 安全处理展示用的前后缀：只接受字符串，其它类型（含 `Symbol`）按空串处理，
 * 避免模板字符串在拼接时抛出额外的 `TypeError`。
 */
function displayPart(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * 金额格式化：千分位分组，固定保留 2 位小数（四舍五入）。
 *
 * 默认添加人民币前缀 `￥` 与后缀 `元`；非数字按 `0` 处理。负数保留负号。
 * 非字符串的前后缀按空串处理，不抛错。
 *
 * @example
 * formatMoney(1234567.89); // "￥1,234,567.89元"
 * formatMoney(-1234.5, "", ""); // "-1,234.50"
 */
export function formatMoney(
  value: number | string,
  prefix = "￥",
  suffix = "元",
): string {
  const safePrefix = displayPart(prefix);
  const safeSuffix = displayPart(suffix);
  if (!isNumeric(value)) return `${safePrefix}0.00${safeSuffix}`;
  const num = Number(value);
  const fixed = Math.abs(num).toFixed(2);
  const [integer = "0", decimal = "00"] = fixed.split(".");
  // 舍入到 0 的负数不再带负号，避免输出 "-0.00"
  const sign = num < 0 && Number(fixed) !== 0 ? "-" : "";
  return `${safePrefix}${sign}${groupThousands(integer)}.${decimal}${safeSuffix}`;
}

const RMB_DIGITS = "零壹贰叁肆伍陆柒捌玖";
/** 财务大写单位，从高位到低位，最后两位为角、分。 */
const RMB_UNITS = "仟佰拾亿仟佰拾万仟佰拾元角分";

/**
 * 将金额转换为大写人民币。
 *
 * 金额先四舍五入到分，再按中文财务数字写法输出：
 * `1234.56` → `"壹仟贰佰叁拾肆元伍角陆分"`；`0` → `"零元整"`，
 * 负数加 `"负"` 前缀，`10` → `"拾元整"`。
 *
 * 支持到「仟亿」级（小于 1 万亿元）；更大的金额返回空串。非数字、
 * 非有限值同样返回空串。
 *
 * @example
 * formatMoneyUpper(1234.56); // "壹仟贰佰叁拾肆元伍角陆分"
 * formatMoneyUpper(-1.5); // "负壹元伍角"
 */
export function formatMoneyUpper(value: number | string): string {
  if (!isNumeric(value)) return "";

  const num = Number(value);
  // 先按「万亿」上限拦截：更大的金额会让 String(cents) 变成指数形式而解析出错
  if (Math.abs(num) >= 1e12) return "";
  const negative = num < 0;
  const cents = Math.round(Math.abs(num) * 100);
  if (cents === 0) return "零元整";

  const digits = String(cents).padStart(3, "0");
  // 金额超出单位表所能表示的最高位（万亿及以上），避免输出错误结果
  if (digits.length > RMB_UNITS.length) return "";
  const units = RMB_UNITS.slice(RMB_UNITS.length - digits.length);

  let formatted = "";
  for (let index = 0; index < digits.length; index += 1) {
    const digit = Number(digits.charAt(index));
    formatted += RMB_DIGITS.charAt(digit) + units.charAt(index);
  }

  formatted = formatted
    .replace(/零(仟|佰|拾|角)/g, "零")
    .replace(/(零)+/g, "零")
    .replace(/零(万|亿|元)/g, "$1")
    .replace(/(亿)万|壹(拾)/g, "$1$2")
    .replace(/^元零?|零分/g, "")
    .replace(/元$/g, "元整");

  return (negative ? "负" : "") + formatted;
}

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB", "PB"];

/**
 * 字节数格式化：自动选择 `B` / `KB` / `MB` / `GB` / `TB` / `PB` 单位。
 *
 * 每个单位按 1024 进位，使用 `Math.ceil` 语义向上舍入保留 `precision` 位小数，
 * 默认 2 位；小于 1024 时直接输出字节数（负数原样输出，如 `"-5 B"`）。
 * 超大数值不会被安全整数范围钳制。
 * 非数字返回 `"0 B"`；超过 `PB` 的数值继续以 `PB` 表示。
 *
 * @example
 * formatBytes(1024); // "1 KB"
 * formatBytes(10241234); // "9.77 MB"
 * formatBytes(1536, 0); // "2 KB"
 */
export function formatBytes(value: number | string, precision = 2): string {
  assertPrecision(precision);
  if (!isNumeric(value)) return "0 B";
  let size = Number(value);
  if (size < 1024) return `${size} B`;

  let unitIndex = 0;
  while (size >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }

  return `${ceilByPrecision(size, precision)} ${BYTE_UNITS[unitIndex]}`;
}

/**
 * 把数字格式化为千（`K`）或万（`W`）显示形式。
 *
 * 小于 1000 原样输出；1000~9999 用 `K`，10000 及以上用 `W`，
 * 均按 `Math.floor` 语义向下保留 `precision` 位小数（默认 1 位）。
 * 小于 1（含负数、0）返回 `"0"`；非数字返回 `"-"`；超大数值不会被安全整数范围钳制。
 *
 * @example
 * formatKW(5632); // "5.6K"
 * formatKW(20600); // "2W"
 * formatKW(1032550, 1); // "103.2W"
 */
export function formatKW(value: number | string, precision = 1): string {
  assertPrecision(precision);
  if (!isNumeric(value)) return "-";
  const num = Math.trunc(Number(value));
  if (num < 1) return "0";
  if (num < 1000) return String(num);
  if (num < 10000) return `${floorByPrecision(num / 1000, precision)}K`;
  return `${floorByPrecision(num / 10000, precision)}W`;
}
