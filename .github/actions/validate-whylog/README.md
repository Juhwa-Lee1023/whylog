# validate-whylog

Composite action that runs `whylog validate` from a local project install when present, the tracked `dist` build when available, or an isolated on-demand package fetch as a last resort.

## Usage

```yaml
- uses: ./.github/actions/validate-whylog
```

On pull requests, the default behavior validates:

- every commit in the PR range with `--strict`
- the PR title and body as a whylog-style message

On push events, the default behavior validates the pushed commit range with `--strict`.

Trusted automation bots are treated differently:

- the default allowlist includes `dependabot[bot]`, `app/dependabot`, and `renovate[bot]`
- the allowlist is matched against GitHub logins, not git author names
- bot-authored commits are skipped from strict whylog message validation only when the GitHub API resolves the commit author or committer login into that allowlist
- non-bot commits in the same range are still validated
- bot-authored PR title and body checks are skipped, so CI and human review remain the main gate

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
    trusted-bot-authors: |
      dependabot[bot]
      app/dependabot
      renovate[bot]
      my-custom-bot[bot]
```
