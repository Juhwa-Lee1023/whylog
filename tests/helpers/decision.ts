import type { DecisionRecord, TraceGraph } from "../../src/protocol/types.js";

export function makeDecisionRecord(overrides: Partial<DecisionRecord> = {}): DecisionRecord {
  return {
    hash: overrides.hash ?? "deadbeef",
    loreId: overrides.loreId ?? "abc123def4",
    subject: overrides.subject ?? "feat(core): add context",
    body: overrides.body ?? "This change explains the decision.",
    trailers: overrides.trailers ?? {
      loreId: "abc123def4",
      constraints: ["Must keep Git-only behavior"],
      rejected: ["Introduce a server"],
      directives: ["Revisit after rollout"],
      tested: ["Unit tests"],
      notTested: ["Large-scale load"],
      breakingChanges: [],
      foreignTrailers: [],
      confidence: "medium",
      scopeRisk: "low",
      reversibility: "clean",
      supersedes: [],
      dependsOn: [],
      related: [],
      raw: [],
    },
    touchedPaths: overrides.touchedPaths ?? ["src/core/context.ts"],
    timestamp: overrides.timestamp ?? 1_700_000_000,
    authorDate: overrides.authorDate ?? "2023-11-14T00:00:00.000Z",
    refs: overrides.refs ?? [],
    staleSignals: overrides.staleSignals ?? [],
  };
}

export function makeTraceGraph(overrides: Partial<TraceGraph> = {}): TraceGraph {
  return {
    rootId: overrides.rootId ?? "abc123def4",
    records:
      overrides.records ??
      [makeDecisionRecord({ loreId: "abc123def4" }), makeDecisionRecord({ loreId: "def456abc9", hash: "b00b1e5", subject: "fix(core): refine context" })],
    relationEdges:
      overrides.relationEdges ??
      [{ from: "def456abc9", to: "abc123def4", type: "Supersedes" }],
    missingIds: overrides.missingIds ?? [],
  };
}
