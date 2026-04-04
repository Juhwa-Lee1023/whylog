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

If you need custom behavior, override it with `with.target`, for example:

```yaml
- uses: ./.github/actions/validate-whylog
  with:
    target: --rev HEAD --strict
```
