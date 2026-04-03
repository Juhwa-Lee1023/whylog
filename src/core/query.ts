import { access, readFile, stat } from "node:fs/promises";
import path from "node:path";

import { InputError } from "./errors.js";
import { loadConfig } from "./config.js";
import { resolveSymbolLocations } from "./symbols.js";
import { uniqueStrings } from "./text.js";
import {
  blameLine,
  buildDecisionIndex,
  listCommitHashes,
  listCommitHashesForPath,
  readDecisionRecord,
  readDecisionRecords,
} from "../git/history.js";
import { getRepoRoot } from "../git/repo.js";
import { isWhylogTrailer } from "../protocol/message.js";
import type { ContextResult, DecisionRecord, ResolvedLocation, TraceGraph, WhyResult } from "../protocol/types.js";
import { computeStaleSignals } from "../validation/validate.js";

export interface QueryOptions {
  since?: string;
  max?: number;
  follow?: boolean;
}

interface ParsedWhyTarget {
  raw: string;
  kind: "path" | "line" | "path-symbol" | "symbol";
  path?: string;
  line?: number;
  symbol?: string;
}

export async function buildContextResult(
  cwd: string,
  targetPath: string,
  options: QueryOptions = {},
): Promise<ContextResult> {
  const resolvedPath = await resolveExistingPath(cwd, targetPath);
  return buildContextResultForResolvedPath(cwd, targetPath, resolvedPath, options);
}

export async function resolveWhyTarget(
  cwd: string,
  target: string,
  options: QueryOptions = {},
): Promise<WhyResult> {
  const parsed = await parseWhyTarget(cwd, target);
  switch (parsed.kind) {
    case "path": {
      const resolvedPath = await resolveExistingPath(cwd, parsed.path!);
      const context = await buildContextResultForResolvedPath(cwd, target, resolvedPath, options);
      return {
        ...context,
        resolvedPath,
        contextCommit: context.current[0] ?? context.matchedCommits[0],
        locationMatches: [{ path: resolvedPath }],
      };
    }
    case "line": {
      return buildWhyResultForLocation(cwd, target, parsed.path!, parsed.line!, options);
    }
    case "path-symbol": {
      const resolvedPath = await resolveExistingPath(cwd, parsed.path!);
      const matches = await resolveSymbolLocations(cwd, parsed.symbol!, resolvedPath);
      if (matches.length === 0) {
        throw new InputError(`No symbol '${parsed.symbol}' was found in '${resolvedPath}'.`);
      }
      const match = matches[0]!;
      return buildWhyResultForLocation(cwd, target, match.path, match.line!, options, {
        symbol: parsed.symbol,
        locationMatches: matches,
      });
    }
    case "symbol": {
      const matches = await resolveSymbolLocations(cwd, parsed.symbol!);
      if (matches.length === 0) {
        throw new InputError(`No symbol '${parsed.symbol}' was found in the repository.`);
      }
      const match = matches[0]!;
      return buildWhyResultForLocation(cwd, target, match.path, match.line!, options, {
        symbol: parsed.symbol,
        locationMatches: matches,
      });
    }
  }
}

export async function buildTraceGraph(cwd: string, loreId: string): Promise<TraceGraph> {
  const index = await buildDecisionIndex(cwd);
  const queue = [loreId];
  const visited = new Set<string>();
  const records: DecisionRecord[] = [];
  const missingIds: string[] = [];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) {
      continue;
    }
    visited.add(current);
    const record = index.byId.get(current);
    if (!record) {
      missingIds.push(current);
      continue;
    }
    records.push(record);
    queue.push(...record.trailers.supersedes, ...record.trailers.dependsOn, ...record.trailers.related);
    for (const edge of index.relationEdges.filter((candidate) => candidate.to === current)) {
      queue.push(edge.from);
    }
  }

  return {
    rootId: loreId,
    records,
    relationEdges: index.relationEdges.filter(
      (edge) => visited.has(edge.from) || visited.has(edge.to),
    ),
    missingIds: uniqueStrings(missingIds),
  };
}

