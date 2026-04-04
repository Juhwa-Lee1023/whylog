import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";

test("package metadata and docs describe a CLI-first package", async () => {
  const repoRoot = process.cwd();
  const pkg = JSON.parse(await readFile(path.join(repoRoot, "package.json"), "utf8")) as {
    name: string;
    license: string;
    description: string;
    homepage?: string;
    bugs?: { url?: string };
    bin?: Record<string, string>;
    files?: string[];
    publishConfig?: { access?: string };
    keywords?: string[];
  };

  assert.equal(pkg.name, "whylog");
  assert.equal(pkg.license, "MIT");
  assert.match(pkg.description, /git-native decision memory/i);
  assert.equal(pkg.bin?.whylog, "dist/bin/whylog.js");
  assert.equal(Object.keys(pkg.bin ?? {}).length, 1);
  assert.equal(pkg.publishConfig?.access, "public");
  assert.ok(pkg.homepage?.includes("Juhwa-Lee1023/whylog"));
  assert.ok(pkg.bugs?.url?.includes("/issues"));
  assert.ok(pkg.files?.includes("dist"));
  assert.ok(pkg.files?.includes("README.md"));
  assert.ok(pkg.keywords?.includes("cli"));

  const readme = await readFile(path.join(repoRoot, "README.md"), "utf8");
  assert.match(readme, /currently ships a \*\*CLI tool\*\*/i);
  assert.match(readme, /not a stable import\/library API/i);
  assert.doesNotMatch(readme, /\bimport\s+.+\s+from\s+["']whylog["']/);

  const license = await readFile(path.join(repoRoot, "LICENSE"), "utf8");
  assert.match(license, /MIT License/i);
});
