import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    "user-agent": "src/user-agent.ts",
    orientation: "src/orientation.ts",
  },
  format: ["esm"],
  platform: "neutral",
  target: "es2020",
  dts: true,
  sourcemap: false,
  clean: true,
  splitting: false,
  treeshake: true,
  external: ["vue", "@vueuse/core"],
});
