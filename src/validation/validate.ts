import { readFile } from "node:fs/promises";

import { loadConfig } from "../core/config.js";
import { InputError } from "../core/errors.js";
import { uniqueStrings } from "../core/text.js";
import { buildDecisionIndex, type DecisionIndex } from "../git/history.js";
import { runGit } from "../git/repo.js";
import { AUTHORSHIP_TRAILER_KEYS } from "../protocol/constants.js";
import { canonicalTrailerKey, isAllowedTrailer, isKnownEnumValue, isSingletonTrailer, isValidLoreId, isWhylogTrailer, matchesConfiguredLoreIdLength, parseTrailers, splitCommitMessage } from "../protocol/message.js";
import type { DecisionRecord, StaleSignal, ValidationFinding, ValidationMode } from "../protocol/types.js";

const SECRET_PATTERNS = [
  { code: "secret.private-key", regex: /-----BEGIN (?:RSA|DSA|EC|OPENSSH|PGP) PRIVATE KEY-----/ },
  { code: "secret.github-token", regex: /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/ },
  { code: "secret.aws-key", regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { code: "secret.assignment", regex: /\b(?:token|secret|password|passwd|api[-_ ]?key)\b\s*[:=]\s*\S+/i },
];

const PII_PATTERNS = [
  { code: "pii.email", regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i },
  { code: "pii.phone", regex: /\b(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{2,4}\)?[-.\s]?){2,4}\d{3,4}\b/ },
];

const INTERNAL_URL_PATTERN = /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|[A-Za-z0-9.-]+\.(?:internal|corp|local))(?:\/\S*)?/i;
const HIGH_ENTROPY_PATTERN = /\b[A-Za-z0-9+/_=-]{32,}\b/g;
const TRAILER_LINE_RE = /^([A-Za-z][A-Za-z0-9-]*(?: [A-Za-z0-9-]+)*):\s+(.+)$/;
const AUTHORSHIP_TRAILER_KEY_SET = new Set<string>(AUTHORSHIP_TRAILER_KEYS);

export interface ValidationOptions {
  cwd: string;
  message?: string;
  mode?: ValidationMode;
  strict?: boolean;
  enforceConfiguredIdLength?: boolean;
  index?: DecisionIndex;
  indexLoader?: () => Promise<DecisionIndex>;
  knownLoreIds?: Iterable<string>;
}

export interface ValidationResult {
  findings: ValidationFinding[];
  mode: ValidationMode;
  ok: boolean;
}

export interface CommitValidationResult extends ValidationResult {
  skipped?: boolean;
  skipReason?: string;
}

export interface ValidateMessageFileOptions {
  index?: DecisionIndex;
  indexLoader?: () => Promise<DecisionIndex>;
  stripComments?: boolean;
}

export interface ValidateCommitOptions {
  message?: string;
  index?: DecisionIndex;
  indexLoader?: () => Promise<DecisionIndex>;
  skipUnstructured?: boolean;
  skipValidation?: boolean;
  skipReason?: string;
  knownLoreIds?: Iterable<string>;
}

