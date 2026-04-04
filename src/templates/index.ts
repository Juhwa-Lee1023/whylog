import { WHYLOG_MARKER } from "../protocol/constants.js";

interface HookRenderOptions {
  fallbackCommand?: string;
  installSpec?: string;
}

function renderHookBody(hookName: "prepare-commit-msg" | "commit-msg", options: HookRenderOptions): string {
  const localBinary = `if [ -x "./node_modules/.bin/whylog" ]; then
  exec ./node_modules/.bin/whylog __hook ${hookName} "$@"
fi`;
  const globalBinary = `if command -v whylog >/dev/null 2>&1; then
  exec whylog __hook ${hookName} "$@"
fi`;
  const fallback = options.fallbackCommand
    ? `if ${options.fallbackCommand} help >/dev/null 2>&1; then
  exec ${options.fallbackCommand} __hook ${hookName} "$@"
fi`
    : "";
  const remoteBinary = options.installSpec
    ? `if command -v npx >/dev/null 2>&1; then
  exec npx --yes --package='${options.installSpec}' whylog __hook ${hookName} "$@"
fi`
    : "";
  return `${WHYLOG_MARKER}
${localBinary}
${globalBinary}
${fallback}
${remoteBinary}
echo "whylog is not installed or not on PATH" >&2
exit 1
`;
}

export function renderPrepareCommitMsgHook(options: HookRenderOptions = {}): string {
  return `#!/bin/sh
${renderHookBody("prepare-commit-msg", options)}
`;
}

export function renderCommitMsgHook(options: HookRenderOptions = {}): string {
  return `#!/bin/sh
${renderHookBody("commit-msg", options)}
`;
}

export function renderPrepareSeed(): string {
  return `# whylog commit template
# Use whylog commit -i for the guided path.
#
# Why this change exists:
#
# Lore-id: 0123456789
# Constraint:
# Rejected:
# Confidence: medium
# Scope-risk: medium
# Reversibility: clean
# Directive:
# Tested:
# Not-tested:
`;
}

export function renderClaudeInstructions(): string {
  return `# whylog Rules

- Before editing, inspect relevant decision context with \`whylog context <path>\`.
- Use \`whylog why <path:line>\` when a specific line or symbol needs context.
- Use \`whylog search <query>\` when you do not know the path yet.
- Avoid repeating rejected approaches; check \`whylog rejected <path>\` when unsure.
- Create commits with \`whylog commit -i\` or \`whylog commit --from-json\`.
- Run \`whylog validate\` before proposing a commit.
- Never place secrets, tokens, private endpoints, or internal-only operational details in commit trailers.
`;
}

export function renderCopilotInstructions(): string {
  return `# whylog repository instructions

- Check decision context first with \`whylog context <path>\`.
- If you need a line-level explanation, use \`whylog why <path:line>\`.
- If the path is unknown, search first with \`whylog search <query>\`.
- Preserve \`Constraint\`, \`Rejected\`, and \`Directive\` signals when changing code.
- Use \`whylog commit\` to write structured commit trailers.
- Run \`whylog validate\` before finalizing a commit.
- Do not put secrets, tokens, or internal URLs into commit messages.
`;
}

export function renderCursorRule(): string {
  return `---
description: whylog project rule
alwaysApply: true
---

Before editing, inspect relevant context with \`whylog context <path>\`.
Use \`whylog why <path:line>\` for location-level decisions and \`whylog search <query>\` when the path is unclear.
Avoid previously rejected approaches.
Commit with \`whylog commit\`.
Run \`whylog validate\` before committing.
Never include secrets or internal-only details in trailers.
`;
}

export function renderAgentsInstructions(): string {
  return `# whylog Agent Rules

- Read context before editing: \`whylog context <path>\`
- Use \`whylog why <path:line>\` when a single line or symbol is the question
- Use \`whylog search <query>\` if you do not know which path to inspect yet
- Check rejected paths when revisiting tricky code: \`whylog rejected <path>\`
- Use \`whylog commit\` for structured commit messages
- Run \`whylog validate\` before committing
- Keep secrets, tokens, private endpoints, and personal data out of trailers
`;
}

export function renderWindsurfRule(): string {
  return `# whylog Rule

- Read decision context before editing with \`whylog context <path>\`.
- Use \`whylog why <path:line>\` for a specific location and \`whylog search <query>\` when the path is unknown.
- Re-check rejected options before proposing a new approach.
- Use \`whylog commit\` to record structured why/context trailers.
- Run \`whylog validate\` before final commit.
- Never include secrets, internal URLs, or personal data in commit trailers.
`;
}

