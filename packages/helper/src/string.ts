/**
 * 字符串工具：ASCII 字母数字的分词、大小写转换、截断与脱敏。
 */

const WORD_BOUNDARY = /([a-z0-9])([A-Z])/g;
const ACRONYM_BOUNDARY = /([A-Z]+)([A-Z][a-z])/g;
const SEPARATORS = /[^A-Za-z0-9]+/;

/**
 * 按大小写边界与非字母数字分隔符切词，并逐段转小写。
 *
 * 只处理 ASCII 字母数字，中文等非 ASCII 字符会被当作分隔符丢弃。
 */
function splitWords(value: string): string[] {
  return value
    .replace(WORD_BOUNDARY, "$1 $2")
    .replace(ACRONYM_BOUNDARY, "$1 $2")
    .split(SEPARATORS)
    .filter((word) => word.length > 0)
    .map((word) => word.toLowerCase());
}

/**
 * 首字符转大写，其余字符保持不变；空字符串与非字符串返回 `""`。
 */
export function capitalize(value: string): string {
  if (typeof value !== "string" || value.length === 0) return "";
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * 转为小驼峰：`"foo-bar_baz"` → `"fooBarBaz"`，`"XMLParser"` → `"xmlParser"`。
 * 非字符串返回 `""`。
 */
export function camelCase(value: string): string {
  if (typeof value !== "string") return "";
  let result = "";
  splitWords(value).forEach((word, index) => {
    result += index === 0 ? word : capitalize(word);
  });
  return result;
}

/**
 * 转为大驼峰命名：`"hello_world"` → `"HelloWorld"`，`"XMLParser"` → `"XmlParser"`。
 * 非字符串返回 `""`。
 */
export function pascalCase(value: string): string {
  if (typeof value !== "string") return "";
  return splitWords(value).map(capitalize).join("");
}

/**
 * 转为短横线命名：`"FooBar"` → `"foo-bar"`，`"XMLParser"` → `"xml-parser"`。
 * 非字符串返回 `""`。
 */
export function kebabCase(value: string): string {
  if (typeof value !== "string") return "";
  return splitWords(value).join("-");
}

/**
 * 转为下划线命名：`"FooBar"` → `"foo_bar"`，`"XMLParser"` → `"xml_parser"`。
 * 非字符串返回 `""`。
 */
export function snakeCase(value: string): string {
  if (typeof value !== "string") return "";
  return splitWords(value).join("_");
}

/**
 * 截断字符串到指定长度；放不下后缀时退化为纯截断。
 *
 * - 长度按 Unicode 码点计，不会把 emoji 等代理对切成半个字符；
 * - `maxLength` 向下取整，`<= 0` 返回空串；
 * - 原文长度不超过 `maxLength` 时原样返回；
 * - `suffix.length >= maxLength` 时只截断、不追加后缀；
 * - 返回值长度始终不超过 `maxLength`；
 * - 非字符串 `value`、非数字 / `NaN` 的 `maxLength` 返回空串，
 *   非字符串 `suffix` 按空后缀处理，不抛错。
 */
export function cutString(
  value: string,
  maxLength: number,
  suffix = "...",
): string {
  if (typeof value !== "string") return "";
  if (typeof maxLength !== "number" || Number.isNaN(maxLength)) return "";
  const safeSuffix = typeof suffix === "string" ? suffix : "";
  const limit = Math.floor(maxLength);
  if (limit <= 0) return "";

  const chars = Array.from(value);
  if (chars.length <= limit) return value;

  const suffixChars = Array.from(safeSuffix);
  if (suffixChars.length >= limit) return chars.slice(0, limit).join("");
  return (
    chars.slice(0, limit - suffixChars.length).join("") + safeSuffix
  );
}

/**
 * 清理字符串：可选去除首尾空白、可选删除换行符。
 *
 * `trimWhitespace` 为 `true`（默认）时调用 `trim()`；`removeNewlines` 为
 * `true`（默认）时删除 `\r` 与 `\n`。非字符串输入返回空串。
 */
export function cleanString(
  value: string,
  trimWhitespace = true,
  removeNewlines = true,
): string {
  if (typeof value !== "string") return "";
  let result = value;
  if (trimWhitespace) result = result.trim();
  if (removeNewlines) result = result.replace(/[\r\n]+/g, "");
  return result;
}

/**
 * 去除 HTML 标签，返回纯文本。
 *
 * 依次移除注释、`<script>` / `<style>` 块和其余标签，最后 `trim`。
 * 实现为纯正则（不依赖 `DOMParser`），HTML 实体（如 `&amp;`）不会被解码。
 */
export function stripHtml(value: string): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, "")
    .trim();
}

