# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

- Prepared the repository for the first public open-source CLI release of `whylog`.
- Added contributor-facing release hygiene commands, issue templates, PR template, release docs, and tag validation workflow.
- Added trusted automation bot carve-outs to the reusable `validate-whylog` action and documented the recommended bot policy for adopter repositories.
- Added grouped Dependabot automation for `npm` and GitHub Actions, enabled Dependabot alerts, and added a CodeQL workflow for repository security scanning.

## [0.2.0] - Planned minor release

- enforced strict whylog commit validation for pushed ranges and pull request commit ranges in GitHub Actions
- enforced whylog-style PR title/body validation through the reusable `validate-whylog` action and PR template
- added `prepublishOnly` release gating so `npm publish` must pass `pr:check` first
- hardened `pack:smoke` against nested npm lifecycle dry-run behavior and direct CLI execution issues
- normalized package lock metadata and updated release docs/templates for the `0.2.0` target
