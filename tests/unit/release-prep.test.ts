import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";

const requiredFiles = [
  "CHANGELOG.md",
  "VERSIONING.md",
  "RELEASING.md",
  "CONTRIBUTING.md",
  "SECURITY.md",
  "LICENSE",
  "OPEN_SOURCE_RELEASE_CHECKLIST.md",
  "CODE_OF_CONDUCT.md",
  ".github/ISSUE_TEMPLATE/bug_report.yml",
  ".github/ISSUE_TEMPLATE/feature_request.yml",
  ".github/ISSUE_TEMPLATE/question.yml",
  ".github/ISSUE_TEMPLATE/config.yml",
  ".github/pull_request_template.md",
  ".github/workflows/ci.yml",
  ".github/workflows/release-check.yml",
];

test("release-prep files and workflows are present", async () => {
  const repoRoot = process.cwd();
  for (const file of requiredFiles) {
    await access(path.join(repoRoot, file));
  }
});

test("package scripts expose contributor-facing release checks", async () => {
  const repoRoot = process.cwd();
  const pkg = JSON.parse(await readFile(path.join(repoRoot, "package.json"), "utf8")) as {
    scripts?: Record<string, string>;
    files?: string[];
  };

  assert.ok(pkg.scripts?.["rename:audit"]);
  assert.ok(pkg.scripts?.["pack:check"]);
  assert.ok(pkg.scripts?.["pack:smoke"]);
  assert.ok(pkg.scripts?.["pr:check"]);
  assert.equal(pkg.scripts?.["prepublishOnly"], "npm run pr:check");
  assert.match(pkg.scripts?.["pr:check"] ?? "", /rename:audit/);
  assert.match(pkg.scripts?.["pr:check"] ?? "", /pack:check/);
  assert.match(pkg.scripts?.["pr:check"] ?? "", /pack:smoke/);
  assert.ok(pkg.files?.includes("CHANGELOG.md"));
});

test("release documents describe the intended first public release flow", async () => {
  const repoRoot = process.cwd();
  const pkg = JSON.parse(await readFile(path.join(repoRoot, "package.json"), "utf8")) as { version: string };
  const versioning = await readFile(path.join(repoRoot, "VERSIONING.md"), "utf8");
  const changelog = await readFile(path.join(repoRoot, "CHANGELOG.md"), "utf8");
  const releasing = await readFile(path.join(repoRoot, "RELEASING.md"), "utf8");
  const readme = await readFile(path.join(repoRoot, "README.md"), "utf8");
  const ci = await readFile(path.join(repoRoot, ".github/workflows/ci.yml"), "utf8");
  const releaseWorkflow = await readFile(path.join(repoRoot, ".github/workflows/release-check.yml"), "utf8");
  const versionTagPattern = new RegExp(`v${pkg.version.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&")}`);
  const changelogVersionPattern = new RegExp(`## \\[${pkg.version.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&")}\\]`);

  assert.match(versioning, /Semantic Versioning/i);
  assert.match(versioning, /vX\.Y\.Z/);
  assert.match(versioning, versionTagPattern);

  assert.match(changelog, /## \[Unreleased\]/);
  assert.match(changelog, changelogVersionPattern);

  for (const command of ["npm ci", "npm run build", "npm test", "npm run pr:check", "npm pack --dry-run"]) {
    assert.match(releasing, new RegExp(command.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(readme, new RegExp(command.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }

  assert.match(ci, /npm ci/);
  assert.match(ci, /npm run build/);
  assert.match(ci, /npm test/);
  assert.match(ci, /npm run pr:check/);

  assert.match(releaseWorkflow, /tags:/);
  assert.match(releaseWorkflow, /v\*/);
  assert.match(releaseWorkflow, /npm ci/);
  assert.match(releaseWorkflow, /npm run build/);
  assert.match(releaseWorkflow, /npm test/);
  assert.match(releaseWorkflow, /npm run pr:check/);
  assert.match(releaseWorkflow, /npm pack/);
});
