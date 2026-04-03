import { access, readFile } from "node:fs/promises";
import path from "node:path";

import { flagBoolean, parseArgs } from "../core/argv.js";
import { loadConfig, resolveConfigLocation } from "../core/config.js";
import { WHYLOG_CONFIG_PATH, hasManagedHookMarker } from "../protocol/constants.js";
import { printJson } from "../core/json.js";
import { getActiveHooksDir, getConfiguredHooksPath, getRepoRoot, isGitRepo } from "../git/repo.js";

export async function runDoctorCommand(cwd: string, argv: string[]): Promise<void> {
  const { flags } = parseArgs(argv);
  if (flagBoolean(flags, "help", "h")) {
    printDoctorHelp();
    return;
  }
  const json = flagBoolean(flags, "json");
  const repo = await isGitRepo(cwd);
  const repoRoot = repo ? await getRepoRoot(cwd) : cwd;
  const checks = {
    gitRepo: repo,
    configFound: false,
    configValid: false,
    configError: undefined as string | undefined,
    configPath: undefined as string | undefined,
    configSource: undefined as string | undefined,
    idLength: undefined as number | undefined,
    instructionTargets: [] as string[],
    hooksPath: repo ? await getConfiguredHooksPath(repoRoot) : undefined,
    activeHooksDir: repo ? await getActiveHooksDir(repoRoot) : undefined,
    prepareHookInstalled: false,
    commitHookInstalled: false,
    workflowFound: false,
    instructionFiles: {} as Record<string, boolean>,
  };

  const resolvedConfig = await resolveConfigLocation(repoRoot);
  checks.configFound = await exists(path.join(repoRoot, WHYLOG_CONFIG_PATH));
  if (resolvedConfig) {
    checks.configPath = resolvedConfig.filePath;
    checks.configSource = resolvedConfig.source;
  }
  if (checks.configFound) {
    try {
      const config = await loadConfig(repoRoot);
      checks.configValid = true;
      checks.idLength = config.idLength;
      checks.instructionTargets = [...config.instructions.targets];
    } catch (error) {
      checks.configError = error instanceof Error ? error.message : String(error);
    }
  }

  if (checks.activeHooksDir) {
    const prepare = path.join(checks.activeHooksDir, "prepare-commit-msg");
    const commit = path.join(checks.activeHooksDir, "commit-msg");
    checks.prepareHookInstalled = await isManagedHook(prepare);
    checks.commitHookInstalled = await isManagedHook(commit);
  }

  checks.workflowFound = await exists(path.join(repoRoot, ".github", "workflows", "validate-whylog.yml"));
  for (const file of [
    "CLAUDE.md",
    ".github/copilot-instructions.md",
    ".cursor/rules/whylog.mdc",
    "AGENTS.md",
    ".windsurf/rules/whylog.md",
  ]) {
    checks.instructionFiles[file] = await exists(path.join(repoRoot, file));
  }

  if (json) {
    printJson(checks);
    return;
  }

  process.stdout.write(`whylog doctor\n`);
  process.stdout.write(`- git repo: ${checks.gitRepo ? "yes" : "no"}\n`);
  process.stdout.write(`- config found: ${checks.configFound ? "yes" : "no"}\n`);
  if (checks.configFound) {
    process.stdout.write(`- config valid: ${checks.configValid ? "yes" : "no"}\n`);
    if (checks.configPath) {
      process.stdout.write(`- config path: ${checks.configPath}\n`);
    }
    if (checks.configSource) {
      process.stdout.write(`- config source: ${checks.configSource}\n`);
    }
    if (checks.idLength) {
      process.stdout.write(`- generated Lore-id length: ${checks.idLength}\n`);
    }
    if (checks.instructionTargets.length > 0) {
      process.stdout.write(`- instruction targets: ${checks.instructionTargets.join(", ")}\n`);
    }
    if (checks.configError) {
      process.stdout.write(`- config error: ${checks.configError}\n`);
    }
  }
  process.stdout.write(`- active hooks dir: ${checks.activeHooksDir ?? "n/a"}\n`);
  process.stdout.write(`- prepare-commit-msg hook: ${checks.prepareHookInstalled ? "installed" : "missing"}\n`);
  process.stdout.write(`- commit-msg hook: ${checks.commitHookInstalled ? "installed" : "missing"}\n`);
  process.stdout.write(`- workflow sample: ${checks.workflowFound ? "present" : "missing"}\n`);
  for (const [file, present] of Object.entries(checks.instructionFiles)) {
    process.stdout.write(`- ${file}: ${present ? "present" : "missing"}\n`);
  }
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function isManagedHook(filePath: string): Promise<boolean> {
  try {
    const contents = await readFile(filePath, "utf8");
    return hasManagedHookMarker(contents);
  } catch {
    return false;
  }
}

function printDoctorHelp(): void {
  process.stdout.write(`whylog doctor

Usage:
  whylog doctor [--json]

Reports local whylog setup health for config, hooks, workflow scaffolds, and instruction files.
The canonical config path is .whylog/config.json.
`);
}
