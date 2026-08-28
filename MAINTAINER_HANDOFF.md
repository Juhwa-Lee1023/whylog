# whylog maintainer handoff

This document is the durable handoff for maintainers and coding agents taking
over the public `whylog` repository. It records verified project state,
intentional product contracts, repository operations, and known follow-up as of
2026-08-28 KST. Re-verify mutable external state before acting on it.

## 1. Canonical project state

- Product, npm package, and executable: `whylog`
- Canonical repository: `https://github.com/Juhwa-Lee1023/whylog`
- Default branch: `main`
- Repository visibility: public
- Canonical local config directory: `./.whylog`
- Current source/package version: `0.5.0`
- Current npm `latest`: `whylog@0.5.0`
- Current Git tags: `v0.4.0`, `v0.5.0`
- Stable import/library API: not promised; this is a CLI-first package
- License: MIT
- Supported Node.js versions: Node 18 or newer

The former local repository named `Lore-compatible` contains historical
development history. Do not make future product changes there. Clone or use the
canonical `whylog` repository instead.

`NEW_REPO_CREATION_REPORT.md` is a historical creation record. Its original
private-repository wording describes the moment of export, not the current
public state.

## 2. Product boundaries and durable decisions

These constraints have been repeatedly established and should not be reopened
without a concrete product reason:

- Git commit messages and trailers are the source of truth.
- Do not add a server, database, SaaS dependency, hidden index, or sidecar store.
- Keep the product CLI-first. Do not advertise a stable library API that does
  not exist.
- Preserve Lore-compatible protocol vocabulary. Product branding does not
  rename `Lore-id`, `Supersedes`, `Depends-on`, or `Related`.
- `whylog` is the only public brand and `.whylog` is the only supported config
  directory. Do not add prerelease-brand aliases, fallbacks, or migration text.
- Prefer a smaller honest command contract over unsupported or aspirational
  behavior.
- Invalid user input must fail loudly rather than return an empty success.
- Git compatibility matters: DCO, co-authorship, merge, revert, fixup, squash,
  and staged adoption must not be broken by whylog validation.
- Publishing is a manual maintainer action guarded by local and CI verification.
  Never reuse an npm version that has already been published.

## 3. CLI and exit-code contract

The public executable is `whylog`. The source-build entry point is
`dist/bin/whylog.js`; `dist/src/bin/whylog.js` is not a supported path.

Public commands include:

- `init`
- `commit`
- `context`
- `constraints`
- `rejected`
- `directives`
- `why`
- `search`
- `trace`
- `stale`
- `squash`
- `validate`
- `doctor`
- the internal hook entry point used by generated hook templates

All top-level and subcommand help must work without requiring Git repository
state. Stable exit codes are:

- `0`: success
- `1`: validation findings make the input invalid
- `2`: usage or user-supplied input error, including bad revisions and paths
- `3`: unexpected internal failure

## 4. Protocol contract

whylog stores structured decision context in the commit trailer block.

Whylog trailers:

- Single-value: `Lore-id`, `Confidence`, `Scope-risk`, `Reversibility`
- Repeatable: `Constraint`, `Rejected`, `Directive`, `Tested`, `Not-tested`,
  `Supersedes`, `Depends-on`, `Related`

Common foreign Git trailers are accepted rather than interpreted as whylog
fields, including:

- `Signed-off-by`
- `Co-authored-by`
- `Reviewed-by`
- `Acked-by`
- `BREAKING CHANGE`

The default generated configuration uses:

- schema/config version `1`
- `idLength: 10`, with supported generated lengths from 8 through 16
- validation mode `warn`
- no default blocked patterns or internal hosts
- query history limit of 50 commits
- stale age of 90 days and drift threshold of 5 commits
- agent targets for Claude, Copilot, Cursor, Windsurf, and `AGENTS.md`

New messages enforce the configured ID length. Historical validation can retain
compatibility with older valid Lore ID lengths.

## 5. Query semantics

- Path queries inspect Git history and structured trailers; no external index is
  maintained.
- `why <path:line>` resolves the line through Git blame and anchors context to
  the responsible commit.
- `why <path#symbol>` and plain symbol queries are declaration-first. They find
  the declaration line and blame that line.