export async function buildStaleResult(
  cwd: string,
  options: QueryOptions = {},
): Promise<ContextResult> {
  const config = await loadConfig(cwd);
  const index = await buildDecisionIndex(cwd);
  const hashes = await listCommitHashes(cwd, {
    max: options.max ?? config.query.maxCommits,
    since: options.since,
  });
  const matchedCommits = (await readDecisionRecords(cwd, hashes)).filter(
    hasWhylogContextRecord,
  );
  for (const record of matchedCommits) {
    record.staleSignals = await computeStaleSignals(
      record,
      matchedCommits,
      index,
      config.stale.ageDays,
      config.stale.driftCommits,
    );
  }
  const noisy = matchedCommits.filter((record) => record.staleSignals.length > 0);
  return {
    target: "stale",
    empty: noisy.length === 0,
    matchedCommits: noisy,
    current: noisy,
    superseded: [],
    summary: {
      constraints: [],
      rejected: [],
      directives: [],
      why: noisy.map((record) => record.subject).slice(0, 5),
    },
    staleSignals: noisy.flatMap((record) =>
      record.staleSignals.map((signal) => ({
        ...signal,
        loreId: record.loreId,
        hash: record.hash,
      })),
    ),
    relationEdges: index.relationEdges.filter(
      (edge) => noisy.some((record) => record.loreId === edge.from || record.loreId === edge.to),
    ),
    sourcePaths: uniqueStrings(noisy.flatMap((record) => record.touchedPaths)),
  };
}

async function buildContextResultForResolvedPath(
  cwd: string,
  target: string,
  resolvedPath: string,
  options: QueryOptions,
): Promise<ContextResult> {
  const config = await loadConfig(cwd);
  const index = await buildDecisionIndex(cwd);
  const hashes = await listCommitHashesForPath(cwd, resolvedPath, {
    since: options.since,
    max: options.max ?? config.query.maxCommits,
    follow: options.follow,
  });
  const matchedCommits = (await readDecisionRecords(cwd, hashes)).filter(
    hasWhylogContextRecord,
  );

  for (const record of matchedCommits) {
    record.staleSignals = await computeStaleSignals(
      record,
      matchedCommits,
      index,
      config.stale.ageDays,
      config.stale.driftCommits,
    );
  }

  const supersededIds = new Set(
    index.relationEdges
      .filter((edge) => edge.type === "Supersedes")
      .map((edge) => edge.to),
  );
  const current = matchedCommits.filter(
    (record) => !record.loreId || !supersededIds.has(record.loreId),
  );
  const superseded = matchedCommits.filter(
    (record) => record.loreId && supersededIds.has(record.loreId),
  );

  return {
    target,
    empty: matchedCommits.length === 0,
    resolvedPath,
    matchedCommits,
    current,
    superseded,
    summary: {
      constraints: uniqueStrings(current.flatMap((record) => record.trailers.constraints)).slice(0, 5),
      rejected: uniqueStrings(matchedCommits.flatMap((record) => record.trailers.rejected)).slice(0, 5),
      directives: uniqueStrings(current.flatMap((record) => record.trailers.directives)).slice(0, 5),
      why: uniqueStrings(current.map((record) => record.body)).slice(0, 3),
    },
    staleSignals: matchedCommits.flatMap((record) =>
      record.staleSignals.map((signal) => ({
        ...signal,
        loreId: record.loreId,
        hash: record.hash,
      })),
    ),
    relationEdges: index.relationEdges.filter((edge) =>
      matchedCommits.some((record) => record.loreId === edge.from || record.loreId === edge.to),
    ),
    sourcePaths: uniqueStrings(matchedCommits.flatMap((record) => record.touchedPaths)),
  };
}

