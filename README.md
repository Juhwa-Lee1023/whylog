# whylog

> Git-native decision memory for AI coding agents.

**whylog gives AI coding sessions a durable memory layer inside Git.**

In the age of AI coding agents, code is increasingly produced across many short-lived sessions and handoffs. whylog gives those sessions a durable memory layer inside Git, so future humans and agents can recover not just what changed, but why it changed.

whylog is a Git-native, CLI-first toolkit for keeping decision context inside Git.

It stores constraints, rejected alternatives, directives, and test context in structured commit trailers, without requiring a server, database, or hidden index.

This repository currently ships a **CLI tool**, not a stable import/library API.

---

## Why whylog exists

Most repositories preserve **what changed**, but lose **why it changed**.

Teams forget:

- which constraints shaped the current implementation
- which alternatives were considered and rejected
- what future maintainers should revisit
- how confident the original decision was
- what was tested and what was not

whylog addresses that problem by turning commits into **durable, queryable decision records** stored directly in Git.

Instead of scattering rationale across chats, PR comments, and memory, whylog keeps it next to the code change itself in structured commit trailers.

That means:

- future humans can recover decision context from Git history
- AI coding agents can read the same context without a separate memory service
- hooks and CI can validate the structure before it drifts
- long-lived repositories can preserve decision quality over time

---

## Core principles

### 1. Git is the source of truth

whylog does not require a server, database, SaaS product, or hidden sidecar index.

Git history remains the source of truth.

### 2. Commits can carry decision context

whylog uses structured trailers to store decision context directly in commit messages.

Typical examples include:

- `Lore-id`
- `Constraint`
- `Rejected`
- `Directive`
- `Tested`
- `Not-tested`
- `Supersedes`
- `Depends-on`
- `Related`

This makes a commit message more than a summary: it becomes a small decision record.

### 3. Stable decision identity matters

Git hashes change across rebase, squash, and cherry-pick workflows.
Decision identity should not disappear when history is rewritten.

whylog keeps a stable decision identifier (`Lore-id`) so the rationale and relationship graph remain trackable over time.

### 4. Adoption must stay lightweight

Teams usually do not fail to preserve rationale because the idea is bad.
They fail because setup is annoying.

whylog is designed as a practical CLI with init, validation, hooks, CI scaffolding, and agent-facing instructions so it can be adopted incrementally.

### 5. Honest scope beats aspirational scope

whylog should only document and advertise behavior that the current implementation really supports.

If a feature is incomplete, the product surface should shrink instead of pretending the feature exists.

---

## What whylog gives you

- **Structured commits** that preserve decision context, not just diff summaries
- **Git-native retrieval** of constraints, rejected approaches, directives, and test context
- **Consistent validation** across local workflows and CI
- **Human + agent usability**, with interactive flows for people and machine-readable I/O for tooling
- **Incremental adoption**, so teams can introduce structured commit context without rewriting their entire workflow

---

## Installation

### From npm

```bash
npm install --save-dev whylog
npx whylog init
```

### From GitHub

```bash
npm install --save-dev github:Juhwa-Lee1023/whylog#main
npx whylog init
```

Or run directly without pinning it as a dependency:

```bash
npx --yes --package github:Juhwa-Lee1023/whylog#main whylog init --no-package
```

### From source

```bash
npm ci
npm run build
npm run dev -- help
```

---

## Quick start

### 1. Initialize the repository

```bash
npx whylog init
```

Profiles:

- `minimal`: config only
- `team`: config + package + hooks + CI
- `ai`: team + agent instruction files

Examples:

```bash
npx whylog init --profile minimal
npx whylog init --profile team
npx whylog init --profile ai
```

### 2. Create a structured commit

For humans:

```bash
npx whylog commit -i
```

For agents or automation:

```bash
npx whylog commit --from-json input.json
```

### 3. Validate a commit

```bash
npx whylog validate --rev HEAD --strict
```

For incremental adoption in mixed-history repositories:

```bash
npx whylog validate --range main..HEAD --skip-unstructured --strict
```

### 4. Recover context from history

```bash
npx whylog context src/cache
npx whylog why src/cache
npx whylog rejected src/cache
npx whylog directives src/cache
npx whylog trace 1a2b3c4d
```

---

## Example commit message

```text
feat(cache): avoid stale tenant config reuse

The previous cache key could survive a tenant switch and return stale data.

Lore-id: 1a2b3c4d5e
Constraint: Must not add a network roundtrip on the hot path
Rejected: Disable cache globally; too expensive under current traffic
Directive: Revisit once tenant-scoped cache keys are fully rolled out
Tested: Unit tests for tenant switch path
Not-tested: Production-like multi-tenant soak run
Confidence: medium
Scope-risk: medium
Reversibility: clean
```

The key idea is simple:

- keep the subject line familiar
- keep the decision context structured

This lets teams increase the value of commits without abandoning existing Git habits.

---

## Main commands

### Initialize

```bash
whylog init [--profile minimal|team|ai] [--ai all|agents|claude,copilot,cursor,windsurf] [--no-hooks] [--no-package] [--yes]
```

