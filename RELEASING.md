# Releasing whylog

whylog is a CLI-first npm package.
Treat a release as "ready to install and run," not just "tests happen to pass."

## Release verification commands

Run these exact commands before cutting a release:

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

## Manual tag creation

The expected release tag format is `vX.Y.Z`.
The first public release target is `v0.1.0`.

When you are ready to tag the release:

```bash
git status --short
git pull --ff-only
git tag -a v0.1.0 -m "whylog v0.1.0"
git show v0.1.0 --stat
```

Do not push a tag until the verification steps above are clean.

## Tarball inspection

After `npm pack`, inspect and install the tarball in a temp directory:

```bash
tar -xzf whylog-0.1.0.tgz -C /tmp/whylog-pack
npm init -y --prefix /tmp/whylog-install
npm install /absolute/path/to/whylog-0.1.0.tgz --prefix /tmp/whylog-install
/tmp/whylog-install/node_modules/.bin/whylog --help
```

Confirm:

- the package exposes `whylog`
- no unexpected files are included
- help output matches the documented CLI surface

## Publish

Publishing should remain a manual maintainer action:

```bash
npm publish --access public
```

Only publish after the tarball inspection and tag review are complete.

## Release checklist

- working tree is clean
- `npm ci` passed
- `npm run build` passed
- `npm test` passed
- `npm run pr:check` passed
- `npm pack --dry-run` passed
- tarball inspected in a temp directory
- installed tarball exposes the `whylog` bin
- changelog is up to date
- version and tag target are confirmed
