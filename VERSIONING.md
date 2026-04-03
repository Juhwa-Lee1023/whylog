# Versioning

whylog follows Semantic Versioning.

## Tag format

Release tags use:

```text
vX.Y.Z
```

Examples:

- `v0.1.0`
- `v0.1.1`
- `v0.2.0`

## Pre-1.0 policy

Before `1.0.0`, the project is still stabilizing.

- patch releases should be reserved for fixes, packaging, docs, and low-risk release hardening
- minor releases may still include breaking changes when needed, but they should be called out clearly in release notes and changelog entries
- the CLI should still aim for honest, documented behavior even before `1.0.0`

## First public release target

The first public release target is:

```text
v0.1.0
```

Do not create or push release tags automatically from scripts in this repository.
Tag creation should remain a documented, manual release step.