### Create structured commits

```bash
whylog commit -i
whylog commit --from-json input.json
whylog commit --from-json -
```

### Query decision context

```bash
whylog context <path>
whylog constraints <path>
whylog rejected <path>
whylog directives <path>
whylog why <path>
whylog search <query>
whylog stale
whylog trace <Lore-id>
```

### Prepare a squash summary

```bash
whylog squash <range>
whylog squash --range <range> --title "feat(core): fold rollout context"
```

### Validate and inspect

```bash
whylog validate --rev HEAD --strict
whylog validate --range main..HEAD --skip-unstructured --strict
whylog doctor
```

---

## GitHub automation

For public GitHub repositories, the recommended low-noise automation stack is:

- Dependabot version updates for `npm` and `github-actions`
- Dependabot alerts for vulnerable dependencies
- CodeQL scanning for JavaScript, TypeScript, and GitHub Actions

whylog's `validate-whylog` action already carries a trusted bot carve-out for Dependabot and similar automation, so those update PRs can skip whylog-formatted bot metadata while your normal CI, security checks, and human review remain the gate.

Many query and validation commands also support `--json` for automation and agent workflows.

---

## Why this matters in the age of AI coding agents

Modern coding agents can write and modify code quickly, but they often operate across short-lived sessions, multiple tools, and incomplete context windows.

A diff preserves what changed.
It rarely preserves why.

whylog gives teams a Git-native way to preserve that missing reasoning:
constraints, rejected alternatives, directives, and test context become durable commit history instead of ephemeral chat context.

That matters especially during:

- agent-to-human handoff
- human-to-agent handoff
- cross-session resume
- long-lived maintenance of AI-assisted codebases

In that sense, whylog acts as a durable memory layer inside Git.

---

## Git compatibility

whylog is designed to work with Git workflows, not replace them.

### Conventional subject lines are still fine

You can keep a familiar subject line style, such as:

```text
feat(cache): avoid stale tenant config reuse
```

whylog strengthens the structured context around the commit rather than forcing an entirely new subject style.

### Common foreign footers should coexist

whylog should coexist with common Git footer patterns such as:

- `Signed-off-by`
- `Co-authored-by`
- `Reviewed-by`
- `Acked-by`
- `BREAKING CHANGE`

### Special commit types should not be treated like normal authored commits

Merge commits, revert commits, and autosquash flows should not be forced through the same structured-commit rules as ordinary authored commits.

### Incremental adoption is expected

Teams with mixed history should be able to start with range-based validation and grow stricter over time.

---

## Humans and agents

whylog is designed for both.

### Humans

Humans can use an interactive flow:

```bash
whylog commit -i
```

### Agents and automation

Agents can use JSON-based entry points and machine-readable output:

```bash
whylog commit --from-json input.json
whylog context <path> --json
whylog why <path> --json
whylog validate --rev HEAD --json
```

The initialization flow can also generate repo-level instructions for agent-facing tools such as Claude Code, GitHub Copilot, Cursor, and Windsurf.

---

## Security considerations

Structured commit messages are powerful, but Git history is durable.

Do **not** store:

- API keys or tokens
- private keys
- internal-only hostnames or URLs
- customer secrets
- sensitive incident-response details

whylog validation should help catch obvious mistakes, but validation is only a guardrail, not a guarantee.

Teams should still treat commit history as durable shared project memory.

---

## Exit codes

The CLI should use stable exit codes:

- `0` - success
- `1` - validation failure
- `2` - invalid user input / usage error
- `3` - internal unexpected failure

---

## Verifying the package before release

```bash
npm ci
npm run build
npm test
npm run pr:check
npm pack --dry-run
```

If you want to inspect the tarball directly:

```bash
npm pack
```

---

## Inspiration

whylog is an independent, Lore-compatible CLI for keeping decision context inside Git.

This project was inspired by the paper *Lore: Repurposing Git Commit Messages as a Structured Knowledge Protocol for AI Coding Agents* and by the broader Lore Protocol direction.

In particular, whylog draws on ideas such as:

- using Git-native commit trailers as durable decision records
- preserving stable decision identity separately from Git hashes
- making decision context readable by both humans and AI coding agents
- keeping the workflow lightweight, queryable, and infrastructure-free

whylog is **not** an official implementation of Lore Protocol.
It is an independent project that adapts and extends some of the same ideas for a CLI-first workflow.

---

## References

- Ivan Stetsenko, *Lore: Repurposing Git Commit Messages as a Structured Knowledge Protocol for AI Coding Agents*, arXiv:2603.15566 - https://arxiv.org/abs/2603.15566
- Lore Protocol - https://lore-protocol.com/

---

## Status

whylog is a CLI-first Lore-compatible toolkit.

Its current focus is:

- structured commit context
- Git-native decision retrieval
- local and CI validation
- practical human + agent workflows
- incremental adoption in real repositories

This repository currently does **not** promise a stable import/library API.

---

## Contributing

See `CONTRIBUTING.md` for local setup, validation steps, and PR expectations.

---

## License

MIT
