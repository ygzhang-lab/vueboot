# @vueboot/mapper

## 0.10.0

### Patch Changes

- 029b4ab: 整理 `@vueboot/mapper` 文档与测试（patch 级别，不改公开 API 签名与默认行为）：重构 README 为 Vue 3 项目工作流（链式 `MapperQuery` 与声明式 `Mapper.define` 两套入口）并新增 `docs/` 专题文档（设计说明、链式取值、声明式实体映射、类型转换与精度），`API.md` 与 `CHANGELOG.md` 迁入 `docs/`（`package.json` 的 `files` 改为发布 `docs`）；`API.md` 补全入口元数据、值导出 / 类型导出清单、执行顺序、入参校验与错误契约、无事件 / 无拦截器 / 无存储 / 无生命周期说明与本次补丁标注。补强入参兜底与边界测试（源对象 getter 抛错、revoked Proxy 作为 options / 字段表 / 候选 / 白名单 / issues、字段表 getter 与 `ownKeys` 抛错、指数溢出数字字符串拒绝、`valueOf` 返回 null / undefined、自定义布尔集合大小写与真假集合优先级、数组元素 `.map()`、字段默认值立即求值与兜底引用共享等），`packages/mapper/src` 覆盖率提升至语句 99.52% / 分支 98.66% / 函数 99.12% / 行 99.73%。源码侧非破坏性加固：`isPlainRecord`、`resolvePath`、`assertFieldMap`、`isField` 与 `MapperError` 对 Proxy / 抛错 getter / revoked Proxy 按非法值、不可达或空串归一，不再透出原生属性读取或 `instanceof` 异常；`isArrayValue` 统一异常安全的数组判断。修正 `int()` / `Mapper.int()` 的过时版本描述（原计划 `0.9.0` 移除，当前 `0.9.0` 仍保留废弃别名，后续版本再移除），并补充字符串默认值不 trim、自定义布尔集合元素不归一化与空串按 false、`Schema` 持有字段表引用、数组元素忽略 `.keys()`、数字下标链式 issue path 以点号连接、空字符串 `api`、`MapperError` 只做结构归一不做脱敏等边界说明。公开 API 签名与默认行为不变。
