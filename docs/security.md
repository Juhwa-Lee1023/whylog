# Security

whylog makes commit messages more expressive.
That is useful, but it also increases the chance that sensitive material leaks into long-lived history.

## What Not To Put In Commit Messages

- tokens or API keys
- private key blocks
- internal hostnames or URLs
- passwords or secrets
- customer names or identifiers that should not leave the team
- internal incident details that should stay private

## Local Validation

`whylog validate` includes guardrails for:

- secret-like strings
- private key headers
- internal URL patterns
- email and phone-like strings
- configured blocked patterns

Common Git-compatible authorship trailers such as `Signed-off-by` stay compatible with validation, but they are still scanned for secrets.
whylog suppresses the routine PII-style noise from those trailers without turning them into a blind spot for tokens or credentials.

Treat those findings as a safety net, not as a guarantee.

## GitHub Push Protection

For public repositories, enable GitHub push protection and secret scanning.
For private repositories, enable them where policy allows.

Use custom patterns when your organization has its own token or host naming conventions.
That helps catch values that generic scanners might miss.

## Why Local Checks and Push Protection Both Matter

- local validation is fast and catches problems early
- push protection is the last line of defense
- the two checks protect different stages of the workflow

## GitHub Actions Hardening

The sample workflow uses minimal permissions:

- `contents: read`

Keep any additional permissions narrow and explicit.

When you add third-party actions, pin them to a full commit SHA.
Tags such as `v4` are convenient, but SHA pinning is the safer default for security-sensitive repos.

Practical strategy:

- use tags during early experimentation only if your team accepts the risk
- switch to full SHAs for stable workflows
- document the pinned revision in the workflow file or nearby README

## Recommended GitHub Automation

For public GitHub repositories, the practical baseline is:

- Dependabot version updates for `npm` and `github-actions`
- Dependabot alerts for vulnerable dependencies
- CodeQL scanning for JavaScript, TypeScript, and GitHub Actions

That setup complements whylog's trusted bot carve-out:

- automation PRs can bypass whylog-formatted bot metadata
- human-authored commits and PR messages still stay on strict whylog validation
- CI, code scanning, and security alerts continue to gate risky changes
