# @vueboot/mapper — 取值与实体映射

零依赖、纯函数的取值与实体映射工具，专为「接口返回结构不稳定」的前端开发快速适配后端API场景设计：
多候选键名按序尝试、类型不符自动回退、原型链安全、错误可聚合。

导入：`import { Mapper, MapperQuery, MapperError } from "@vueboot/mapper"`。

## 两套入口

| 入口 | 形态 | 适用场景 |
| --- | --- | --- |
| `MapperQuery(source)` | 链式 | 从深层结构取单个值：token、配置、局部字段 |
| `Mapper.define(fields)` | 声明式 | mapper 适配层：一次定义整个实体形状 |

两者共用同一套 `.keys()` 候选规则与类型转换，行为一致。

## 链式取值

```ts
import { MapperQuery } from "@vueboot/mapper";

const name = MapperQuery(api)
  .keys("nickname", "name", ["user", "displayName"])
  .string("匿名", { emptyAsInvalid: true });
```

终结函数与默认值：

```ts
MapperQuery(api).keys("age").int(0);            // 整数
MapperQuery(api).keys("price").float(0);        // 浮点/任意有限数字
MapperQuery(api).keys("price").abs(0);          // 绝对值（默认值原样返回）
MapperQuery(api).keys("vip").bool(false);       // 宽松布尔
MapperQuery(api).keys("tags").array<string>();  // 数组
MapperQuery(api).keys("meta").record();         // 普通对象
MapperQuery(api).keys("state").oneOf(["on", "off"] as const, "off");
MapperQuery(api).keys("payload").raw();         // 任意非 null 值
MapperQuery(api).keys("id").exists();           // 是否可达且非 null
```

数字允许字符串形式时显式开启 `coerce`：

```ts
MapperQuery(api).keys("count").int(0, { coerce: true }); // "18" → 18
```

## 声明式映射

```ts
import { Mapper, Infer } from "@vueboot/mapper";

const card = Mapper.define({
  cardId: Mapper.int().required(),
  cardSn: Mapper.string().required(),
  tenantId: Mapper.number(),
  title: Mapper.string(),
  isLimit: Mapper.bool(),                 // 0 / 1 / "1" / true 都能转
  periodStartAt: Mapper.string().map(toDayjs),
  remark: Mapper.string().optional(),
  notices: Mapper.array(
    Mapper.record({
      id: Mapper.string().keys("notice_id", "noticeId").required(),
      title: Mapper.string(),
    }),
  ),
});

const entity = card.parse(raw, { api: "card/list" });
type Card = Infer<typeof card>;
```

字段修饰器：

| 方法 | 含义 |
| --- | --- |
| `.keys(...)` | 追加候选键；声明后字段名不再参与匹配 |
| `.required()` | 缺失或类型不符即收集错误 |
| `.optional()` | 缺失时为 `undefined` |
| `.default(v)` | 缺失时用 `v`（等价于构造器第一个参数） |
| `.map(fn)` | 对结果做转换，输出类型随之改变 |

字段构造器签名与链式终结器一致：`Mapper.xxx(defaultVal?, options?)`。

## keys 候选规则

- `string` 视为**一级键名**：`.keys("data.name")` 查的是字面键 `"data.name"`。
- `string[]` 视为**多级路径**：`.keys(["data", "name"])`；数组下标写成字符串 `"0"`。
- 候选按声明顺序尝试，第一个「可达且类型匹配」的胜出。
- `null` / `undefined` 视为缺失，继续尝试下一候选。
- 多个候选可多次 `.keys()` 累积。
- 不调用 `.keys()` 时，使用字段名本身作为唯一候选。

```ts
// 依次尝试 a、b、c.d，都没有才用 "兜底"
Mapper.string("兜底").keys("a", "b", ["c", "d"]);
```

## 类型转换规则