const MASK_PHONE_RE = /^1[3-9]\d{9}$/;
const MASK_ID_CARD_RE = /^(\d{15}|\d{17}[\dXx])$/;
const MASK_LANDLINE_RE = /^\d{7,8}$/;
const MASK_LANDLINE_WITH_AREA_RE = /^0\d{9,11}$/;
const MASK_PLATE_RE = /^[一-龥][A-Za-z][A-Za-z0-9]{5,6}$/;

/**
 * 敏感信息脱敏：自动识别手机号、邮箱、身份证号、固定电话、车牌号与姓名。
 *
 * 识别时先移除空格、`-`、`()` 等分隔符；未命中任何格式时按姓名规则处理。
 * 规则：
 * - 手机号（`1[3-9]` 开头 11 位）：保留前 3 后 4，中间 `****`；
 * - 邮箱：`@` 前保留最多 3 位，其余用 `***` 替代，域名保留；
 * - 身份证（15 位或 17 位 + 数字 / `X`）：保留前 6 后 4，中间 `*`；
 * - 固定电话（7~8 位，或 `0` 开头 10~12 位）：7~8 位保留前 3 后 2，10~12 位保留前 3 后 4；
 * - 车牌号（省份简称 + 字母 + 5~6 位字母数字）：保留前 2 后 2；
 * - 姓名：1 字 → `*`；2 字 → 姓 + `*`；3 字 → 姓 + `*` + 末字；
 *   更长的姓名按长度保留首尾字符。
 */
export function maskSensitive(value: string | number): string {
  if (typeof value === "number") {
    value = String(value);
  } else if (typeof value !== "string" || value.trim() === "") {
    return "";
  }

  const cleaned = value.replace(/[\s\-()]/g, "");

  if (MASK_PHONE_RE.test(cleaned)) {
    return `${cleaned.slice(0, 3)}****${cleaned.slice(7)}`;
  }

  const atIndex = cleaned.indexOf("@");
  if (atIndex > 0) {
    const local = cleaned.slice(0, atIndex);
    const domain = cleaned.slice(atIndex);
    if (domain.length >= 4) {
      const prefix =
        local.length <= 3 ? `${local.charAt(0)}***` : `${local.slice(0, 3)}***`;
      return prefix + domain;
    }
  }

  if (MASK_ID_CARD_RE.test(cleaned)) {
    const id = cleaned.toUpperCase();
    return `${id.slice(0, 6)}${"*".repeat(id.length - 10)}${id.slice(-4)}`;
  }

  if (
    MASK_LANDLINE_RE.test(cleaned) ||
    MASK_LANDLINE_WITH_AREA_RE.test(cleaned)
  ) {
    // 7~8 位本地号码保留前 3 后 2；带区号的 10~12 位保留前 3 后 4。
    // 星号数必须由长度推导，否则首尾切片重叠会把原号码拼回来。
    if (cleaned.length <= 8) {
      return `${cleaned.slice(0, 3)}${"*".repeat(cleaned.length - 5)}${cleaned.slice(-2)}`;
    }
    return `${cleaned.slice(0, 3)}${"*".repeat(cleaned.length - 7)}${cleaned.slice(-4)}`;
  }

  if (MASK_PLATE_RE.test(cleaned)) {
    const keepSuffix = cleaned.length >= 7 ? 2 : 1;
    return (
      cleaned.slice(0, 2) +
      "*".repeat(cleaned.length - 2 - keepSuffix) +
      cleaned.slice(-keepSuffix)
    );
  }

  const name = value.trim();
  const length = name.length;
  if (length <= 1) return "*";
  if (length === 2) return `${name.charAt(0)}*`;
  if (length === 3) return `${name.charAt(0)}*${name.charAt(2)}`;
  if (length === 4) return `${name.charAt(0)}**${name.charAt(3)}`;
  if (length <= 6) {
    return `${name.charAt(0)}${"*".repeat(length - 3)}${name.slice(-2)}`;
  }
  if (length <= 10) {
    return `${name.slice(0, 2)}${"*".repeat(length - 4)}${name.slice(-2)}`;
  }
  return `${name.slice(0, 3)}${"*".repeat(length - 7)}${name.slice(-4)}`;
}
