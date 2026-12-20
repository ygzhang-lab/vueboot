import { describe, expect, it } from "vitest";
import { MapperQuery } from "../index";

describe("链式入口", () => {
  it("按多级路径从源对象取值", () => {
    const source = { data: { name: "Tom" } };
    expect(MapperQuery(source).keys(["data", "name"]).string()).toBe("Tom");
  });

  it("源对象属性 getter 抛错时按不可达处理", () => {
    const source = {
      get name(): string {
        throw new Error("source getter boom");
      },
    };
    expect(MapperQuery(source).keys("name").string("兜底")).toBe("兜底");
    expect(MapperQuery(source).keys("name").exists()).toBe(false);
  });
});

describe("keys 候选", () => {
  it("string 为一级键，按声明顺序取第一个命中", () => {
    const user: Record<string, unknown> = { nickname: undefined, name: "张三" };
    expect(
      MapperQuery(user).keys("nickname", "name", "displayName").string("匿名"),
    ).toBe("张三");
    expect(MapperQuery(user).keys("missing").string("匿名")).toBe("匿名");
  });

  it("类型不符时继续试下一个候选", () => {
    expect(
      MapperQuery({ age: "18", ageNum: 20 }).keys("age", "ageNum").integer(),
    ).toBe(20);
  });

  it("string[] 为多级路径", () => {
    const source = { data: { user: { name: "李四" } } };
    expect(MapperQuery(source).keys(["data", "user", "name"]).string()).toBe(
      "李四",
    );
  });

  it("支持数组下标（字符串数字段）", () => {
    const source = { data: { tokens: [{ value: "r1" }] } };
    expect(
      MapperQuery(source).keys(["data", "tokens", "0", "value"]).string(),
    ).toBe("r1");
  });

  it("多次 keys 累积，顺序保持", () => {
    const source = { a: 1, b: 2 };
    expect(MapperQuery(source).keys("a").keys("b").integer()).toBe(1);
    expect(MapperQuery(source).keys("missing").keys("b").integer()).toBe(2);
  });

  it("链式调用不可变，互不影响", () => {
    const base = MapperQuery({ a: 1, b: 2 });
    expect(base.keys("a").integer()).toBe(1);
    expect(base.keys("b").integer()).toBe(2);
  });

  it("空参数或空数组候选抛错", () => {
    expect(() => MapperQuery({}).keys()).toThrow();
    expect(() => MapperQuery({}).keys([])).toThrow();
  });

  it("复制传入的路径数组", () => {
    const segments = ["a", "b"];
    const query = MapperQuery({ a: { b: 1 } }).keys(segments);
    segments.push("c");
    expect(query.integer(0)).toBe(1);
  });
});

describe("原型链安全", () => {
  it("危险 key 一律无效，即使源对象自带同名自有属性", () => {
    const polluted = JSON.parse(
      '{"__proto__":{"polluted":true},"constructor":{"x":1},"prototype":{"y":2}}',
    ) as Record<string, unknown>;
    expect(
      MapperQuery(polluted).keys(["__proto__", "polluted"]).bool(false),
    ).toBe(false);
    expect(MapperQuery(polluted).keys(["constructor", "x"]).integer(-1)).toBe(-1);
    expect(MapperQuery(polluted).keys(["prototype", "y"]).integer(-1)).toBe(-1);
  });

  it("原型上的属性不可读", () => {
    expect(MapperQuery({}).keys("toString").exists()).toBe(false);
    expect(MapperQuery({}).keys("constructor").exists()).toBe(false);
  });

  it("函数不作为容器下钻", () => {
    const fn = Object.assign(() => 1, { meta: { id: 9 } });
    expect(MapperQuery({ fn }).keys(["fn", "meta", "id"]).integer(-1)).toBe(-1);
    expect(MapperQuery({ fn }).keys("fn").raw()).toBe(fn);
  });

  it("访问危险 key 不会污染 Object.prototype", () => {
    MapperQuery(JSON.parse('{"__proto__":{"polluted":true}}'))
      .keys(["__proto__", "polluted"])
      .string();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("数组下标硬化", () => {
  const source = { items: [{ id: 7 }] };

  it("数组的 length 不属于 JSON 数据", () => {
    expect(MapperQuery(source).keys(["items", "length"]).integer(-1)).toBe(-1);
  });

  it("下标可命中，越界回退默认值", () => {
    expect(MapperQuery(source).keys(["items", "0", "id"]).integer()).toBe(7);
    expect(MapperQuery(source).keys(["items", "9", "id"]).integer(-1)).toBe(-1);
  });

  it("前导零、负数与小数下标均不视为数组下标", () => {
    const withProps = { items: Object.assign([{ id: 7 }], { "01": { id: 8 } }) };
    expect(MapperQuery(withProps).keys(["items", "01"]).raw()).toBeUndefined();
    expect(MapperQuery(source).keys(["items", "-1"]).integer(-1)).toBe(-1);
    expect(MapperQuery(source).keys(["items", "1.0"]).integer(-1)).toBe(-1);
  });
});
