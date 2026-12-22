import { describe, expect, it } from "vitest";
import {
  camelCase,
  capitalize,
  cleanString,
  cutString,
  kebabCase,
  maskSensitive,
  pascalCase,
  snakeCase,
  stripHtml,
} from "../index";

describe("capitalize", () => {
  it("只改首字符", () => {
    expect(capitalize("abc")).toBe("Abc");
    expect(capitalize("ABC")).toBe("ABC");
    expect(capitalize("")).toBe("");
  });
});

describe("camelCase", () => {
  it("按分隔符与大小写边界切词", () => {
    expect(camelCase("foo bar")).toBe("fooBar");
    expect(camelCase("foo-bar_baz")).toBe("fooBarBaz");
    expect(camelCase("FooBar")).toBe("fooBar");
    expect(camelCase("XMLParser")).toBe("xmlParser");
    expect(camelCase("foo2Bar")).toBe("foo2Bar");
    expect(camelCase("version2")).toBe("version2");
  });

  it("非 ASCII 字符被当作分隔符", () => {
    expect(camelCase("")).toBe("");
    expect(camelCase("中文")).toBe("");
  });
});

describe("pascalCase", () => {
  it("每段首字母大写且移除分隔符", () => {
    expect(pascalCase("hello_world")).toBe("HelloWorld");
    expect(pascalCase("XMLParser")).toBe("XmlParser");
    expect(pascalCase("foo-bar baz")).toBe("FooBarBaz");
    expect(pascalCase("")).toBe("");
  });
});

describe("kebabCase", () => {
  it("按分隔符与大小写边界切词", () => {
    expect(kebabCase("FooBar")).toBe("foo-bar");
    expect(kebabCase("XMLParser")).toBe("xml-parser");
    expect(kebabCase("foo_bar baz")).toBe("foo-bar-baz");
    expect(kebabCase("")).toBe("");
  });
});

describe("snakeCase", () => {
  it("按分隔符与大小写边界切词", () => {
    expect(snakeCase("FooBar")).toBe("foo_bar");
    expect(snakeCase("XMLParser")).toBe("xml_parser");
    expect(snakeCase("foo-bar baz")).toBe("foo_bar_baz");
    expect(snakeCase("")).toBe("");
  });
});

describe("cutString", () => {
  it("超长时追加默认后缀", () => {
    expect(cutString("hello world", 8)).toBe("hello...");
    expect(cutString("hello world", 8, "…")).toBe("hello w…");
  });

  it("不超长时原样返回", () => {
    expect(cutString("hello", 5)).toBe("hello");
    expect(cutString("hello", 10)).toBe("hello");
  });

  it("后缀放不下时退化为纯截断", () => {
    expect(cutString("hello", 2, "...")).toBe("he");
    expect(cutString("hello", 3, "...")).toBe("hel");
  });

  it("非正或小数长度按向下取整处理", () => {
    expect(cutString("hello", 0)).toBe("");
    expect(cutString("hello", -3)).toBe("");
    expect(cutString("hello", 3.9)).toBe("hel");
  });

  it("按 Unicode 码点截断，不产生半个代理对", () => {
    expect(cutString("a😀", 2, "...")).toBe("a😀");
    expect(cutString("😀😀😀", 2, "")).toBe("😀😀");
    expect(cutString("12345😀", 6, "")).toBe("12345😀");
    expect(cutString("123456😀", 6, "")).toBe("123456");
  });
});

describe("cleanString", () => {
  it("默认去除首尾空白与换行符", () => {
    expect(cleanString("  hello  ")).toBe("hello");
    expect(cleanString("a\nb\r\nc")).toBe("abc");
    expect(cleanString("")).toBe("");
  });

  it("可以分别关闭去空白或去换行", () => {
    expect(cleanString("  a \n b  ", false, true)).toBe("  a  b  ");
    expect(cleanString("  a \n b  ", true, false)).toBe("a \n b");
    expect(cleanString("  a \n b  ", false, false)).toBe("  a \n b  ");
  });
});

describe("stripHtml", () => {
  it("移除标签、注释、脚本与样式", () => {
    expect(stripHtml("<p>Hello <b>world</b></p>")).toBe("Hello world");
    expect(
      stripHtml("<!-- c --><script>alert(1)</script><style>.x{}</style><div>ok</div>"),
    ).toBe("ok");
    expect(stripHtml("<div>  spaced  </div>")).toBe("spaced");
  });

  it("不解码 HTML 实体", () => {
    expect(stripHtml("<span>a &amp; b</span>")).toBe("a &amp; b");
  });
});

