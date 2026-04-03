# Troubleshooting

## Hook Conflict

Symptom:

- `whylog init` says an existing hook was left untouched

What it means:

- whylog detected a user-managed hook in `.git/hooks` or `core.hooksPath`
- by default it will not overwrite it

What to do:

1. Open the existing hook.
2. Chain to the corresponding script in `.whylog/hooks/commit-msg` or `.whylog/hooks/prepare-commit-msg`.
3. Re-run `whylog doctor`.

## PATH Or Install Resolution Problems

Symptom:

- hook output says `whylog is not installed or not on PATH`

What to check:

1. If this is a consumer repo, run `npm install`.
2. Confirm `./node_modules/.bin/whylog` exists.
3. If you intentionally use package-on-demand mode, verify `npx` works in the current environment.
4. Run `whylog doctor` to confirm config and hooks are in place.

## Invalid Revision Or Range

Symptom:

- `whylog validate --range ...` exits with code `2`
- stderr mentions `Invalid revision or range`

What it means:

- the revision does not exist
- the range syntax is wrong
- the repo may not have enough commits for the revision you referenced

Examples:

```bash
whylog validate --range main..HEAD
whylog validate --rev HEAD~2
```

## Invalid Path

Symptom:

- `whylog context does-not-exist`
- `whylog why src/file.ts:9999`

What it means:

- the path is not present in the working tree
- or a `path:line` query pointed at a directory instead of a file
- or the line number is outside the current file
- or a line-aware query hit an uncommitted line and needs you to commit or stash first

These are invalid inputs and exit with code `2`.

## Ambiguous Symbol Lookup

Symptom:

- `whylog why MySymbol` exits with an ambiguity error

What it means:

- multiple tracked source declarations matched the same symbol
- whylog refused to guess

What to do:

1. Narrow the query with `whylog why path/to/file#MySymbol`
2. Or switch to `whylog why path/to/file:line`

## Valid Input But No Result

Symptom:

- query commands return an empty JSON payload or text that says no matching context was found

What it means:

- the path or search query was valid
- but the reachable commit history did not contain whylog context for it

This is a normal `0` exit case.

## CI Goes Red On Old History

Symptom:

- PR validation fails on plain historical commits

Use staged rollout first:

```bash
whylog validate --range main..HEAD --skip-unstructured --strict
```

Then remove `--skip-unstructured` later.

## `validate --help` Or `help` Output Looks Wrong

Build the latest CLI first in source development mode:

```bash
npm run build
node dist/bin/whylog.js validate --help
```

## Publish Artifact Looks Wrong

Run:

```bash
npm run pack:check
npm run pack:smoke
```

`pack:check` fails if the npm artifact includes `dist/tests`, `.git`, or `node_modules`.
`pack:smoke` verifies the packed tarball can be installed into a fresh npm project and that the `whylog` bin runs.

## Configured `idLength` Rejected My Message

Symptom:

- `protocol.unexpected-lore-id-length`

What it means:

- the repository config expects a different generated `Lore-id` length for new messages

What to do:

1. Regenerate the message with `whylog commit`.
2. Or update the manual message so `Lore-id` length matches `.whylog/config.json`.
3. If you are validating older history, prefer `--rev` / `--range`, which keep compatibility with existing 8 to 16 character ids.
