import { randomBytes } from "node:crypto";

import { runCommand } from "../core/process.js";
import {
  CONFIDENCE_VALUES,
  DEFAULT_ID_LENGTH,
  MAX_ID_LENGTH,
  MIN_ID_LENGTH,
  REVERSIBILITY_VALUES,
  SCOPE_RISK_VALUES,
  SINGLETON_TRAILER_KEYS,
  TRAILER_KEYS,
  WHYLOG_TRAILER_KEYS,
} from "./constants.js";
import type {
  CommitMessageParts,
  Confidence,
  DecisionInput,
  Reversibility,
  ScopeRisk,
  TrailerMap,
} from "./types.js";

const TRAILER_LINE_RE = /^([A-Za-z][A-Za-z0-9-]*(?: [A-Za-z0-9-]+)*):\s+(.+)$/;

export function splitCommitMessage(message: string): CommitMessageParts {
  const normalized = message.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const subject = (lines[0] ?? "").trim();

  let end = lines.length - 1;
  while (end > 0 && lines[end].trim() === "") {
    end -= 1;
  }

  const trailerLines: string[] = [];
  let cursor = end;
  while (cursor > 0 && TRAILER_LINE_RE.test(lines[cursor] ?? "")) {
    trailerLines.unshift(lines[cursor]!);
    cursor -= 1;
  }

  let trailersText = "";
  let body = lines.slice(1, end + 1).join("\n").trim();
  let hasTrailerDivider = false;
  if (trailerLines.length > 0) {
    const maybeBlank = lines[cursor] ?? "";
    hasTrailerDivider = maybeBlank.trim() === "";
    const startIndex = maybeBlank.trim() === "" ? cursor : cursor + 1;
    trailersText = lines.slice(startIndex + (maybeBlank.trim() === "" ? 1 : 0), end + 1).join("\n");
    body = lines.slice(1, startIndex).join("\n").trim();
  }

  return {
    subject,
    body,
    trailersText,
    trailerLines,
    hasTrailerDivider,
  };
}

export async function parseTrailers(
  message: string,
  options: { cwd?: string } = {},
): Promise<TrailerMap> {
  const raw = await parseRawTrailerEntries(message, options.cwd);

  const trailers: TrailerMap = {
    constraints: [],
    rejected: [],
    directives: [],
    tested: [],
    notTested: [],
    breakingChanges: [],
    foreignTrailers: [],
    supersedes: [],
    dependsOn: [],
    related: [],
    raw,
  };

  for (const entry of raw) {
    switch (entry.key) {
      case "Lore-id":
        trailers.loreId = entry.value;
        break;
      case "Constraint":
        trailers.constraints.push(entry.value);
        break;
      case "Rejected":
        trailers.rejected.push(entry.value);
        break;
      case "Directive":
        trailers.directives.push(entry.value);
        break;
      case "Tested":
        trailers.tested.push(entry.value);
        break;
      case "Not-tested":
        trailers.notTested.push(entry.value);
        break;
      case "Confidence":
        trailers.confidence = entry.value as Confidence;
        break;
      case "Scope-risk":
        trailers.scopeRisk = entry.value as ScopeRisk;
        break;
      case "Reversibility":
        trailers.reversibility = entry.value as Reversibility;
        break;
      case "Supersedes":
        trailers.supersedes.push(entry.value);
        break;
      case "Depends-on":
        trailers.dependsOn.push(entry.value);
        break;
      case "Related":
        trailers.related.push(entry.value);
        break;
      case "BREAKING CHANGE":
        trailers.breakingChanges.push(entry.value);
        trailers.foreignTrailers.push(entry);
        break;
      case "Signed-off-by":
      case "Co-authored-by":
      case "Reviewed-by":
      case "Acked-by":
        trailers.foreignTrailers.push(entry);
        break;
      default:
        break;
    }
  }

  return trailers;
}

async function parseRawTrailerEntries(
  message: string,
  cwd?: string,
): Promise<Array<{ key: string; value: string }>> {
  const fromGit = await parseRawTrailerEntriesWithGit(message, cwd);
  const fromRegex = parseRawTrailerEntriesWithRegex(message);
  if (fromGit.length > 0) {
    return mergeTrailerEntries(fromGit, fromRegex);
  }
  return fromRegex;
}

async function parseRawTrailerEntriesWithGit(
  message: string,
  cwd?: string,
): Promise<Array<{ key: string; value: string }>> {
  const result = await runCommand(
    "git",
    ["interpret-trailers", "--parse"],
    {
      cwd,
      input: message,
      allowFailure: true,
    },
  );
  if (result.exitCode !== 0 || result.stdout.trim().length === 0) {
    return [];
  }
  return result.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.match(TRAILER_LINE_RE))
    .filter((match): match is RegExpMatchArray => Boolean(match))
    .map((match) => ({
      key: canonicalTrailerKey(match[1]),
      value: match[2].trim(),
    }));
}

