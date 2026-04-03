# validate-whylog

Composite action that runs `whylog validate` from a local project install when present, or falls back to an on-demand package fetch.

## Usage

```yaml
- uses: ./.github/actions/validate-whylog
  with:
    target: --range ${{ github.event.pull_request.base.sha }}..${{ github.sha }} --strict --skip-unstructured
```

Use this local action when you want a reusable validation step without a server-side service. The staged default keeps mixed-history repositories adoptable; remove `--skip-unstructured` once every commit is expected to carry whylog trailers.
