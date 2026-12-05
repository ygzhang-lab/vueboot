---
"@vueboot/mapper": patch
---

mapper 入参兜底与文档加固：`options` 传数组显式抛 `TypeError`，Proxy / 抛错 getter 按缺省选项处理；`Field.default()` 与构造器共用默认值归一化（`.map()` 后清除）；`array` / `record` 补齐显式 `null` 的类型签名；`MapperError.issues` 归一化为合法 `{ path, message }`；`optionObject` 使用无原型副本并保留继承选项；补全 JSDoc、校验测试与 API 边界说明。
