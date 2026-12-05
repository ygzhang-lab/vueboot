/**
 * 验证工具：只做结构与格式判断，不做任何数据转换。
 */
import { isPlainObject } from "./object";

const EMAIL_RE =
  /^\w+((-\w+)|(\.\w+))*@[A-Za-z0-9]+((\.|-)[A-Za-z0-9]+)*\.[A-Za-z0-9]+$/;
const MOBILE_CN_RE = /^1[3-9]\d{9}$/;
/** 十进制数字字符串：可带符号、小数与科学计数法，不接受 `0x` / `0b` / `0o` 前缀。 */
const NUMERIC_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
/** 十六进制整数：可选符号与 `0x` / `0X` 前缀，至少一位十六进制数字。 */
const HEX_RE = /^[+-]?(?:0[xX])?[0-9a-fA-F]+$/;

/** 身份证校验码权重（前 17 位）。 */
const ID_CARD_FACTORS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
/** 身份证余数到校验码的映射（ISO 7064:1983 MOD 11-2）。 */
const ID_CARD_CODES = ["1", "0", "X", "9", "8", "7", "6", "5", "4", "3", "2"];

/** 统一社会信用代码字符集（不含 I / O / S / V / Z）。 */
const CREDIT_CODE_CHARS = "0123456789ABCDEFGHJKLMNPQRTUWXY";
/** 统一社会信用代码前 17 位权重（GB 32100-2015）。 */
const CREDIT_CODE_WEIGHTS = [
  1, 3, 9, 27, 19, 26, 16, 17, 20, 29, 25, 13, 8, 24, 10, 30, 28,
];

/**
 * 判断值是否为空。
 *
 * 只有以下情况算空：`null` / `undefined`、空字符串、空数组、空 `Map` / `Set`、
 * 没有自有可枚举字符串键的普通对象。空白字符串、`0`、`false`、`NaN`、`Date`
 * 以及函数都不算空。
 */
export function isEmpty(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  try {
    if (typeof value === "string") return value.length === 0;
    // 已撤销的 Proxy 连 Array.isArray 都会抛错，因此整体纳入 try
    if (Array.isArray(value)) return value.length === 0;
    if (typeof value === "object") {
      // 用标签而不是 instanceof，覆盖跨 realm 的 Map / Set
      const tag = Object.prototype.toString.call(value);
      if (tag === "[object Map]" || tag === "[object Set]") {
        return (value as { size: number }).size === 0;
      }
      // 复用 isPlainObject：覆盖跨 realm 普通对象，并排除 arguments / 类实例等
      if (isPlainObject(value)) return Object.keys(value).length === 0;
    }
  } catch {
    // 已撤销的 Proxy 等无法内省的极端对象：按「非空」处理，不向外抛错
    return false;
  }
  return false;
}

/**
 * 判断是否为数字或可完整转换为有限数字的字符串。
 *
 * 只接受 `number` 与 `string` 两种类型：`number` 必须是有限值（`NaN`、
 * `±Infinity` 为 `false`）；字符串会先 `trim`，只接受十进制数字（可带符号、
 * 小数与科学计数法），`0x` / `0b` / `0o` 前缀与 `"NaN"` / `"Infinity"` 均为 `false`。
 * 布尔值、数组、`null`、`BigInt` 等一律 `false`。
 */
export function isNumeric(value: unknown): boolean {
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") {
    const trimmed = value.trim();
    return (
      trimmed !== "" &&
      NUMERIC_RE.test(trimmed) &&
      // 正则允许 `1e999`，转换后仍须落在有限范围
      Number.isFinite(Number(trimmed))
    );
  }
  return false;
}


/**
 * 判断是否为十六进制数字字符串。
 *
 * 接受裸十六进制（`"1A"`）与带前缀（`"0x1A"` / `"0X1A"`），可带正负号，
 * 首尾空白会被忽略。只校验字符集：`"bad"` / `"dead"` 这类纯字母串同样为 `true`；
 * 不认 `#RRGGBB` 颜色写法（见 `parseColor` / `isValidColor`），也不接受小数。
 */
