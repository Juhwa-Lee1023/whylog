# JSON Shapes

whylog keeps `--json` output script-friendly rather than trying to expose one giant schema blob.
This page documents the stable shapes that exist today.

## `commit --from-json` Input

```json
{
  "title": "feat(cache): avoid stale tenant config reuse",
  "why": "The current cache key can cross tenant boundaries after a tenant switch.",
  "constraints": ["Must not add a network roundtrip on the hot path"],
  "rejected": ["Disable cache globally; too expensive under current traffic"],
  "directives": ["Revisit once tenant-scoped cache keys are rolled out"],
  "tested": ["Unit tests for tenant switch path"],
  "notTested": ["Production-like multi-tenant soak run"],
  "confidence": "medium",
  "scopeRisk": "medium",
  "reversibility": "clean",
  "supersedes": [],
  "dependsOn": [],
  "related": [],
  "loreId": "1a2b3c4d5e"
}
```

Notes:

- `title` and `why` are required for a useful message
- `loreId` is optional on input and generated automatically when omitted
- `confidence`, `scopeRisk`, and `reversibility` default to `medium`, `medium`, and `clean`

## `context`, `constraints`, `rejected`, `directives`

Common shape:

```json
{
  "target": "src/cache.ts",
  "empty": false,
  "resolvedPath": "src/cache.ts",
  "matchedCommits": [],
  "current": [],
  "superseded": [],
  "summary": {
    "constraints": [],
    "rejected": [],
    "directives": [],
    "why": []
  },
  "staleSignals": [],
  "relationEdges": [],
  "sourcePaths": []
}
```

## `why`

Extends `context` with location details:

```json
{
  "resolvedPath": "src/cache.ts",
  "resolvedLine": 42,
  "resolvedSymbol": "CacheEntry",
  "anchorCommit": {
    "hash": "..."
  },
  "contextCommit": {
    "hash": "...",
    "loreId": "..."
  },
  "locationMatches": [
    {
      "path": "src/cache.ts",
      "line": 42
    }
  ]
}
```

For line- or symbol-aware queries, `summary.why[0]` is biased toward the selected line anchor rather than only the latest path-wide context.

## `search`

```json
{
  "query": "remote index",
  "field": "rejected",
  "path": "src",
  "empty": false,
  "matches": [
    {
      "hash": "abc123...",
      "loreId": "1a2b3c4d5e",
      "subject": "feat(core): add searchable context",
      "matchedFields": ["rejected"],
      "excerpt": "Rejected: Introduce a remote index for history search"
    }
  ]
}
```

## `stale`

`stale` returns the same top-level shape as `context`, but `matchedCommits` only includes decisions with stale signals.

Each entry in `staleSignals` includes:

- `code`
- `level`
- `message`
- optional `loreId`
- optional `hash`

## `trace`

```json
{
  "rootId": "1a2b3c4d5e",
  "records": [],
  "relationEdges": [
    {
      "from": "1a2b3c4d5e",
      "to": "9f8e7d6c5b",
      "type": "Supersedes"
    }
  ],
  "missingIds": []
}
```

`relationEdges.type` is one of:

- `Supersedes`
- `Depends-on`
- `Related`

## `validate`

Single revision:

```json
{
  "hash": "HEAD",
  "ok": true,
  "mode": "strict",
  "findings": [],
  "skipped": false
}
```

Range validation:

```json
{
  "ok": true,
  "commits": [
    {
      "hash": "abc123...",
      "ok": true,
      "mode": "strict",
      "findings": [],
      "skipped": true,
      "skipReason": "Commit has no whylog trailers."
    }
  ]
}
```

## `doctor`

```json
{
  "gitRepo": true,
  "configFound": true,
  "configValid": true,
  "idLength": 10,
  "instructionTargets": ["claude", "copilot", "cursor", "windsurf", "agents"],
  "hooksPath": null,
  "activeHooksDir": ".git/hooks",
  "prepareHookInstalled": true,
  "commitHookInstalled": true,
  "workflowFound": true,
  "instructionFiles": {}
}
```
