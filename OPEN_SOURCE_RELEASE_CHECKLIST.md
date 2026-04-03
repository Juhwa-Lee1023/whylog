# Open Source Release Checklist

- verify the working tree is clean
- run `npm ci`
- run `npm run build`
- run `npm test`
- run `npm run pr:check`
- run `npm pack --dry-run`
- run `npm pack`
- inspect the tarball contents
- install the tarball into a fresh temp project
- run `whylog --help` from the installed package
- confirm the package exposes only the `whylog` executable
- confirm `whylog init` creates `./.whylog/config.json`
- confirm changelog, versioning notes, and release docs are current
- create and review the annotated `vX.Y.Z` tag manually
