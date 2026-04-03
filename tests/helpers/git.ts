import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = process.cwd();
const TSX = path.resolve(ROOT, "node_modules/.bin/tsx");
const WHYLOG_ENTRY = path.resolve(ROOT, "src/bin/whylog.ts");

export interface RunResult {
  status: number;
  stdout: string;
  stderr: string;
}

export async function initGitRepo(dir: string): Promise<void> {
  runGit(dir, ["init", "-b", "main"]);
  runGit(dir, ["config", "user.name", "Whylog Tests"]);
  runGit(dir, ["config", "user.email", "whylog@example.com"]);
  await mkdir(path.join(dir, "src"), { recursive: true });
}

export function runGit(
  cwd: string,
  args: string[],
  options: {
    env?: NodeJS.ProcessEnv;
    input?: string;
    allowFailure?: boolean;
  } = {},
): RunResult {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    input: options.input,
    env: {
      ...process.env,
      ...options.env,
    },
  });
  const output = {
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
  if (!options.allowFailure && output.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${output.stderr || output.stdout}`);
  }
  return output;
}

export function runWhylog(
  cwd: string,
  args: string[],
  options: {
    env?: NodeJS.ProcessEnv;
    input?: string;
    allowFailure?: boolean;
  } = {},
): RunResult {
  const result = spawnSync(TSX, [WHYLOG_ENTRY, ...args], {
    cwd,
    encoding: "utf8",
    input: options.input,
    env: {
      ...process.env,
      ...options.env,
    },
  });
  const output = {
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
  if (!options.allowFailure && output.status !== 0) {
    throw new Error(`whylog ${args.join(" ")} failed: ${output.stderr || output.stdout}`);
  }
  return output;
}

export async function writeText(filePath: string, contents: string): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, contents, "utf8");
}

export async function readText(filePath: string): Promise<string> {
  return readFile(filePath, "utf8");
}

export async function createWhylogShim(dir: string): Promise<string> {
  const shimDir = path.join(dir, ".whylog-shim");
  await mkdir(shimDir, { recursive: true });
  const shimPath = path.join(shimDir, "whylog");
  await writeFile(
    shimPath,
    [
      "#!/bin/sh",
      `exec "${TSX}" "${WHYLOG_ENTRY}" "$@"`,
      "",
    ].join("\n"),
    "utf8",
  );
  await chmod(shimPath, 0o755);
  return shimDir;
}

export function commitMessageFixture(overrides: {
  title?: string;
  why?: string;
  loreId?: string;
  constraints?: string[];
  rejected?: string[];
  directives?: string[];
  tested?: string[];
  notTested?: string[];
  confidence?: string;
  scopeRisk?: string;
  reversibility?: string;
  supersedes?: string[];
  dependsOn?: string[];
  related?: string[];
} = {}): string {
  const title = overrides.title ?? "feat(core): add whylog context";
  const why = overrides.why ?? "This records the decision context for future reviewers.";
  const loreId = overrides.loreId ?? "abc123def4";
  const constraints = overrides.constraints ?? ["Must keep Git-only behavior"];
  const rejected = overrides.rejected ?? ["Introduce a server"];
  const directives = overrides.directives ?? ["Revisit after rollout"];
  const tested = overrides.tested ?? ["Unit tests"];
  const notTested = overrides.notTested ?? ["Large-scale load"];
  const confidence = overrides.confidence ?? "medium";
  const scopeRisk = overrides.scopeRisk ?? "low";
  const reversibility = overrides.reversibility ?? "clean";
  const supersedes = overrides.supersedes ?? [];
  const dependsOn = overrides.dependsOn ?? [];
  const related = overrides.related ?? [];

  return [
    title,
    "",
    why,
    "",
    `Lore-id: ${loreId}`,
    ...constraints.map((value) => `Constraint: ${value}`),
    ...rejected.map((value) => `Rejected: ${value}`),
    `Confidence: ${confidence}`,
    `Scope-risk: ${scopeRisk}`,
    `Reversibility: ${reversibility}`,
    ...directives.map((value) => `Directive: ${value}`),
    ...tested.map((value) => `Tested: ${value}`),
    ...notTested.map((value) => `Not-tested: ${value}`),
    ...supersedes.map((value) => `Supersedes: ${value}`),
    ...dependsOn.map((value) => `Depends-on: ${value}`),
    ...related.map((value) => `Related: ${value}`),
    "",
  ].join("\n");
}
