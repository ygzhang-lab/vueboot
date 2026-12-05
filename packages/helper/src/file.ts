/**
 * 文件工具：扩展名到 MIME 类型的映射。
 */

const EXT_MIME_MAP: Record<string, string> = {
  // 图片
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  avif: "image/avif",
  tif: "image/tiff",
  tiff: "image/tiff",
  // 文本
  txt: "text/plain",
  csv: "text/csv",
  html: "text/html",
  htm: "text/html",
  json: "application/json",
  xml: "application/xml",
  md: "text/markdown",
  // 文档
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  // 音视频
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  avi: "video/x-msvideo",
  mkv: "video/x-matroska",
  flv: "video/x-flv",
  // 压缩包
  zip: "application/zip",
  rar: "application/vnd.rar",
  "7z": "application/x-7z-compressed",
  gz: "application/gzip",
  tar: "application/x-tar",
  // 字体
  ttf: "font/ttf",
  otf: "font/otf",
  woff: "font/woff",
  woff2: "font/woff2",
  // 其它
  wasm: "application/wasm",
  apk: "application/vnd.android.package-archive",
  epub: "application/epub+zip",
};

/**
 * 根据文件扩展名获取 MIME 类型。
 *
 * 扩展名大小写不敏感，允许带前导点（`".png"` 与 `"PNG"` 等价）；
 * 未收录或非字符串输入返回空串。扩展名与 MIME 的对应关系以 `EXT_MIME_MAP`
 * 为准，不存在的扩展名不会猜测；只匹配映射表自有键，`constructor` / `toString`
 * 等原型属性不会被误返回。
 */
export function fileExtToMime(ext: string): string {
  if (typeof ext !== "string") return "";
  const normalized = ext.trim().toLowerCase().replace(/^\./, "");
  // 只查自有键：直接下标访问会命中 constructor / toString / __proto__ 等原型属性
  return Object.prototype.hasOwnProperty.call(EXT_MIME_MAP, normalized)
    ? EXT_MIME_MAP[normalized]!
    : "";
}
