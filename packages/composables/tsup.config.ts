import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    environment: "src/environment.ts",
    "use-user-agent": "src/use-user-agent.ts",
    "use-http": "src/use-http.ts",
    "user-agent": "src/user-agent.ts",
    orientation: "src/orientation.ts",
  },
  format: ["esm"],
  platform: "neutral",
  target: "es2020",
  dts: true,
  sourcemap: false,
  clean: true,
  // 多入口必须开 splitting：否则主入口会把 UA 解析 / 方向判定再内联一份，
  // 同时使用主入口与子路径时产物里会出现两份解析器
  splitting: true,
  treeshake: true,
  external: ["vue"],
});
