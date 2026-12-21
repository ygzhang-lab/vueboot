/**
 * 请求头与凭据文本的安全校验（内部工具）。
 *
 * - header 名按 RFC 7230 token 校验，避免控制字符 / 分隔符进入请求头名
 * - header 值与 cookie 类文本禁止 C0 控制字符（含 CR / LF），防止旧版 axios
 *   或自定义 adapter 下出现 CRLF 头注入
 */

/** RFC 7230 `token`：`tchar` 允许字符 */
const HEADER_NAME_TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

/** C0 控制字符与 DEL */
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

/** header 名是否为合法的 RFC 7230 token（空字符串非法） */
export function isValidHeaderName(value: unknown): value is string {
  return typeof value === "string" && HEADER_NAME_TOKEN.test(value);
}

/** 文本是否包含 C0 控制字符或 DEL（含 CR / LF / TAB） */
export function hasControlChars(value: string): boolean {
  return CONTROL_CHARS.test(value);
}