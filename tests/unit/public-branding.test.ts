import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";

async function listRepoFiles(root: string, relativeDir = ""): Promise<string[]> {
  const absoluteDir = path.join(root, relativeDir);
  const entries = await readdir(absoluteDir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    if (entry.name === ".git" || entry.name === "node_modules" || entry.name === "dist") {
      continue;
    }

    const relativePath = path.join(relativeDir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listRepoFiles(root, relativePath)));
      continue;
    }

    if (entry.isFile()) {
      files.push(relativePath);
    }
  }

  return files;
}

test("tracked files do not retain stale prerelease branding", async () => {
  const repoRoot = process.cwd();
  const staleBrand = ["git", "reason"].join("");
  const staleConfig = `.${staleBrand}`;
  const stalePattern = new RegExp(`${staleBrand}|\\${staleConfig}`, "i");
  const files = await listRepoFiles(repoRoot);
  const staleHits: string[] = [];

  for (const file of files) {
    const contents = await readFile(path.join(repoRoot, file), "utf8");
    if (stalePattern.test(contents)) {
      staleHits.push(file);
    }
  }

  assert.deepEqual(staleHits, []);

  const readme = await readFile(path.join(repoRoot, "README.md"), "utf8");
  assert.match(readme, /^# whylog/m);
  assert.doesNotMatch(readme, /formerly|migration/i);

  const pkg = await readFile(path.join(repoRoot, "package.json"), "utf8");
  assert.match(pkg, /"name":\s*"whylog"/);
  assert.match(pkg, /"whylog":\s*"dist\/bin\/whylog\.js"/);
});
