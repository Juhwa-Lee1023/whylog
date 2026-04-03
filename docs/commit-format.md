# Commit Format

whylog keeps the subject line readable for Conventional Commits and uses Git trailers for decision context.

## Recommended Shape

```text
feat(cache): avoid stale tenant config reuse

The current cache key can cross tenant boundaries after a tenant switch.
This change keeps the fast path local while making the decision explicit.

Lore-id: 1a2b3c4d5e
Constraint: Must not add a network roundtrip on the hot path
Rejected: Disable cache globally; too expensive under current traffic
Confidence: medium
Scope-risk: medium
Reversibility: clean
Directive: Revisit once tenant-scoped cache keys are rolled out
Tested: Unit tests for tenant switch path
Not-tested: Production-like multi-tenant soak run
Related: 9f8e7d6c
```

## Trailer Set

- `Lore-id`
- `Constraint`
- `Rejected`
- `Confidence`
- `Scope-risk`
- `Reversibility`
- `Directive`
- `Tested`
- `Not-tested`
- `Supersedes`
- `Depends-on`
- `Related`

Compatible foreign footers that whylog accepts:

- `Signed-off-by`
- `Co-authored-by`
- `Reviewed-by`
- `Acked-by`
- `BREAKING CHANGE`

## Rules

- Keep the first line short and readable.
- Leave a blank line between body and trailers.
- Use `Lore-id` as the stable decision identity.
- `Lore-id` must be lowercase hexadecimal and currently supports lengths from `8` to `16`. New repositories default to `10`, and `idLength` can change that policy.
- New messages should match the configured `idLength` exactly. History validation still accepts older `8` to `16` ids for compatibility.
- Use repeated trailers for repeated evidence or alternatives.
- Prefer short, specific statements over long paragraphs in trailers.

## Validation Expectations

`whylog validate` checks:

- subject presence
- blank line before trailers
- allowed trailer keys
- accepted foreign Git footers
- singleton trailer duplication
- `Lore-id` format
- required context trailers
- required test-status trailers
- enum values for confidence, scope risk, and reversibility
- obvious security risks such as secrets, internal URLs, and PII-like strings

## Git History Policy

The stable decision id survives some Git operations and changes with others:

- `amend`, `rebase`, and `cherry-pick` should keep the same `Lore-id` when the decision is the same.
- `squash` or a meaningful rewrite should mint a new `Lore-id`.
- If a new decision replaces an older one, connect them with `Supersedes`.
- If a decision depends on another one, use `Depends-on`.
- If the relationship is loose, use `Related`.

This keeps the decision graph readable even when commit hashes change.

For merge, revert, `fixup!`, `squash!`, and GitHub squash-merge summary commits, whylog does not require its trailer set unless the commit message already contains whylog trailers. See [Compatibility](./compatibility.md).
