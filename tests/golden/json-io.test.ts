import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";

import { buildDecisionInput, serializeDecision } from "../../src/protocol/message.js";
import { initGitRepo, runGit, runWhylog, writeText } from "../helpers/git.js";
import { withTempDir } from "../helpers/temp.js";

test("whylog commit --from-json --print-only emits a stable commit message", async () => {
  const fixturePath = path.resolve(process.cwd(), "tests/fixtures/decision-input.json");
  const expectedInput = buildDecisionInput(JSON.parse(await readFile(fixturePath, "utf8")) as never);
  const expectedMessage = serializeDecision(expectedInput);

  await withTempDir("whylog-golden", async (dir) => {
    await initGitRepo(dir);
    runGit(dir, ["commit", "--allow-empty", "-m", "chore: bootstrap repo"]);
    const inputPath = path.join(dir, "decision-input.json");
    await writeText(inputPath, await readFile(fixturePath, "utf8"));

    const result = runWhylog(dir, ["commit", "--from-json", inputPath, "--print-only"]);
    assert.equal(result.status, 0);
    assert.equal(result.stdout, expectedMessage);
    assert.equal(result.stderr, "");
  });
});

test("whylog validate --message-file --json returns normalized JSON", async () => {
  const message = serializeDecision(
    buildDecisionInput({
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
      loreId: "abc123def4",
    }),
  );

  await withTempDir("whylog-validate", async (dir) => {
    await initGitRepo(dir);
    runGit(dir, ["commit", "--allow-empty", "-m", "chore: bootstrap repo"]);
    const messagePath = path.join(dir, "message.txt");
    await writeText(messagePath, message);

    const result = runWhylog(dir, ["validate", "--message-file", messagePath, "--json"]);
    assert.equal(result.status, 0);

    const parsed = JSON.parse(result.stdout) as {
      ok: boolean;
      findings: Array<{ level: string; code: string }>;
      mode: string;
    };
    assert.equal(parsed.ok, true);
    assert.equal(parsed.mode, "warn");
    assert.deepEqual(parsed.findings, []);
  });
});
