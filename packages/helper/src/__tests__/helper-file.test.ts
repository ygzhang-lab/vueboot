import { describe, expect, it } from "vitest";
import { fileExtToMime } from "../index";

describe("fileExtToMime", () => {
  it("按扩展名返回 MIME 类型", () => {
    expect(fileExtToMime("jpg")).toBe("image/jpeg");
    expect(fileExtToMime("pdf")).toBe("application/pdf");
    expect(fileExtToMime("mp4")).toBe("video/mp4");
  });

  it("忽略大小写、首尾空白与前导点", () => {
    expect(fileExtToMime(".PNG")).toBe("image/png");
    expect(fileExtToMime("  Docx ")).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
  });

  it("未收录或无效扩展名返回空串", () => {
    expect(fileExtToMime("unknown")).toBe("");
    expect(fileExtToMime("")).toBe("");
    expect(fileExtToMime(".")).toBe("");
    expect(fileExtToMime(null as unknown as string)).toBe("");
  });

  it("不会命中对象原型属性", () => {
    for (const ext of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      expect(fileExtToMime(ext)).toBe("");
      expect(typeof fileExtToMime(ext)).toBe("string");
    }
  });

  it("非字符串（Symbol / 数字 / 对象）返回空串，不抛错", () => {
    const values: unknown[] = [Symbol("ext"), 123, {}, [], Object.create(null)];
    for (const value of values) {
      expect(() => fileExtToMime(value as string)).not.toThrow();
      expect(fileExtToMime(value as string)).toBe("");
    }
  });
});
