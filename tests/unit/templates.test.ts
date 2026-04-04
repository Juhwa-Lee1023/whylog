import assert from "node:assert/strict";
import { test } from "node:test";

import {
  renderActionReadme,
  renderCommitMsgHook,
  renderCompositeAction,
  renderWorkflowSample,
} from "../../src/templates/index.js";

test("workflow sample delegates validation to the local action without requiring npm install steps", () => {
  const workflow = renderWorkflowSample({ installSpec: "git+https://example.com/acme/whylog.git#main" });
  assert.ok(workflow.includes("uses: ./.github/actions/validate-whylog"));
  assert.ok(workflow.includes("pull-requests: read"));
  assert.equal(workflow.includes("npm ci"), false);
  assert.equal(workflow.includes("npm run build"), false);
  assert.equal(workflow.includes("--skip-unstructured"), false);
  assert.equal(workflow.includes("node dist/src/bin/whylog.js"), false);
});

test("composite action prefers local install and tracked dist before isolated package fetch", () => {
  const action = renderCompositeAction({ installSpec: "git+https://example.com/acme/whylog.git#main" });
  assert.ok(action.includes("./node_modules/.bin/whylog"));
  assert.ok(action.includes("node ./dist/bin/whylog.js"));
  assert.ok(action.includes("validate-pr-metadata:"));
  assert.ok(action.includes("trusted-bot-authors:"));
  assert.ok(action.includes("GITHUB_API_URL"));
  assert.ok(action.includes("GITHUB_REPOSITORY"));
  assert.ok(action.includes("GITHUB_TOKEN"));
  assert.ok(action.includes("PR_AUTHOR_LOGIN"));
  assert.ok(action.includes("PR_TITLE"));
  assert.ok(action.includes("PR_BODY"));
  assert.ok(action.includes("VALIDATE_PR_METADATA"));
  assert.ok(action.includes("read_commit_github_login"));
  assert.ok(action.includes("read_commit_associated_pulls"));
  assert.ok(action.includes("read_commit_merged_pr_number"));
  assert.ok(action.includes("collect_skipped_revs_in_range"));
  assert.ok(action.includes("warn_pr_lookup_unavailable"));
  assert.ok(action.includes("Grant pull-requests: read to enable merge-aware push validation"));
  assert.ok(action.includes("--skip-revs-file \"$skipped_revs_file\""));
  assert.ok(action.includes("Skipping whylog PR title/body validation because validate-pr-metadata is disabled"));
  assert.ok(action.includes("Skipping whylog PR title/body validation for trusted automation author"));
  assert.ok(action.includes("already covered by merged PR"));
  assert.ok(action.includes("dependabot[bot]"));
  assert.ok(action.includes("app/dependabot"));
  assert.ok(action.includes("renovate[bot]"));
  assert.ok(action.includes("GitHub logins"));
  assert.ok(action.includes("--message-file \"$pr_message_file\" --strict"));
  assert.ok(action.includes("--range \"$PR_BASE_SHA..$PR_HEAD_SHA\" --strict"));
  assert.ok(action.includes("--range \"$PUSH_BEFORE_SHA..$PUSH_AFTER_SHA\" --strict"));
  assert.ok(action.includes("temp_dir=\"$(mktemp -d)\""));
  assert.ok(action.includes("npm exec --yes --package='git+https://example.com/acme/whylog.git#main' -- whylog"));
  assert.equal(action.includes("--skip-unstructured"), false);
  assert.equal(action.includes("node dist/src/bin/whylog.js"), false);
});

test("hook template prefers local install and only uses fallback after probing it", () => {
  const hook = renderCommitMsgHook({
    fallbackCommand: "'/tmp/whylog-node' '/tmp/whylog.js'",
    installSpec: "git+https://example.com/acme/whylog.git#main",
  });
  assert.ok(hook.includes("if [ -x \"./node_modules/.bin/whylog\" ]; then"));
  assert.ok(hook.includes("if '/tmp/whylog-node' '/tmp/whylog.js' help >/dev/null 2>&1; then"));
  assert.ok(hook.includes("npx --yes --package='git+https://example.com/acme/whylog.git#main' whylog __hook commit-msg"));
});

test("action readme documents the trusted automation bot carve-out", () => {
  const readme = renderActionReadme();
  assert.ok(readme.includes("dependabot[bot]"));
  assert.ok(readme.includes("app/dependabot"));
  assert.ok(readme.includes("renovate[bot]"));
  assert.ok(readme.includes("validate-pr-metadata"));
  assert.ok(readme.includes("trusted-bot-authors"));
  assert.ok(readme.includes("GitHub logins"));
  assert.ok(readme.includes("merged pull request"));
  assert.ok(readme.includes("pull-requests: read"));
});