describe("非法入参兜底", () => {
  it("命名转换与首字母大写对非字符串返回空串", () => {
    for (const run of [
      () => capitalize(null as unknown as string),
      () => camelCase(undefined as unknown as string),
      () => pascalCase(1 as unknown as string),
      () => kebabCase({} as unknown as string),
      () => snakeCase(Symbol("x") as unknown as string),
    ]) {
      expect(run).not.toThrow();
      expect(run()).toBe("");
    }
  });

  it("cutString 对非法 value / maxLength / suffix 不抛错", () => {
    expect(cutString(null as unknown as string, 5)).toBe("");
    expect(cutString(Symbol("x") as unknown as string, 5)).toBe("");
    expect(cutString("hello", Symbol("n") as unknown as number)).toBe("");
    expect(cutString("hello", null as unknown as number)).toBe("");
    expect(cutString("hello", Number.NaN)).toBe("");
    // 非字符串后缀按空后缀处理
    expect(cutString("hello", 2, null as unknown as string)).toBe("he");
    expect(cutString("hello", 3, Symbol("s") as unknown as string)).toBe("hel");
    // 无限长度不截断
    expect(cutString("hello", Number.POSITIVE_INFINITY)).toBe("hello");
    expect(cutString("hello", Number.NEGATIVE_INFINITY)).toBe("");
  });

  it("cleanString / stripHtml / maskSensitive 对非字符串保持既有兜底", () => {
    expect(cleanString(null as unknown as string)).toBe("");
    expect(stripHtml(123 as unknown as string)).toBe("");
    expect(maskSensitive(Symbol("x") as unknown as string)).toBe("");
    expect(maskSensitive(0)).toBe("*");
  });
});

describe("maskSensitive", () => {
  it("手机号保留前 3 后 4", () => {
    expect(maskSensitive("13812345678")).toBe("138****5678");
    expect(maskSensitive("138 1234 5678")).toBe("138****5678");
    expect(maskSensitive(13812345678)).toBe("138****5678");
  });

  it("邮箱隐藏 @ 前的主体部分", () => {
    expect(maskSensitive("user@example.com")).toBe("use***@example.com");
    expect(maskSensitive("a@example.com")).toBe("a***@example.com");
  });

  it("身份证保留前 6 后 4", () => {
    expect(maskSensitive("110101199001011234")).toBe("110101********1234");
  });

  it("固定电话与车牌号按位数保留首尾", () => {
    expect(maskSensitive("01012345678")).toBe("010****5678");
    expect(maskSensitive("0101234567")).toBe("010***4567");
    expect(maskSensitive("8888888")).toBe("888**88");
    // 8 位本地号码：前 3 后 2，中间 3 个星号，结果长度保持不变
    expect(maskSensitive("12345678")).toBe("123***78");
    expect(maskSensitive("京A12345")).toBe("京A***45");
  });

  it("未命中号码格式时按姓名规则脱敏", () => {
    expect(maskSensitive("")).toBe("");
    expect(maskSensitive("   ")).toBe("");
    expect(maskSensitive("李")).toBe("*");
    expect(maskSensitive("张三")).toBe("张*");
    expect(maskSensitive("王小明")).toBe("王*明");
    expect(maskSensitive("欧阳娜娜")).toBe("欧**娜");
    // 5~6 字保留首字符与末 2 字
    expect(maskSensitive("欧阳娜娜啊")).toBe("欧**娜啊");
    expect(maskSensitive("欧阳娜娜啊啊")).toBe("欧***啊啊");
    // 7~10 字保留前 2 后 2
    expect(maskSensitive("abcdefg")).toBe("ab***fg");
    expect(maskSensitive("abcdefghij")).toBe("ab******ij");
    expect(maskSensitive("一二三四五六七八九十甲")).toBe("一二三****八九十甲");
  });

  it("邮箱域名过短时不按邮箱脱敏，退回姓名规则", () => {
    expect(maskSensitive("a@b")).toBe("a*b");
  });

  it("8 位车牌号保留前 2 后 2", () => {
    expect(maskSensitive("京A123456")).toBe("京A****56");
  });
});

describe("stripHtml 线性扫描与边界（1.1.0）", () => {
  it("未闭合标签 / 注释 / 脚本块按线性时间处理", () => {
    const start = Date.now();
    expect(stripHtml("<a".repeat(16_000))).toBe("<a".repeat(16_000));
    expect(stripHtml("<script".repeat(16_000))).toBe("<script".repeat(16_000));
    expect(stripHtml("<!--".repeat(16_000))).toBe("<!--".repeat(16_000));
    expect(Date.now() - start).toBeLessThan(500);
  });

  it("保持注释 / script / style / 标签的既有移除语义", () => {
    expect(stripHtml("<>")).toBe("<>");
    expect(stripHtml("<!-- a > b")).toBe("b");
    expect(stripHtml("<!-- unclosed")).toBe("<!-- unclosed");
    expect(stripHtml("<SCRIPT>x</SCRIPT>ok")).toBe("ok");
    expect(stripHtml("<style>.a{}</style>ok")).toBe("ok");
    expect(stripHtml("a < b > c")).toBe("a  c");
  });
});
