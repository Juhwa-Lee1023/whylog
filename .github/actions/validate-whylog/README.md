# validate-whylog

Composite action that runs `whylog validate` from a local project install when present, the tracked `dist` build when available, or an isolated on-demand package fetch as a last resort.

## Usage

```yaml
- uses: ./.github/actions/validate-whylog
```

On pull requests, the default behavior validates:

- every commit in the PR range with `--strict`

On push events, the default behavior validates the pushed commit range with `--strict`, but skips commits already covered by a merged pull request so merge-commit and squash-merge strategies do not fail after PR checks already passed.

To enable that merge-aware push validation, give workflows that use this action `pull-requests: read` in addition to `contents: read`. If that permission is unavailable, the action falls back to strict validation for those commits instead of failing the workflow.

If you also want to validate the PR title and body as a whylog-style message, opt in explicitly:

```yaml
- uses: ./.github/actions/validate-whylog
  with:
    validate-pr-metadata: "true"
```

Trusted automation bots are treated differently:

- the default allowlist includes `dependabot[bot]`, `app/dependabot`, and `renovate[bot]`
- the allowlist is matched against GitHub logins, not git author names
- bot-authored commits are skipped from strict whylog message validation only when the GitHub API resolves the commit author or committer login into that allowlist
- on push events, commits already associated with a merged pull request are also skipped so direct pushes stay strict without making repositories depend on one merge strategy
- non-bot commits in the same range are still validated
- bot-authored PR title and body checks are also skipped when `validate-pr-metadata` is enabled, so CI and human review remain the main gate

If you need custom behavior, override it with `with.target`, for example:

```yaml
- uses: ./.github/actions/validate-whylog
  with:
    target: --rev HEAD --strict
```

You can extend or replace the default bot list with `trusted-bot-authors`:

```yaml
- uses: ./.github/actions/validate-whylog
  with:
    validate-pr-metadata: "true"
    trusted-bot-authors: |
      dependabot[bot]
      app/dependabot
      renovate[bot]
      my-custom-bot[bot]
```