async function buildWhyResultForLocation(
  cwd: string,
  target: string,
  targetPath: string,
  line: number,
  options: QueryOptions,
  extras: {
    symbol?: string;
    locationMatches?: ResolvedLocation[];
  } = {},
): Promise<WhyResult> {
  const resolvedPath = await resolveExistingPath(cwd, targetPath);
  await assertLineExists(cwd, resolvedPath, line);
  const context = await buildContextResultForResolvedPath(cwd, target, resolvedPath, options);
  const blame = await blameLine(cwd, resolvedPath, line);
  const anchorCommit = blame.hash ? await readDecisionRecord(cwd, blame.hash) : undefined;
  const contextCommit = anchorCommit
    ? (context.matchedCommits.find((record) => record.hash === anchorCommit.hash) ??
      context.current[0] ??
      context.matchedCommits[0])
    : undefined;
  const lineAwareWhy = uniqueStrings([
    contextCommit?.body,
    anchorCommit?.body,
    ...context.summary.why,
  ].filter((value): value is string => Boolean(value))).slice(0, 3);

  return {
    ...context,
    summary: {
      ...context.summary,
      why: lineAwareWhy,
    },
    resolvedPath,
    resolvedLine: line,
    resolvedSymbol: extras.symbol,
    anchorCommit,
    contextCommit,
    locationMatches: extras.locationMatches ?? [{ path: resolvedPath, line }],
  };
}

async function parseWhyTarget(cwd: string, target: string): Promise<ParsedWhyTarget> {
  const pathSymbolIndex = target.indexOf("#");
  if (pathSymbolIndex > 0) {
    const targetPath = target.slice(0, pathSymbolIndex);
    const symbol = target.slice(pathSymbolIndex + 1).trim();
    if (!symbol) {
      throw new InputError(`Missing symbol after '#': '${target}'.`);
    }
    return {
      raw: target,
      kind: "path-symbol",
      path: targetPath,
      symbol,
    };
  }

  const lineMatch = target.match(/^(.*):(\d+)$/);
  if (lineMatch) {
    return {
      raw: target,
      kind: "line",
      path: lineMatch[1],
      line: Number(lineMatch[2]),
    };
  }

  if (await pathExists(cwd, target)) {
    return {
      raw: target,
      kind: "path",
      path: target,
    };
  }

  return {
    raw: target,
    kind: "symbol",
    symbol: target,
  };
}

async function resolveExistingPath(cwd: string, targetPath: string): Promise<string> {
  const repoRoot = await getRepoRoot(cwd);
  const absolute = path.isAbsolute(targetPath)
    ? targetPath
    : path.join(repoRoot, targetPath);
  try {
    await access(absolute);
    return path.relative(repoRoot, absolute) || ".";
  } catch {
    throw new InputError(`Path '${targetPath}' does not exist in the working tree.`);
  }
}

async function assertLineExists(cwd: string, targetPath: string, line: number): Promise<void> {
  if (!Number.isInteger(line) || line <= 0) {
    throw new InputError(`Line numbers must be positive integers: '${line}'.`);
  }
  const repoRoot = await getRepoRoot(cwd);
  const filePath = path.join(repoRoot, targetPath);
  const metadata = await stat(filePath);
  if (!metadata.isFile()) {
    throw new InputError(`Line-aware why queries require a file path, but '${targetPath}' is not a file.`);
  }
  const contents = await readFile(filePath, "utf8");
  const lineCount = contents.split(/\r?\n/).length;
  if (line > lineCount) {
    throw new InputError(`Line ${line} is outside '${targetPath}' (max line ${lineCount}).`);
  }
}

async function pathExists(cwd: string, targetPath: string): Promise<boolean> {
  const repoRoot = await getRepoRoot(cwd);
  const absolute = path.isAbsolute(targetPath)
    ? targetPath
    : path.join(repoRoot, targetPath);
  try {
    await access(absolute);
    return true;
  } catch {
    return false;
  }
}

function hasWhylogContextRecord(record: DecisionRecord): boolean {
  return Boolean(record.loreId) || record.trailers.raw.some((entry) => isWhylogTrailer(entry.key));
}
