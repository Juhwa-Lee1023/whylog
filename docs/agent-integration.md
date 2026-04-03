# Agent Integration

whylog is meant to be used by humans and by coding agents.
The goal is to make the next action obvious:

- read context first
- avoid rejected paths
- capture the decision in a structured commit
- validate before pushing

When a repo already has a local whylog install, hooks and CI should use that first.
If the package is not installed locally, the repo templates may fall back to `npx --package ...` execution.
When a repo already pins whylog in `package.json`, the generated scaffolds reuse that install target so agents, hooks, and CI stay on the same version.

## Claude Code

`whylog init` writes `CLAUDE.md`.

Recommended guidance:

- inspect context with `whylog context <path>` before editing
- inspect a specific line with `whylog why <path:line>` when needed
- use `whylog search <query>` before guessing a path
- use `whylog commit -i` or `whylog commit --from-json`
- do not place secrets or internal URLs in trailers
- run `whylog validate` before finalizing a commit

## GitHub Copilot

`whylog init` writes `.github/copilot-instructions.md`.

Keep the file short and action-oriented:

- prefer context queries before code changes
- preserve existing `Constraint`, `Rejected`, and `Directive` signals
- use structured commits rather than plain freeform text

## Cursor

`whylog init` writes `.cursor/rules/whylog.mdc`.

The rule should be short and behavior-focused:

- check `whylog context`
- use `whylog why <path:line>` for location questions
- use `whylog search` before guessing a file path
- avoid repeating rejected options
- commit with whylog
- validate before commit

## Windsurf

`whylog init` writes `.windsurf/rules/whylog.md` and root `AGENTS.md`.

Use them for durable repo-level guidance:

- read context first
- keep structured trailers in commits
- do not record secrets or private operational detail

## Generic Agents

For any agent framework, the minimum loop is:

1. inspect `whylog context <path>`
2. check `whylog rejected <path>` if the problem looks familiar
3. edit the code
4. create a structured commit
5. run `whylog validate`

If an agent can call shell commands, this workflow is usually enough.

For Node/npm repos that are being adopted gradually, a good first step is to install whylog as a devDependency, let `whylog init` pin it locally, and reserve `whylog init --no-package` for scaffold-only setups where package management is handled elsewhere.
