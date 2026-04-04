import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";

test("github workflows enforce strict whylog commit policy for humans and carve out trusted automation bots", async () => {
  const repoRoot = process.cwd();
  const ciWorkflow = await readFile(path.join(repoRoot, ".github/workflows/ci.yml"), "utf8");
  const codeqlWorkflow = await readFile(path.join(repoRoot, ".github/workflows/codeql.yml"), "utf8");
  const dependabotConfig = await readFile(path.join(repoRoot, ".github/dependabot.yml"), "utf8");
  const validationWorkflow = await readFile(path.join(repoRoot, ".github/workflows/validate-whylog.yml"), "utf8");
  const action = await readFile(path.join(repoRoot, ".github/actions/validate-whylog/action.yml"), "utf8");
  const prTemplate = await readFile(path.join(repoRoot, ".github/pull_request_template.md"), "utf8");

  assert.match(ciWorkflow, /uses:\s+\.\/\.github\/actions\/validate-whylog/);
  assert.match(validationWorkflow, /uses:\s+\.\/\.github\/actions\/validate-whylog/);
  assert.match(ciWorkflow, /pull-requests:\s+read/);
  assert.match(validationWorkflow, /pull-requests:\s+read/);

  assert.match(action, /validate-pr-metadata:/);
  assert.match(action, /default:\s+"false"/);
  assert.match(action, /PR_TITLE/);
  assert.match(action, /PR_BODY/);
  assert.match(action, /PR_AUTHOR_LOGIN/);
  assert.match(action, /VALIDATE_PR_METADATA/);
  assert.match(action, /GITHUB_API_URL/);
  assert.match(action, /GITHUB_REPOSITORY/);
  assert.match(action, /GITHUB_TOKEN/);
  assert.match(action, /trusted-bot-authors:/);
  assert.match(action, /node \.\/dist\/bin\/whylog\.js/);
  assert.match(action, /temp_dir="\$\(mktemp -d\)"/);
  assert.match(action, /npm exec --yes --package='whylog' -- whylog/);
  assert.match(action, /read_commit_github_login/);
  assert.match(action, /read_commit_associated_pulls/);
  assert.match(action, /read_commit_merged_pr_number/);
  assert.match(action, /collect_skipped_revs_in_range/);
  assert.match(action, /repos\/\$GITHUB_REPOSITORY\/commits\/\$rev\/pulls/);
  assert.match(action, /already covered by merged PR/);
  assert.match(action, /warn_pr_lookup_unavailable/);
  assert.match(action, /Grant pull-requests: read to enable merge-aware push validation/);
  assert.match(action, /--skip-revs-file "\$skipped_revs_file"/);
  assert.match(action, /Skipping whylog PR title\/body validation because validate-pr-metadata is disabled/);
  assert.match(action, /Skipping whylog PR title\/body validation for trusted automation author/);
  assert.match(action, /dependabot\[bot\]/);
  assert.match(action, /app\/dependabot/);
  assert.match(action, /renovate\[bot\]/);
  assert.match(action, /--message-file "\$pr_message_file" --strict/);
  assert.match(action, /--range "\$PR_BASE_SHA\.\.\$PR_HEAD_SHA" --strict/);
  assert.match(action, /--range "\$PUSH_BEFORE_SHA\.\.\$PUSH_AFTER_SHA" --strict/);
  assert.doesNotMatch(action, /--skip-unstructured/);

  assert.match(codeqlWorkflow, /actions\/checkout@de0fac2e4500dabe0009e67214ff5f5447ce83dd/);
  assert.match(codeqlWorkflow, /github\/codeql-action\/init@c10b8064de6f491fea524254123dbe5e09572f13/);
  assert.match(codeqlWorkflow, /github\/codeql-action\/analyze@c10b8064de6f491fea524254123dbe5e09572f13/);
  assert.match(codeqlWorkflow, /javascript-typescript/);
  assert.match(codeqlWorkflow, /actions/);
  assert.match(codeqlWorkflow, /security-events: write/);
  assert.match(codeqlWorkflow, /cron:/);

  assert.match(dependabotConfig, /package-ecosystem: "npm"/);
  assert.match(dependabotConfig, /package-ecosystem: "github-actions"/);
  assert.match(dependabotConfig, /npm-minor-patch/);
  assert.match(dependabotConfig, /npm-security/);
  assert.match(dependabotConfig, /github-actions:/);

  for (const requiredLine of [
    "## Summary",
    "## Testing",
    "## Linked issues",
    "## Checklist",
    "Closes #",
  ]) {
    assert.match(prTemplate, new RegExp(requiredLine.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});
