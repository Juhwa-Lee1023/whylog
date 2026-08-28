# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

- added a durable maintainer/agent handoff covering architecture, product
  contracts, release operations, open dependency work, and credential rotation
- refreshed the original clean-repository creation report with the current
  public repository and npm release state

## [0.5.0] - OSS adopter release

- switched the default pull request template to a conventional OSS format
- made PR title/body whylog validation opt-in through `validate-pr-metadata`
- kept strict whylog validation focused on commit history by default for adopter repositories

## [0.4.0] - Planned minor release

- enforced strict whylog commit validation for pushed ranges and pull request commit ranges in GitHub Actions
- enforced whylog-style PR title/body validation through the reusable `validate-whylog` action and PR template
- added `prepublishOnly` release gating so `npm publish` must pass `pr:check` first
- hardened `pack:smoke` against nested npm lifecycle dry-run behavior and direct CLI execution issues
- normalized package lock metadata and updated release docs/templates for the `0.4.0` target
