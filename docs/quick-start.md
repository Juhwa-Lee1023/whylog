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
npm install --save-dev github:Juhwa-Lee1023/whylog#main
npx whylog init
```

If you want package-on-demand instead of a devDependency, use:

```bash
npx --yes --package github:Juhwa-Lee1023/whylog#main whylog init --no-package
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

### Automation bots

The generated `validate-whylog` action keeps strict whylog policy for human-authored changes, but it defaults to a trusted automation carve-out for:

- `dependabot[bot]`
- `app/dependabot`
- `renovate[bot]`

That means:

- the trusted bot list should contain GitHub logins, not git author names
- bot-authored commits are skipped from strict whylog message validation only when the action resolves the commit's GitHub author or committer login into that trusted list
- on push events, commits already associated with a merged pull request are also skipped so repositories can use merge commits or squash merges without re-breaking CI after PR checks passed
- non-bot commits in the same pushed or PR range are still validated
- your normal CI, tests, dependency review, and merge review remain the gate for bot PRs

By default, the generated action validates commit history, not PR prose. That keeps standard OSS pull request templates intact for adopter repositories.

For merge-aware push validation after PRs land, keep `pull-requests: read` alongside `contents: read` on workflows that call the generated action. If that permission is unavailable, the action falls back to strict validation for those commits instead of hard-failing on the API lookup.

If your repository uses additional trusted bots, extend the generated action:

```yaml
- uses: ./.github/actions/validate-whylog
  with:
    trusted-bot-authors: |
      dependabot[bot]
      app/dependabot
      renovate[bot]
      my-custom-bot[bot]
```

If you want to validate PR title and body as a whylog-style message too, opt in explicitly:

```yaml
- uses: ./.github/actions/validate-whylog
  with:
    validate-pr-metadata: "true"
```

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

For trusted automation bot PRs, keep the whylog carve-out in the action and rely on your normal test and review gates instead of forcing bot-generated PR metadata into whylog format.

For public GitHub repositories, pair that carve-out with:

- Dependabot version updates for `npm` and `github-actions`
- Dependabot alerts so advisories surface in the repository security view
- CodeQL scanning for JavaScript, TypeScript, and GitHub Actions

That combination keeps bot PR volume manageable while preserving a real security baseline around dependency and workflow drift.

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
