import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["packages/*/src/**/__tests__/**/*.test.ts"],
    globals: false,
    clearMocks: true,
    restoreMocks: true,
    unstubGlobals: true,
    unstubEnvs: true,
    // 只统计 packages/*/src 下的源码，排除测试与构建产物
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary"],
      reportsDirectory: "coverage",
      include: ["packages/*/src/**"],
      exclude: ["packages/*/src/**/__tests__/**"],
      // 阈值略低于当前实测值，留出小幅波动空间
      thresholds: {
        statements: 94,
        branches: 90,
        functions: 93,
        lines: 95,
      },
    },
  },
});