export function renderWorkflowSample(options: { installSpec?: string } = {}): string {
  void options;
  return `name: validate-whylog

on:
  pull_request:
  push:
    branches:
      - main

permissions:
  contents: read

jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
      - name: Enforce whylog commit and PR message policy
        uses: ./.github/actions/validate-whylog
`;
}

export function renderCompositeAction(options: { installSpec?: string } = {}): string {
  const installSpec = options.installSpec ? `'${options.installSpec}'` : "'whylog'";
  return `name: validate-whylog
description: Validate commit context and PR descriptions with a local or on-demand whylog CLI

inputs:
  target:
    description: Optional custom validation target flags. When omitted, the action validates PR commit ranges plus PR title/body on pull requests, or the pushed range on push events.
    required: false
    default: ""

runs:
  using: composite
  steps:
    - shell: bash
      env:
        EVENT_NAME: \${{ github.event_name }}
        PR_BASE_SHA: \${{ github.event.pull_request.base.sha }}
        PR_HEAD_SHA: \${{ github.event.pull_request.head.sha }}
        PR_TITLE: \${{ github.event.pull_request.title }}
        PR_BODY: \${{ github.event.pull_request.body }}
        PUSH_BEFORE_SHA: \${{ github.event.before }}
        PUSH_AFTER_SHA: \${{ github.sha }}
      run: |
        set -euo pipefail

        run_whylog() {
          if [ -x ./node_modules/.bin/whylog ]; then
            ./node_modules/.bin/whylog "$@"
            return
          fi
          if [ -f ./dist/bin/whylog.js ]; then
            node ./dist/bin/whylog.js "$@"
            return
          fi
          temp_dir="$(mktemp -d)"
          (
            trap 'rm -rf "$temp_dir"' EXIT
            cd "$temp_dir"
            npm exec --yes --package=${installSpec} -- whylog "$@"
          )
        }

        if [ -n "\${{ inputs.target }}" ]; then
          run_whylog validate \${{ inputs.target }}
          exit 0
        fi

        if [ "\${EVENT_NAME:-}" = "pull_request" ]; then
          run_whylog validate --range "$PR_BASE_SHA..$PR_HEAD_SHA" --strict
          pr_message_file="$(mktemp)"
          trap 'rm -f "$pr_message_file"' EXIT
          printf '%s\n\n%s\n' "$PR_TITLE" "$PR_BODY" > "$pr_message_file"
          run_whylog validate --message-file "$pr_message_file" --strict
          exit 0
        fi

        if [ "\${EVENT_NAME:-}" = "push" ] && [ -n "\${PUSH_BEFORE_SHA:-}" ] && [ "$PUSH_BEFORE_SHA" != "0000000000000000000000000000000000000000" ]; then
          run_whylog validate --range "$PUSH_BEFORE_SHA..$PUSH_AFTER_SHA" --strict
          exit 0
        fi

        run_whylog validate --rev HEAD --strict
`;
}

export function renderActionReadme(): string {
  return `# validate-whylog

Runs \`whylog validate\` using a local install when present, the tracked \`dist\` build when available, or an isolated on-demand package fetch as a last resort.

By default, the action:

- validates every commit in the pull request range with \`--strict\`
- validates the pull request title and body as a whylog-style message
- validates the pushed range on push events, or \`HEAD\` if no before-SHA is available

Set the optional \`target\` input only when you want to override that event-aware default behavior.
`;
}

export function scaffoldInstructionFiles(): Record<string, string> {
  return {
    "CLAUDE.md": renderClaudeInstructions(),
    ".github/copilot-instructions.md": renderCopilotInstructions(),
    ".cursor/rules/whylog.mdc": renderCursorRule(),
    "AGENTS.md": renderAgentsInstructions(),
    ".windsurf/rules/whylog.md": renderWindsurfRule(),
  };
}

export function scaffoldInstructionFilesForTargets(targets: string[]): Record<string, string> {
  const all = scaffoldInstructionFiles();
  const normalized = new Set(targets.map((target) => target.toLowerCase()));
  const selected: Record<string, string> = {};
  if (normalized.has("claude")) {
    selected["CLAUDE.md"] = all["CLAUDE.md"];
  }
  if (normalized.has("copilot")) {
    selected[".github/copilot-instructions.md"] = all[".github/copilot-instructions.md"];
  }
  if (normalized.has("cursor")) {
    selected[".cursor/rules/whylog.mdc"] = all[".cursor/rules/whylog.mdc"];
  }
  if (normalized.has("agents")) {
    selected["AGENTS.md"] = all["AGENTS.md"];
  }
  if (normalized.has("windsurf")) {
    selected[".windsurf/rules/whylog.md"] = all[".windsurf/rules/whylog.md"];
  }
  return selected;
}
