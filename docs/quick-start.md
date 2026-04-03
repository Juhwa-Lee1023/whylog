# Quick Start

This guide assumes Node 18+ and a Git repository that you want to augment with structured commit context.

## 1. Working on this repository

```bash
npm ci
npm run build
npm run dev -- init
```

That path is for developing whylog itself from source.

## 2. Adopting whylog in another repository

For a consumer repo, pick one install path and keep hooks/CI on that same package source.

### GitHub-backed prerelease install

Install whylog as a local devDependency first so hooks and CI can use the same package version:

```bash
npm install --save-dev github:Juhwa-Lee1023/Lore-compatible#main
npx whylog init
```

If you want package-on-demand instead of a devDependency, use:

```bash
npx --yes --package github:Juhwa-Lee1023/Lore-compatible#main whylog init --no-package
```

If whylog is already installed locally and you only want the scaffold without touching `package.json`, use:

```bash
npx whylog init --no-package
```

In Node/npm repos, the default `ai` and `team` profiles add a pinned local `whylog` devDependency unless `--no-package` is used.
The `minimal` profile skips package, hook, CI, and AI scaffolding by default.
If a `whylog` dependency is already present, generated hooks and CI reuse that exact install spec.

### Local tarball install

If you want to test the exact package artifact before publishing:

```bash
TARBALL=$(npm pack)
npm install --save-dev "./$TARBALL"
npx whylog init
```

### Future npm install

Once the package is published, the intended public install path is:

```bash
npm install --save-dev whylog
npx whylog init
```

`init` creates:

- `.whylog/config.json`
- `.whylog/hooks/prepare-commit-msg`
- `.whylog/hooks/commit-msg`
- `.github/workflows/validate-whylog.yml`
- `.github/actions/validate-whylog/action.yml`
- `CLAUDE.md`
- `.github/copilot-instructions.md`
- `.cursor/rules/whylog.mdc`
- `AGENTS.md`
- `.windsurf/rules/whylog.md`

Existing files are left alone.

Profiles:

- `--profile minimal`: config only
- `--profile team`: config, package setup, hooks, and CI scaffolds
- `--profile ai`: `team` plus AI instruction files

## 3. Create a commit

Use the wizard for the first commit. In a consumer repo with a local install, use `npx whylog ...`.

```bash
npx whylog commit -i
```

The wizard collects:

- title
- why
- constraints
- rejected alternatives
- directives
- tested and not-tested notes
- confidence
- scope risk
- reversibility
- relationship refs

## 4. Validate

Check the current commit or a message file.

```bash
npx whylog validate --rev HEAD --strict
```

```bash
npx whylog validate --message-file /tmp/message.txt
```

For mixed-history repositories, use staged validation first:

```bash
npx whylog validate --range main..HEAD --skip-unstructured --strict
```

That lets you roll out whylog gradually before you require every historical commit to carry trailers.

## 5. Read context

```bash
npx whylog context src
```

Useful next steps:

- `npx whylog why src/file.ts`
- `npx whylog why src/file.ts:42`
- `npx whylog search "remote index" --field rejected --path "*src*"`
- `npx whylog squash --range main..HEAD --title "chore: fold whylog context"`
- `npx whylog stale`
- `npx whylog trace <Lore-id>`
