export const WHYLOG_CONFIG_PATH = ".whylog/config.json";

export const SINGLETON_TRAILER_KEYS = [
  "Lore-id",
  "Confidence",
  "Scope-risk",
  "Reversibility",
] as const;

export const REPEATED_TRAILER_KEYS = [
  "Constraint",
  "Rejected",
  "Directive",
  "Tested",
  "Not-tested",
  "Supersedes",
  "Depends-on",
  "Related",
] as const;

export const FOREIGN_TRAILER_KEYS = [
  "Signed-off-by",
  "Co-authored-by",
  "Reviewed-by",
  "Acked-by",
  "BREAKING CHANGE",
] as const;

export const AUTHORSHIP_TRAILER_KEYS = [
  "Signed-off-by",
  "Co-authored-by",
  "Reviewed-by",
  "Acked-by",
] as const;

export const WHYLOG_TRAILER_KEYS = [
  ...SINGLETON_TRAILER_KEYS,
  ...REPEATED_TRAILER_KEYS,
] as const;

export const TRAILER_KEYS = [
  ...WHYLOG_TRAILER_KEYS,
  ...FOREIGN_TRAILER_KEYS,
] as const;

export const CONFIDENCE_VALUES = ["low", "medium", "high"] as const;
export const SCOPE_RISK_VALUES = ["low", "medium", "high"] as const;
export const REVERSIBILITY_VALUES = ["clean", "partial", "hard"] as const;

export const WHYLOG_MARKER = "# whylog-managed";
export const MANAGED_HOOK_MARKERS = [WHYLOG_MARKER] as const;

export function hasManagedHookMarker(contents: string): boolean {
  return MANAGED_HOOK_MARKERS.some((marker) => contents.includes(marker));
}
export const DEFAULT_ID_LENGTH = 10;
export const MIN_ID_LENGTH = 8;
export const MAX_ID_LENGTH = 16;
export const DEFAULT_MAX_COMMITS = 50;
export const DEFAULT_STALE_AGE_DAYS = 90;
export const DEFAULT_STALE_DRIFT_COMMITS = 5;
