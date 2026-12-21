<p align="center">
  <img src="https://raw.githubusercontent.com/ygzhang-lab/vueboot/main/assets/logo.svg" width="88" height="88" alt="VueBoot" />
</p>

# @vueboot/mapper — 零依赖纯函数取值与实体映射

<p align="center">
  <a href="https://www.npmjs.com/package/@vueboot/mapper"><img src="https://img.shields.io/npm/v/@vueboot/mapper" alt="npm" /></a>
  <a href="https://github.com/ygzhang-lab/vueboot/actions/workflows/ci.yml"><img src="https://github.com/ygzhang-lab/vueboot/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/ygzhang-lab/vueboot/blob/main/LICENSE"><img src="https://img.shields.io/github/license/ygzhang-lab/vueboot" alt="License" /></a>
  <img src="https://img.shields.io/badge/module-ESM%20only-f9a03c" alt="ESM only" />
  <img src="https://img.shields.io/badge/tree--shaking-yes-42b883" alt="Tree-shaking" />
  <img src="https://img.shields.io/badge/dependencies-0-brightgreen" alt="Zero dependencies" />
  <img src="https://img.shields.io/badge/SSR%20%2F%20Node-ready-339933" alt="SSR / Node ready" />
</p>

← [VueBoot](../../README.md) · [Mapper 接口参考（API）](./docs/API.md) · [设计说明](./docs/design.md) · [链式取值](./docs/query.md) · [声明式实体映射](./docs/schema.md) · [类型转换与精度](./docs/conversions.md)

**Tree-shaking**：支持（ESM only + `sideEffects: false`，模块求值无副作用，按名导入即可移除未使用的导出）。

`@vueboot/mapper` — 零依赖纯函数取值与实体映射。它面向 Vue 3 项目，零依赖、纯函数、不访问 DOM，专治「接口返回结构不稳定」：同一份数据换个后端就字段改名、数字给成字符串、字段时有时无。它用候选键按序回退、类型不符兜底、错误一次性聚合，把这些判断从业务代码里抽出来。

## 1 介绍

### 1.1 简介

`@vueboot/mapper` 提供两套共享同一套候选解析与类型转换规则的入口：

- **链式取值 `MapperQuery(source)`**：从任意结构里按候选路径取单个值，适合 token、配置、局部字段、可选嵌套值；
- **声明式实体映射 `Mapper.define(fields)`**：一次定义整个对象形状，调用 `schema.parse(raw, { api })` 产出实体，适合 API 适配层、列表项、嵌套对象与数组。

两者共用 `src/internal.ts`：`.keys()` 语义、字符串 / 数字 / 布尔转换、原型安全与入口兜底完全一致；差别只在聚合方式——链式遇到第一个匹配即返回，声明式逐字段解析并在一次遍历后聚合全部错误。

```ts
import { Mapper, MapperQuery, type Infer } from "@vueboot/mapper";

// 链式：从接口返回里取单个值
const name = MapperQuery(api)
  .keys("nickname", "name", ["user", "displayName"])
  .string("匿名", { emptyAsInvalid: true });

// 声明式：一次定义整个实体
const card = Mapper.define({
  cardId: Mapper.integer().required(),
  title: Mapper.string(),
});
const entity = card.parse(raw, { api: "card/list" });
type Card = Infer<typeof card>;
```

### 1.2 特性

- **候选键按序回退**：`string` 为一级字面键，`string[]` 为多级路径，支持数组下标；按声明顺序尝试，第一个「可达且类型匹配」的候选胜出。
- **类型不符兜底**：缺失或类型不符时回退默认零值（`""` / `0` / `false` / `[]` / `{}` / `undefined`）；`optional()` 缺失为 `undefined`；`required()` 记录错误而不是静默填空。
- **错误一次性聚合**：声明式 `parse()` 单次遍历收集全部字段问题后抛出 `MapperError`，`issues` 带完整路径（含数组下标如 `notices[0].id`）。
- **字段描述符不可变**：`.keys()` / `.required()` / `.optional()` / `.default()` / `.map()` 都返回新实例，可安全缓存复用。
- **原型链安全**：路径段命中 `__proto__` / `constructor` / `prototype` 一律不可达；深取值只读自有属性；输出字段用 `Object.defineProperty` 写入，字段名是 `__proto__` 也不会污染原型。
- **数字规则严格可控**：默认只认 JS 数字，开启 `coerce` 后只接受 JSON 数字字面量；`integer()` 支持 `roundMode` 取整，`float()` 支持 `precision` / `roundMode` 精度舍入。
- **入参兜底与异常安全**：非法 keys / options / defaultVal / map / oneOf 白名单 / 字段表在调用或构造阶段显式抛文档化 `Error` / `TypeError` / `RangeError`，或回退零值；`null` / 非对象 options 按省略处理；Proxy / 抛错 getter / revoked Proxy 在取值与校验阶段按兜底处理，不穿透为原生属性读取异常（字段描述符本身为 revoked Proxy 时按非法字段描述符抛 `TypeError`）。
- **类型推导**：`Infer<typeof schema>` 从字段表推导实体类型，链式终结器返回对应类型（`Field<T>` 仅类型导出）。
- **零依赖、纯函数、SSR 安全**：不 import Vue / axios / Node 内置模块，不访问 DOM，同一输入永远同一输出；ESM only、`sideEffects: false` 可安全 tree-shake。

