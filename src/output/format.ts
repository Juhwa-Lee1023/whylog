import type { ContextResult, TraceGraph, ValidationFinding, WhyResult } from "../protocol/types.js";

export function formatFindings(findings: ValidationFinding[], mode: string): string {
  if (findings.length === 0) {
    return `Validation passed (${mode}).`;
  }
  return [
    `Validation ${mode === "strict" ? "failed strictly" : "completed"} with ${findings.length} finding(s):`,
    ...findings.map((finding) => {
      const hint = finding.hint ? ` Hint: ${finding.hint}` : "";
      return `- [${finding.level}] ${finding.code}: ${finding.message}${hint}`;
    }),
  ].join("\n");
}

export function formatContext(result: ContextResult): string {
  if (result.empty) {
    return [
      `Context for ${result.resolvedPath ?? result.target}`,
      "",
      "No matching whylog context was found.",
    ].join("\n");
  }
  return [
    `Context for ${result.resolvedPath ?? result.target}`,
    "",
    "Current constraints:",
    ...formatList(result.summary.constraints),
    "",
    "Rejected options:",
    ...formatList(result.summary.rejected),
    "",
    "Open directives:",
    ...formatList(result.summary.directives),
    "",
    "Recent why:",
    ...formatList(result.summary.why),
    "",
    "Matched decisions:",
    ...result.matchedCommits.slice(0, 10).map((record) => {
      const id = record.loreId ? ` [${record.loreId}]` : "";
      return `- ${record.subject}${id}`;
    }),
    "",
    "Stale signals:",
    ...formatList(
      result.staleSignals.map(
        (signal) => `[${signal.level}] ${signal.message}${signal.loreId ? ` (${signal.loreId})` : ""}`,
      ),
    ),
  ].join("\n");
}

export function formatFilteredContext(
  result: ContextResult,
  field: "constraints" | "rejected" | "directives",
): string {
  const heading = field[0].toUpperCase() + field.slice(1);
  return [
    `${heading} for ${result.resolvedPath ?? result.target}`,
    ...formatList(result.summary[field]),
  ].join("\n");
}

export function formatWhy(result: WhyResult): string {
  const suffix = result.resolvedLine ? `:${result.resolvedLine}` : result.resolvedSymbol ? `#${result.resolvedSymbol}` : "";
  const lines = [`Why for ${result.resolvedPath}${suffix}`];

  if (result.anchorCommit) {
    lines.push(`- Line anchor: ${result.anchorCommit.hash.slice(0, 12)} ${result.anchorCommit.subject}`);
  }

  if (result.empty) {
    lines.push("- No matching whylog context was found.");
  } else if (result.contextCommit?.body) {
    lines.push(`- Why: ${result.contextCommit.body}`);
  } else if (result.anchorCommit?.body) {
    lines.push(`- Commit context: ${result.anchorCommit.body}`);
  }

  for (const constraint of result.summary.constraints.slice(0, 3)) {
    lines.push(`- Constraint: ${constraint}`);
  }
  for (const rejected of result.summary.rejected.slice(0, 2)) {
    lines.push(`- Rejected: ${rejected}`);
  }
  if (result.contextCommit?.trailers.reversibility) {
    lines.push(`- Reversibility: ${result.contextCommit.trailers.reversibility}`);
  }
  if (result.locationMatches.length > 1) {
    lines.push(`- Additional symbol matches: ${result.locationMatches.length - 1}`);
  }
  return lines.join("\n");
}

export function formatTrace(graph: TraceGraph): string {
  return [
    `Trace for ${graph.rootId}`,
    "",
    "Nodes:",
    ...formatList(graph.records.map((record) => `${record.loreId ?? record.hash}: ${record.subject}`)),
    "",
    "Edges:",
    ...formatList(graph.relationEdges.map((edge) => `${edge.from} --${edge.type}--> ${edge.to}`)),
    ...(graph.missingIds.length > 0 ? ["", "Missing references:", ...graph.missingIds.map((id) => `- ${id}`)] : []),
  ].join("\n");
}

export function formatStale(result: ContextResult): string {
  if (result.empty) {
    return "No stale decisions found.";
  }

  return [
    "Stale decisions",
    "",
    ...result.matchedCommits.flatMap((record) => {
      const header = `- ${record.subject}${record.loreId ? ` [${record.loreId}]` : ""}`;
      const pathLine = `  Paths: ${record.touchedPaths.join(", ") || "none"}`;
      const details = record.staleSignals.flatMap((signal) => [
        `  - Severity: ${signal.level}`,
        `    Reason: ${signal.message}`,
        `    Hint: ${staleHintFor(signal.code)}`,
      ]);
      return [header, pathLine, ...details];
    }),
  ].join("\n");
}

export function formatSearchResult(result: {
  query: string;
  field: string;
  path?: string;
  empty: boolean;
  matches: Array<{
    hash: string;
    loreId?: string;
    subject: string;
    matchedFields: string[];
    excerpt: string;
  }>;
}): string {
  if (result.empty) {
    return `No search matches found for '${result.query}'.`;
  }
  return [
    `Search results for '${result.query}'`,
    ...result.matches.map((match) => {
      const id = match.loreId ? ` [${match.loreId}]` : "";
      return `- ${match.subject}${id}\n  Commit: ${match.hash.slice(0, 12)}\n  Fields: ${match.matchedFields.join(", ")}\n  Excerpt: ${match.excerpt}`;
    }),
  ].join("\n");
}

function formatList(items: string[]): string[] {
  if (items.length === 0) {
    return ["- none"];
  }
  return items.map((item) => `- ${item}`);
}

function staleHintFor(code: string): string {
  switch (code) {
    case "stale.age":
      return "Review whether the decision still matches the current code path.";
    case "stale.path-drift":
      return "Re-run `whylog context <path>` and confirm the decision still fits the latest edits.";
    case "stale.low-confidence-drift":
      return "Prefer rewriting or superseding the decision with a clearer rationale.";
    case "stale.superseded":
      return "Follow the newer Lore-id and retire this decision from active guidance.";
    case "stale.missing-reference":
      return "Repair or remove the missing relation so the graph stays navigable.";
    case "stale.expired-directive":
      return "Act on the directive or replace it with a new date and owner.";
    default:
      return "Inspect the related commit and decide whether the decision should be updated.";
  }
}
