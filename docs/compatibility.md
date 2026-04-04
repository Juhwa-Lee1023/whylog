# Compatibility

whylog is Lore-compatible, but it tries to stay close to normal Git workflows.

## Conventional Commits

whylog does not replace the subject line.
Use a normal subject such as:

```text
feat(cache): avoid stale tenant config reuse
```

The structured context lives below the body in trailers.

## Foreign Git Footers

whylog accepts these footer keys in the trailer block:

- `Signed-off-by`
- `Co-authored-by`
- `Reviewed-by`
- `Acked-by`
- `BREAKING CHANGE`

They can appear alongside whylog trailers in the same commit message.

## DCO And Co-Authors

Normal strict whylog validation still expects the whylog trailer set for a structured commit.
However:

- DCO and co-author footers are not treated as unknown trailers
- authorship footers do not trigger the default PII warning
- authorship footers are still scanned for secrets and other suspicious token-like content
- staged rollout mode can skip commits that only contain those foreign footers

## Merge And Autosquash Policies

whylog treats these commit kinds specially:

- merge commits
- revert commits
- reference-format revert commits that keep the canonical `This reverts commit ...` body line
- `fixup!` commits
- `squash!` commits
- GitHub-style squash-merge summary commits

Policy:

- if they do not contain whylog trailers, they are allowed through validation
- if they do contain whylog trailers, those trailers are validated normally
- the commit-msg hook also checks Git state files such as `MERGE_HEAD` and `REVERT_HEAD`, so custom merge/revert summaries are not blocked when Git is actively performing those workflows

This keeps standard Git automation from being blocked while still enforcing whylog when a commit claims to carry whylog context.

## Staged Rollout For Existing Repositories

Use staged validation first:

```bash
whylog validate --range main..HEAD --skip-unstructured --strict
```

`--skip-unstructured` skips commits that do not contain whylog trailers.
It does not skip malformed whylog commits.

Practical rollout:

1. Start with `--skip-unstructured` on PR validation.
2. Require `whylog commit -i` or `whylog commit --from-json` for new work.
3. Remove `--skip-unstructured` once new commits are consistently structured.

## Trusted Automation Bots

The generated `validate-whylog` GitHub Action defaults to a trusted automation carve-out for:

- `dependabot[bot]`
- `app/dependabot`
- `renovate[bot]`

Policy:

- human-authored commits stay on strict whylog validation by default
- the trusted bot list is matched against GitHub logins, not git author names
- bot-authored commits are skipped from strict whylog message validation only when the action resolves the commit's GitHub author or committer login into that trusted list
- on push events, commits already associated with a merged pull request are also skipped so repositories can use merge commits or squash merges without re-breaking CI after PR checks passed
- non-bot commits in the same range are still validated
- repositories should keep normal CI, security checks, and human merge review for bot PRs

For that merge-aware push behavior, workflows that use the generated action should grant `pull-requests: read` alongside `contents: read`. If the permission is unavailable, the action falls back to strict validation for those commits instead of failing on the GitHub API lookup.

If your repository uses a different trusted bot, extend the action input:

```yaml
- uses: ./.github/actions/validate-whylog
  with:
    trusted-bot-authors: |
      dependabot[bot]
      app/dependabot
      renovate[bot]
      my-custom-bot[bot]
```

If a repository wants strict whylog validation for PR title and body too, it can opt in explicitly:

```yaml
- uses: ./.github/actions/validate-whylog
  with:
    validate-pr-metadata: "true"
```

This keeps dependency and automation PRs flowing without forcing every adopter repository to replace a normal OSS pull request template.

## Lore-id Across History Rewrites

- amend, rebase, cherry-pick with the same decision: keep the `Lore-id`
- squash or meaningful rewrite: mint a new `Lore-id`
- replacement decision: link with `Supersedes`
- dependency: link with `Depends-on`
- loose adjacency: link with `Related`