### 1.3 应用场景

- **Vue 3 项目 API 适配层**：后端字段命名不稳定（`card_id` / `cardId` / `id`）时，用 `Mapper.define` 统一成前端实体类型。
- **接口响应解包取值**：token、用户昵称、分页游标等散落在多层结构中的单值，用 `MapperQuery` 多候选回退取值。
- **数字字符串与精度处理**：后端把整数 / 金额给成 `"18"`、`"12.3456"` 时，用 `coerce`、`roundMode`、`precision` 统一归一。
- **表单 / 展示层容错**：缺失字段按业务选择 `required` 报错或 `default` / `optional` 兜底，避免到处写 `a ?? b ?? c` 与 `typeof` 判断。
- **列表与嵌套实体**：`Mapper.array(...)` / `Mapper.record(...)` 递归解析并聚合带下标的错误路径。
- **Node / SSR / 纯逻辑层**：零依赖、无 DOM 访问，可用于服务端渲染、Node 脚本与单测。

### 1.4 详细设计、约束与依赖

更详细的子包介绍（设计取舍、关键约束、依赖边界、适用于 / 不适用于哪些场景）见 [docs/design.md](./docs/design.md)。

| 子文档 | 内容 |
| --- | --- |
| [设计说明](./docs/design.md) | 核心设计、约束、依赖、适用于 / 不适用场景、职责边界 |
| [链式取值 MapperQuery](./docs/query.md) | `source` 语义、候选键、数组下标、`required`、`map`、`exists`、不可变性 |
| [声明式实体映射](./docs/schema.md) | 字段表、`Field` 修饰器、嵌套 `array` / `record`、错误聚合、原型安全 |
| [类型转换与精度](./docs/conversions.md) | 字符串 / 数字 / 布尔 / 枚举 / 数组 / 对象规则、`coerce`、`roundMode`、`precision`、默认值归一化 |

## 2 安装

```bash
pnpm add @vueboot/mapper
```

- 没有 peer 依赖，也不依赖 Vue 运行时可单独用于 Node / SSR；
- Node 18+、任意现代打包器，ESM only，`sideEffects: false` 可安全 tree-shake；
- 构建目标 ES2020，不访问 DOM，不引入 Node 内置模块，与其他 `@vueboot/*` 包互不依赖；
- 包入口只有 `@vueboot/mapper`，不提供子路径入口，也不提供聚合包。

## 3 使用（Vue 3 项目）

下面按一个 Vue 3 项目接入「字段适配」的真实工作流程展开，按两套风格接口拆分为两个章节：

```text
链式取值 MapperQuery（取单值：token / 配置 / 局部字段）
  → 声明式实体映射 Mapper.define（API 适配层：实体 / 列表 / 嵌套对象）
  → 类型转换与数字精度
  → 落地推荐、安全实践与边界提醒
```

每一部分都由浅入深给出可落地示例，并说明落地推荐与适配边界。

### 3.1 链式取值（`MapperQuery`）

#### 3.1.1 快速入门：候选键按序回退

```ts
import { MapperQuery } from "@vueboot/mapper";

// api 为接口返回的原始对象
const name = MapperQuery(api)
  .keys("nickname", "name", ["user", "displayName"])
  .string("匿名", { emptyAsInvalid: true });
```

依次尝试 `api.nickname` → `api.name` → `api.user.displayName`，第一个可用字符串胜出；都不可用（含空串）时返回 `"匿名"`。`string()` / `integer()` / `float()` / `number()` / `bool()` / `array()` / `record()` / `oneOf()` / `raw()` / `abs()` 等终结方法都支持这种写法，省略默认值时按类型取零值（`""` / `0` / `false` / `[]` / `{}`；`raw()` 为 `undefined`；`oneOf()` 无零值，默认值必填）。

接口响应解包是高频场景，直接用多级路径从响应外层下钻：

```ts
// 响应形态：{ code: 0, data: { token, user: { nickname } } }
const token = MapperQuery(response)
  .keys(["data", "token"], ["token"])
  .required()
  .string();
const nickname = MapperQuery(response)
  .keys(["data", "user", "nickname"], ["user", "name"])
  .string("匿名");
```

- `source` 可以是任意值：对象、数组、`null` 或原始值；不可达即视为缺失，不会抛错。
- `string` 是一级**字面键**：`.keys("data.name")` 查的是名为 `"data.name"` 的键，不是嵌套路径；`["data", "name"]` 才是多级路径。
- 多个候选可并排传入或多次调用 `.keys()` 累积，先声明的先尝试；`null` / `undefined` 视为缺失继续下一个候选。
- 数组下标写成字符串，如 `["notices", "0", "id"]`；`"length"` / `"01"` / 负数 / 小数等非 JSON 下标不可达。

#### 3.1.2 必填与错误形状

```ts
// 所有候选都缺失或类型不符时直接抛 MapperError
MapperQuery(api).keys("id", ["data", "id"]).required().integer();
```

