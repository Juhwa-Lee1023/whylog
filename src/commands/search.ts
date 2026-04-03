import path from "node:path";

import { flagBoolean, flagString, parseArgs } from "../core/argv.js";
import { loadConfig } from "../core/config.js";
import { InputError } from "../core/errors.js";
import { printJson } from "../core/json.js";
import { compactText } from "../core/text.js";
import { listCommitHashes, readDecisionRecords } from "../git/history.js";
import { getRepoRoot } from "../git/repo.js";
import { formatSearchResult } from "../output/format.js";
import type { DecisionRecord } from "../protocol/types.js";

const SEARCH_FIELDS = new Set([
  "all",
  "subject",
  "body",
  "trailer",
  "constraints",
  "rejected",
  "directives",
  "tested",
  "not-tested",
]);

export async function runSearchCommand(cwd: string, argv: string[]): Promise<void> {
  const { flags, positionals } = parseArgs(argv);
  if (flagBoolean(flags, "help", "h")) {
    printSearchHelp();
    return;
  }

  const query = compactText(positionals.join(" "));
  if (!query) {
    throw new InputError("whylog search <query> is required.");
  }

  const field = (flagString(flags, "field") ?? "all").toLowerCase();
  if (!SEARCH_FIELDS.has(field)) {
    throw new InputError(`Unsupported --field '${field}'. Use all, subject, body, or trailer.`);
  }

  const pathFilter = flagString(flags, "path");
  const config = await loadConfig(cwd);
  const max = Number(flagString(flags, "max") ?? 0) || config.query.maxCommits;
  const json = flagBoolean(flags, "json");
  const normalizedPathFilter = pathFilter ? await normalizePathFilter(cwd, pathFilter) : undefined;

  const hashes = await listCommitHashes(cwd, { max });
  const records = await readDecisionRecords(cwd, hashes);
  const lowerQuery = query.toLowerCase();

  const matches = records
    .filter((record) => !normalizedPathFilter || touchesPath(record.touchedPaths, normalizedPathFilter))
    .map((record) => {
      const searchableFields = buildSearchableFields(record);
      const matchedFields = Object.entries(searchableFields)
        .filter(([name, text]) => {
          if (field !== "all" && field !== name) {
            return false;
          }
          return text.toLowerCase().includes(lowerQuery);
        })
        .map(([name]) => name);
      if (matchedFields.length === 0) {
        return undefined;
      }
      const excerptSource = searchableFields[matchedFields[0]!] ?? record.subject;
      return {
        hash: record.hash,
        loreId: record.loreId,
        subject: record.subject,
        matchedFields,
        excerpt: compactText(excerptSource).slice(0, 160),
      };
    })
    .filter((value): value is NonNullable<typeof value> => Boolean(value));

  const result = {
    query,
    field,
    path: normalizedPathFilter,
    empty: matches.length === 0,
    matches,
  };

  if (json) {
    printJson(result);
    return;
  }
  process.stdout.write(`${formatSearchResult(result)}\n`);
}

async function normalizePathFilter(cwd: string, targetPath: string): Promise<string> {
  const repoRoot = await getRepoRoot(cwd);
  if (path.isAbsolute(targetPath)) {
    const relative = path.relative(repoRoot, targetPath);
    if (!relative.startsWith("..")) {
      return normalizePathLike(relative || ".");
    }
  }
  return normalizePathLike(targetPath);
}

function buildSearchableFields(record: DecisionRecord): Record<string, string> {
  const trailerText = record.trailers.raw.map((entry) => `${entry.key}: ${entry.value}`).join("\n");
  return {
    subject: record.subject,
    body: record.body,
    trailer: trailerText,
    constraints: record.trailers.constraints.join("\n"),
    rejected: record.trailers.rejected.join("\n"),
    directives: record.trailers.directives.join("\n"),
    tested: record.trailers.tested.join("\n"),
    "not-tested": record.trailers.notTested.join("\n"),
  };
}

function touchesPath(paths: string[], targetPath: string): boolean {
  if (targetPath === ".") {
    return true;
  }
  const matcher = pathMatcher(targetPath);
  return paths.some((candidate) => matcher(normalizePathLike(candidate)));
}

function pathMatcher(targetPath: string): (candidate: string) => boolean {
  if (/[?*]/.test(targetPath)) {
    const regex = new RegExp(`^${globToRegex(targetPath)}$`, "i");
    return (candidate) => regex.test(candidate);
  }
  const normalizedNeedle = normalizePathLike(targetPath);
  return (candidate) =>
    candidate === normalizedNeedle ||
    candidate.startsWith(`${normalizedNeedle}/`) ||
    candidate.includes(normalizedNeedle);
}

function globToRegex(pattern: string): string {
  return pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\?/g, ".");
}

function normalizePathLike(value: string): string {
  return value.replace(/\\/g, "/").replace(/^\.\//, "");
}

function printSearchHelp(): void {
  process.stdout.write(`whylog search

Usage:
  whylog search <query> [--field all|subject|body|trailer|constraints|rejected|directives|tested|not-tested] [--path <substring-or-simple-glob>] [--max <n>] [--json]
`);
}