export async function validateMessage(options: ValidationOptions): Promise<ValidationResult> {
  const config = await loadConfig(options.cwd);
  const mode = options.strict ? "strict" : (options.mode ?? config.validation.mode);
  const message = options.message ?? "";
  const parts = splitCommitMessage(message);
  const trailers = await parseTrailers(message, { cwd: options.cwd });
  const findings: ValidationFinding[] = [];
  const hasWhylogTrailers = trailers.raw.some((entry) => isWhylogTrailer(entry.key));
  const commitKind = classifyCommitKind(parts.subject, parts.body);
  const requiresWhylog = hasWhylogTrailers || !isSpecialCommitKind(commitKind);

  if (!parts.subject) {
    findings.push({
      level: "error",
      code: "format.missing-subject",
      message: "Commit subject is required.",
      hint: "Use a short summary such as 'fix(cache): avoid stale tenant reuse'.",
    });
  }

  if (requiresWhylog && !parts.body) {
    findings.push({
      level: "error",
      code: "format.missing-body",
      message: "Commit body is required.",
      hint: "Add a short why section before the trailer block.",
    });
  }

  if (requiresWhylog && parts.trailerLines.length > 0 && !parts.hasTrailerDivider) {
    findings.push({
      level: "error",
      code: "format.missing-divider",
      message: "Put a blank line between body and trailers.",
    });
  }

  const rawKeys = trailers.raw.map((entry) => canonicalTrailerKey(entry.key));
  const duplicates = new Map<string, number>();
  for (const key of rawKeys) {
    duplicates.set(key, (duplicates.get(key) ?? 0) + 1);
    if (!isAllowedTrailer(key)) {
      findings.push({
        level: "error",
        code: "protocol.unknown-trailer",
        message: `Unknown trailer key '${key}'.`,
        hint: "Use one of the whylog trailer keys or remove the line.",
      });
    }
  }

  for (const [key, count] of duplicates) {
    if (count > 1 && isSingletonTrailer(key)) {
      findings.push({
        level: "error",
        code: "protocol.duplicate-singleton",
        message: `${key} must appear only once.`,
      });
    }
  }

  if (requiresWhylog && !trailers.loreId) {
    findings.push({
      level: "error",
      code: "protocol.missing-lore-id",
      message: "Lore-id is required.",
      hint: "Generate the message with 'whylog commit -i' or 'whylog commit --from-json'.",
    });
  } else if (trailers.loreId && !isValidLoreId(trailers.loreId)) {
    findings.push({
      level: "error",
      code: "protocol.invalid-lore-id",
      message: "Lore-id must be 8-16 lowercase hexadecimal characters.",
    });
  } else if (
    trailers.loreId &&
    options.enforceConfiguredIdLength !== false &&
    !matchesConfiguredLoreIdLength(trailers.loreId, config.idLength)
  ) {
    findings.push({
      level: "error",
      code: "protocol.unexpected-lore-id-length",
      message: `Lore-id must be ${config.idLength} lowercase hexadecimal characters in this repository.`,
      hint: `Generate the message with whylog so the configured idLength (${config.idLength}) is applied automatically.`,
    });
  }

  if (requiresWhylog && !trailers.constraints.length && !trailers.rejected.length && !trailers.directives.length) {
    findings.push({
      level: "error",
      code: "protocol.missing-context",
      message: "Include at least one Constraint, Rejected, or Directive trailer.",
    });
  }

  if (requiresWhylog && !trailers.tested.length && !trailers.notTested.length) {
    findings.push({
      level: "error",
      code: "protocol.missing-test-status",
      message: "Include at least one Tested or Not-tested trailer.",
    });
  }

  if (requiresWhylog && !isKnownEnumValue("confidence", trailers.confidence)) {
    findings.push({
      level: "error",
      code: "protocol.invalid-confidence",
      message: "Confidence must be one of low, medium, high.",
    });
  }

  if (requiresWhylog && !isKnownEnumValue("scopeRisk", trailers.scopeRisk)) {
    findings.push({
      level: "error",
      code: "protocol.invalid-scope-risk",
      message: "Scope-risk must be one of low, medium, high.",
    });
  }

  if (requiresWhylog && !isKnownEnumValue("reversibility", trailers.reversibility)) {
    findings.push({
      level: "error",
      code: "protocol.invalid-reversibility",
      message: "Reversibility must be one of clean, partial, hard.",
    });
  }

  if (trailers.loreId && trailers.supersedes.includes(trailers.loreId)) {
    findings.push({
      level: "error",
      code: "relation.self-supersedes",
      message: "A decision cannot supersede itself.",
    });
  }

  if (requiresWhylog && trailers.confidence === "low" && parts.body.length < 40) {
    findings.push({
      level: "warn",
      code: "quality.low-confidence-short-body",
      message: "Low-confidence changes should explain the reasoning in a bit more detail.",
    });
  }

  const knownLoreIds = new Set(options.knownLoreIds ?? []);
  if (trailers.supersedes.length > 0 || trailers.dependsOn.length > 0 || trailers.related.length > 0) {
    const needsIndex =
      trailers.dependsOn.length > 0 ||
      hasUnknownReference(trailers.supersedes, knownLoreIds) ||
      hasUnknownReference(trailers.related, knownLoreIds) ||
      hasUnknownReference(trailers.dependsOn, knownLoreIds);
    const index = needsIndex
      ? (
          options.index ??
          (options.indexLoader ? await options.indexLoader() : await buildDecisionIndex(options.cwd))
        )
      : undefined;
    validateReferences(findings, trailers.loreId, trailers.supersedes, "Supersedes", index, knownLoreIds);
    validateReferences(findings, trailers.loreId, trailers.dependsOn, "Depends-on", index, knownLoreIds);
    validateReferences(findings, trailers.loreId, trailers.related, "Related", index, knownLoreIds);
  }

  const secretScanText = message;
  const piiScanText = stripAuthorshipTrailerLines(parts);

  for (const pattern of SECRET_PATTERNS) {
    if (pattern.regex.test(secretScanText)) {
      findings.push({
        level: "error",
        code: pattern.code,
        message: "Commit message appears to contain a secret or credential.",
        hint: "Move operational detail to a secure channel and rewrite the commit message.",
      });
    }
  }

  for (const pattern of PII_PATTERNS) {
    if (pattern.regex.test(piiScanText)) {
      findings.push({
        level: "warn",
        code: pattern.code,
        message: "Commit message appears to contain personal information.",
      });
    }
  }

  if (INTERNAL_URL_PATTERN.test(secretScanText)) {
    findings.push({
      level: "warn",
      code: "security.internal-url",
      message: "Commit message appears to mention an internal or local URL.",
    });
  }

  if (containsSuspiciousHighEntropyToken(secretScanText)) {
    findings.push({
      level: "warn",
      code: "security.high-entropy",
      message: "Commit message contains a long token-like string; verify it is safe to publish.",
    });
  }

  for (const host of uniqueStrings(config.validation.internalHosts)) {
    const hostRegex = new RegExp(host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    if (hostRegex.test(message)) {
      findings.push({
        level: "warn",
        code: "security.configured-internal-host",
        message: `Commit message references configured internal host '${host}'.`,
      });
    }
  }

  for (const rawPattern of uniqueStrings(config.validation.blockedPatterns)) {
    try {
      const regex = new RegExp(rawPattern, "i");
      if (regex.test(message)) {
        findings.push({
          level: "error",
          code: "security.custom-block-pattern",
          message: `Commit message matches blocked pattern '${rawPattern}'.`,
        });
      }
    } catch {
      findings.push({
        level: "warn",
        code: "config.invalid-pattern",
        message: `Ignoring invalid blocked pattern '${rawPattern}'.`,
      });
    }
  }

  const ok =
    findings.filter((finding) => finding.level === "error").length === 0 &&
    !(mode === "strict" && findings.some((finding) => finding.level === "warn"));

  return { findings, mode, ok };
}

function validateReferences(
  findings: ValidationFinding[],
  sourceId: string | undefined,
  refs: string[],
  relation: "Supersedes" | "Depends-on" | "Related",
  index: DecisionIndex | undefined,
  knownLoreIds: ReadonlySet<string>,
): void {
  for (const ref of refs) {
    if (!(index?.byId.has(ref) ?? false) && !knownLoreIds.has(ref)) {
      findings.push({
        level: relation === "Related" ? "warn" : "error",
        code: "relation.missing-reference",
        message: `${relation} references unknown Lore-id '${ref}'.`,
      });
    }
  }

  if (!sourceId) {
    return;
  }
  if (relation === "Depends-on" && index) {
    const reachable = new Set<string>();
    walkDependsOn(index, sourceId, reachable);
    if (reachable.has(sourceId)) {
      findings.push({
        level: "warn",
        code: "relation.depends-cycle",
        message: "Depends-on introduces a cycle in the decision graph.",
      });
    }
  }
}

function walkDependsOn(index: DecisionIndex, current: string, visited: Set<string>): void {
  const record = index.byId.get(current);
  if (!record) {
    return;
  }
  for (const ref of record.trailers.dependsOn) {
    if (visited.has(ref)) {
      continue;
    }
    visited.add(ref);
    walkDependsOn(index, ref, visited);
  }
}

export async function validateMessageFile(
  cwd: string,
  filePath: string,
  strict = false,
  options: ValidateMessageFileOptions = {},
): Promise<ValidationResult> {
  let message: string;
  try {
    message = await readFile(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new InputError(`Message file '${filePath}' does not exist.`);
    }
    throw error;
  }
  if (options.stripComments) {
    message = await stripGitCommentLines(cwd, message);
  }
  return validateMessage({
    cwd,
    message,
    strict,
    enforceConfiguredIdLength: true,
    index: options.index,
    indexLoader: options.indexLoader,
  });
}

export async function computeStaleSignals(
  record: DecisionRecord,
  allMatched: DecisionRecord[],
  index: DecisionIndex,
  ageDays: number,
  driftCommits: number,
): Promise<StaleSignal[]> {
  const signals: StaleSignal[] = [];
  const ageMs = Date.now() - record.timestamp * 1000;
  if (ageMs > ageDays * 24 * 60 * 60 * 1000) {
    signals.push({
      level: "info",
      code: "stale.age",
      message: `Decision is older than ${ageDays} days.`,
    });
  }
  const laterCommits = allMatched.filter((candidate) => candidate.timestamp > record.timestamp);
  if (laterCommits.length >= driftCommits) {
    signals.push({
      level: "warn",
      code: "stale.path-drift",
      message: `Path drift exceeded ${driftCommits} newer commits.`,
    });
  }
  if (record.trailers.confidence === "low" && laterCommits.length > 0) {
    signals.push({
      level: "warn",
      code: "stale.low-confidence-drift",
      message: "Low-confidence decision has drifted behind newer changes.",
    });
  }
  if (record.loreId) {
    const isSuperseded = index.relationEdges.some(
      (edge) => edge.type === "Supersedes" && edge.to === record.loreId,
    );
    if (isSuperseded) {
      signals.push({
        level: "high-risk",
        code: "stale.superseded",
        message: "Decision has been superseded by a newer Lore-id.",
      });
    }
  }
  for (const ref of [...record.trailers.supersedes, ...record.trailers.dependsOn]) {
    if (!index.byId.has(ref)) {
      signals.push({
        level: "warn",
        code: "stale.missing-reference",
        message: `Referenced Lore-id '${ref}' is missing from history.`,
      });
    }
  }
  for (const directive of record.trailers.directives) {
    const match = directive.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    if (!match) {
      continue;
    }
    const due = Date.parse(match[1]);
    if (!Number.isNaN(due) && due < Date.now()) {
      signals.push({
        level: "warn",
        code: "stale.expired-directive",
        message: `Directive deadline ${match[1]} has passed.`,
      });
    }
  }
  return signals;
}

export async function validateCommit(
  cwd: string,
  hash: string,
  strict = false,
  options: ValidateCommitOptions = {},
): Promise<CommitValidationResult> {
  if (options.skipValidation) {
    const config = await loadConfig(cwd);
    return {
      findings: [],
      mode: strict ? "strict" : config.validation.mode,
      ok: true,
      skipped: true,
      skipReason: options.skipReason ?? "Commit is explicitly skipped from validation.",
    };
  }
  let message = options.message;
  if (message === undefined) {
    try {
      message = await runGit(cwd, ["show", "-s", "--format=%B", hash]);
    } catch {
      throw new InputError(`Invalid revision '${hash}'.`);
    }
  }
  if (options.skipUnstructured && !looksLikeWhylogMessage(message)) {
    const config = await loadConfig(cwd);
    return {
      findings: [],
      mode: strict ? "strict" : config.validation.mode,
      ok: true,
      skipped: true,
      skipReason: "Commit has no whylog trailers.",
    };
  }
  return validateMessage({
    cwd,
    message,
    strict,
    enforceConfiguredIdLength: false,
    index: options.index,
    indexLoader: options.indexLoader,
    knownLoreIds: options.knownLoreIds,
  });
}

function hasUnknownReference(refs: string[], knownLoreIds: ReadonlySet<string>): boolean {
  return refs.some((ref) => !knownLoreIds.has(ref));
}

async function stripGitCommentLines(cwd: string, message: string): Promise<string> {
  return runGit(cwd, ["stripspace", "--strip-comments"], message);
}

function looksLikeWhylogMessage(message: string): boolean {
  const parts = splitCommitMessage(message);
  return parts.trailerLines.some((line) => {
    const separator = line.indexOf(":");
    if (separator <= 0) {
      return false;
    }
    return isWhylogTrailer(canonicalTrailerKey(line.slice(0, separator)));
  });
}

function stripAuthorshipTrailerLines(parts: ReturnType<typeof splitCommitMessage>): string {
  const keptTrailerLines = parts.trailerLines.filter((line) => {
    const match = line.match(TRAILER_LINE_RE);
    if (!match) {
      return true;
    }
    return !AUTHORSHIP_TRAILER_KEY_SET.has(canonicalTrailerKey(match[1]));
  });

  const lines = [parts.subject];
  if (parts.body) {
    lines.push("", parts.body);
  }
  if (keptTrailerLines.length > 0) {
    lines.push("", ...keptTrailerLines);
  }
  return lines.join("\n");
}

function classifyCommitKind(subject: string, body: string): "normal" | "merge" | "revert" | "fixup" | "squash" | "squash-merge" {
  if (subject.startsWith("Merge ")) {
    return "merge";
  }
  if (subject.startsWith("Revert \"") || subject.startsWith("Reapply \"") || hasCanonicalRevertBody(body)) {
    return "revert";
  }
  if (subject.startsWith("fixup! ")) {
    return "fixup";
  }
  if (subject.startsWith("squash! ")) {
    return "squash";
  }
  if (/\(#\d+\)$/.test(subject) && /(^\* .+$)|(^- .+$)/m.test(body)) {
    return "squash-merge";
  }
  return "normal";
}

function isSpecialCommitKind(kind: ReturnType<typeof classifyCommitKind>): boolean {
  return kind !== "normal";
}

function hasCanonicalRevertBody(body: string): boolean {
  const nonEmptyLines = body
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (nonEmptyLines.length !== 1) {
    return false;
  }

  return /^This reverts commit [0-9a-f]{7,40}(?: \(.+\))?\.$/i.test(nonEmptyLines[0]);
}

function containsSuspiciousHighEntropyToken(text: string): boolean {
  for (const match of text.matchAll(HIGH_ENTROPY_PATTERN)) {
    const token = match[0];
    if (!token) {
      continue;
    }
    if (/^(?:0{40}|[a-f0-9]{40}|[a-f0-9]{64})$/i.test(token)) {
      continue;
    }
    return true;
  }
  return false;
}