- 所有候选失败时**终结调用**抛 `MapperError`，`api` 恒为 `undefined`，恰好一条 issue。
- issue 的 `path` 是首个候选路径（如 `id`），未声明候选时为 `<query>`；候选列表只出现在 `message` 中，如 `field missing (tried id / data.id)` / `type mismatch (tried id / data.id)`；未声明任何候选时 `message` 为 `field missing (no candidate keys declared)`。
- 候选只有缺失或空白字符串时归类为 `field missing`，存在非空白但不匹配的值时归类为 `type mismatch`；空白串是否算有效值仍由终结器决定（`string()` 默认接受空白串，除非 `emptyAsInvalid: true`）。
- 终结器带默认值时依然抛错：`required` 优先，默认值不能掩盖必填。
- `exists()` 是谓词，不受 `required` 影响。
- 链式一次只取一个值，不做跨字段聚合；需要聚合全部错误时用 [3.2 声明式实体映射](#32-声明式实体映射mapperdefine)。

#### 3.1.3 解析后转换与不可变复用

`map` 是终结器 options 的一部分，在解析（含兜底值）之后按顺序执行：

```ts
MapperQuery(api)
  .keys("name")
  .string("", { map: [(s) => s.trim(), (s) => s.toUpperCase()] });
MapperQuery(api).keys("n").integer(0, { map: (n) => n * 2 });
```

- 单个函数执行一次；函数数组按声明顺序依次执行；空数组原样返回；`null` / `undefined` 视为不转换。
- 在终结器解析后执行，**兜底值也执行**；`required` 抛错时不执行；函数自身异常原样抛出。
- `abs` 先取绝对值再执行 `map`；合法的兜底值不取绝对值（非有限 / 非数字回退 `0`），但仍过 `map`。
- `float` 的 `precision` 舍入在 `map` 之前执行；`integer` 取整在 `map` 之前执行。
- 数字终结器的 `boolean` 简写（`integer(0, true)`）只开启 `coerce`，不携带 `map`；需要 `map` 时传对象选项。
- `map` 不是函数 / 函数数组，或数组含非函数项时抛 `TypeError`；空数组原样返回。

`MapperQuery` 对象不可变：`.keys()` / `.required()` 都返回新实例，可安全缓存同一份基础查询供多个组件 / store 复用；`exists()` 与各终结器可反复调用，互不影响。

```ts
// 运行时模块里缓存基础查询，组件里按需终结
const baseQuery = MapperQuery(api).keys(["data", "profile"]);

export function displayName(): string {
  return baseQuery.keys("displayName", "name").string("匿名");
}
export function avatarUrl(): string {
  return baseQuery.keys("avatarUrl", "avatar").string("");
}
```

完整语义、边界与不可变性细节见 [docs/query.md](./docs/query.md) 与 [API.md](./docs/API.md#mapperquery)。

### 3.2 声明式实体映射（`Mapper.define`）

#### 3.2.1 定义实体与类型推导

```ts
// src/api/schemas.ts
import { Mapper, type Infer } from "@vueboot/mapper";

export const cardSchema = Mapper.define({
  cardId: Mapper.integer().required(),
  periodStartAt: Mapper.string().map(toDayjs), // toDayjs 为业务转换函数；输出类型变为 Dayjs。.map 定义时会立即对默认值 "" 执行一次，toDayjs 需能安全处理 ""
  remark: Mapper.string().optional(), // 缺失时为 undefined
  notices: Mapper.array(
    Mapper.record({
      id: Mapper.string().keys("notice_id", "noticeId").required(),
    }),
  ),
});

export type Card = Infer<typeof cardSchema>;
```

```ts
// src/api/card.ts
import { cardSchema, type Card } from "./schemas";

export async function fetchCard(id: number): Promise<Card> {
  const raw = await request(`/card/${id}`); // 业务请求封装，返回原始 JSON
  return cardSchema.parse(raw, { api: "card/detail" });
}
```

- `Mapper.define(fields)` 要求字段表是普通对象，且每项都由 `Mapper.string()` 等构造器创建，否则构造阶段抛 `TypeError`。
- 字段修饰器有 5 个，都返回新实例、可缓存复用：`.keys()` 追加候选、`.required()` 必填、`.optional()` 可缺省、`.default(v)` 兜底值、`.map(fn)` 转换输出。
- `required` / `optional` / `default` 三者互斥，**最后一个修饰生效**；未声明候选时以**字段名**作为唯一候选；调用 `.keys(...)` 后不再包含字段名。
- `.optional()` 缺失时结果键**存在**且值为 `undefined`；类型变为 `T | undefined`。
- `.default(v)` 与构造器的 `defaultVal` 走同一套归一化：基础类型字段的非法值回退零值（`""` / `0` / `false` / `[]` / `{}`），`oneOf` 的默认值必须在白名单内；`.map()` 改变输出域后会清除旧归一化器，之后的 `.default(v)` 按新输出类型原样接受。
- `map(fn)` 会立即对**当时的**默认值执行一次（转换函数不应有副作用）；之后 `.default(v)` 传入的是当前输出域的值，不再过 transforms；命中字段时按声明顺序依次执行 transforms。

#### 3.2.2 嵌套对象与数组

```ts
const orderSchema = Mapper.define({
  id: Mapper.string().required(),
  banner: Mapper.record({
    title: Mapper.string("未命名"),
    tag: Mapper.string("T"),
  }),
  items: Mapper.array(
    Mapper.record({
      id: Mapper.integer().required(),
      price: Mapper.float(0, { precision: 2, coerce: true }),
    }),
  ),
});
```

- `Mapper.record(fields)` 按嵌套字段表递归解析；不传字段表或传 `null` 时只校验是普通对象（原型为 `Object.prototype` 或 `null`）。
- `Mapper.array(item)` 逐项用 `item` 解析，错误路径带数组下标（如 `items[0].id`）；不传 `item` 或传 `null` 时只校验是数组、不逐项解析。
- `array(item)` 的元素字段同样支持 `.required()` / `.optional()` / `.default()` / `.map()`；缺失元素按元素字段规则兜底或聚合错误。
- `array()` / `record()` 的缺失兜底 `[]` / `{}` 是构造时原值，**不会**再用元素字段 / 字段表二次解析；多次解析缺失字段返回同一个兜底引用。
- 未传元素字段 / 字段表时，`array` / `record` 直接返回源数组 / 源对象引用，不复制（见 [3.4 边界提醒](#34-落地推荐安全实践与边界提醒)）。

#### 3.2.3 错误聚合与业务层桥接

```ts
import { MapperError } from "@vueboot/mapper";

try {
  cardSchema.parse(raw, { api: "card/list" });
} catch (error) {
  if (error instanceof MapperError) {
    error.api; // "card/list"
    error.issues; // [{ path: "notices[0].id", message: "field missing (tried notice_id / noticeId)" }]
  }
}
```

- 解析单次遍历，字段失败只记录 issue 不中断，最后一次性抛出 `MapperError`；`issues` 按字段表 `Object.keys()` 顺序（数组按元素顺序）。
- issue 的 `path` 用点号连接字段，数组元素带下标：`notices[0].id`；`required` 失败文案带候选列表：`field missing (tried a / b)` / `type mismatch (tried ...)`；数组元素的 `required` 失败只有 `field missing` / `type mismatch`。
- `source` 不是普通对象时只产生一条顶层 issue：`path = "<root>"`、`message = "not a plain object"`；空字段表在对象源上返回 `{}`。
- `MapperError.message` 形如 `[api:card/list] notices[0].id: field missing (tried notice_id / noticeId); ...`；`api` 非字符串按 `undefined` 处理，`api` 为空串时 `error.api === ""` 且不加前缀。
- 本包不导出 `ApiMappingError`、`safeParse`、`parseList`，也不认识业务错误类型。批量列表守卫与业务错误包装属于应用层，写一个薄桥接即可：

```ts
// 业务层：不在 @vueboot/mapper 内
import { MapperError, type Schema, type FieldMap } from "@vueboot/mapper";

export function parseEntity<S extends FieldMap>(schema: Schema<S>, source: unknown, api: string) {
  try {
    return schema.parse(source);
  } catch (error) {
    if (error instanceof MapperError) {
      throw new ApiMappingError(api, error.issues.map((issue) => `${issue.path}: ${issue.message}`).join("; "));
    }
    throw error;
  }
}

export function parseList<S extends FieldMap>(schema: Schema<S>, source: unknown, api: string) {
  if (!Array.isArray(source)) throw new ApiMappingError(api, "响应不是数组");
  return source.map((item) => parseEntity(schema, item, api));
}
```

> 应用层桥接不要反向依赖本包；`MapperError` 只提供结构化的 `api` + `issues`，错误类型、中文话术、源字段标注、顶层列表守卫都由应用层决定。

#### 3.2.4 在 Vue 3 组件与 Store 中使用

```ts
// src/stores/card.ts（Pinia）
import { defineStore } from "pinia";
import { ref } from "vue";
import { MapperError } from "@vueboot/mapper";
import { cardSchema } from "@/api/schemas";
import type { Card } from "@/api/schemas";

export const useCardStore = defineStore("card", () => {
  const card = ref<Card | null>(null);
  const issues = ref<string[]>([]);

  async function load(raw: unknown) {
    try {
      card.value = cardSchema.parse(raw, { api: "card/detail" });
      issues.value = [];
    } catch (error) {
      if (error instanceof MapperError) {
        issues.value = error.issues.map((issue) => `${issue.path}: ${issue.message}`);
        return;
      }
      throw error;
    }
  }

  return { card, issues, load };
});
```

```vue
<!-- src/views/CardDetail.vue：组件只消费已解析实体与结构化 issues -->
<script setup lang="ts">
import { onMounted } from "vue";
import { storeToRefs } from "pinia";
import { useCardStore } from "@/stores/card";

const props = defineProps<{ raw: unknown }>();
const store = useCardStore();
const { card, issues } = storeToRefs(store);

onMounted(() => {
  store.load(props.raw);
});
</script>

<template>
  <p v-if="issues.length">{{ issues.join("；") }}</p>
  <article v-else-if="card">
    #{{ card.cardId }}
    <span v-if="card.remark">{{ card.remark }}</span>
  </article>
</template>
```

`@vueboot/mapper` 本身不依赖 Vue，也不绑定 Pinia；上面的 store 只负责调用 `parse` 并保存已经归一化的实体，组件通过 `storeToRefs` 读取并展示 `issues`。任何响应式层都可以按同样方式接入。

#### 3.2.5 API 适配层落地推荐

- **API 适配层统一用声明式**：在 `src/api/schemas.ts` 集中定义 `Mapper.define`，导出 `Infer` 类型；业务组件与 store 只消费已解析实体，不接触原始字段名。
- **单值配置 / token 用链式**：`MapperQuery` 适合从登录响应、全局配置里取少量字段；需要聚合错误时再改用声明式。
- **适配边界**：本包只负责「结构与类型对不对」；接口错误码、业务错误类型、文案、列表守卫与请求逻辑放在应用层或 `@vueboot/http` 等上层能力中。
- **复杂特性拆分**：`MapperQuery` 细节见 [docs/query.md](./docs/query.md)，声明式字段表与错误详见 [docs/schema.md](./docs/schema.md)。

### 3.3 类型转换与数字精度

转换速查（完整规则表见 [API.md](./docs/API.md#类型转换规则) 与 [docs/conversions.md](./docs/conversions.md)）：

- `string()` 默认 `trim()`；加 `{ emptyAsInvalid: true }` 后空串视为无效，继续回退；`trim: false` 保留原文。
- `integer()` 接受任意有限数字，浮点按 `{ roundMode }` 取整（默认 `trunc`）；`int()` 是废弃别名（`1.0.0` 仍保留，见下文边界）。
- `integer()` / `float()` / `number()` 默认严格只认 JS 数字；后端给字符串时加 `{ coerce: true }`（或数字构造器第二参数传 `true`）。
- `float()` 可用 `{ precision, roundMode }` 按小数位舍入；`number()` 不支持，保留全部小数；`abs()` 只取绝对值。
- `bool()` 宽松：`0/1`、`"1"/"0"`、`"true"/"false"`、`"yes"/"no"`、`"on"/"off"`、`true`/`false`、`bigint` 都能转，非空且不在假集合里的字符串按 `true`。
- 默认值归一化只按类型兜底：`string` 默认值不做 `trim`、`emptyAsInvalid` 与布尔字符串转换；`bool` 默认值只接受布尔（不做宽松转换）；`integer` / `float` 默认值会参与取整 / 舍入；`oneOf` 默认值必须位于白名单内。

#### 3.3.1 数字字符串：`coerce`

`integer()` / `float()` / `number()` 默认严格，`"18"` 不会被当成数字。确认后端给的是 JSON 数字字符串时显式开启 `coerce`（只认 JSON 数字文法，`0x10`、`0b101`、`1_000`、`+1`、`.5`、`5.`、`Infinity`、`NaN`、`1e400` 一律拒绝）：

```ts
MapperQuery(api).keys("count").integer(0, { coerce: true }); // "18" → 18
Mapper.integer(0, true); // boolean 简写，等价 { coerce: true }
Mapper.float(0, { coerce: true, precision: 2 }); // "12.3456" → 12.35
```

#### 3.3.2 浮点数转整数：`roundMode`

后端偶尔把整数字段给成 `1.9` 这样的浮点。`integer()` 接受任意有限数字，按 `roundMode` 取整（`trunc` 向零 / `floor` 向下 / `ceil` 向上 / `round` 四舍五入），默认 `trunc`：

```ts
MapperQuery(api).keys("age").integer(); // 1.9 → 1，-1.9 → -1
Mapper.integer(0, { roundMode: "round" }); // 1.5 → 2
```

取整同样作用于兜底值，`map` 在取整之后执行；`NaN` / `Infinity` 仍视为不匹配；`-0` 归一为 `0`；不做安全整数范围钳制。`int()` / `Mapper.int()` 是它的废弃别名，行为一致，自 `0.8.0` 起标记废弃；**原计划在 `0.9.0` 移除，当前 `1.0.0` 仍保留，后续版本再移除**——新代码请用 `integer()`。未知 `roundMode` 在终结调用 / 构造字段时立即抛 `TypeError`。细节见 [API.md](./docs/API.md#整数取整roundmode)。

#### 3.3.3 浮点数保留小数位：`precision` / `roundMode`

后端给的金额 / 比例常带一长串浮点尾巴。`float()` 支持 `precision`（保留小数位数）与 `roundMode`（默认 `round`）：

```ts
MapperQuery(api).keys("price").float(0, { precision: 2 }); // 12.3456 → 12.35
Mapper.float(0, { precision: 1, roundMode: "ceil" }); // 1.21 → 1.3
```

省略 `precision` 时不做任何处理，保留全部小数；`roundMode` 只在指定 `precision` 时生效。舍入同样作用于兜底值，`map` 在舍入之后执行；`number()` / `abs()` 不支持这两个选项，`integer()` 只支持 `roundMode` 而不支持 `precision`。`precision` 必须是 `0..100` 的整数（非数字抛 `TypeError`，非整数 / 越界含 `NaN` / `Infinity` 抛 `RangeError`），详见 [API.md](./docs/API.md#浮点精度precision--roundmode)。

#### 3.3.4 bool 宽松转换

`Mapper.bool()` 默认把 `0/1`、`"1"/"0"`、`"true"/"false"`、`"yes"/"no"` 等都转成布尔，非空且不在假集合里的字符串按 `true` 处理。自定义集合会**整体覆盖**默认集合：

```ts
Mapper.bool(false, { trueStrings: ["ok"], falseStrings: ["ko"] });
MapperQuery(api).keys("vip").bool(false, { falseStrings: ["关闭"] });
```

输入字符串先 `trim()` 再转小写，**先判假集合**、再判真集合；自定义集合元素本身不做归一化，应按小写字符串提供（`"KO"` 不会匹配 `"ko"`）。

### 3.4 落地推荐、安全实践与边界提醒

**落地推荐**

- API 适配层统一用 `Mapper.define` + `Infer`，把原始 JSON 转成前端实体；单值、配置、token 用 `MapperQuery`。
- 字段缺失后业务不能继续（id、单号）用 `required()` 进 `issues`；有合理空值（标题、备注、列表）用 `default()` / `optional()`。
- 后端数字给成字符串时显式开 `coerce`；金额 / 比例用 `float({ precision })` 或整数分单位，避免浮点尾巴直接进展示层。
- 需要聚合全部错误、表单逐字段提示时用声明式 `parse()`；只需要一个值且失败即中断时用链式 `required()`。

**安全实践**

- **原型安全**：路径段命中 `__proto__` / `constructor` / `prototype` 一律判为不可达；深取值只读自有属性，不触碰原型链；只有对象与数组可作为容器下钻，数组只接受非负整数或纯数字字符串下标。字段名本身是 `__proto__` 时输出仍用 `Object.defineProperty` 写成普通自有属性，但源数据里的 `__proto__` 路径不可读，字段按缺失回退默认值。
- **纯函数 / 零依赖**：不 import Vue、axios、业务代码或应用层模块，不访问 DOM，同一输入永远同一输出，可安全用于 SSR / Node。
- **入参兜底**：非法 keys / options / defaultVal / map / oneOf / 字段表会抛文档化 `TypeError` / `RangeError` / `Error`，或回退零值；`null` / 非对象 options 按省略处理；数组不是 options，抛 `TypeError`；Proxy / 抛错 getter / revoked Proxy 在选项拷贝、字段表校验、候选与白名单校验、路径取值与 `MapperError` issues 归一化阶段按非法值 / 不可达 / 空串字段处理（字段描述符本身为 revoked Proxy 时按非法字段描述符抛 `TypeError`）。自 `1.1.0` 起候选数组单次索引遍历（防二次遍历 TOCTOU）、解析期复验字段表与嵌套深度 / 循环检测、数组稀疏空洞按缺失解析、`MapperError.issues` 逐索引安全归一。
- **错误文本是纯文本**：`MapperError.message` / `issues[].path` 不做 HTML 转义（自动 issue 不含源字段值）；字段名或 `api` 来自外部输入时先用白名单校验，渲染用 `{{ }}` / `v-text`，不要交给 `v-html` / `innerHTML`。
- **选项原型继承**：`optionObject` 使用 `for...in` 保留原型式选项对象；若应用存在 `Object.prototype` 污染，继承属性可能被当作选项，应用层需防止原型污染（2.0 再评估改为仅自有属性）。
- **共享默认引用**：`array()` / `record()` 的缺失默认值、数组元素默认值（如 `Mapper.array(Mapper.record())` 的元素）与 `.default(v)` 传入的合法数组 / 对象在多次解析间共享同一引用；SSR / 跨请求复用 Schema 时原地修改返回值会污染后续请求，修改前请自行拷贝。

**边界提醒**

- **错误文本渲染**：错误文案是纯文本且可能包含字段名 / `api`，不要直接当作 HTML 渲染；详见安全说明。
- **`raw(defaultVal)` 的 `null`**：`defaultVal` 显式传 `null` 时，字段缺失会原样返回 `null`（当前已知限制，要表达“无默认值”请省略参数）。
- **`int()` / `Mapper.int()` 仍存在**：自 `0.8.0` 起废弃，原计划 `0.9.0` 移除；当前已发布版本 `1.0.0` 仍保留别名，移除留待后续版本，新代码用 `integer()`。
- **引用不是副本**：链式 `array()` / `record()` 返回源数组 / 源对象本身；声明式 `Mapper.array()` / `Mapper.record()` 不传元素字段 / 字段表时同样直接返回原值；`array()` / `record()` 缺失兜底 `[]` / `{}` 是构造时原值，多次解析返回同一引用。修改返回值可能写回源数据或污染后续解析，需要隔离时自行拷贝；包内不做深拷贝也不冻结。
- **`Field.map` 立即对默认值求值**：`.map(fn)` 追加转换时会立即对当时的默认值执行一次，因此转换函数不应有副作用；`.default(v)` 之后传入的是当前输出域的值，不再过 transforms。
- **`oneOf().optional().default(undefined)`**：类型层允许，但 `oneOf` 归一化器仍要求默认值在白名单内，运行时会抛 `TypeError`；`oneOf` 字段不要用 `undefined` 作为 `optional()` 之后的默认值。
- **Symbol 键字段**：字段表按 `Object.keys()` 遍历，Symbol 键不属于 JSON 结构，解析时被忽略。
- **类型产物中的内部导出**：构建产物 `dist/index.d.ts` 里还能看到 `arrayCore` / `recordCore`，它们是 `schema.ts` 的内部实现被 `export *` 带出，不属于公共 API，不要在业务代码中 import 或依赖其签名。
- **类型签名边界**：运行时接受 `null` / 非对象 options 与非负整数路径段，但当前 TypeScript 签名只声明对象 options 与 `string | string[]` 候选（`Schema.parse` 的 `options` 参数也未声明 `null`）；正常业务无需传非法值，若确需传入需临时断言，签名放宽留待后续 minor。
- 完整边界见 [API.md 的「边界条件」](./docs/API.md#边界条件) 与 [docs/schema.md](./docs/schema.md)。

## 4 QA 常见问题与解决方案

**传入错误类型会怎样？**

自 `0.5.0` 起，非法 keys、非函数 `map`、非数组 `oneOf` 白名单、畸形字段表会抛明确错误：候选类型错误抛 `TypeError`，空参数 / 空数组候选抛 `Error`；`null` / 非对象 options 按省略处理。自 `0.6.1` 起，`options` 传数组会抛 `TypeError`，`.default(v)` 与构造器 `defaultVal` 使用同一套归一化：基础类型字段的非法值回退零值，`oneOf` 的默认值必须在白名单内。`raw(defaultVal)` 显式传 `null` 时会原样返回该值（当前已知限制），详见 [API.md](./docs/API.md#边界条件)。合法的候选语义、`required` 聚合与原型安全不变。自 `0.8.0` 起，未知 `roundMode` 与非法 `precision` 也会在终结调用 / 构造字段时抛 `TypeError` / `RangeError`。本补丁版本起，源对象属性 getter 抛错 / Proxy / revoked Proxy 在路径取值、options、字段表键读取、字段描述符判断与 `MapperError` issues 归一化阶段按不可达 / 非法值 / 空串字段处理，统一抛文档化 `TypeError` 或回退兜底值，不再透出原生异常。

**Proxy / 抛错 getter / revoked Proxy 会怎样？**

分位置处理：属性读取失败按不可达 / 非法值归一，不会透出原生属性读取异常；非法字段描述符统一抛文档化 `TypeError`。

- **路径取值**：源对象属性读取抛错、Proxy trap 抛错、revoked Proxy 或源字段本身是 revoked Proxy -> 该候选按**不可达**处理，继续下一候选 / 默认值 / `required` 报错。
- **options**：Proxy / 抛错 getter / revoked Proxy 在拷贝阶段整份按「未传选项」处理（revoked Proxy 一律按未传选项，即使其目标原本是数组）；只有真正的数组 options 抛 `TypeError`。
- **字段表 / `record(fields)` / `array(item)`**：`Mapper.define` / `Mapper.record` / `Mapper.array` 校验阶段读取抛错，或字段描述符本身（含 `array(item)` 的 `item`）是 revoked Proxy / 非字段时，统一抛文档化 `TypeError`。
- **候选 / `oneOf` 白名单**：revoked Proxy 或读取失败按非数组处理，抛 `TypeError`；`oneOf` 白名单含非字符串 / 数字项同样抛 `TypeError`。
- **字段值**：revoked Proxy 作为 `array` / `record` 的值按类型不符处理，回退默认值或在 `required` 时报错。
- **`MapperError`**：脏 `issues`（非数组、条目属性读取抛错、revoked Proxy 条目）归一为空列表 / 空串字段。

**`int()` 还能用吗？会移除吗？**

能用，`int()` / `Mapper.int()` 与 `integer()` / `Mapper.integer()` 行为完全一致。自 `0.8.0` 起已标记废弃，原计划在 `0.9.0` 移除，但当前已发布的 `1.0.0` 仍保留该别名；移除会作为后续版本的破坏性变更处理，新代码请直接使用 `integer()`。

**两套入口怎么选？**

只需要从对象里取一个值（token、配置、局部字段、可选嵌套字段）时用 `MapperQuery`，链式调用、失败立即返回兜底值或在 `required()` 时抛单条 `MapperError`；要一次定义整个实体、递归解析嵌套数组 / 对象并聚合全部字段错误时用 `Mapper.define` + `parse()`。两套入口共用同一套候选与转换规则，可以同时在项目里使用。

**字段缺失该用 `default` 还是 `required`？**

取决于这个字段缺失后业务能不能继续：有合理空值（标题、备注、列表）用 `default` / `optional`；缺失就意味着接口契约坏了（id、单号）用 `required`，让它进 `issues` 而不是被静默填空。`optional()` 保留键且值为 `undefined`，`default(v)` 给具体兜底值。

**后端把数字给成字符串怎么办？**

加 `{ coerce: true }`（或 `Mapper.integer(0, true)`）。它只接受 JSON 数字字面量：`"18"`、`"-3.14"`、`"1e3"` 可以，`0x10` / `1_000` / `+1` / `.5` / `5.` / `1e400` 会被当成类型不符继续回退。注意 `coerce` 只把字符串还原为数字，取整 / 精度仍由 `roundMode` / `precision` 决定。

**多级路径 / 多个候选键怎么写？`data.name` 和 `["data","name"]` 有什么区别？**

`"data.name"` 是**字面键名**，查的是对象上真实存在的 `"data.name"` 键；`["data", "name"]` 才是**多级路径**，依次下钻 `data` → `name`。多个候选直接并排传入 `.keys()` 或多次调用，按顺序回退；数组下标写成字符串，如 `["notices", "0", "id"]`（只接受非负整数或纯数字字符串，`"01"` / `"length"` / 负数 / 小数不可达）。

**错误怎么聚合并映射成业务错误类型？**

捕获 `MapperError` 后读 `error.api` 与 `error.issues`，在应用层转成自己的错误类型（如 `ApiMappingError`）和文案。包内不导出 `parseList` / `safeParse`，也不认识业务错误类型，桥接代码属于应用层（示例见 3.2.3）。

**链式取到的对象 / 数组能直接修改吗？**

不能当成副本用。`MapperQuery().array()` 返回源数组本身、`record()` 返回源对象本身，不复制；声明式 `Mapper.array()` / `Mapper.record()` 不传元素字段 / 字段表时同样直接返回原值。返回值和源数据是同一个引用：修改返回值会写回源数据；缺失兜底的 `[]` / `{}` 也是构造时的同一引用，修改会影响后续解析结果。需要隔离时自行拷贝，包内不做深拷贝也不冻结。细节见 [API.md](./docs/API.md#原型安全与不可变性)。

**链式 `required()` 会聚合错误吗？**

不会。链式一次只取一个值，失败立即抛 `MapperError`，只有一条 issue（`path` 为首个候选路径，如 `id`，候选列表在 `message` 里；数字下标在 `path` 中以点号连接，如 `list.0.id`）；需要一次收集全部字段错误时用声明式 `Mapper.define().parse()`。

**`map` 能写多个转换吗？**

能。终结器的 `map` 与字段的 `.map()` 都按声明顺序执行；终结器 `map` 对解析结果与兜底值都执行；字段 `.map(fn)` 在定义时会立即对当时的默认值执行一次，之后每次解析命中值都会执行，缺失时返回已转换过的默认值，不再重复执行。

**为什么 `__proto__` 字段不会污染原型？**

任何路径段命中 `__proto__` / `constructor` / `prototype` 都直接判为不可达；即使它作为字段名出现，输出也会用 `Object.defineProperty` 安全地写成普通自有属性。源数据里对应 `__proto__` 的路径无法读取，该字段会回退默认值。细节见 [API.md](./docs/API.md#原型安全与不可变性)。

**`bool()` 的自定义字符串集合为什么要小写？**

输入值会先 `trim()` 再转小写，`falseStrings` 先于 `trueStrings` 判定；集合元素本身不做归一化，`trueStrings: ["OK"]` 永远匹配不到输入 `"ok"`（输入已小写），所以集合请直接写小写字符串。两个集合都未命中的非空字符串仍按 `true`。

**类型声明里为什么不能直接传 `null` 选项？**

运行时会把 `null` / 非对象 options 按省略处理，路径段也接受非负整数，但当前 TypeScript 签名仍声明为对象 options 与 `string | string[]` 候选（`Schema.parse(source, null)`、数字路径段都需断言）；这是已记录的类型签名边界，留待后续 minor 统一放宽，业务代码按正常对象选项与字符串路径段调用即可。

**为什么 `Mapper.bool()` 解析 `null` 返回默认值而不是 `false`？**

`null` / `undefined` 在字段与终结器解析前就视为「缺失」，走 `defaultVal` / `optional` / 默认零值；只有明确传入的值才进入宽松布尔转换，其中数字 `0`、`NaN`、空串、纯空白与假集合命中值为 `false`。

## 5 接口和 API 文档

完整导出表、方法签名、选项表、转换规则、执行顺序、入参兜底与边界条件见 [Mapper 接口参考（API）](./docs/API.md)；按主题拆分的深入说明：

- [设计说明](./docs/design.md) — 设计取舍、约束、依赖、适用与不适用场景、职责边界
- [链式取值 MapperQuery](./docs/query.md) — `source`、候选键、数组下标、`required`、`map`、`exists`、不可变性
- [声明式实体映射](./docs/schema.md) — 字段表校验、修饰器、嵌套 `array` / `record`、错误聚合、原型安全
- [类型转换与精度](./docs/conversions.md) — 字符串 / 数字 / 布尔 / 枚举 / 数组 / 对象、`coerce`、`roundMode`、`precision`、默认值归一化

### 行为速查

- **候选回退**：按声明顺序尝试，第一个可达且类型匹配的胜出；`null` / `undefined` 视为缺失；`required` 时记录或抛错。
- **两套入口一致**：`MapperQuery` 与 `Mapper.define` 共用候选解析、转换规则、原型安全与入参兜底。
- **错误聚合**：声明式单次遍历收集全部 issue 抛 `MapperError`；链式 `required()` 单条 issue 立即抛。
- **转换顺序**：声明式先 core 解析再按序执行 `.map()` transforms；链式先终结器解析（含精度 / 取整 / 绝对值）再执行 `map` 选项。
- **默认值归一化**：构造器 `defaultVal` 与 `.default(v)` 同规则（`.map()` 后清除）；`string` 默认值不 trim；`oneOf` 默认值必须在白名单内。
- **原型安全**：危险路径段不可达，输出用 `Object.defineProperty`，只读自有属性，数组只接受合法下标。
- **入参兜底**：`null` / 非对象 options 按省略处理，数组 options 抛 `TypeError`；Proxy / 抛错 getter / revoked Proxy 不产生原生异常。
- **零依赖纯函数**：不访问 DOM、不引入 Node 内置模块、模块求值无副作用，可独立用于 Node / SSR。

### 测试覆盖率

`pnpm test:coverage` 最近一次全量结果（7 个测试文件共 223 条用例）：

| 语句 | 分支 | 函数 | 行 |
| --- | --- | --- | --- |
| 99.25% | 98.17% | 99.10% | 99.38% |

在仓库根目录执行 `pnpm test:coverage` 可复现；低于 `vitest.config.ts` 的阈值时命令失败。剩余未覆盖点为不可达的防御分支与私有构造器（详见 [AGENTS.md](./AGENTS.md)）。

### 延伸阅读

- [Mapper 接口参考（API）](./docs/API.md)：全部签名、转换规则表、错误形状、原型安全与边界。
- [版本变更记录](./docs/CHANGELOG.md)：各版本变更与迁移提示。
- [VueBoot](../../README.md)：VueBoot 整体定位、五个子包的分工与安装。