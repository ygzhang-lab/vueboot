# @vueboot/helper — 随机工具专题

← [VueBoot](../../../README.md) · [@vueboot/helper 使用指南（README）](../README.md) · [接口参考（API）](./API.md#随机函数)

本文讲 `src/random.ts` 的随机字符串与随机数实现、随机源选择与安全边界；完整签名与示例见 [API](./API.md#随机函数)。

> 版本说明：`1.0.0` 起 `randomInt` / `randomFloat` 改名为 `randomIntegerWith` / `randomFloatWith`（不保留旧名称导出），错误消息前缀同步改为 `[helper] randomIntegerWith:` / `[helper] randomFloatWith:`；签名与行为不变。

## 随机源与安全性

所有随机函数共用内部 `createRandomSource`：

```text
1. 读取 globalThis.crypto.getRandomValues（仅在调用时读取，模块求值不访问平台 API；读取本身抛错时按不可用处理，`1.1.0` 加固）
2. 可用：拒绝采样消除取模偏差
   - 区间 size <= 2^32：取 uint32，丢弃 >= floor(2^32 / size) * size 的值，再取模
   - 区间 size > 2^32：组合两个 uint32 得 53 位随机值，同样拒绝采样
   - 小数：uint53() / 2^53，得到 [0, 1)
3. 不可用：退回 Math.random（非密码学安全）
```

安全边界：

- 在支持 Web Crypto 的环境（现代浏览器、Node 18+）使用安全随机源，但 `Math.random` 回退路径**不具备密码学安全性**且**静默回退**（无运行时告警 / 严格模式），`1.1.0` 保持既有回退以兼容 1.x；
- `randomInteger(6)` 仅约 19.8 bit 熵，`randomString` 默认字符集与长度也不构成密码学强度；**不得**用于 OTP、会话令牌、密码重置码、支付签名等安全敏感场景，需要时请使用服务端密码学库或已审计的 Web Crypto 封装；
- 本包不是密码学库，不提供密钥派生、加密、签名的语义保证；高安全要求场景请使用专门的密码学库并确认随机源；
- 每次调用相互独立，**允许返回相同结果，不做去重**；需要唯一性（如订单号）时在业务层校验或去重。

## `randomString(length = 16, chars = DEFAULT_RANDOM_CHARS)`

```ts
import { randomString } from "@vueboot/helper";

randomString(); // 16 位，例如 "aB3dE9fG2hJ5kL7m"
randomString(8, "0123456789"); // 8 位数字，例如 "01829364"
randomString(4, "ab"); // 4 位 a / b，允许重复
```

行为与边界：

- `length` 必须是正整数，否则抛 `RangeError`；`chars` 不是字符串抛 `TypeError`；`chars` 少于 2 个 Unicode 码点抛 `RangeError`；
- **没有内置长度上限**（`1.x` 不收紧已接受入参）：同步逐字符生成，传入外部可控的极大 `length` 会造成 CPU / 内存耗尽；调用方必须先用 `Number.isSafeInteger` 与业务上限校验（如 `1..128`），`2.0.0` 再评估文档化最大长度；
- 字符集按 Unicode 码点切分（`Array.from`），emoji 等代理对不会被拆成半个字符；单 emoji 只有 1 个码点，会抛错；
- 首字符不会取 ASCII 数字（`0`-`9`）；若 `chars` 全部是数字则允许数字开头；
- 字符集中重复的字符按出现次数加权（默认字符集里 `a` 重复，且没有 `i` / `I`）：
  `abacdefghjklmnopqrstuvwxyzABCDEFGHJKLMNOPQRSTUVWXYZ0123456789`；
- 默认长度 16。

## `randomInteger(length)`

```ts
import { randomInteger } from "@vueboot/helper";

randomInteger(4); // 1000~9999，例如 5231
randomInteger(1); // 1~9
```

- `length` 必须是 `1..15` 的整数，否则抛 `RangeError`；
- 首位从 `1`~`9` 取，其余位从 `0`~`9` 取；
- 上限 15 位是为了保证结果始终是安全整数（`Number.isSafeInteger`）。

## `randomIntegerWith(min, max)`

```ts
import { randomIntegerWith } from "@vueboot/helper";

randomIntegerWith(1, 10); // 1~10 闭区间
randomIntegerWith(-5, 5); // -5~5
randomIntegerWith(3, 3); // 3
```

- 返回 `[min, max]` 闭区间内的随机整数；
- `min` / `max` 必须是安全整数，`min > max` 抛 `RangeError`（不会自动交换）；
- `max - min + 1` 也必须是安全整数，区间过大（如整个 `MIN_SAFE_INTEGER..MAX_SAFE_INTEGER`）抛 `RangeError`；
- `min === max` 直接返回该值。

## `randomFloatWith(min, max, precision = 2)`

```ts
import { randomFloatWith } from "@vueboot/helper";

randomFloatWith(0, 1); // 0~1，例如 0.42
randomFloatWith(-2, -1, 2); // -2~-1
randomFloatWith(1.5, 2.5, 0); // 2
```

- 先用 53 位随机分数生成 `[min, max)` 内的值，再按 `precision` 四舍五入；
- 舍入后可能越过边界，结果会被限制回 `[min, max]` 闭区间；
- `min === max` 直接返回该值；
- `min` / `max` 不是有限数字、`min > max`、`max - min` 溢出（如 `-MAX_VALUE..MAX_VALUE`）抛 `RangeError`；
- `precision` 非数字抛 `TypeError`，不在 `0..100` 抛 `RangeError`；
- 大数值区间（如 `1e15` 附近）保持随机分布，不会被安全整数范围钳制到边界；
- 自 `1.1.0` 起，极大有限区间（如 `1e308..1.1e308`）下 `value * 10 ** precision` 溢出或超出安全整数范围时直接返回未缩放的随机值（仍限制回 `[min, max]`），不再退化为固定端点；

## 落地推荐与适配边界

- 验证码、临时标识、邀请码等一般用途可用 `randomString` / `randomInteger`；
- 需要固定字符集（如去除易混淆字符）时传自定义 `chars`，注意 `chars` 至少 2 个码点；
- 需要整数区间（抽奖、分页随机、测试数据）用 `randomIntegerWith`；需要小数用 `randomFloatWith` 并留意 `precision`；
- 不要在密码、签名密钥、会话令牌等高安全场景依赖本包；也不要把随机结果当作唯一 ID 而不做冲突校验；
- 单元测试中可通过 stub `globalThis.crypto.getRandomValues` 或 `Math.random` 构造可预测序列（测试文件里已用 `vi.stubGlobal` 并在 `afterEach` 还原）。