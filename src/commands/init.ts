import { chmod, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { flagBoolean, flagString, parseArgs } from "../core/argv.js";
import { DEFAULT_CONFIG, loadConfig, resolveConfigLocation, saveConfig } from "../core/config.js";
import { InputError } from "../core/errors.js";
import { printJson } from "../core/json.js";
import { WHYLOG_CONFIG_PATH, hasManagedHookMarker } from "../protocol/constants.js";
import {
  ensurePackageDependency,
  readPackageManifest,
  resolvePackageDependencySpec,
  resolveWhylogInstallSource,
} from "../core/package.js";
import { getActiveHooksDir, getConfiguredHooksPath, getRepoRoot, isGitRepo } from "../git/repo.js";
import {
  renderActionReadme,
  renderCommitMsgHook,
  renderCompositeAction,
  renderPrepareCommitMsgHook,
  scaffoldInstructionFilesForTargets,
  renderWorkflowSample,
} from "../templates/index.js";

interface InitProfileBehavior {
  packageInstall: boolean;
  hooks: boolean;
  workflow: boolean;
  instructions: boolean;
}

export async function runInitCommand(cwd: string, argv: string[]): Promise<void> {
  const { flags } = parseArgs(argv);
  if (flagBoolean(flags, "help", "h")) {
    printInitHelp();
    return;
  }
  if (!(await isGitRepo(cwd))) {
    throw new Error("whylog init must run inside a Git repository.");
  }

  const repoRoot = await getRepoRoot(cwd);
  const profileFlag = flagString(flags, "profile");
  const profile = profileFlag ?? "ai";
  const profileBehavior = resolveProfileBehavior(profile);
  const json = flagBoolean(flags, "json");
  const noHooks = flagBoolean(flags, "no-hooks");
  const noPackage = flagBoolean(flags, "no-package");
  const yes = flagBoolean(flags, "yes", "y");
  const aiSelection = flagString(flags, "ai");
  const installSource = await resolveWhylogInstallSource();
  const whylogPackageName = installSource?.packageName ?? "whylog";
  const selectedTargets = resolveInstructionTargets(profile, aiSelection);
  const configDestination = path.join(repoRoot, ".whylog", "config.json");
  const resolvedConfig = await resolveConfigLocation(repoRoot);
  const configExists = await exists(configDestination);
  const existingConfig = configExists ? await loadConfig(repoRoot, { resolved: resolvedConfig }) : undefined;

  const config = {
    ...(existingConfig ?? DEFAULT_CONFIG),
    instructions: {
      targets:
        aiSelection || profileFlag
          ? selectedTargets
          : (existingConfig?.instructions.targets ?? selectedTargets),
    },
  };
  const created: string[] = [];
  const warnings: string[] = [];
  let configPath = configDestination;

  if (configExists) {
    if (yes) {
      configPath = await saveConfig(repoRoot, config);
      created.push(configPath);
    } else {
      warnings.push(`${describeExistingConfigWarning(resolvedConfig?.source)} Re-run with --yes to write ${WHYLOG_CONFIG_PATH}.`);
    }
  } else {
    configPath = await saveConfig(repoRoot, config);
    created.push(configPath);
  }

  let templateInstallSpec =
    resolveExistingInstallSpec(await readPackageManifest(repoRoot), whylogPackageName) ??
    installSource?.installSpec;

  if (profileBehavior.packageInstall && !noPackage) {
    const packageUpdate = await ensureLocalWhylogInstall(repoRoot, installSource);
    if (packageUpdate?.manifestPath) {
      if (packageUpdate.updated) {
        created.push(packageUpdate.manifestPath);
        warnings.push("Updated package.json with a local whylog devDependency. Run npm install before using hooks or CI.");
        templateInstallSpec = packageUpdate.installSpec ?? templateInstallSpec;
      } else if (packageUpdate.alreadyPresent) {
        warnings.push("Found an existing whylog dependency in package.json.");
        templateInstallSpec =
          resolveExistingInstallSpec(await readPackageManifest(repoRoot), whylogPackageName) ??
          templateInstallSpec;
      }
    } else if (installSource) {
      warnings.push(`No package.json found. Hooks and CI will fall back to npx package execution using ${installSource.installSpec}.`);
    }
  } else if (profileBehavior.packageInstall) {
    warnings.push("Skipped package.json changes. Hooks and CI will rely on an existing install or npx fallback.");
  } else {
    warnings.push(`Profile '${profile}' skips package.json changes by default.`);
  }

  const hookOptions = {
    fallbackCommand: resolveHookFallbackCommand(),
    installSpec: templateInstallSpec,
  };

  if (profileBehavior.hooks && !noHooks) {
    await mkdir(path.join(repoRoot, ".whylog", "hooks"), { recursive: true });
    const prepareHookScript = path.join(repoRoot, ".whylog", "hooks", "prepare-commit-msg");
    const commitHookScript = path.join(repoRoot, ".whylog", "hooks", "commit-msg");
    await writeFile(prepareHookScript, renderPrepareCommitMsgHook(hookOptions), "utf8");
    await writeFile(commitHookScript, renderCommitMsgHook(hookOptions), "utf8");
    await chmod(prepareHookScript, 0o755);
    await chmod(commitHookScript, 0o755);
    created.push(prepareHookScript, commitHookScript);

    const activeHooksDir = await getActiveHooksDir(repoRoot);
    const configuredHooksPath = await getConfiguredHooksPath(repoRoot);
    await mkdir(activeHooksDir, { recursive: true });
    for (const [hookName, contents] of [
      ["prepare-commit-msg", renderPrepareCommitMsgHook(hookOptions)],
      ["commit-msg", renderCommitMsgHook(hookOptions)],
    ] as const) {
      const hookPath = path.join(activeHooksDir, hookName);
      const existing = await readIfExists(hookPath);
      if (!existing || hasManagedHookMarker(existing)) {
        await writeFile(hookPath, contents, "utf8");
        await chmod(hookPath, 0o755);
        created.push(hookPath);
      } else {
        warnings.push(
          `Existing ${hookName} hook was left untouched${configuredHooksPath ? ` in ${configuredHooksPath}` : ""}. Chain ${path.relative(repoRoot, path.join(repoRoot, ".whylog", "hooks", hookName))} manually if needed.`,
        );
      }
    }
  } else if (profileBehavior.hooks) {
    warnings.push("Skipped hook scaffolding and installation due to --no-hooks.");
  } else {
    warnings.push(`Profile '${profile}' skips hook scaffolding by default.`);
  }

  const shouldWriteInstructions = selectedTargets.length > 0 && (profileBehavior.instructions || Boolean(aiSelection));
  if (shouldWriteInstructions) {
    const instructionFiles = scaffoldInstructionFilesForTargets(selectedTargets);
    for (const [relativePath, contents] of Object.entries(instructionFiles)) {
      const destination = path.join(repoRoot, relativePath);
      if (await exists(destination)) {
        warnings.push(`Skipped existing ${relativePath}.`);
        continue;
      }
      await mkdir(path.dirname(destination), { recursive: true });
      await writeFile(destination, contents, "utf8");
      created.push(destination);
    }
  } else if (!profileBehavior.instructions) {
    warnings.push(`Profile '${profile}' skips AI instruction scaffolds by default.`);
  }

  if (profileBehavior.workflow) {
    const workflowPath = path.join(repoRoot, ".github", "workflows", "validate-whylog.yml");
    if (!(await exists(workflowPath))) {
      await mkdir(path.dirname(workflowPath), { recursive: true });
      await writeFile(workflowPath, renderWorkflowSample({ installSpec: templateInstallSpec }), "utf8");
      created.push(workflowPath);
    } else {
      warnings.push("Skipped existing .github/workflows/validate-whylog.yml.");
    }

    const actionPath = path.join(repoRoot, ".github", "actions", "validate-whylog", "action.yml");
    if (!(await exists(actionPath))) {
      await mkdir(path.dirname(actionPath), { recursive: true });
      await writeFile(actionPath, renderCompositeAction({ installSpec: templateInstallSpec }), "utf8");
      await writeFile(path.join(path.dirname(actionPath), "README.md"), renderActionReadme(), "utf8");
      created.push(actionPath);
    }
  } else {
    warnings.push(`Profile '${profile}' skips CI scaffolding by default.`);
  }

  if (json) {
    printJson({ ok: true, profile, created, warnings });
    return;
  }

  process.stdout.write(`Initialized whylog (${profile})\n`);
  for (const file of created) {
    process.stdout.write(`- created ${path.relative(repoRoot, file)}\n`);
  }
  for (const warning of warnings) {
    process.stdout.write(`- note: ${warning}\n`);
  }
  process.stdout.write("\nNext step: whylog commit -i\n");
}

function describeExistingConfigWarning(source: "whylog" | undefined): string {
  if (source === "whylog") {
    return `Skipped existing ${WHYLOG_CONFIG_PATH}.`;
  }
  return "Skipped existing config.";
}

async function ensureLocalWhylogInstall(
  repoRoot: string,
  installSource: Awaited<ReturnType<typeof resolveWhylogInstallSource>>,
) {
  if (!installSource) {
    return undefined;
  }

  const manifest = await readPackageManifest(repoRoot);
  if (!manifest) {
    return { alreadyPresent: false, updated: false };
  }
  if (manifest.manifestPath === path.join(installSource.packageRoot, "package.json") || manifest.manifest.name === installSource.packageName) {
    return { alreadyPresent: false, updated: false };
  }

  return ensurePackageDependency(repoRoot, installSource.packageName, installSource.installSpec);
}

function resolveExistingInstallSpec(
  loaded: Awaited<ReturnType<typeof readPackageManifest>> | undefined,
  packageName: string,
): string | undefined {
  if (!loaded) {
    return undefined;
  }
  return resolvePackageDependencySpec(loaded.manifest, packageName);
}

function resolveInstructionTargets(profile: string, aiSelection?: string): string[] {
  const allowedTargets = new Set(DEFAULT_CONFIG.instructions.targets);
  if (aiSelection) {
    if (aiSelection === "all") {
      return [...DEFAULT_CONFIG.instructions.targets];
    }
    const selected = aiSelection
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    const unknown = selected.filter((item) => !allowedTargets.has(item));
    if (unknown.length > 0) {
      throw new InputError(`Unknown --ai target(s): ${unknown.join(", ")}.`);
    }
    return selected;
  }
  switch (profile) {
    case "ai":
      return [...DEFAULT_CONFIG.instructions.targets];
    case "team":
      return [];
    case "minimal":
      return [];
    default:
      throw new InputError(`Unknown profile '${profile}'. Use minimal, team, or ai.`);
  }
}

function resolveProfileBehavior(profile: string): InitProfileBehavior {
  switch (profile) {
    case "minimal":
      return {
        packageInstall: false,
        hooks: false,
        workflow: false,
        instructions: false,
      };
    case "team":
      return {
        packageInstall: true,
        hooks: true,
        workflow: true,
        instructions: false,
      };
    case "ai":
      return {
        packageInstall: true,
        hooks: true,
        workflow: true,
        instructions: true,
      };
    default:
      throw new InputError(`Unknown profile '${profile}'. Use minimal, team, or ai.`);
  }
}

function resolveHookFallbackCommand(): string | undefined {
  const builtCliPath = fileURLToPath(new URL("../bin/whylog.js", import.meta.url));
  if (process.argv[1]?.endsWith(".js")) {
    return `${shellQuote(process.execPath)} ${shellQuote(process.argv[1])}`;
  }
  if (path.basename(process.argv[1] ?? "").startsWith("tsx") && process.argv[2]) {
    return `${shellQuote(process.argv[1])} ${shellQuote(process.argv[2])}`;
  }
  if (existsSync(builtCliPath)) {
    return `${shellQuote(process.execPath)} ${shellQuote(builtCliPath)}`;
  }
  return undefined;
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

async function readIfExists(filePath: string): Promise<string | undefined> {
  try {
    return await readFile(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await stat(filePath);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

function printInitHelp(): void {
  process.stdout.write(`whylog init

Usage:
  whylog init [--profile minimal|team|ai] [--ai all|agents|claude,copilot,cursor,windsurf] [--no-hooks] [--no-package] [--yes]

Profiles:
  minimal   config only
  team      config, package setup, hooks, and CI scaffolds
  ai        team profile plus AI instruction files

Notes:
  --no-hooks    skip hook scaffolding and installation
  --no-package  leave package.json untouched
  --yes         overwrite an existing whylog config file
`);
}
