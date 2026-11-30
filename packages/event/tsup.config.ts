import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/core.ts"],
  format: ["esm"],
  platform: "neutral",
  target: "es2020",
  dts: true,
  sourcemap: false,
  clean: true,
  // 双入口必须开 splitting：否则两个产物各带一份 EventManager，跨入口 instanceof 会失败
  splitting: true,
  treeshake: true,
  external: ["vue"],
});
