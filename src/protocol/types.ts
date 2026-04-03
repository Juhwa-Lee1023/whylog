import type {
  CONFIDENCE_VALUES,
  REVERSIBILITY_VALUES,
  SCOPE_RISK_VALUES,
} from "./constants.js";

export type Confidence = (typeof CONFIDENCE_VALUES)[number];
export type ScopeRisk = (typeof SCOPE_RISK_VALUES)[number];
export type Reversibility = (typeof REVERSIBILITY_VALUES)[number];
export type ValidationMode = "warn" | "strict";
export type FindingLevel = "warn" | "error";
export type StaleLevel = "info" | "warn" | "high-risk";

export interface DecisionInput {
  title: string;
  why: string;
  constraints: string[];
  rejected: string[];
  directives: string[];
  tested: string[];
  notTested: string[];
  confidence: Confidence;
  scopeRisk: ScopeRisk;
  reversibility: Reversibility;
  supersedes: string[];
  dependsOn: string[];
  related: string[];
  loreId?: string;
}

export interface TrailerMap {
  loreId?: string;
  constraints: string[];
  rejected: string[];
  directives: string[];
  tested: string[];
  notTested: string[];
  breakingChanges: string[];
  foreignTrailers: Array<{ key: string; value: string }>;
  confidence?: Confidence;
  scopeRisk?: ScopeRisk;
  reversibility?: Reversibility;
  supersedes: string[];
  dependsOn: string[];
  related: string[];
  raw: Array<{ key: string; value: string }>;
}

export interface DecisionRecord {
  hash: string;
  loreId?: string;
  subject: string;
  body: string;
  trailers: TrailerMap;
  touchedPaths: string[];
  timestamp: number;
  authorDate: string;
  refs: string[];
  staleSignals: StaleSignal[];
}

export interface ValidationFinding {
  level: FindingLevel;
  code: string;
  message: string;
  hint?: string;
  line?: number;
}

export interface StaleSignal {
  level: StaleLevel;
  code: string;
  message: string;
}

export interface ContextResult {
  target: string;
  empty: boolean;
  resolvedPath?: string;
  matchedCommits: DecisionRecord[];
  current: DecisionRecord[];
  superseded: DecisionRecord[];
  summary: {
    constraints: string[];
    rejected: string[];
    directives: string[];
    why: string[];
  };
  staleSignals: Array<StaleSignal & { loreId?: string; hash?: string }>;
  relationEdges: RelationEdge[];
  sourcePaths: string[];
}

export interface ResolvedLocation {
  path: string;
  line?: number;
  symbol?: string;
}

export interface WhyResult extends ContextResult {
  resolvedPath: string;
  resolvedLine?: number;
  resolvedSymbol?: string;
  anchorCommit?: DecisionRecord;
  contextCommit?: DecisionRecord;
  locationMatches: ResolvedLocation[];
}

export interface TraceGraph {
  rootId: string;
  records: DecisionRecord[];
  relationEdges: RelationEdge[];
  missingIds: string[];
}

export interface RelationEdge {
  from: string;
  to: string;
  type: "Supersedes" | "Depends-on" | "Related";
}

export interface WhylogConfig {
  version: number;
  idLength: number;
  validation: {
    mode: ValidationMode;
    blockedPatterns: string[];
    internalHosts: string[];
  };
  query: {
    maxCommits: number;
  };
  stale: {
    ageDays: number;
    driftCommits: number;
  };
  instructions: {
    targets: string[];
  };
}

export interface CommitMessageParts {
  subject: string;
  body: string;
  trailersText: string;
  trailerLines: string[];
  hasTrailerDivider: boolean;
}
