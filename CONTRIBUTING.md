# Contributing

Maintainers and coding agents should read `MAINTAINER_HANDOFF.md` for the
current architecture, product constraints, release state, and operational
follow-up before making repository-wide changes.

## Local setup

```bash
npm ci
npm run build
npm test
```

## Before you open a PR

Run the same local release-hygiene command that CI relies on:

```bash
npm run pr:check
```

This command runs:

- type checking
- build
- test
- stale prerelease-brand audit
- CLI help checks
- tarball checks
- tarball install smoke

## Development workflow

1. Read relevant history with `whylog context <path>`.
2. Re-check previously rejected approaches with `whylog rejected <path>` when the area is contentious.
3. Make the change.
4. Validate with `whylog validate`.
5. Commit with `whylog commit -i` or `whylog commit --from-json`.

## Commit and PR expectations

- Keep the subject Git-friendly and Conventional Commit-friendly.
- Keep durable rationale in the commit body and trailers.
- Update tests and docs when behavior changes.
- Call out breaking changes explicitly in the PR.
- Do not add secrets, tokens, internal-only endpoints, or personal data to commit messages.

## Release hygiene

Before cutting a tag or publishing a package, run:

```bash
npm ci
npm run build
npm test
npm run pr:check
npm pack --dry-run
```
