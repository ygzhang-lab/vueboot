import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EventManager, createEventManager } from "../core";

/** 读取包内源码，用于守住「核心入口不依赖 Vue」这条边界 */
function readSource(name: string): string {
  return readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
}

describe("@vueboot/event/core 独立入口", () => {
  it("导出的 EventManager / createEventManager 可正常派发", () => {
    const manager = createEventManager();
    const seen: string[] = [];

    manager.on("demo", (value: string) => seen.push(value));
    manager.emit("demo", "ok");

    expect(seen).toEqual(["ok"]);
    expect(manager).toBeInstanceOf(EventManager);
  });

  it("core.ts 与 event-manager.ts 都不 import vue", () => {
    for (const file of ["core.ts", "event-manager.ts"]) {
      expect(readSource(file)).not.toMatch(/from\s+['"]vue['"]/);
    }
  });

  it("core.ts 不引入 Vue 集成层 event-bus", () => {
    expect(readSource("core.ts")).not.toMatch(/from\s+['"]\.\/event-bus['"]/);
  });

  it("package.json 暴露 main 与 ./core 子路径", () => {
    const pkg = JSON.parse(
      readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
    ) as {
      main?: string;
      exports?: Record<string, unknown>;
    };

    expect(pkg.main).toBe("./dist/index.js");
    expect(pkg.exports?.["./core"]).toEqual({
      types: "./dist/core.d.ts",
      import: "./dist/core.js",
      default: "./dist/core.js",
    });
  });
});
