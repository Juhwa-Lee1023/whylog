import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";

test("github workflows enforce strict whylog commit and PR message policy", async () => {
  const repoRoot = process.cwd();
  const ciWorkflow = await readFile(path.join(repoRoot, ".github/workflows/ci.yml"), "utf8");
  const validationWorkflow = await readFile(path.join(repoRoot, ".github/workflows/validate-whylog.yml"), "utf8");
  const action = await readFile(path.join(repoRoot, ".github/actions/validate-whylog/action.yml"), "utf8");
  const prTemplate = await readFile(path.join(repoRoot, ".github/pull_request_template.md"), "utf8");

  assert.match(ciWorkflow, /uses:\s+\.\/\.github\/actions\/validate-whylog/);
  assert.match(validationWorkflow, /uses:\s+\.\/\.github\/actions\/validate-whylog/);

  assert.match(action, /PR_TITLE/);
  assert.match(action, /PR_BODY/);
  assert.match(action, /node \.\/dist\/bin\/whylog\.js/);
  assert.match(action, /temp_dir="\$\(mktemp -d\)"/);
  assert.match(action, /npm exec --yes --package='whylog' -- whylog/);
  assert.match(action, /--message-file "\$pr_message_file" --strict/);
  assert.match(action, /--range "\$PR_BASE_SHA\.\.\$PR_HEAD_SHA" --strict/);
  assert.match(action, /--range "\$PUSH_BEFORE_SHA\.\.\$PUSH_AFTER_SHA" --strict/);
  assert.doesNotMatch(action, /--skip-unstructured/);

  for (const requiredLine of [
    "Lore-id:",
    "Constraint:",
    "Rejected:",
    "Directive:",
    "Tested:",
    "Not-tested:",
    "Confidence: medium",
    "Scope-risk: medium",
    "Reversibility: clean",
  ]) {
    assert.match(prTemplate, new RegExp(requiredLine.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});
