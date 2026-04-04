import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { test } from "node:test";

import { validateMessage } from "../../src/validation/validate.js";
import { withTempDir } from "../helpers/temp.js";
import { makeDecisionRecord } from "../helpers/decision.js";

test("accepts a valid whylog message", async () => {
  const message = [
    "feat(core): add structured context",
    "",
    "This explains the decision for future contributors.",
    "",
    "Lore-id: abc123def4",
    "Constraint: Must remain Git-only",
    "Rejected: Add a server",
    "Confidence: medium",
    "Scope-risk: low",
    "Reversibility: clean",
    "Directive: Revisit after rollout",
    "Tested: Unit tests",
    "Not-tested: Large repo migration",
    "",
  ].join("\n");

  const result = await validateMessage({
    cwd: process.cwd(),
    message,
    index: {
      byId: new Map(),
      records: [],
      relationEdges: [],
    },
  });

  assert.equal(result.ok, true);
  assert.equal(result.findings.length, 0);
});

test("allows related lore ids that are declared in the same validated range", async () => {
  const result = await validateMessage({
    cwd: process.cwd(),
    strict: true,
    knownLoreIds: ["def456abc9"],
    message: [
      "fix(validate): keep same-range references self-contained",
      "",
      "This should validate when the referenced Lore-id is introduced by another commit in the same checked range.",
      "",
      "Lore-id: abc123def4",
      "Constraint: Must keep strict range validation self-contained",
      "Rejected: Relax all relation checks in strict mode",
      "Confidence: medium",
      "Scope-risk: low",
      "Reversibility: clean",
      "Directive: Revisit if range validation starts streaming commits incrementally",
      "Tested: Unit tests",
      "Related: def456abc9",
      "",
    ].join("\n"),
    index: {
      byId: new Map(),
      records: [],
      relationEdges: [],
    },
  });

  assert.equal(result.ok, true);
  assert.equal(result.findings.some((finding) => finding.code === "relation.missing-reference"), false);
});

test("flags protocol and security problems", async () => {
  const record = makeDecisionRecord({ loreId: "deadbeef01" });
  const result = await validateMessage({
    cwd: process.cwd(),
    message: [
      "feat(core): add structured context",
      "",
      "This includes a token ghp_abcdefghijklmnopqrstuvwxyz1234 and an internal URL https://api.internal.local.",
      "",
      "Lore-id: deadbeef01",
      "Lore-id: deadbeef01",
      "Confidence: low",
      "Scope-risk: medium",
      "Reversibility: clean",
      "Supersedes: deadbeef01",
      "Tested: Unit tests",
      "",
    ].join("\n"),
    index: {
      byId: new Map([[record.loreId!, record]]),
      records: [record],
      relationEdges: [],
    },
  });

  assert.equal(result.ok, false);
  assert.ok(result.findings.some((finding) => finding.code === "protocol.duplicate-singleton"));
  assert.ok(result.findings.some((finding) => finding.code === "relation.self-supersedes"));
  assert.ok(result.findings.some((finding) => finding.code === "secret.github-token"));
  assert.ok(result.findings.some((finding) => finding.code === "security.internal-url"));
});

test("flags missing divider before trailer block", async () => {
  const result = await validateMessage({
    cwd: process.cwd(),
    message: [
      "feat(core): divider regression",
      "",
      "Body text without a separating blank line before trailers.",
      "Lore-id: abc123def4",
      "Constraint: Must remain Git-only",
      "Confidence: medium",
      "Scope-risk: low",
      "Reversibility: clean",
      "Tested: Unit tests",
      "",
    ].join("\n"),
    index: {
      byId: new Map(),
      records: [],
      relationEdges: [],
    },
  });

  assert.equal(result.ok, false);
  assert.ok(result.findings.some((finding) => finding.code === "format.missing-divider"));
});

