# @vueboot/mapper

## 0.3.0

### Patch Changes

- f54e70d: 关闭 esbuild / tsup 的 sourcemap 输出：四个包的 `dist` 不再附带 `*.js.map`，构建产物不包含任何源码映射或源码文本
  （此前仅去掉 `sourcesContent`，仍会发布行列映射文件）。包体积与发布内容随之收敛。
- f54e70d: 补齐 `main` 字段（指向 `./dist/index.js`）：让忽略 `exports` 的旧解析器（webpack 4、
  旧 Jest resolver）落到确定入口，而不是报 "Cannot find module"。

## 0.2.0

No changes in this release.
