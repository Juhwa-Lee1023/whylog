import { execFileSync } from "node:child_process";

const staleBrand = ["git", "reason"].join("");
const staleConfig = `.${staleBrand}`;
const stalePattern = new RegExp(`${staleBrand}|\\${staleConfig}`, "i");

const output = execFileSync(
  "npm",
  ["pack", "--json", "--dry-run", "--ignore-scripts"],
  {
    cwd: process.cwd(),
    encoding: "utf8",
  },
);

const [summary] = JSON.parse(output);
if (!summary || !Array.isArray(summary.files)) {
  throw new Error("Unable to inspect npm pack output.");
}

const forbiddenPrefixes = [
  "dist/tests/",
  ".git/",
  "node_modules/",
];

const forbiddenExactPatterns = [
  /^dist\/.*\.d\.ts$/,
];

const forbidden = summary.files
  .map((entry) => entry.path)
  .filter((filePath) =>
    forbiddenPrefixes.some((prefix) => filePath.startsWith(prefix)) ||
    forbiddenExactPatterns.some((pattern) => pattern.test(filePath)) ||
    stalePattern.test(filePath),
  );

if (forbidden.length > 0) {
  throw new Error(`npm pack includes forbidden files:\n${forbidden.map((file) => `- ${file}`).join("\n")}`);
}

process.stdout.write(`npm pack artifact looks clean (${summary.entryCount} files).\n`);
