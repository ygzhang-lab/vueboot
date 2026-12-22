# @vueboot/helper — 字符串处理专题

← [VueBoot](../../../README.md) · [@vueboot/helper 使用指南（README）](../README.md) · [接口参考（API）](./API.md#字符串函数)

本文讲 `src/string.ts` 的分词命名转换、截断、清理、去 HTML 与敏感信息脱敏；完整签名与示例见 [API](./API.md#字符串函数)。

## 分词与命名转换

`camelCase` / `pascalCase` / `kebabCase` / `snakeCase` 共用同一分词规则：

1. 小写字母 / 数字与大写字母之间插边界：`fooBar` → `foo Bar`；
2. 连续大写与「大写 + 小写」之间插边界：`XMLParser` → `XML Parser`；
3. 按非字母数字 `[^A-Za-z0-9]+` 切分，丢弃空段并转小写。

```ts
import { camelCase, pascalCase, kebabCase, snakeCase, capitalize } from "@vueboot/helper";

camelCase("user_profile-name"); // "userProfileName"
pascalCase("hello_world"); // "HelloWorld"
kebabCase("XMLParser"); // "xml-parser"
snakeCase("XMLParser"); // "xml_parser"
capitalize("user"); // "User"
```

边界：

- 只处理 ASCII 字母数字，中文等非 ASCII 字符会被当作分隔符**丢弃**（`camelCase("中文") === ""`），这是有意行为；
- 非字符串输入统一返回 `""`；
- `capitalize` 只把首字符转大写，其余原样保留（`"ABC"` 保持 `"ABC"`）。

## 截断 `cutString`

```ts
import { cutString } from "@vueboot/helper";

cutString("hello world", 8); // "hello..."
cutString("hello world", 8, "…"); // "hello w…"
cutString("hello", 2, "..."); // "he" —— 后缀放不下时只截断
```

语义与边界：

- 长度按 **Unicode 码点**计（`Array.from`），emoji 等代理对不会被切成半个字符；
- `maxLength` 向下取整；`<= 0` 返回 `""`；不超长时原样返回；
- 后缀的码点数 `>= limit` 时只截断、不追加后缀；返回值长度恒不超过有限的 `maxLength`；
- 非字符串 `value`、`NaN` 或非数字 `maxLength` 返回 `""`；非字符串 `suffix` 按空串处理；
- `maxLength` 为 `Infinity` 时不截断原样返回，`-Infinity` 返回 `""`；`cutString("hello", null)` 等非法长度按 `""` 处理。

## 清理与去 HTML

```ts
import { cleanString, stripHtml } from "@vueboot/helper";

cleanString("  hello  "); // "hello"
cleanString("a\nb\r\nc"); // "abc"
cleanString("  a \n b  ", true, false); // "a \n b" —— 保留换行

stripHtml("<p>Hello <b>world</b></p>"); // "Hello world"
stripHtml("<script>alert(1)</script><div>ok</div>"); // "ok"
stripHtml("<span>a &amp; b</span>"); // "a &amp; b" —— 不解码实体
```

边界：

- `cleanString` 默认 `trim` 首尾空白并删除 `\r` / `\n`；两个开关可分别关闭；非字符串返回 `""`；
- `stripHtml` 依次移除 HTML 注释、`<script>` / `<style>` 块（大小写不敏感）与其余标签，最后 `trim`；不依赖 `DOMParser`，**不解码 HTML 实体**。自 `1.1.0` 起改为单遍线性状态机扫描（`indexOf` 定位闭合符），不再使用链式惰性正则，未闭合标签 / 注释 / 脚本块保持原有保留语义并避免 O(n²) CPU DoS；
- `stripHtml` 适合展示前清理，**不是 XSS 清洗器**：未闭合标签、实体编码内容可能保留；禁止把结果直接交给 `v-html` / `innerHTML` / 服务端模板，需要防 XSS 时使用 DOMPurify 等可信 sanitizer 或在渲染层按纯文本转义。

## 敏感信息脱敏 `maskSensitive`

先移除空格、`-`、`()` 等分隔符，再按固定顺序识别：

1. 手机号（`1[3-9]` 开头 11 位）：保留前 3 后 4，中间 `****`；
2. 邮箱（`@` 前至少 1 位、域名至少 4 位）：`local` 不超过 3 位保留首字符，否则保留前 3 位，后接 `***`，域名保留；
3. 身份证（15 位，或 17 位数字 + 数字 / `X`）：保留前 6 后 4，中间 `*`；
4. 固定电话（7~8 位，或 `0` 开头 10~12 位）：7~8 位保留前 3 后 2；10~12 位保留前 3 后 4；星号数由长度推导，结果长度不变；
5. 车牌号（省份简称 + 字母 + 5~6 位字母数字，共 7~8 位）：保留前 2 后 2；
6. 未命中以上格式时按姓名处理：1 字 → `*`；2 字 → 姓 + `*`；3 字 → 姓 + `*` + 末字；4 字 → 姓 + `**` + 末字；5~6 字保留首字符与末 2 字；7~10 字保留前 2 后 2；更长保留前 3 后 4。

```ts
import { maskSensitive } from "@vueboot/helper";

maskSensitive("13812345678"); // "138****5678"
maskSensitive("user@example.com"); // "use***@example.com"
maskSensitive("110101199001011234"); // "110101********1234"
maskSensitive("01012345678"); // "010****5678"
maskSensitive("京A12345"); // "京A***45"
maskSensitive("张三"); // "张*"
maskSensitive(13812345678); // "138****5678"
maskSensitive(0); // "*" —— number 先转字符串再按姓名规则
```

边界：

- 识别顺序即优先级，改动顺序会改变结果；
- 邮箱域名长度不足 4 时不会按邮箱处理，会继续尝试后续规则，最终按姓名兜底；
- 空串 / 纯空白 / 非字符串（非 number）返回 `""`；
- 脱敏面向日志与展示，不用于加密或合规去标识化；不同格式的星号长度不同，不能反推原值。

## 落地推荐与适配边界

- 后端字段名到前端模型（camelCase）或请求序列化（snake_case）可在 API 适配层统一调用；中文标识不要指望这些函数保留；
- 列表标题 / 摘要展示用 `cutString` 控制长度，`suffix` 参与预算；需要按字节限制时在业务层另算；
- 日志、客服工单、审核列表展示手机号 / 证件 / 邮箱时用 `maskSensitive`，输出至页面前再确认业务要求的保留位数；
- `stripHtml` 不替代 XSS 防护；富文本场景请使用可信的净化库。