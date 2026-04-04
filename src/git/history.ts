import { InputError } from "../core/errors.js";
import { parseTrailers, splitCommitMessage } from "../protocol/message.js";
import type { DecisionRecord, RelationEdge } from "../protocol/types.js";
import { runGit, runGitResult } from "./repo.js";

export interface CommitLookupOptions {
  since?: string;
  max?: number;
  follow?: boolean;
}

export interface DecisionIndex {
  byId: Map<string, DecisionRecord>;
  records: DecisionRecord[];
  relationEdges: RelationEdge[];
}

export async function listCommitHashesForPath(
  cwd: string,
  targetPath: string,
  options: CommitLookupOptions = {},
): Promise<string[]> {
  const args = ["log", "--format=%H"];
  if (options.follow) {
    args.push("--follow");
  }
  if (options.since) {
    args.push(toSinceRange(options.since));
  }
  if (options.max) {
    args.push(`--max-count=${options.max}`);
  }
  args.push("--", targetPath);
  return readHashListFromGitLog(cwd, args, `Invalid revision for path query: '${options.since ?? "HEAD"}'.`);
}

export async function listCommitHashes(
  cwd: string,
  options: { max?: number; range?: string; since?: string } = {},
): Promise<string[]> {
  const args = ["log", "--format=%H"];
  if (options.max) {
    args.push(`--max-count=${options.max}`);
  }
  if (options.range) {
    args.push(options.range);
  } else if (options.since) {
    args.push(toSinceRange(options.since));
  }
  const invalidTarget = options.range ?? options.since;
  return readHashListFromGitLog(
    cwd,
    args,
    invalidTarget ? `Invalid revision or range '${invalidTarget}'.` : "Unable to read commit history.",
  );
}

export async function readDecisionRecord(
  cwd: string,
  hash: string,
): Promise<DecisionRecord> {
  const metadata = await readCommitMetadata(cwd, hash);
  const [rawHash, rawTimestamp, authorDate, subject, ...bodyParts] = metadata.split("\x1f");
  const body = bodyParts.join("\x1f");
  const message = `${subject}\n\n${body}`;
  const parts = splitCommitMessage(message);
  const trailers = await parseTrailers(message, { cwd });
  const touchedPathsOutput = await runGit(cwd, [
    "diff-tree",
    "--no-commit-id",
    "--name-only",
    "-r",
    hash,
  ]);
  const touchedPaths = touchedPathsOutput
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const refs = [
    ...trailers.supersedes,
    ...trailers.dependsOn,
    ...trailers.related,
  ];
  return {
    hash: rawHash.trim(),
    loreId: trailers.loreId,
    subject: parts.subject,
    body: parts.body,
    trailers,
    touchedPaths,
    timestamp: Number(rawTimestamp),
    authorDate: authorDate.trim(),
    refs,
    staleSignals: [],
  };
}

export async function readDecisionRecords(
  cwd: string,
  hashes: string[],
): Promise<DecisionRecord[]> {
  const records: DecisionRecord[] = [];
  for (const hash of hashes) {
    records.push(await readDecisionRecord(cwd, hash));
  }
  return records;
}

export async function readCommitMessages(
  cwd: string,
  hashes: string[],
): Promise<Map<string, string>> {
  const messages = new Map<string, string>();
  for (const hash of hashes) {
    messages.set(hash, await runGit(cwd, ["show", "-s", "--format=%B", hash]));
  }
  return messages;
}

export async function buildDecisionIndex(cwd: string): Promise<DecisionIndex> {
  const hashes = await listCommitHashes(cwd);
  const records = await readDecisionRecords(cwd, hashes);
  const byId = new Map<string, DecisionRecord>();
  const relationEdges: RelationEdge[] = [];

  for (const record of records) {
    if (record.loreId && !byId.has(record.loreId)) {
      byId.set(record.loreId, record);
    }
    if (!record.loreId) {
      continue;
    }
    for (const target of record.trailers.supersedes) {
      relationEdges.push({ from: record.loreId, to: target, type: "Supersedes" });
    }
    for (const target of record.trailers.dependsOn) {
      relationEdges.push({ from: record.loreId, to: target, type: "Depends-on" });
    }
    for (const target of record.trailers.related) {
      relationEdges.push({ from: record.loreId, to: target, type: "Related" });
    }
  }

  return { byId, records, relationEdges };
}

function toSinceRange(revision: string): string {
  return `${revision}..HEAD`;
}

async function readCommitMetadata(cwd: string, hash: string): Promise<string> {
  return runGit(cwd, [
    "show",
    "-s",
    `--format=%H%x1f%ct%x1f%cI%x1f%s%x1f%b`,
    hash,
  ]);
}

export async function blameLine(
  cwd: string,
  targetPath: string,
  line: number,
): Promise<{ hash?: string; path: string; line: number }> {
  const result = await runGitResult(cwd, [
    "blame",
    "--line-porcelain",
    `-L${line},${line}`,
    "--",
    targetPath,
  ]);
  if (result.exitCode !== 0) {
    throw new InputError(`Unable to resolve line ${line} in '${targetPath}'.`);
  }
  const firstLine = result.stdout.split("\n", 1)[0]?.trim() ?? "";
  const hash = firstLine.split(/\s+/, 1)[0];
  if (!hash) {
    throw new InputError(`Unable to resolve line ${line} in '${targetPath}'.`);
  }
  if (/^0{40}$/.test(hash)) {
    throw new InputError(`Line ${line} in '${targetPath}' has uncommitted changes. Commit or stash the change before using line-aware why.`);
  }
  return { hash, path: targetPath, line };
}

async function readHashListFromGitLog(
  cwd: string,
  args: string[],
  invalidMessage: string,
): Promise<string[]> {
  const result = await runGitResult(cwd, args);
  if (result.exitCode !== 0) {
    if (isNoCommitsResult(result.stderr)) {
      return [];
    }
    throw new InputError(invalidMessage);
  }
  return result.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function isNoCommitsResult(stderr: string): boolean {
  return /(does not have any commits yet|bad default revision 'head'|your current branch .* does not have any commits yet)/i.test(stderr);
}