- Symbol lookup is intentionally not semantic whole-body change tracking. If a
  body changes while its declaration line does not, the anchor can remain on an
  older commit.
- Ambiguous symbol declarations fail instead of silently selecting one.
- Dirty or invalid line anchors and missing paths are input errors, not empty
  successful results.

The declaration extractor recognizes common language declaration patterns but
is heuristic, not a compiler or language server. Keep documentation explicit
about that boundary.

## 6. Git workflow compatibility

Validation intentionally distinguishes ordinary authored commits from Git
workflow commits. Merge commits, reference-format reverts, GitHub-style squash
merge summaries, and `fixup!`/`squash!` autosquash messages are allowed without
forcing ordinary whylog trailers.

Do not broaden those bypasses to body text that merely mentions a revert or
merge. The tests protect against accidental validation bypass.

For mixed-history repositories, use range validation with
`--skip-unstructured`. Foreign-footer-only commits are treated as unstructured
rather than malformed whylog records during staged adoption.

## 7. Source map

- `src/bin/whylog.ts`: executable entry point and process-level error handling
- `src/cli/index.ts`: argument dispatch, help routing, and exit behavior
- `src/commands/`: command-specific orchestration
- `src/core/config.ts`: repository root resolution and `.whylog/config.json`
- `src/core/query.ts`: path, line, symbol, stale, and relationship queries
- `src/core/symbols.ts`: heuristic declaration extraction
- `src/git/history.ts`: Git log/message/history access
- `src/git/repo.ts`: repository and Git process helpers
- `src/protocol/`: trailer names, parser/serializer, and decision types
- `src/validation/validate.ts`: protocol, compatibility, and security findings
- `src/output/`: text and JSON output formatting
- `src/templates/index.ts`: generated hooks, CI, package, and agent instructions
- `scripts/`: rename audit, tarball content check, and install smoke test
- `tests/unit/`: protocol, policy, metadata, templates, and symbol behavior
- `tests/integration/`: CLI, Git history, hooks, invalid input, and package smoke

Before editing, use the repository's own decision history:

```bash
whylog context <path>
whylog why <path:line>
whylog rejected <path>
whylog search <query>
```

## 8. Local development and release gates

Bootstrap a fresh checkout with:

```bash
npm ci
npm run build
npm test
```

The canonical contributor gate is:

```bash
npm run pr:check
```

It runs type checking, a clean production build, all tests, stale-brand audit,
CLI help probes, tarball content checks, tarball installation/bin smoke, and a
dry-run pack. `prepublishOnly` runs the same gate before `npm publish`.

Release verification and manual tag/publish instructions live in
`RELEASING.md`. Version tags use `vX.Y.Z`. Keep the package version, changelog,
release documentation, tarball name, and tag aligned.

The current tarball intentionally includes `dist`, README, LICENSE, changelog,
docs, and examples. It excludes source tests, compiled test output, Git data,
`node_modules`, and local artifacts.

## 9. CI and automation

The repository currently has:

- `ci.yml`: Node 18/20 on Ubuntu and macOS, running the contributor/release gate
- `validate-whylog.yml`: strict whylog commit-range validation
- `release-check.yml`: tag-oriented build/test/pack validation and artifact flow
- `codeql.yml`: JavaScript/TypeScript and Actions analysis, including schedule
- Dependabot configuration for npm and GitHub Actions updates
- a reusable `.github/actions/validate-whylog` composite action

PR title/body validation is intentionally opt-in through
`validate-pr-metadata: "true"`. Default policy focuses strict validation on
commit history so ordinary OSS PR metadata remains contributor-friendly.

Trusted automation authors include Dependabot and Renovate. Push validation
contains merge-aware handling to avoid revalidating commit ranges already
covered by a merged pull request. Preserve least-privilege permissions when
changing that logic.

## 10. Open PR queue at handoff

External state changes; refresh with `gh pr list` before acting.

- PR #25 upgrades `esbuild` from `0.27.4` to `0.28.1`. It was mergeable with all
  checks green on 2026-08-28 and resolves the low-severity audit finding in the
  current lockfile. This is the highest-priority dependency PR.
