# @vueboot/mapper — 取值与实体映射

← [VueBoot](../../README.md) · [Mapper 接口参考（API）](./API.md)

**Tree-shaking**：支持（ESM only + `sideEffects: false`，模块求值无副作用，按名导入即可移除未使用的导出）。

JSON/纯粹对象数据 Mapper 取值与实体映射工具，零依赖、纯函数，专治「接口返回结构不稳定」：同一份数据换个后端就字段改名、数字给成字符串、字段时有时无。`@vueboot/mapper` 用候选键按序回退、类型不符兜底、错误一次性聚合，把这些判断从业务代码里抽出来。

## 安装

```bash
pnpm add @vueboot/mapper
```

没有 peer 依赖，Node 18+ / 任意现代打包器，ESM only，`sideEffects: false` 可安全 tree-shake。

## 快速开始

```ts
import { MapperQuery } from "@vueboot/mapper";

// api 为接口返回的原始对象
const name = MapperQuery(api)
  .keys("nickname", "name", ["user", "displayName"])
  .string("匿名", { emptyAsInvalid: true });
```

依次尝试 `api.nickname` → `api.name` → `api.user.displayName`，第一个可用字符串胜出；都不可用（含空串）时返回 `"匿名"`。`string()` / `int()` / `bool()` / `array()` / `record()` 等终结方法都支持这种写法，省略默认值时按类型取零值（`""` / `0` / `false` / `[]` / `{}`；`raw()` 为 `undefined`）。

链式入口还可以标记必填、在解析后追加转换：

```ts
// 所有候选都缺失或类型不符时直接抛 MapperError
MapperQuery(api).keys("id", ["data", "id"]).required().int();

// map 在终结器解析（含兜底值）之后按顺序执行
MapperQuery(api)
  .keys("name")
  .string("", { map: [(s) => s.trim(), (s) => s.toUpperCase()] });
```

声明式映射则一次定义整个实体：

```ts
import { Mapper, type Infer } from "@vueboot/mapper";

const card = Mapper.define({
  cardId: Mapper.int().required(),
  periodStartAt: Mapper.string().map(toDayjs), // toDayjs 为业务转换函数；输出类型变为 Dayjs
  remark: Mapper.string().optional(), // 缺失时为 undefined
  notices: Mapper.array(
    Mapper.record({
      // 逐项解析，错误路径带下标
      id: Mapper.string().keys("notice_id", "noticeId").required(),
    }),
  ),
});
const entity = card.parse(raw, { api: "card/list" });
type Card = Infer<typeof card>;
```

字段修饰器就 5 个，都返回新实例、可缓存复用：`.keys()` 追加候选、`.required()` 必填、`.optional()` 可缺省、`.default(v)` 兜底值、`.map(fn)` 转换输出。`required` / `optional` / `default` 三者互斥，最后一个生效。`.default(v)` 与构造器的 `defaultVal` 走同一套归一化：基础类型字段的非法值回退零值，`oneOf` 的默认值必须在白名单内。

转换速查（完整规则表见 [API.md](./API.md)）：

- `string()` 默认 `trim()`；加 `{ emptyAsInvalid: true }` 后空串视为无效，继续回退。
- `int()` / `float()` 严格只认 JS 数字；后端给字符串时加 `{ coerce: true }`。
- `bool()` 宽松：`0/1`、`"1"/"0"`、`"true"/"false"`、`"yes"/"no"`、`"on"/"off"` 都能转。

## 常用任务

### 数字字符串怎么办

`int()` / `float()` / `number()` 默认严格，`"18"` 不会被当成数字。确认后端给的是 JSON 数字字符串时显式开启 `coerce`（只认 JSON 数字文法，`0x10`、`1_000`、`+1`、`.5`、`5.` 一律拒绝）：

```ts
MapperQuery(api).keys("count").int(0, { coerce: true }); // "18" → 18
Mapper.int(0, true); // boolean 简写
```

### 多级路径与多候选

`string` 是一级字面键，`string[]` 是多级路径，可以混在同一个 `.keys()` 里、也可以多次调用累积，按声明顺序尝试；数组下标写成字符串，如 `["notices", "0", "id"]`：

```ts
MapperQuery(api)
  .keys("data.name", ["data", "name"], ["payload", "name"])
  .string();
```

### bool 宽松转换

`Mapper.bool()` 默认把 `0/1`、`"1"/"0"`、`"true"/"false"`、`"yes"/"no"` 等都转成布尔，非空且不在假集合里的字符串按 `true` 处理。后端有自己的一套词时整体覆盖：`Mapper.bool(false, { trueStrings: ["ok"], falseStrings: ["ko"] })`。

### 批量解析列表

本包只解析单个对象，列表守卫和循环属于应用层。业务层写一个 5 行桥接即可：

```ts
// 业务层：不在 @vueboot/mapper 内
export function parseList(schema, source, api) {
  if (!Array.isArray(source)) throw new ApiMappingError(api, "响应不是数组");
  return source.map((item) => schema.parse(item, { api }));
}
```

### 错误聚合捕获

