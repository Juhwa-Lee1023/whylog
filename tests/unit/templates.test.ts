import assert from "node:assert/strict";
import { test } from "node:test";

import { renderCommitMsgHook, renderCompositeAction, renderWorkflowSample } from "../../src/templates/index.js";

test("workflow sample prefers a local install and falls back to staged validation", () => {
  const workflow = renderWorkflowSample({ installSpec: "git+https://example.com/acme/whylog.git#main" });
  assert.ok(workflow.includes("./node_modules/.bin/whylog"));
  assert.ok(workflow.includes("--skip-unstructured"));
  assert.ok(workflow.includes("npx --yes --package='git+https://example.com/acme/whylog.git#main' whylog"));
  assert.equal(workflow.includes("eval "), false);
  assert.equal(workflow.includes("node dist/src/bin/whylog.js"), false);
});

test("composite action uses local install or on-demand package fetch", () => {
  const action = renderCompositeAction({ installSpec: "git+https://example.com/acme/whylog.git#main" });
  assert.ok(action.includes("./node_modules/.bin/whylog"));
  assert.ok(action.includes("--skip-unstructured"));
  assert.ok(action.includes("npx --yes --package='git+https://example.com/acme/whylog.git#main' whylog"));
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