- PR #26 updates the npm minor/patch group. It was mergeable with all checks
  green on 2026-08-28. Review its combined lockfile impact after #25 lands; it
  may need a Dependabot rebase.
- PR #28 updates GitHub Actions and is not ready to merge. CI fails because
  `tests/unit/github-policy.test.ts` still expects the previous pinned
  `actions/checkout` SHA. The validation job also hit GitHub API rate limiting
  (HTTP 429), then attempted to parse an empty response and fell through to
  validating an unstructured bot commit. Update pinned-SHA policy expectations
  together with workflow refs and harden API failure handling before merging.

Do not merge a dependency PR solely because Dependabot marks it mergeable.
Review diffs, run the full gate, and confirm its commit/workflow policy checks.

## 11. Known risks and non-blocking gaps

- `npm audit` currently reports one low-severity development dependency issue
  through `esbuild@0.27.4`; PR #25 has the available fix.
- Fresh `npm ci` reports lifecycle-script allowlist warnings for transitive
  tooling. Review npm's current script allowlist mechanism before changing it;
  do not silently enable arbitrary dependency scripts.
- There is no Windows runner in the CI matrix.
- On Node `26.5.0`, `npm run pr:check` currently reports 74/75 tests passing
  because `tsx` emits a `DEP0205` loader deprecation warning to a spawned CLI's
  stderr. The same full gate passes 75/75 on supported CI runtime Node
  `20.20.2`. Treat this as a future-Node test/tooling compatibility gap; do not
  weaken the CLI stderr contract or globally suppress warnings to hide it.
- Branch protection and required status checks are not configured.
- GitHub secret scanning and push protection were disabled at the handoff
  snapshot. Enable them if the repository/account plan permits.
- GitHub Releases have not been created for the existing tags; npm versions and
  Git tags are the current release records.
- The declaration-based symbol resolver is deliberately heuristic and can miss
  uncommon language syntax.

None of these gaps changes the current published CLI contract, but the security
and branch-protection items should be addressed before adding more maintainers.

## 12. Credential and laptop retirement checklist

No credential value belongs in this repository, Git history, issue, PR, log, or
handoff document.

Before retiring the previous laptop:

1. Revoke every npm automation or granular access token that was created,
   disclosed, or used on that machine; create a new least-privilege token only
   on the replacement machine if automation needs one.
2. Review npm account sessions, 2FA, package access, and maintainer membership.
3. Sign out of npm and GitHub CLI locally and remove residual credential helper
   entries after the final push.
4. Review GitHub personal access tokens, SSH keys, OAuth apps, Codespaces,
   Actions secrets, and active sessions; revoke anything tied only to the old
   laptop.
5. Transfer any signing key intentionally used for future releases through a
   secure channel, then remove the old local copy.
6. Confirm shell history, npm configuration, environment files, logs, and local
   archives contain no reusable tokens before wiping or decommissioning the
   device.

Local npm authentication material and a token-like shell-history value were
removed during this handoff pass. That cleanup does not revoke server-side
credentials; revocation in the npm/GitHub account remains mandatory.

## 13. Recommended next actions

1. Revoke/rotate credentials associated with the retiring laptop.
2. Review and merge PR #25 after one fresh green run; verify `npm audit` again.
3. Rebase and review PR #26 after the security update settles.
4. Repair PR #28's pinned-SHA test expectations and 429/error handling before
   merging the Actions update.
5. Enable branch protection, required checks, secret scanning, and push
   protection where available.
6. Decide whether to create GitHub Releases for future tags; avoid rewriting or
   republishing existing npm versions.
7. Add Windows CI only after confirming the package smoke scripts are portable.

## 14. Handoff verification snapshot

On 2026-08-28, the latest local `main` was fast-forwarded to `7ff3e3a` before
this documentation update. A fresh `npm ci` and `npm run build` passed. The
full `npm run pr:check` passed on Node `20.20.2`, including 75 tests, rename
audit, help probes, pack checks, and installed-bin smoke. The same command's
Node `26.5.0` result is documented as a tooling compatibility gap above. The
installed dependency audit reported one low-severity issue described above.

After any checkout or dependency change, do not rely on this snapshot. Run the
full current gate and inspect the generated tarball before publishing.
