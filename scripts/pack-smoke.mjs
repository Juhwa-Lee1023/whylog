import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const repoRoot = process.cwd();
const tempRoot = mkdtempSync(path.join(tmpdir(), "whylog-pack-smoke-"));
const staleBrand = ["git", "reason"].join("");
const staleConfig = `.${staleBrand}`;
const stalePattern = new RegExp(`${staleBrand}|\\${staleConfig}`, "i");
let tarballPath;

function run(cmd, args, cwd) {
  return execFileSync(cmd, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function quoteForCmd(value) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

function scanForStaleBrand(rootDir, relativeDir = "") {
  const directory = path.join(rootDir, relativeDir);
  for (const entry of readdirSync(directory)) {
    const relativePath = relativeDir ? path.join(relativeDir, entry) : entry;
    if (stalePattern.test(relativePath)) {
      throw new Error(`Installed tarball retained stale prerelease-brand path: ${relativePath}`);
    }

    const absolutePath = path.join(rootDir, relativePath);
    const stats = statSync(absolutePath);
    if (stats.isDirectory()) {
      scanForStaleBrand(rootDir, relativePath);
      continue;
    }

    if (!stats.isFile()) {
      continue;
    }

    try {
      const contents = readFileSync(absolutePath, "utf8");
      if (stalePattern.test(contents)) {
        throw new Error(`Installed tarball retained stale prerelease-brand content: ${relativePath}`);
      }
    } catch (error) {
      if ((error instanceof Error) && error.message.includes("stale prerelease-brand")) {
        throw error;
      }
      // Ignore non-text files.
    }
  }
}

function runInstalledWhylog(installDir, args) {
  const shimName = process.platform === "win32" ? "whylog.cmd" : "whylog";
  const shimPath = path.join(installDir, "node_modules", ".bin", shimName);
  if (process.platform === "win32") {
    const command = [quoteForCmd(shimPath), ...args.map(quoteForCmd)].join(" ");
    return run(process.env.comspec ?? "cmd.exe", ["/d", "/s", "/c", command], installDir);
  }
  return run(shimPath, args, installDir);
}

try {
  const tarballName = run("npm", ["pack", "--silent", "--ignore-scripts"], repoRoot).trim();
  tarballPath = path.join(repoRoot, tarballName);
  const installDir = path.join(tempRoot, "install");

  mkdirSync(installDir, { recursive: true });
  run("npm", ["init", "-y"], installDir);
  run("npm", ["install", tarballPath], installDir);

  const installedPackagePath = path.join(installDir, "node_modules", "whylog", "package.json");
  const installedManifest = JSON.parse(readFileSync(installedPackagePath, "utf8"));
  const binPath =
    typeof installedManifest.bin === "string"
      ? installedManifest.bin
      : installedManifest.bin?.whylog;
  if (!binPath) {
    throw new Error("Installed tarball is missing the whylog bin declaration.");
  }

  const help = runInstalledWhylog(installDir, ["help"]);
  const validateHelp = runInstalledWhylog(installDir, ["validate", "--help"]);

  if (!help.includes("Lore-compatible developer experience toolkit")) {
    throw new Error("Installed tarball did not expose the whylog CLI help output.");
  }
  if (!validateHelp.includes("whylog validate")) {
    throw new Error("Installed tarball did not expose validate help output.");
  }
  if (stalePattern.test(help) || stalePattern.test(validateHelp)) {
    throw new Error("Installed tarball help output retained stale prerelease-brand text.");
  }
  const staleShimName = process.platform === "win32" ? `${staleBrand}.cmd` : staleBrand;
  const staleShimPath = path.join(installDir, "node_modules", ".bin", staleShimName);
  try {
    statSync(staleShimPath);
    throw new Error("Installed tarball exposed a stale prerelease-brand executable.");
  } catch (error) {
    if ((error).code !== "ENOENT") {
      throw error;
    }
  }

  scanForStaleBrand(path.join(installDir, "node_modules", "whylog"));

  process.stdout.write("npm tarball installs cleanly and exposes the whylog bin.\n");
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
  if (tarballPath) {
    rmSync(tarballPath, { force: true });
  }
}