test("does not require git history when the message has no relation trailers", async () => {
  await withTempDir("whylog-validation-no-git", async (dir) => {
    const result = await validateMessage({
      cwd: dir,
      message: [
        "feat(core): validate lazily",
        "",
        "This message should validate without opening git history.",
        "",
        "Lore-id: abc123def4",
        "Constraint: Must stay local-only",
        "Confidence: medium",
        "Scope-risk: low",
        "Reversibility: clean",
        "Tested: Unit tests",
        "",
      ].join("\n"),
    });

    assert.equal(result.ok, true);
  });
});

test("does not require git history when relation trailers are satisfied by known lore ids", async () => {
  await withTempDir("whylog-validation-known-refs", async (dir) => {
    const result = await validateMessage({
      cwd: dir,
      strict: true,
      knownLoreIds: ["def456abc9"],
      message: [
        "fix(validate): keep range validation self-contained",
        "",
        "This should validate without opening repository history when the reference is already known from the same batch.",
        "",
        "Lore-id: abc123def4",
        "Constraint: Must keep strict validation self-contained",
        "Confidence: medium",
        "Scope-risk: low",
        "Reversibility: clean",
        "Tested: Unit tests",
        "Related: def456abc9",
        "",
      ].join("\n"),
    });

    assert.equal(result.ok, true);
  });
});

test("allows common Git-compatible foreign trailers", async () => {
  const result = await validateMessage({
    cwd: process.cwd(),
    message: [
      "feat(core): keep Git workflows compatible",
      "",
      "This keeps whylog validation compatible with common Git footers.",
      "",
      "Lore-id: abc123def4",
      "Constraint: Must stay Git-native",
      "Confidence: medium",
      "Scope-risk: low",
      "Reversibility: clean",
      "Tested: Unit tests",
      "Signed-off-by: Example Dev <dev@example.com>",
      "Co-authored-by: Pair Dev <pair@example.com>",
      "Reviewed-by: Reviewer Dev <reviewer@example.com>",
      "Acked-by: Approver Dev <approver@example.com>",
      "BREAKING CHANGE: users must re-run init",
      "",
    ].join("\n"),
  });

  assert.equal(result.ok, true);
  assert.equal(result.findings.some((finding) => finding.code === "protocol.unknown-trailer"), false);
  assert.equal(result.findings.some((finding) => finding.code === "pii.email"), false);
});

test("allows merge, revert, and autosquash commit messages without whylog trailers", async () => {
  for (const message of [
    "Merge branch 'feature'\n",
    [
      "Revert \"feat(core): add context\"",
      "",
      "This reverts commit deadbeefdeadbeefdeadbeefdeadbeefdeadbeef.",
      "",
    ].join("\n"),
    "fixup! feat(core): add context\n",
    "squash! feat(core): add context\n",
  ]) {
    const result = await validateMessage({
      cwd: process.cwd(),
      message,
    });
    assert.equal(result.ok, true);
    assert.equal(result.findings.some((finding) => finding.code === "protocol.missing-lore-id"), false);
  }
});

test("allows reference-format revert bodies without whylog trailers", async () => {
  const result = await validateMessage({
    cwd: process.cwd(),
    message: [
      "roll back unstable merge",
      "",
      "This reverts commit deadbeef (feat(core): add context, 2026-04-01).",
      "",
    ].join("\n"),
  });

  assert.equal(result.ok, true);
  assert.equal(result.findings.some((finding) => finding.code === "protocol.missing-lore-id"), false);
});

test("does not treat incidental body mentions as a revert bypass", async () => {
  const result = await validateMessage({
    cwd: process.cwd(),
    message: [
      "feat(core): keep revert detection strict",
      "",
      "We may still need to refer to an earlier rollback in the explanation.",
      "This reverts commit deadbeefdeadbeefdeadbeefdeadbeefdeadbeef.",
      "",
    ].join("\n"),
  });

  assert.equal(result.ok, false);
  assert.ok(result.findings.some((finding) => finding.code === "protocol.missing-lore-id"));
});