| 类型 | 行为 |
| --- | --- |
| `string()` | 默认 `trim`；`emptyAsInvalid: true` 时空白视为无效 |
| `int()` / `float()` / `number()` | 严格模式只接受 JS 数字；`{ coerce: true }` 额外接受 JSON 数字字符串 |
| `bool()` | 宽松：`true/false`、非零数字、`"true"/"1"/"yes"/"on"` 等、包装对象走 `valueOf()` |
| `array()` | 只校验是数组；传入元素字段时逐项解析 |
| `record()` | 只接受原型为 `Object.prototype` 或 `null` 的普通对象 |
| `oneOf(allowed, default)` | 值必须命中白名单；默认值必须在白名单内 |

自定义「真/假」字符串集合：

```ts
Mapper.bool(false, { trueStrings: ["ok"], falseStrings: ["ko"] });
```

## 错误处理

`.parse()` 单次遍历、**聚合全部错误**后抛 `MapperError`：

```ts
import { MapperError } from "@vueboot/mapper";

try {
  card.parse(raw, { api: "card/list" });
} catch (error) {
  if (error instanceof MapperError) {
    error.api;      // "card/list"
    error.issues;   // [{ path: "cardSn", message: "字段缺失（尝试 cardSn）" }, ...]
  }
}
```

`path` 是完整字段路径，数组元素带下标：`notices[0].id`。

## 与业务适配层的边界（ApiMappingError）

`MapperError` 只提供**结构化 issues**，不认识业务层的 `ApiMappingError`、HTTP 语义或中文文案。
业务错误契约由使用方的应用层适配（本包不包含）：

```ts
// 业务层：错误类型、文案、列表守卫都在这里
export class ApiMappingError extends Error { /* [api:xxx] detail */ }

export function parseEntity(schema, source, api) {
  try {
    return schema.parse(source);
  } catch (error) {
    if (error instanceof MapperError) {
      throw new ApiMappingError(api, error.issues.map(formatIssue).join("; "));
    }
    throw error;
  }
}

export function parseList(schema, source, api) {
  if (!Array.isArray(source)) throw new ApiMappingError(api, "响应不是数组");
  return source.map((item) => parseEntity(schema, item, api));
}
```

职责划分：

| 能力 | `@vueboot/mapper` | 使用方应用层 |
| --- | --- | --- |
| 字段表、候选路径、类型转换、`required/optional/default` | ✅ | 配置 |
| `emptyAsInvalid` 等字段语义 | ✅ | 配置 |
| `MapperError.issues` 结构化错误 | ✅ | 读取 |
| `ApiMappingError`、`[api:...]` 前缀、中文文案、源字段标注 | ❌ | ✅ |
| 顶层列表守卫（“响应不是数组”等接口契约） | ❌ | ✅ |
| `parseEntity` / `parseList` 桥接 | ❌ | ✅ |

原则：**mapper 只回答“结构与类型对不对”，应用层回答“这个接口怎么报错”**。
需要新的错误文案 / 错误类型时改应用层适配；只有当某个结构能力在多个业务中重复出现
（例如通用的 `safeParse`、带 issue 聚合的顶层 `parseList`）才评估扩展本包。
团队多个项目复用时，优先抽业务工具包（如 `@team/api-kit`），而不是扩大 mapper 的公共面。

**不要**把 `ApiMappingError`、接口前缀、错误文案、源字段展示、HTTP 语义放进本包。

## 设计约束

- 纯函数、零依赖，**不得** import Vue、axios、应用层代码或 `@/` 别名。
- 字段与链式对象都**不可变**，每个修饰方法返回新实例，可安全缓存复用。
- 访问 `__proto__` / `constructor` / `prototype` 一律判为路径不通，防止原型链污染；
  字段名本身使用这些键时仍会作为普通自有属性写入输出对象，不会改写原型。
- `Optional` 字段在结果中为 `undefined`（键存在，值为 `undefined`），类型上是 `T | undefined`。
- `array()` / `record()` 的缺失兜底（`[]` / `{}`）是构造时给定的原值，不会再用元素字段 / 字段表重新解析。