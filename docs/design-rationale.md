# Design Rationale

whylog is intentionally not a clone of lore-protocol.
It takes the useful idea, but packages it as a practical toolkit that teams can adopt quickly.

## Positioning

The project is a `Lore-compatible developer experience toolkit`.
That means:

- Git stays the storage layer
- commit trailers carry decision context
- no server, database, or SaaS dependency is required
- Conventional Commits can coexist with whylog trailers

## Why `Lore-id` Stays

The stable id is the decision identity.
Git hashes change across rebase, squash, and cherry-pick flows, but the decision often remains the same.

Keeping `Lore-id` as the wire key preserves compatibility and makes migration easier.

## Why the CLI Surface Is Small

The first release focuses on a handful of commands that support the real loop:

- initialize
- write a structured commit
- validate the result
- read context later
- trace relationships when needed

This keeps the tool easier to adopt than a heavier knowledge system.

## Why Querying Is Heuristic

The MVP uses Git history and trailer parsing instead of a server-side index.
That keeps installation simple and avoids a new operational burden.

The tradeoff is that some queries are best-effort rather than fully semantic.
That is acceptable for the first version.

Today that means:

- `why path:line` is anchored through `git blame -L`
- `why path#symbol` and `why symbol` use declaration-first tracked-file resolution plus line anchoring
- `search` is textual and Git-backed, not a hidden index

## Why Hooks and AI Files Matter

Teams usually do not fail because a format is impossible.
They fail because the setup is annoying.

whylog therefore ships:

- hook shims
- GitHub Action scaffolding
- editor and agent instruction files

That makes the workflow visible where people already work.

## Why Consumer Adoption Needs Staging

Existing repositories rarely have a clean all-or-nothing history. whylog is easier to adopt if teams can start with local installs, hook fallbacks, and a staged CI rollout.

That is why the adoption flow favors:

- local devDependency installs in Node/npm repos
- generated scaffolds that reuse an existing whylog dependency spec when one is already pinned
- hook shims that prefer the repo-local binary and fall back to `npx --package ...`
- CI templates that can ignore unstructured historical commits during rollout with `--skip-unstructured`

This lets teams start small and tighten enforcement over time instead of blocking every old commit on day one.

## Git History Policy

Use the stable id to follow the decision, not the hash.

- same decision across amend/rebase/cherry-pick: keep the id
- meaningful rewrite: mint a new id
- replacement: connect old and new with `Supersedes`
- dependency: use `Depends-on`
- loose relation: use `Related`

## Why `squash` Is A Draft Generator

Squash and rebase flows are where knowledge is easiest to lose.
whylog therefore offers a draft generator instead of silently rewriting history.

The current command:

- unions repeated evidence
- keeps the latest enum-style risk/confidence choices
- turns source `Lore-id` values into `Supersedes`

That keeps the tool Git-native and reviewable.