test("allows GitHub-style squash merge summaries without whylog trailers", async () => {
  const result = await validateMessage({
    cwd: process.cwd(),
    message: [
      "[codex] Roll up adoption fixes (#42)",
      "",
      "* feat(adoption): harden rollout",
      "* fix(review): tighten validation scaffolds",
      "",
    ].join("\n"),
  });

  assert.equal(result.ok, true);
  assert.equal(result.findings.some((finding) => finding.code === "protocol.missing-lore-id"), false);
});

test("does not flag git-like hashes as generic high-entropy secrets", async () => {
  const result = await validateMessage({
    cwd: process.cwd(),
    message: [
      "fix(review): clarify dirty blame handling",
      "",
      "This explains why line-aware queries should not fall through to 0000000000000000000000000000000000000000.",
      "",
      "Lore-id: abc123def4",
      "Constraint: Must stay Git-native",
      "Confidence: medium",
      "Scope-risk: low",
      "Reversibility: clean",
      "Tested: Unit tests",
      "",
    ].join("\n"),
  });

  assert.equal(result.findings.some((finding) => finding.code === "security.high-entropy"), false);
});

test("still scans authorship trailers for secrets", async () => {
  const result = await validateMessage({
    cwd: process.cwd(),
    message: [
      "feat(core): keep footer scanning conservative",
      "",
      "This keeps DCO-compatible trailers from suppressing real secret detection.",
      "",
      "Lore-id: abc123def4",
      "Constraint: Must stay Git-native",
      "Confidence: medium",
      "Scope-risk: low",
      "Reversibility: clean",
      "Tested: Unit tests",
      "Signed-off-by: Example Dev <dev@example.com> token=ghp_abcdefghijklmnopqrstuvwxyz1234",
      "",
    ].join("\n"),
  });

  assert.equal(result.ok, false);
  assert.ok(result.findings.some((finding) => finding.code === "secret.github-token"));
  assert.equal(result.findings.some((finding) => finding.code === "pii.email"), false);
});

test("enforces configured idLength for new message validation by default", async () => {
  await withTempDir("whylog-validation-configured-id", async (dir) => {
    await mkdir(`${dir}/.whylog`, { recursive: true });
    await writeFile(
      `${dir}/.whylog/config.json`,
      JSON.stringify({ version: 1, idLength: 12 }, null, 2),
      "utf8",
    );

    const result = await validateMessage({
      cwd: dir,
      message: [
        "feat(core): enforce configured id length",
        "",
        "This should fail for a new message because the repo policy expects 12 characters.",
        "",
        "Lore-id: abc123def4",
        "Constraint: Must keep id generation consistent",
        "Confidence: medium",
        "Scope-risk: low",
        "Reversibility: clean",
        "Tested: Unit tests",
        "",
      ].join("\n"),
    });

    assert.equal(result.ok, false);
    assert.ok(result.findings.some((finding) => finding.code === "protocol.unexpected-lore-id-length"));
  });
});

test("history validation can opt out of exact configured idLength enforcement", async () => {
  await withTempDir("whylog-validation-history-id", async (dir) => {
    await mkdir(`${dir}/.whylog`, { recursive: true });
    await writeFile(
      `${dir}/.whylog/config.json`,
      JSON.stringify({ version: 1, idLength: 12 }, null, 2),
      "utf8",
    );

    const result = await validateMessage({
      cwd: dir,
      enforceConfiguredIdLength: false,
      message: [
        "feat(core): preserve historical id compatibility",
        "",
        "This should still validate because history mode accepts older supported lengths.",
        "",
        "Lore-id: abc123def4",
        "Constraint: Must keep migration-compatible history validation",
        "Confidence: medium",
        "Scope-risk: low",
        "Reversibility: clean",
        "Tested: Unit tests",
        "",
      ].join("\n"),
    });

    assert.equal(result.ok, true);
  });
});