export function isHex(value: unknown): boolean {
  return typeof value === "string" && HEX_RE.test(value.trim());
}

/**
 * 判断是否为 `http` / `https` 绝对地址。
 *
 * 依赖 `URL` 解析：相对路径、缺少协议的字符串、`ftp:` 等其它协议都返回 `false`。
 */
export function isHttpUrl(value: unknown): boolean {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * 判断是否为邮箱地址。
 *
 * 规则为 `local@domain.tld` 的轻量格式校验，不实现 RFC 5322 全集：
 * `local` 由字母、数字、下划线、点和连字符组成（不支持 `+` 标签），
 * 域名必须包含点且不能以下划线拼接，前后含空白字符也判失败。
 * 长度上限遵循 RFC 5321：总长 254、`local` 64、`domain` 253。
 */
export function isEmail(value: unknown): boolean {
  // RFC 5321 长度上限：总长 254、local 64、domain 253；同时避免超长输入进入正则
  if (typeof value !== "string" || value.length > 254) return false;
  const at = value.lastIndexOf("@");
  if (at < 1 || at > 64 || value.length - at - 1 > 253) return false;
  return EMAIL_RE.test(value);
}

/**
 * 判断是否为中国大陆手机号：1 开头、第二位 3-9、共 11 位数字。
 */
export function isChinaMobile(value: unknown): boolean {
  return typeof value === "string" && MOBILE_CN_RE.test(value);
}

/**
 * 判断是否为中国大陆二代身份证号（GB 11643-1999）。
 *
 * 同时校验：18 位格式（17 位数字 + 数字或 `X`）、出生日期真实存在且不晚于
 * 当前时间、以及 ISO 7064:1983 MOD 11-2 校验码。不校验行政区划码是否分配。
 */
export function isChinaIdCard(value: unknown): boolean {
  if (typeof value !== "string" || !/^\d{17}[\dXx]$/.test(value)) {
    return false;
  }

  // 出生日期合法性
  const year = Number(value.slice(6, 10));
  const month = Number(value.slice(10, 12));
  const day = Number(value.slice(12, 14));
  const birth = new Date(year, month - 1, day);
  if (
    birth.getFullYear() !== year ||
    birth.getMonth() !== month - 1 ||
    birth.getDate() !== day ||
    year < 1900 ||
    birth > new Date()
  ) {
    return false;
  }

  // 校验码（ISO 7064:1983 MOD 11-2）
  let sum = 0;
  for (let index = 0; index < 17; index += 1) {
    sum += Number(value.charAt(index)) * ID_CARD_FACTORS[index]!;
  }
  return value.charAt(17).toUpperCase() === ID_CARD_CODES[sum % 11];
}

/**
 * 判断是否为统一社会信用代码（GB 32100-2015）。
 * https://www.cods.org.cn/cods/2024-07/26/article_2024072615445218813.html
 * 同时校验：18 位字符集（不含 `I` / `O` / `S` / `V` / `Z`）与
 * 加权求和 MOD 31 校验码。不区分登记管理部门与主体类型。
 */
export function isChinaUSCC(value: unknown): boolean {
  if (typeof value !== "string" || !/^[0-9A-HJ-NP-RT-UW-Y]{18}$/.test(value)) {
    return false;
  }

  let sum = 0;
  for (let index = 0; index < 17; index += 1) {
    const charIndex = CREDIT_CODE_CHARS.indexOf(value.charAt(index));
    // 正则已保证字符集，保留防御性检查
    if (charIndex === -1) return false;
    sum += charIndex * CREDIT_CODE_WEIGHTS[index]!;
  }

  const remainder = sum % 31;
  const expected =
    remainder === 0 ? "0" : CREDIT_CODE_CHARS.charAt(31 - remainder);
  return value.charAt(17) === expected;
}
