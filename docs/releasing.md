# Releasing whylog

The canonical release process lives in the repository-root `RELEASING.md`.

Use that document for:

- release verification commands
- tag format and manual tag creation
- tarball inspection
- final release checklist

The short version is:

```bash
npm ci
npm run build
npm test
npm run pr:check
npm pack --dry-run
```
