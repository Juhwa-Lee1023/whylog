import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const repoRoot = process.cwd();
const tempRoot = mkdtempSync(path.join(tmpdir(), "whylog-pack-smoke-"));
const staleBrand = ["git", "reason"].join("");
const staleConfig = `.${staleBrand}`;
const stalePattern = new RegExp(`${staleBrand}|\\${staleConfig}`, "i");
const npmEnv = {
  ...process.env,
  npm_config_dry_run: "false",
};
let tarballPath;

function run(cmd, args, cwd, env = process.env) {
  return execFileSync(cmd, args, {
    cwd,
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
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

function runInstalledWhylog(installDir, packageDir, binPath, args) {
  const absoluteBinPath = path.join(packageDir, binPath);
  statSync(absoluteBinPath);
  return run(process.execPath, [absoluteBinPath, ...args], installDir);
}

try {
  const packDir = path.join(tempRoot, "pack");
  mkdirSync(packDir, { recursive: true });
  const tarballName = run(
    "npm",
    ["pack", "--silent", "--ignore-scripts", "--pack-destination", packDir],
    repoRoot,
    npmEnv,
  ).trim();
  tarballPath = path.join(packDir, tarballName);
  const installDir = path.join(tempRoot, "install");

  mkdirSync(installDir, { recursive: true });
  run("npm", ["init", "-y"], installDir, npmEnv);
  run("npm", ["install", tarballPath], installDir, npmEnv);

  const packageDir = path.join(installDir, "node_modules", "whylog");
  const installedPackagePath = path.join(packageDir, "package.json");
  const installedManifest = JSON.parse(readFileSync(installedPackagePath, "utf8"));
  const binPath =
    typeof installedManifest.bin === "string"
      ? installedManifest.bin
      : installedManifest.bin?.whylog;
  if (!binPath) {
    throw new Error("Installed tarball is missing the whylog bin declaration.");
  }

  const help = runInstalledWhylog(installDir, packageDir, binPath, ["help"]);
  const validateHelp = runInstalledWhylog(installDir, packageDir, binPath, ["validate", "--help"]);

  if (!help.includes("Git-native decision memory for AI coding agents")) {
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

  scanForStaleBrand(packageDir);

  process.stdout.write("npm tarball installs cleanly and exposes the whylog CLI.\n");
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
  if (tarballPath) {
    rmSync(tarballPath, { force: true });
  }
}