`parse()` 一次遍历收集全部问题，最后抛出一个 `MapperError`，所以一次就能看到所有坏字段：

```ts
import { MapperError } from "@vueboot/mapper";
try {
  card.parse(raw, { api: "card/list" });
} catch (error) {
  if (error instanceof MapperError) {
    error.api; // "card/list"
    error.issues; // [{ path: "notices[0].id", message: "字段缺失（尝试 notice_id / noticeId）" }]
  }
}
```

`issues[].path` 是完整路径，数组元素带下标（`notices[0].id`），可直接用来渲染表单错误或拼日志。

## FAQ

**传入错误类型会怎样？**
自 `0.5.0` 起，非法 keys、非函数 `map`、非数组 `oneOf` 白名单、畸形字段表会抛明确错误：候选类型错误抛 `TypeError`，空参数 / 空数组候选抛 `Error`；`null` / 非对象 options 按省略处理。自 `0.6.1` 起，`options` 传数组会抛 `TypeError`，`.default(v)` 与构造器 `defaultVal` 使用同一套归一化：基础类型字段的非法值回退零值，`oneOf` 的默认值必须在白名单内。`raw(defaultVal)` 显式传 `null` 时会原样返回该值（当前已知限制），详见 [API.md](./API.md#边界条件)。合法的候选语义、`required` 聚合与原型安全不变。

**字段缺失该用 `default` 还是 `required`？**
取决于这个字段缺失后业务能不能继续：有合理空值（标题、备注、列表）用 `default` / `optional`；缺失就意味着接口契约坏了（id、单号）用 `required`，让它进 `issues` 而不是被静默填空。`optional()` 保留键且值为 `undefined`，`default(v)` 给具体兜底值。

**后端把数字给成字符串怎么办？**
加 `{ coerce: true }`（或 `Mapper.int(0, true)`）。它只接受 JSON 数字字面量：`"18"`、`"-3.14"`、`"1e3"` 可以，`0x10` / `1_000` / `+1` / `.5` / `5.` 会被当成类型不符继续回退。

**多级路径 / 多个候选键怎么写？`data.name` 和 `["data","name"]` 有什么区别？**
`"data.name"` 是**字面键名**，查的是对象上真实存在的 `"data.name"` 键；`["data", "name"]` 才是**多级路径**，依次下钻 `data` → `name`。多个候选直接并排传入 `.keys()` 或多次调用，按顺序回退。

**错误怎么聚合并映射成业务错误类型？**
捕获 `MapperError` 后读 `error.api` 与 `error.issues`，在应用层转成自己的错误类型（如 `ApiMappingError`）和文案。包内不导出 `parseList` / `safeParse`，也不认识业务错误类型，桥接代码属于应用层。

**链式取到的对象 / 数组能直接修改吗？**
不能当成副本用。`MapperQuery().array()` 返回源数组本身、`record()` 返回源对象本身，不复制；声明式 `Mapper.array()` / `Mapper.record()` 不传元素字段 / 字段表时同样直接返回原值。返回值和源数据是同一个引用：修改返回值会写回源数据，需要隔离时自行拷贝，包内不做深拷贝也不冻结。细节见 [API.md](./API.md#原型安全与不可变性)。

**链式 `required()` 会聚合错误吗？**
不会。链式一次只取一个值，失败立即抛 `MapperError`，只有一条 issue（`path` 为首个候选路径，如 `id`，候选列表在 `message` 里）；需要一次收集全部字段错误时用声明式 `Mapper.define().parse()`。

**`map` 能写多个转换吗？**
能。终结器的 `map` 接受单个函数或函数数组，数组按声明顺序依次执行；它作用于解析结果与兜底值，返回类型仍由终结器决定。

**为什么 `__proto__` 字段不会污染原型？**
任何路径段命中 `__proto__` / `constructor` / `prototype` 都直接判为不可达；即使它作为字段名出现，输出也会被安全地写成普通自有属性。细节见 [API.md](./API.md#原型安全与不可变性)。

## 与业务层的边界

本包只回答「结构与类型对不对」：字段表、候选路径、`required` / `optional` / `default`、`MapperError.issues`。
「这个接口怎么报错、文案怎么写、响应是不是数组」属于应用层。`ApiMappingError`、错误前缀、列表守卫、`parseEntity` / `parseList` 桥接都不在本包内，也不应下沉进来。完整职责表见 [API.md](./API.md#与业务层-apimappingerror-的边界)。

## 测试覆盖率

`pnpm test:coverage` 最近一次全量结果：

| 语句 | 分支 | 函数 | 行 |
| --- | --- | --- | --- |
| 99.11% | 98.16% | 98.95% | 99.33% |

在仓库根目录执行 `pnpm test:coverage` 可复现；低于 `vitest.config.ts` 的阈值时命令失败。

## 延伸阅读

- [Mapper 接口参考（API.md）](./API.md)：全部签名、转换规则表、错误形状、原型安全与边界。
- [VueBoot](../../README.md)：VueBoot 整体定位、五个子包的分工与安装。
