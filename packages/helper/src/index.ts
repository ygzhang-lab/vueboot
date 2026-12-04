/**
 * Helper 工具包：零依赖的验证 / 字符串 / 数字 / 对象 / 函数 / 转换 / 文件 / 颜色工具。
 *
 * 全部为命名导出，模块求值无副作用，`sideEffects: false`，可按函数 tree-shake。
 * 模块结构：
 * - `assert.ts` 断言
 * - `validation.ts` 结构与格式判断
 * - `string.ts` 字符串分词、大小写转换、截断与脱敏
 * - `number.ts` 数字范围、舍入与区间判断
 * - `object.ts` 自有属性判断、深拷贝与深合并
 * - `format.ts` 数字格式化、货币格式化
 * - `random.ts` 随机字符串与随机数
 * - `function.ts` 防抖与节流
 * - `convert.ts` 布尔转换
 * - `file.ts` 扩展名到 MIME 类型
 * - `color.ts` 颜色解析、OKLCH 转换、调整、对比度与色差
 */
export * from "./assert";
export * from "./validation";
export * from "./string";
export * from "./number";
export * from "./object";
export * from "./format";
export * from "./random";
export * from "./function";
export * from "./convert";
export * from "./file";
export * from "./color";
