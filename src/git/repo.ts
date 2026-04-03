import path from "node:path";

import { type ExecResult, runCommand } from "../core/process.js";

export async function runGit(
  cwd: string,
  args: string[],
  input?: string,
  allowFailure = false,
): Promise<string> {
  const result = await runCommand("git", args, {
    cwd,
    input,
    allowFailure,
  });
  if (!allowFailure && result.exitCode !== 0) {
    throw new Error(result.stderr.trim() || `git ${args.join(" ")} failed`);
  }
  return result.stdout;
}

export async function runGitResult(
  cwd: string,
  args: string[],
  input?: string,
): Promise<ExecResult> {
  return runCommand("git", args, {
    cwd,
    input,
    allowFailure: true,
  });
}

export async function isGitRepo(cwd: string): Promise<boolean> {
  const result = await runCommand("git", ["rev-parse", "--is-inside-work-tree"], {
    cwd,
    allowFailure: true,
  });
  return result.exitCode === 0 && result.stdout.trim() === "true";
}

export async function getRepoRoot(cwd: string): Promise<string> {
  return runGit(cwd, ["rev-parse", "--show-toplevel"]).then((out) => out.trim());
}

export async function getConfiguredHooksPath(cwd: string): Promise<string | undefined> {
  const output = await runGit(cwd, ["config", "--get", "core.hooksPath"], undefined, true);
  const trimmed = output.trim();
  return trimmed ? trimmed : undefined;
}

export async function getActiveHooksDir(cwd: string): Promise<string> {
  const gitPath = await runGit(cwd, ["rev-parse", "--git-path", "hooks"]);
  const trimmed = gitPath.trim();
  return path.isAbsolute(trimmed) ? trimmed : path.join(await getRepoRoot(cwd), trimmed);
}

export async function getNodeVersion(): Promise<string> {
  return process.version;
}