function parseRawTrailerEntriesWithRegex(message: string): Array<{ key: string; value: string }> {
  const parts = splitCommitMessage(message);
  return parts.trailerLines
    .map((line) => line.match(TRAILER_LINE_RE))
    .filter((match): match is RegExpMatchArray => Boolean(match))
    .map((match) => ({
      key: canonicalTrailerKey(match[1]),
      value: match[2].trim(),
    }));
}

function mergeTrailerEntries(
  primary: Array<{ key: string; value: string }>,
  supplemental: Array<{ key: string; value: string }>,
): Array<{ key: string; value: string }> {
  const merged = [...primary];
  const seen = new Set(primary.map((entry) => `${entry.key}\u0000${entry.value}`));
  for (const entry of supplemental) {
    const key = `${entry.key}\u0000${entry.value}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push(entry);
  }
  return merged;
}

export function canonicalTrailerKey(key: string): string {
  const match = TRAILER_KEYS.find((candidate) => candidate.toLowerCase() === key.toLowerCase());
  return match ?? key;
}

export function serializeDecision(input: DecisionInput): string {
  const trailerLines: string[] = [
    ...(input.loreId ? [`Lore-id: ${input.loreId}`] : []),
    ...input.constraints.map((value) => `Constraint: ${value}`),
    ...input.rejected.map((value) => `Rejected: ${value}`),
    `Confidence: ${input.confidence}`,
    `Scope-risk: ${input.scopeRisk}`,
    `Reversibility: ${input.reversibility}`,
    ...input.directives.map((value) => `Directive: ${value}`),
    ...input.tested.map((value) => `Tested: ${value}`),
    ...input.notTested.map((value) => `Not-tested: ${value}`),
    ...input.supersedes.map((value) => `Supersedes: ${value}`),
    ...input.dependsOn.map((value) => `Depends-on: ${value}`),
    ...input.related.map((value) => `Related: ${value}`),
  ];

  return `${input.title.trim()}\n\n${input.why.trim()}\n\n${trailerLines.join("\n")}\n`;
}

export function isValidEnumValue(value: string | undefined, allowed: readonly string[]): boolean {
  return typeof value === "string" && allowed.includes(value);
}

export function isSingletonTrailer(key: string): boolean {
  return SINGLETON_TRAILER_KEYS.includes(key as (typeof SINGLETON_TRAILER_KEYS)[number]);
}

export function isAllowedTrailer(key: string): boolean {
  return TRAILER_KEYS.includes(key as (typeof TRAILER_KEYS)[number]);
}

export function isWhylogTrailer(key: string): boolean {
  return WHYLOG_TRAILER_KEYS.includes(key as (typeof WHYLOG_TRAILER_KEYS)[number]);
}

export function buildDecisionInput(input: Partial<DecisionInput>): DecisionInput {
  return {
    title: input.title?.trim() ?? "",
    why: input.why?.trim() ?? "",
    constraints: input.constraints ?? [],
    rejected: input.rejected ?? [],
    directives: input.directives ?? [],
    tested: input.tested ?? [],
    notTested: input.notTested ?? [],
    confidence: (input.confidence ?? "medium") as Confidence,
    scopeRisk: (input.scopeRisk ?? "medium") as ScopeRisk,
    reversibility: (input.reversibility ?? "clean") as Reversibility,
    supersedes: input.supersedes ?? [],
    dependsOn: input.dependsOn ?? [],
    related: input.related ?? [],
    loreId: input.loreId,
  };
}

export function generateLoreId(length = DEFAULT_ID_LENGTH): string {
  return randomBytes(Math.ceil(length / 2))
    .toString("hex")
    .slice(0, length);
}

export function isValidLoreId(value: string): boolean {
  const length = value.length;
  return length >= MIN_ID_LENGTH && length <= MAX_ID_LENGTH && /^[a-f0-9]+$/.test(value);
}

export function matchesConfiguredLoreIdLength(value: string, expectedLength: number): boolean {
  return isValidLoreId(value) && value.length === expectedLength;
}

export function isKnownEnumValue(
  key: "confidence" | "scopeRisk" | "reversibility",
  value: string | undefined,
): boolean {
  switch (key) {
    case "confidence":
      return isValidEnumValue(value, CONFIDENCE_VALUES);
    case "scopeRisk":
      return isValidEnumValue(value, SCOPE_RISK_VALUES);
    case "reversibility":
      return isValidEnumValue(value, REVERSIBILITY_VALUES);
  }
}
