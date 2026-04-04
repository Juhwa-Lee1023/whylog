# Commands

Every public whylog command supports `--help` and should print usage without mutating the repository.

## `whylog init`

Initializes a repository for whylog.

```bash
whylog init [--profile minimal|team|ai] [--ai all|agents|claude,copilot,cursor,windsurf] [--no-hooks] [--no-package] [--yes]
```

What it does:

- writes `.whylog/config.json`
- `minimal`: config only
- `team`: config, package setup, hook scaffolds, and CI scaffolds
- `ai`: `team` plus AI instruction files

The current implementation creates the baseline scaffold and leaves existing files untouched. In consumer repos, the intended flow is to install whylog locally first, then let hooks and CI resolve that local install before falling back to `npx --package ...` execution.
If `package.json` already points at a specific whylog install target, the generated hook and CI templates reuse that spec.
When you re-run `init --yes`, existing config policy values are preserved unless you pass new `--profile` or `--ai` overrides.
Profiles currently change the generated instruction set:

- `minimal`: config only
- `team`: config, package setup, hooks, and CI scaffolds
- `ai`: `team` plus AI instruction files

`--ai` can still explicitly request instruction files even on `minimal` or `team`.

## `whylog commit -i`

Interactive commit wizard for humans.

```bash
whylog commit -i
```

It prompts for the decision fields and generates a commit message with trailers.

## `whylog commit --from-json`

Agent-friendly commit creation.

```bash
whylog commit --from-json input.json
whylog commit --from-json
```

If no file is provided, the command reads JSON from stdin.

## `whylog context <path>`

Summarizes decisions related to a file or folder.

```bash
whylog context src
whylog context src --json
```

The summary includes current constraints, rejected options, directives, why notes, matched decisions, and stale signals.

## `whylog constraints`, `rejected`, `directives`

Filtered views over the same context data.

```bash
whylog constraints src
whylog rejected src --json
whylog directives src
```

## `whylog why <path|path:line|path#symbol|symbol>`

Returns a short reason for a path, a line anchor, or a declaration-first symbol lookup.

```bash
whylog why src/cache.ts
whylog why src/cache.ts:42
whylog why src/cache.ts#CacheEntry
whylog why CacheManager
```

Behavior:

- `path`: summarize current whylog context for the path
- `path:line`: use `git blame -L` to anchor the line to a specific commit, then show the matching whylog context
- `path#symbol`: resolve declarations only inside the given file or directory, then feed the matched line into the same line-aware flow
- plain `symbol`: prefer tracked source declarations across the repository and fail with an ambiguity error instead of guessing when multiple declarations remain

It is intentionally path-first and lightweight. It does not build a repository-wide hidden index, but it is now declaration-first rather than reference-first.
When multiple candidates exist, the result includes `locationMatches` in JSON and the text output reports additional matches.

## `whylog search`

Searches commit subject, body, or trailer content.

```bash
whylog search "remote index"
whylog search "remote index" --field rejected --path "*cache*" --json
whylog search "searchable" --path "src/app"
```

`--field` accepts:

- `all`
- `subject`
- `body`
- `trailer`
- `constraints`
- `rejected`
- `directives`
- `tested`
- `not-tested`

`--path` matches touched paths by substring or a simple `*` / `?` glob pattern. It does not require the path to exist in the current working tree.

## `whylog stale`

Finds old or potentially drifting decisions.

```bash
whylog stale
whylog stale --json
```

The current heuristic reports:

- stale reason
- severity
- affected paths
- `Lore-id`
- remediation hint

## `whylog squash`

Builds a draft whylog message that folds a commit range into one replacement decision.

```bash
whylog squash main..HEAD
whylog squash --range HEAD~3..HEAD --title "feat(core): fold rollout context"
whylog squash HEAD~3..HEAD --title "feat(core): fold rollout context" --json
```

Current merge rules:

- repeated trailers are unique-unioned
- latest enum-like values win
- source `Lore-id` values become `Supersedes`
- external `Depends-on` and `Related` refs are kept only if they are not already superseded by the same range

## `whylog validate`

Validates a commit message or commit range.

```bash
whylog validate --message-file message.txt
whylog validate --stdin
whylog validate --rev HEAD
whylog validate --range main..HEAD
whylog validate --range main..HEAD --skip-unstructured
whylog validate --range main..HEAD --skip-revs-file trusted-bot-revs.txt
whylog validate --strict --json
```

`--skip-unstructured` is the staged-rollout mode for mixed-history repositories. It lets CI validate only commits that already use whylog trailers while the rest of the history is being adopted.
Commits that contain whylog trailer keys but are malformed are still validated and can still fail.
Commits that only contain foreign Git footers such as `Signed-off-by` are still treated as unstructured and can be skipped in staged mode.
`--skip-revs-file` skips exact commit hashes from a range while still preserving same-range `Lore-id` reference semantics for the rest of the batch. This is mainly useful for trusted automation carve-outs in CI workflows.

In a full enforcement phase, remove `--skip-unstructured` and keep `--strict` on the final range validation.

Exit codes:

- `0`: validation passed
- `1`: validation failed
- `2`: invalid input such as a bad revision, range, path, or message file
- `3`: unexpected internal failure

## `whylog doctor`

Checks local setup health.

```bash
whylog doctor
whylog doctor --json
```

## `whylog trace <id>`

Follows decision relationships from a stable `Lore-id`.

```bash
whylog trace 1a2b3c4d5e
whylog trace 1a2b3c4d5e --json
```

Text output prints typed edges such as `4683dc66c2 --Supersedes--> 6003ca2687`.

## JSON Output

`context`, `constraints`, `rejected`, `directives`, `why`, `search`, `stale`, `trace`, `doctor`, and `validate` support `--json`.
The JSON shape is designed to stay stable enough for agents and CI. See [JSON Shapes](./json-schema.md).
