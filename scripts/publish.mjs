#!/usr/bin/env node
/**
 * CI 发布脚本：通过 pnpm 原生 OIDC Trusted Publishing 逐包发布。
 *
 * 使用场景：
 * - GitHub Actions `release.yml` 的 changesets/action `publish` 命令；
 * - 本地验证包内容：`node scripts/publish.mjs --dry-run`（需先 pnpm build）。
 *
 * 设计约定：
 * - 五包 fixed，发布前校验版本号完全一致；
 * - 串行发布，任一包失败立即退出，便于定位；
 * - 已发布版本自动跳过，允许失败后重跑；
 * - `--ignore-scripts` 跳过各包 prepublishOnly：CI 已在发布前统一执行
 *   test:coverage / typecheck / build，避免五包各跑一遍全量验证；
 * - `--no-git-checks` 跳过 pnpm 默认的发布分支 / 工作区检查：
 *   CI 检出可能是 detached HEAD，本地兜底发布也可能不在 main。
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const PACKAGE_DIRS = ["http", "event", "composables", "mapper", "helper"];
const REGISTRY = "https://registry.npmjs.org/";
const ROOT = process.cwd();
const dryRun = process.argv.includes("--dry-run");
const isWindows = process.platform === "win32";

/**
 * Windows 上 pnpm 是 `pnpm.cmd`，execFile 无法直接启动 .cmd，需借 cmd.exe；
 * POSIX 环境仍直接 spawn，避免 shell 拼接。
 */
function runPnpm(args, options) {
  return execFileSync(
    isWindows ? "pnpm.cmd" : "pnpm",
    args,
    isWindows ? { ...options, shell: true } : options,
  );
}

const packages = PACKAGE_DIRS.map((dir) => {
  const manifest = JSON.parse(
    readFileSync(join(ROOT, "packages", dir, "package.json"), "utf8"),
  );
  return { dir, name: manifest.name, version: manifest.version };
});

const versions = new Set(packages.map((pkg) => pkg.version));
if (versions.size !== 1) {
  console.error(
    `[publish] 五包版本不一致：${packages
      .map((pkg) => `${pkg.name}@${pkg.version}`)
      .join(", ")}`,
  );
  process.exit(1);
}
const version = packages[0].version;

function isPublished(name) {
  try {
    runPnpm(
      ["view", `${name}@${version}`, "version", "--registry", REGISTRY],
      { stdio: "pipe" },
    );
    return true;
  } catch {
    return false;
  }
}

function isTagPushed(tag) {
  try {
    const out = execFileSync(
      "git",
      ["ls-remote", "--tags", "origin", `refs/tags/${tag}`],
      { encoding: "utf8" },
    );
    return out.trim().length > 0;
  } catch {
    return false;
  }
}

/**
 * 发布完成后补 tag 与 GitHub Release。
 * changesets/action 无法从自定义 publish 命令推断发布结果，因此由脚本负责；
 * 全部操作幂等，重跑发布时不会产生重复 tag / Release。
 */
function createTagAndRelease() {
  const tag = `v${version}`;

  try {
    execFileSync("git", ["rev-parse", "--verify", tag], { stdio: "pipe" });
  } catch {
    console.log(`[publish] 创建 tag ${tag}`);
    execFileSync("git", ["tag", tag], { stdio: "inherit" });
  }

  if (!isTagPushed(tag)) {
    console.log(`[publish] 推送 tag ${tag}`);
    execFileSync("git", ["push", "origin", tag], { stdio: "inherit" });
  }

  if (!process.env.GITHUB_TOKEN) {
    console.warn("[publish] 未设置 GITHUB_TOKEN，跳过 GitHub Release 创建");
    return;
  }

  try {
    execFileSync("gh", ["release", "view", tag], { stdio: "pipe" });
    return;
  } catch {
    // Release 不存在，继续创建
  }

  try {
    execFileSync(
      "gh",
      [
        "release",
        "create",
        tag,
        "--title",
        tag,
        "--notes",
        `VueBoot ${version}`,
        "--verify-tag",
      ],
      { stdio: "inherit" },
    );
  } catch {
    console.warn(
      `[publish] GitHub Release ${tag} 创建失败（tag 已推送，可手动补建）`,
    );
  }
}

for (const pkg of packages) {
  const spec = `${pkg.name}@${version}`;

  if (!dryRun && isPublished(pkg.name)) {
    console.log(`[publish] ${spec} 已存在，跳过`);
    continue;
  }

  const args = [
    "publish",
    "--access",
    "public",
    "--registry",
    REGISTRY,
    "--ignore-scripts",
    "--no-git-checks",
  ];
  args.push(dryRun ? "--dry-run" : "--provenance");

  console.log(`[publish] ${dryRun ? "dry-run " : ""}${spec}`);
  runPnpm(args, {
    cwd: join(ROOT, "packages", pkg.dir),
    stdio: "inherit",
  });
}

if (!dryRun) {
  createTagAndRelease();
}

console.log(`[publish] 完成：${version}`);