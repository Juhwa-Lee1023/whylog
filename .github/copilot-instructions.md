# whylog repository instructions

- Check decision context first with `whylog context <path>`.
- Use `whylog why <path:line>` for location-level rationale.
- Use `whylog search <query>` before guessing a path.
- Preserve `Constraint`, `Rejected`, and `Directive` trailers when making changes.
- Use `whylog commit` to write structured commit messages.
- Run `whylog validate` before finalizing a commit.
- Never put secrets, tokens, or internal URLs into commit messages.
