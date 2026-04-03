import assert from "node:assert/strict";
import { test } from "node:test";

import { buildDecisionInput, generateLoreId, parseTrailers, serializeDecision, splitCommitMessage, isKnownEnumValue, isValidLoreId } from "../../src/protocol/message.js";
import { makeDecisionRecord } from "../helpers/decision.js";

test("serializes and parses a decision message round trip", async () => {
  const input = buildDecisionInput({
    title: "feat(core): add structured context",
    why: "This records the decision context for future agents.",
    constraints: ["Must remain Git-only"],
    rejected: ["Add a server"],
    directives: ["Revisit after rollout"],
    tested: ["Unit tests"],
    notTested: ["Large repo migration"],
    confidence: "medium",
    scopeRisk: "low",
    reversibility: "clean",
    supersedes: ["def456abc9"],
    dependsOn: ["fedcba9876"],
    related: ["123abc456d"],
    loreId: "abc123def4",
  });

  const message = serializeDecision(input);
  assert.equal(
    message,
    [
      "feat(core): add structured context",
      "",
      "This records the decision context for future agents.",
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
      "Supersedes: def456abc9",
      "Depends-on: fedcba9876",
      "Related: 123abc456d",
      "",
    ].join("\n"),
  );

  const parts = splitCommitMessage(message);
  assert.equal(parts.subject, "feat(core): add structured context");
  assert.equal(parts.body, "This records the decision context for future agents.");
  assert.deepEqual(parts.trailerLines, [
    "Lore-id: abc123def4",
    "Constraint: Must remain Git-only",
    "Rejected: Add a server",
    "Confidence: medium",
    "Scope-risk: low",
    "Reversibility: clean",
    "Directive: Revisit after rollout",
    "Tested: Unit tests",
    "Not-tested: Large repo migration",
    "Supersedes: def456abc9",
    "Depends-on: fedcba9876",
    "Related: 123abc456d",
  ]);

  const trailers = await parseTrailers(message);
  assert.equal(trailers.loreId, "abc123def4");
  assert.deepEqual(trailers.constraints, ["Must remain Git-only"]);
  assert.deepEqual(trailers.rejected, ["Add a server"]);
  assert.deepEqual(trailers.directives, ["Revisit after rollout"]);
  assert.deepEqual(trailers.tested, ["Unit tests"]);
  assert.deepEqual(trailers.notTested, ["Large repo migration"]);
  assert.deepEqual(trailers.supersedes, ["def456abc9"]);
  assert.deepEqual(trailers.dependsOn, ["fedcba9876"]);
  assert.deepEqual(trailers.related, ["123abc456d"]);
});

test("generates and validates lore ids and enums", () => {
  const id = generateLoreId();
  assert.equal(id.length, 10);
  assert.ok(isValidLoreId(id));
  assert.ok(isKnownEnumValue("confidence", "low"));
  assert.ok(isKnownEnumValue("scopeRisk", "medium"));
  assert.ok(isKnownEnumValue("reversibility", "hard"));
  assert.ok(!isKnownEnumValue("confidence", "very-high"));
});

test("buildDecisionInput trims and fills defaults", () => {
  const input = buildDecisionInput({
    title: "  feat(core): trim me  ",
    why: "  keep the repository local-only  ",
  });
  assert.equal(input.title, "feat(core): trim me");
  assert.equal(input.why, "keep the repository local-only");
  assert.equal(input.confidence, "medium");
  assert.equal(input.scopeRisk, "medium");
  assert.equal(input.reversibility, "clean");
  assert.deepEqual(input.constraints, []);
});

test("parses whylog and foreign trailers together", async () => {
  const trailers = await parseTrailers([
    "feat(core): keep trailer parsing Git-native",
    "",
    "This ensures Git-compatible footers can coexist with whylog trailers.",
    "",
    "Lore-id: abc123def4",
    "Constraint: Must stay Git-native",
    "Confidence: medium",
    "Scope-risk: low",
    "Reversibility: clean",
    "Tested: Unit tests",
    "Signed-off-by: Example Dev <dev@example.com>",
    "Co-authored-by: Pair Dev <pair@example.com>",
    "BREAKING CHANGE: downstream users must rerun init",
    "",
  ].join("\n"));

  assert.equal(trailers.loreId, "abc123def4");
  assert.deepEqual(
    trailers.foreignTrailers.map((entry) => entry.key),
    ["Signed-off-by", "Co-authored-by", "BREAKING CHANGE"],
  );
  assert.deepEqual(trailers.breakingChanges, ["downstream users must rerun init"]);
});

test("serializeDecision omits Lore-id when it is missing", () => {
  const message = serializeDecision(
    buildDecisionInput({
      title: "feat(core): omit empty lore id",
      why: "This keeps serializer output parseable even before ids are assigned.",
      constraints: ["Must stay parseable"],
      rejected: [],
      directives: [],
      tested: ["Unit tests"],
      notTested: [],
    }),
  );
  assert.equal(message.includes("Lore-id:"), false);
});

test("makeDecisionRecord helper produces a useful default record", () => {
  const record = makeDecisionRecord();
  assert.equal(record.loreId, "abc123def4");
  assert.equal(record.trailers.constraints[0], "Must keep Git-only behavior");
});
