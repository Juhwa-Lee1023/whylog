import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const repoRoot = process.cwd();
const staleBrand = ["git", "reason"].join("");
const staleConfig = `.${staleBrand}`;
const stalePattern = new RegExp(`${staleBrand}|\\${staleConfig}`, "i");
const ignoredDirs = new Set([".git", "node_modules"]);
const findings = [];

walk("");

if (findings.length > 0) {
  throw new Error(
    `Found stale prerelease-brand references:\n${findings.map((entry) => `- ${entry}`).join("\n")}`,
  );
}

process.stdout.write("Rename audit passed with no stale prerelease-brand references.\n");

function walk(relativeDir) {
  const absoluteDir = path.join(repoRoot, relativeDir);
  for (const entry of readdirSync(absoluteDir)) {
    if (ignoredDirs.has(entry)) {
      continue;
    }

    const relativePath = relativeDir ? path.join(relativeDir, entry) : entry;
    if (stalePattern.test(relativePath)) {
      findings.push(`${relativePath} (path)`);
    }

    const absolutePath = path.join(repoRoot, relativePath);
    const stats = statSync(absolutePath);
    if (stats.isDirectory()) {
      walk(relativePath);
      continue;
    }

    if (!stats.isFile()) {
      continue;
    }

    try {
      const contents = readFileSync(absolutePath, "utf8");
      if (stalePattern.test(contents)) {
        findings.push(`${relativePath} (content)`);
      }
    } catch {
      // Ignore non-text files.
    }
  }
}
