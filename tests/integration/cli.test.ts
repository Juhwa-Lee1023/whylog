import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";

import { serializeDecision } from "../../src/protocol/message.js";
import { commitMessageFixture, createWhylogShim, runGit, runWhylog, writeText } from "../helpers/git.js";
import { withTempDir } from "../helpers/temp.js";

test("whylog init installs hooks, config, workflow, and doctor reports them", async () => {
  await withTempDir("whylog-init", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);

    const result = runWhylog(dir, ["init", "--yes"]);
    assert.equal(result.status, 0);

    const config = JSON.parse(await readFile(path.join(dir, ".whylog/config.json"), "utf8")) as {
      version: number;
      idLength: number;
    };
    assert.equal(config.version, 1);
    assert.equal(config.idLength, 10);

    const prepareHook = await readFile(path.join(dir, ".git/hooks/prepare-commit-msg"), "utf8");
    const commitHook = await readFile(path.join(dir, ".git/hooks/commit-msg"), "utf8");
    assert.ok(prepareHook.includes("# whylog-managed"));
    assert.ok(commitHook.includes("# whylog-managed"));

    const doctor = runWhylog(dir, ["doctor", "--json"]);
    const parsed = JSON.parse(doctor.stdout) as {
      gitRepo: boolean;
      configFound: boolean;
      prepareHookInstalled: boolean;
      commitHookInstalled: boolean;
      workflowFound: boolean;
      instructionFiles: Record<string, boolean>;
    };
    assert.equal(parsed.gitRepo, true);
    assert.equal(parsed.configFound, true);
    assert.equal(parsed.prepareHookInstalled, true);
    assert.equal(parsed.commitHookInstalled, true);
    assert.equal(parsed.workflowFound, true);
    assert.equal(parsed.instructionFiles["CLAUDE.md"], true);
    assert.equal(parsed.instructionFiles["AGENTS.md"], true);
  });
});

test("whylog init refreshes existing managed hooks in place", async () => {
  await withTempDir("whylog-managed-hooks", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    await writeFile(
      path.join(dir, ".git", "hooks", "commit-msg"),
      "#!/bin/sh\n# whylog-managed\nexec whylog __hook commit-msg \"$@\"\n",
      "utf8",
    );
    await writeFile(
      path.join(dir, ".git", "hooks", "prepare-commit-msg"),
      "#!/bin/sh\n# whylog-managed\nexec whylog __hook prepare-commit-msg \"$@\"\n",
      "utf8",
    );

    const result = runWhylog(dir, ["init", "--yes"]);
    assert.equal(result.status, 0);

    const commitHook = await readFile(path.join(dir, ".git", "hooks", "commit-msg"), "utf8");
    const prepareHook = await readFile(path.join(dir, ".git", "hooks", "prepare-commit-msg"), "utf8");
    assert.match(commitHook, /# whylog-managed/);
    assert.match(prepareHook, /# whylog-managed/);
    assert.match(commitHook, /node_modules\/\.bin\/whylog/);
    assert.notEqual(commitHook, "#!/bin/sh\n# whylog-managed\nexec whylog __hook commit-msg \"$@\"\n");

    const doctor = JSON.parse(runWhylog(dir, ["doctor", "--json"]).stdout) as {
      prepareHookInstalled: boolean;
      commitHookInstalled: boolean;
    };
    assert.equal(doctor.prepareHookInstalled, true);
    assert.equal(doctor.commitHookInstalled, true);
  });
});

test("public subcommands print help without mutating the repository", async () => {
  await withTempDir("whylog-help-surface", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    runGit(dir, ["commit", "--allow-empty", "-m", "chore: bootstrap repo"]);

    const commands: Array<[string[], RegExp]> = [
      [["init", "--help"], /whylog init/],
      [["commit", "--help"], /whylog commit/],
      [["context", "--help"], /whylog context/],
      [["constraints", "--help"], /whylog constraints/],
      [["rejected", "--help"], /whylog rejected/],
      [["directives", "--help"], /whylog directives/],
      [["why", "--help"], /whylog why/],
      [["search", "--help"], /whylog search/],
      [["squash", "--help"], /whylog squash/],
      [["stale", "--help"], /whylog stale/],
      [["validate", "--help"], /whylog validate/],
      [["doctor", "--help"], /whylog doctor/],
      [["trace", "--help"], /whylog trace/],
    ];

    for (const [argv, pattern] of commands) {
      const result = runWhylog(dir, argv);
      assert.equal(result.status, 0, `${argv.join(" ")} should exit 0`);
      assert.match(result.stdout, pattern);
      assert.match(result.stdout, /Usage:/);
    }

    assert.equal(await pathExists(path.join(dir, ".whylog", "config.json")), false);
    assert.equal(await pathExists(path.join(dir, ".git", "hooks", "commit-msg")), false);
    assert.equal(await pathExists(path.join(dir, ".github", "workflows", "validate-whylog.yml")), false);
  });
});

test("top-level whylog help entry points print help without requiring repo state", async () => {
  await withTempDir("whylog-top-level-help", async (dir) => {
    for (const argv of [["--help"], ["help"]] as const) {
      const result = runWhylog(dir, [...argv]);
      assert.equal(result.status, 0, `${argv.join(" ")} should exit 0`);
      assert.match(result.stdout, /whylog - Git-native decision memory for AI coding agents/);
      assert.match(result.stdout, /Usage:/);
    }
  });
});

test("whylog init preserves existing core.hooksPath-managed hooks", async () => {
  await withTempDir("whylog-hooks", async (dir) => {
    const customHooks = path.join(dir, ".custom-hooks");
    await mkdir(customHooks, { recursive: true });
    await writeFile(path.join(customHooks, "commit-msg"), "#!/bin/sh\nexit 0\n", "utf8");
    await writeFile(path.join(customHooks, "prepare-commit-msg"), "#!/bin/sh\nexit 0\n", "utf8");
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    runGit(dir, ["config", "core.hooksPath", customHooks]);

    const before = await readFile(path.join(customHooks, "commit-msg"), "utf8");
    const result = runWhylog(dir, ["init", "--yes"]);
    assert.equal(result.status, 0);
    const after = await readFile(path.join(customHooks, "commit-msg"), "utf8");
    assert.equal(after, before);
    assert.ok(await readFile(path.join(dir, ".whylog/hooks/commit-msg"), "utf8"));

    const doctor = JSON.parse(runWhylog(dir, ["doctor", "--json"]).stdout) as {
      hooksPath: string;
      prepareHookInstalled: boolean;
      commitHookInstalled: boolean;
    };
    assert.equal(path.resolve(doctor.hooksPath), path.resolve(customHooks));
    assert.equal(doctor.prepareHookInstalled, false);
    assert.equal(doctor.commitHookInstalled, false);
  });
});

test("whylog init preserves existing config policy unless explicit overrides are provided", async () => {
  await withTempDir("whylog-config", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);

    runWhylog(dir, ["init", "--yes"]);
    const configPath = path.join(dir, ".whylog", "config.json");
    await writeFile(
      configPath,
      JSON.stringify({ version: 1, idLength: 12 }, null, 2),
      "utf8",
    );

    const preserved = runWhylog(dir, ["init"]);
    assert.equal(preserved.status, 0);
    const afterPreserve = JSON.parse(await readFile(configPath, "utf8")) as { idLength: number };
    assert.equal(afterPreserve.idLength, 12);

    const overwritten = runWhylog(dir, ["init", "--yes"]);
    assert.equal(overwritten.status, 0);
    const afterOverwrite = JSON.parse(await readFile(configPath, "utf8")) as { idLength: number };
    assert.equal(afterOverwrite.idLength, 12);
  });
});

test("whylog init reports the canonical config path when skipping overwrite", async () => {
  await withTempDir("whylog-config-warning", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    await mkdir(path.join(dir, ".whylog"), { recursive: true });
    await writeFile(
      path.join(dir, ".whylog", "config.json"),
      JSON.stringify({ version: 1, idLength: 12 }, null, 2),
      "utf8",
    );

    const result = runWhylog(dir, ["init"]);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Skipped existing \.whylog\/config\.json\./);
    assert.match(result.stdout, /Re-run with --yes to write \.whylog\/config\.json\./);
  });
});

test("whylog init profiles produce materially different scaffolds", async () => {
  await withTempDir("whylog-profiles-minimal", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);

    const minimal = runWhylog(dir, ["init", "--profile", "minimal", "--yes"]);
    assert.equal(minimal.status, 0);
    assert.equal(await pathExists(path.join(dir, ".whylog", "config.json")), true);
    assert.equal(await pathExists(path.join(dir, ".github", "workflows", "validate-whylog.yml")), false);
    assert.equal(await pathExists(path.join(dir, ".git", "hooks", "commit-msg")), false);
    assert.equal(await pathExists(path.join(dir, "CLAUDE.md")), false);
  });

  await withTempDir("whylog-profiles-team", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({ name: "demo-app", version: "1.0.0" }, null, 2),
      "utf8",
    );

    const team = runWhylog(dir, ["init", "--profile", "team", "--yes"]);
    assert.equal(team.status, 0);
    assert.equal(await pathExists(path.join(dir, ".github", "workflows", "validate-whylog.yml")), true);
    assert.equal(await pathExists(path.join(dir, ".git", "hooks", "commit-msg")), true);
    assert.equal(await pathExists(path.join(dir, "CLAUDE.md")), false);
    const manifest = JSON.parse(await readFile(path.join(dir, "package.json"), "utf8")) as {
      devDependencies?: Record<string, string>;
    };
    assert.ok(manifest.devDependencies?.whylog);
  });
});

test("whylog init adds a whylog devDependency for consumer repos with package.json", async () => {
  await withTempDir("whylog-manifest", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({ name: "demo-app", version: "1.0.0" }, null, 2),
      "utf8",
    );

    const result = runWhylog(dir, ["init", "--yes"]);
    assert.equal(result.status, 0);
    const manifest = JSON.parse(await readFile(path.join(dir, "package.json"), "utf8")) as {
      devDependencies?: Record<string, string>;
    };
    assert.ok(manifest.devDependencies?.whylog);
    assert.ok(manifest.devDependencies.whylog.startsWith("git+https://github.com/Juhwa-Lee1023/whylog.git#"));
  });
});

test("whylog init leaves package.json untouched when --no-package is used", async () => {
  await withTempDir("whylog-no-package", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    const packagePath = path.join(dir, "package.json");
    await writeFile(
      packagePath,
      JSON.stringify({ name: "demo-app", version: "1.0.0" }, null, 2),
      "utf8",
    );

    const result = runWhylog(dir, ["init", "--yes", "--no-package"]);
    assert.equal(result.status, 0);
    const manifest = JSON.parse(await readFile(packagePath, "utf8")) as {
      devDependencies?: Record<string, string>;
    };
    assert.equal(Boolean(manifest.devDependencies?.whylog), false);
  });
});

test("whylog init reuses an existing whylog dependency spec in generated scaffolds", async () => {
  await withTempDir("whylog-existing-spec", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify(
        {
          name: "demo-app",
          version: "1.0.0",
          devDependencies: {
            whylog: "github:Juhwa-Lee1023/whylog#release-candidate",
          },
        },
        null,
        2,
      ),
      "utf8",
    );

    const result = runWhylog(dir, ["init", "--yes"]);
    assert.equal(result.status, 0);

    const hook = await readFile(path.join(dir, ".git", "hooks", "commit-msg"), "utf8");
    const workflow = await readFile(path.join(dir, ".github", "workflows", "validate-whylog.yml"), "utf8");
    const action = await readFile(path.join(dir, ".github", "actions", "validate-whylog", "action.yml"), "utf8");
    const actionReadme = await readFile(path.join(dir, ".github", "actions", "validate-whylog", "README.md"), "utf8");

    assert.ok(hook.includes("github:Juhwa-Lee1023/whylog#release-candidate"));
    assert.ok(workflow.includes("./.github/actions/validate-whylog"));
    assert.ok(workflow.includes("pull-requests: read"));
    assert.ok(action.includes("github:Juhwa-Lee1023/whylog#release-candidate"));
    assert.ok(action.includes("validate-pr-metadata"));
    assert.ok(action.includes("PR_TITLE"));
    assert.ok(action.includes("trusted-bot-authors"));
    assert.ok(action.includes("GITHUB_API_URL"));
    assert.ok(action.includes("read_commit_associated_pulls"));
    assert.ok(action.includes("warn_pr_lookup_unavailable"));
    assert.ok(action.includes("--skip-revs-file \"$skipped_revs_file\""));
    assert.ok(action.includes("dependabot[bot]"));
    assert.ok(actionReadme.includes("validate-pr-metadata"));
    assert.ok(actionReadme.includes("trusted-bot-authors"));
    assert.ok(actionReadme.includes("merged pull request"));
    assert.ok(actionReadme.includes("GitHub logins"));
    assert.ok(actionReadme.includes("pull-requests: read"));
  });
});

test("whylog context, why, trace, stale, and validate operate on temporary git history", async () => {
  await withTempDir("whylog-history", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    runGit(dir, ["commit", "--allow-empty", "-m", "chore: bootstrap repo"]);
    runWhylog(dir, ["init", "--yes"]);
    const shimDir = await createWhylogShim(dir);

    const appPath = path.join(dir, "src", "app.ts");
    await writeText(appPath, "export const value = 1;\n");
    runGit(dir, ["add", "src/app.ts"]);

    const firstMessage = serializeDecision({
      title: "feat(core): add base decision",
      why: "This establishes the initial whylog-backed decision for the app.",
      constraints: ["Must remain local-only"],
      rejected: ["Introduce a remote index"],
      directives: ["Review after v1 rollout"],
      tested: ["Unit tests"],
      notTested: ["Large repo migration"],
      confidence: "medium",
      scopeRisk: "low",
      reversibility: "clean",
      supersedes: [],
      dependsOn: [],
      related: [],
      loreId: "abc123def4",
    });
    const firstMessagePath = path.join(dir, "first.txt");
    await writeText(firstMessagePath, firstMessage);
    runGit(dir, ["commit", "--allow-empty", "-F", firstMessagePath], {
      env: {
        GIT_AUTHOR_DATE: "2001-01-01T00:00:00Z",
        GIT_COMMITTER_DATE: "2001-01-01T00:00:00Z",
        PATH: `${shimDir}:${process.env.PATH}`,
      },
    });

    await writeText(appPath, "export const value = 2;\n");
    runGit(dir, ["add", "src/app.ts"]);

    const secondMessage = serializeDecision({
      title: "fix(core): refine app decision",
      why: "This updates the earlier decision after the implementation changed.",
      constraints: ["Must remain local-only"],
      rejected: ["Introduce a remote index"],
      directives: ["Review after v1 rollout"],
      tested: ["Integration tests"],
      notTested: ["Large repo migration"],
      confidence: "medium",
      scopeRisk: "low",
      reversibility: "clean",
      supersedes: ["abc123def4"],
      dependsOn: [],
      related: [],
      loreId: "def456abc9",
    });
    const secondMessagePath = path.join(dir, "second.txt");
    await writeText(secondMessagePath, secondMessage);
    runGit(dir, ["commit", "--allow-empty", "-F", secondMessagePath], {
      env: {
        GIT_AUTHOR_DATE: "2025-01-01T00:00:00Z",
        GIT_COMMITTER_DATE: "2025-01-01T00:00:00Z",
        PATH: `${shimDir}:${process.env.PATH}`,
      },
    });

    const context = JSON.parse(runWhylog(dir, ["context", "src/app.ts", "--json"]).stdout) as {
      target: string;
      matchedCommits: Array<{ loreId?: string }>;
      current: Array<{ loreId?: string }>;
      superseded: Array<{ loreId?: string }>;
      summary: { constraints: string[]; rejected: string[]; directives: string[]; why: string[] };
    };
    assert.equal(context.target, "src/app.ts");
    assert.equal(context.matchedCommits.length, 2);
    assert.deepEqual(context.current.map((record) => record.loreId).filter(Boolean), ["def456abc9"]);
    assert.deepEqual(context.superseded.map((record) => record.loreId).filter(Boolean), ["abc123def4"]);
    assert.ok(context.summary.constraints.includes("Must remain local-only"));

    const why = JSON.parse(runWhylog(dir, ["why", "src/app.ts", "--json"]).stdout) as {
      resolvedPath: string;
      summary: { why: string[] };
    };
    assert.equal(why.resolvedPath, "src/app.ts");
    assert.ok(why.summary.why.length > 0);

    const trace = JSON.parse(runWhylog(dir, ["trace", "def456abc9", "--json"]).stdout) as {
      rootId: string;
      records: Array<{ loreId?: string }>;
      relationEdges: Array<{ from: string; to: string; type: string }>;
    };
    assert.equal(trace.rootId, "def456abc9");
    assert.ok(trace.records.some((record) => record.loreId === "abc123def4"));
    assert.ok(trace.records.some((record) => record.loreId === "def456abc9"));
    assert.ok(trace.relationEdges.some((edge) => edge.type === "Supersedes"));
    const traceText = runWhylog(dir, ["trace", "def456abc9"]).stdout;
    assert.match(traceText, /Edges:/);
    assert.match(traceText, /def456abc9 --Supersedes--> abc123def4/);

    const stale = JSON.parse(runWhylog(dir, ["stale", "--json"]).stdout) as {
      matchedCommits: Array<{ loreId?: string; staleSignals: Array<{ code: string }> }>;
      staleSignals: Array<{ code: string; loreId?: string }>;
    };
    assert.ok(stale.matchedCommits.some((record) => record.staleSignals.some((signal) => signal.code === "stale.age")));
    assert.ok(stale.staleSignals.length > 0);
    const staleText = runWhylog(dir, ["stale"]).stdout;
    assert.match(staleText, /Stale decisions/);
    assert.match(staleText, /Severity:/);
    assert.match(staleText, /Paths:/);
    assert.match(staleText, /Hint:/);

    const staleSince = JSON.parse(runWhylog(dir, ["stale", "--since", "HEAD~1", "--json"]).stdout) as {
      matchedCommits: Array<{ loreId?: string }>;
    };
    assert.deepEqual(
      staleSince.matchedCommits.map((record) => record.loreId).filter(Boolean),
      ["def456abc9"],
    );

    const validateRange = JSON.parse(runWhylog(dir, ["validate", "--rev", "HEAD", "--json"]).stdout) as {
      ok: boolean;
      hash: string;
      findings: Array<{ code: string }>;
    };
    assert.equal(validateRange.ok, true);
    assert.equal(validateRange.hash.length > 0, true);

    const validMessage = serializeDecision({
      title: "feat(core): temporary hook validation",
      why: "This validates that the installed whylog hook accepts structured messages.",
      constraints: ["Must preserve existing repo history"],
      rejected: ["Skip hook validation"],
      directives: ["Revisit after migration"],
      tested: ["Unit tests"],
      notTested: ["Long-running soak"],
      confidence: "medium",
      scopeRisk: "low",
      reversibility: "clean",
      supersedes: [],
      dependsOn: [],
      related: [],
      loreId: "123abc456d",
    });
    const validMessagePath = path.join(dir, "valid.txt");
    await writeText(validMessagePath, validMessage);
    runGit(dir, ["add", "src/app.ts"]);
    runGit(dir, ["commit", "--allow-empty", "-F", validMessagePath], {
      env: {
        GIT_AUTHOR_DATE: "2025-01-02T00:00:00Z",
        GIT_COMMITTER_DATE: "2025-01-02T00:00:00Z",
        PATH: `${shimDir}:${process.env.PATH}`,
      },
    });
    const log = runGit(dir, ["log", "-1", "--format=%B"]);
    assert.ok(log.stdout.includes("Lore-id: 123abc456d"));

    const sinceContext = JSON.parse(runWhylog(dir, ["context", "src/app.ts", "--since", "HEAD~2", "--json"]).stdout) as {
      matchedCommits: Array<{ loreId?: string }>;
    };
    assert.deepEqual(
      sinceContext.matchedCommits.map((record) => record.loreId).filter(Boolean),
      ["def456abc9"],
    );
  });
});

test("whylog why resolves lines and symbols to specific commits", async () => {
  await withTempDir("whylog-why-locations", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    runGit(dir, ["commit", "--allow-empty", "-m", "chore: bootstrap repo"]);
    runWhylog(dir, ["init", "--yes"]);
    const shimDir = await createWhylogShim(dir);

    const filePath = path.join(dir, "src", "math.ts");
    await writeText(
      filePath,
      [
        "export function alpha() {",
        "  return 1;",
        "}",
        "",
        "export function beta() {",
        "  return 2;",
        "}",
        "",
      ].join("\n"),
    );
    runGit(dir, ["add", "src/math.ts"]);

    const firstMessagePath = path.join(dir, "alpha.txt");
    await writeText(
      firstMessagePath,
      serializeDecision({
        title: "feat(core): add alpha function",
        why: "This introduces the first line-anchored decision for the math module.",
        constraints: ["Must stay Git-only"],
        rejected: ["Store context outside Git"],
        directives: ["Revisit after symbol-aware why is added"],
        tested: ["Unit tests"],
        notTested: [],
        confidence: "medium",
        scopeRisk: "low",
        reversibility: "clean",
        supersedes: [],
        dependsOn: [],
        related: [],
        loreId: "aaa111bbb2",
      }),
    );
    runGit(dir, ["commit", "-F", firstMessagePath], {
      env: {
        PATH: `${shimDir}:${process.env.PATH}`,
      },
    });

    await writeText(
      filePath,
      [
        "export function alpha() {",
        "  return 1;",
        "}",
        "",
        "export function beta(next = 3) {",
        "  return 3;",
        "}",
        "",
      ].join("\n"),
    );
    runGit(dir, ["add", "src/math.ts"]);

    const secondMessagePath = path.join(dir, "beta.txt");
    await writeText(
      secondMessagePath,
      serializeDecision({
        title: "fix(core): refine beta function",
        why: "This changes the beta line so line-aware why can point at a different decision.",
        constraints: ["Must stay Git-only"],
        rejected: ["Ignore line-level history"],
        directives: ["Keep line-aware tests in place"],
        tested: ["Unit tests"],
        notTested: [],
        confidence: "medium",
        scopeRisk: "low",
        reversibility: "clean",
        supersedes: [],
        dependsOn: [],
        related: [],
        loreId: "bbb222ccc3",
      }),
    );
    runGit(dir, ["commit", "-F", secondMessagePath], {
      env: {
        PATH: `${shimDir}:${process.env.PATH}`,
      },
    });

    await writeText(path.join(dir, "noise.json"), JSON.stringify({ beta: "noise" }, null, 2));

    const alphaWhy = JSON.parse(runWhylog(dir, ["why", "src/math.ts:1", "--json"]).stdout) as {
      resolvedPath: string;
      resolvedLine?: number;
      summary: { why: string[] };
      contextCommit?: { loreId?: string };
      anchorCommit?: { subject: string };
    };
    const betaWhy = JSON.parse(runWhylog(dir, ["why", "src/math.ts:5", "--json"]).stdout) as {
      resolvedPath: string;
      resolvedLine?: number;
      summary: { why: string[] };
      contextCommit?: { loreId?: string };
      anchorCommit?: { subject: string };
    };
    const symbolWhy = JSON.parse(runWhylog(dir, ["why", "beta", "--json"]).stdout) as {
      resolvedPath: string;
      resolvedLine?: number;
      resolvedSymbol?: string;
      locationMatches: Array<{ path: string; line?: number }>;
      contextCommit?: { loreId?: string };
    };
    const pathSymbolWhy = JSON.parse(runWhylog(dir, ["why", "src/math.ts#beta", "--json"]).stdout) as {
      resolvedPath: string;
      resolvedLine?: number;
      resolvedSymbol?: string;
      contextCommit?: { loreId?: string };
    };
    const directorySymbolWhy = JSON.parse(runWhylog(dir, ["why", "src#beta", "--json"]).stdout) as {
      resolvedPath: string;
      resolvedLine?: number;
      resolvedSymbol?: string;
      contextCommit?: { loreId?: string };
    };

    assert.equal(alphaWhy.resolvedPath, "src/math.ts");
    assert.equal(alphaWhy.resolvedLine, 1);
    assert.equal(alphaWhy.contextCommit?.loreId, "aaa111bbb2");
    assert.match(alphaWhy.summary.why[0] ?? "", /first line-anchored decision/);

    assert.equal(betaWhy.resolvedPath, "src/math.ts");
    assert.equal(betaWhy.resolvedLine, 5);
    assert.equal(betaWhy.contextCommit?.loreId, "bbb222ccc3");
    assert.match(betaWhy.summary.why[0] ?? "", /beta line/);
    assert.notEqual(alphaWhy.contextCommit?.loreId, betaWhy.contextCommit?.loreId);

    assert.equal(symbolWhy.resolvedPath, "src/math.ts");
    assert.equal(symbolWhy.resolvedLine, 5);
    assert.equal(symbolWhy.resolvedSymbol, "beta");
    assert.equal(symbolWhy.contextCommit?.loreId, "bbb222ccc3");
    assert.deepEqual(symbolWhy.locationMatches.map((match) => match.path), ["src/math.ts"]);

    assert.equal(pathSymbolWhy.resolvedPath, "src/math.ts");
    assert.equal(pathSymbolWhy.resolvedLine, 5);
    assert.equal(pathSymbolWhy.resolvedSymbol, "beta");
    assert.equal(pathSymbolWhy.contextCommit?.loreId, "bbb222ccc3");

    assert.equal(directorySymbolWhy.resolvedPath, "src/math.ts");
    assert.equal(directorySymbolWhy.resolvedLine, 5);
    assert.equal(directorySymbolWhy.resolvedSymbol, "beta");
    assert.equal(directorySymbolWhy.contextCommit?.loreId, "bbb222ccc3");
  });
});

test("whylog why symbol fails loudly when declarations are ambiguous", async () => {
  await withTempDir("whylog-why-ambiguous-symbol", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    runGit(dir, ["commit", "--allow-empty", "-m", "chore: bootstrap repo"]);

    await writeText(
      path.join(dir, "src", "alpha.ts"),
      [
        "export function sharedName() {",
        "  return 'alpha';",
        "}",
        "",
      ].join("\n"),
    );
    runGit(dir, ["add", "src/alpha.ts"]);
    runGit(dir, ["commit", "-m", "feat: add alpha symbol"]);

    await writeText(
      path.join(dir, "src", "beta.ts"),
      [
        "export function sharedName() {",
        "  return 'beta';",
        "}",
        "",
      ].join("\n"),
    );
    runGit(dir, ["add", "src/beta.ts"]);
    runGit(dir, ["commit", "-m", "feat: add beta symbol"]);

    const result = runWhylog(dir, ["why", "sharedName"], { allowFailure: true });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /ambiguous/i);
    assert.match(result.stderr, /src\/alpha\.ts:1/);
    assert.match(result.stderr, /src\/beta\.ts:1/);

    const narrowed = JSON.parse(runWhylog(dir, ["why", "src/alpha.ts#sharedName", "--json"]).stdout) as {
      resolvedPath: string;
      resolvedLine?: number;
    };
    assert.equal(narrowed.resolvedPath, "src/alpha.ts");
    assert.equal(narrowed.resolvedLine, 1);
  });
});

test("whylog why path#symbol treats dotted directories as path scopes, not files", async () => {
  await withTempDir("whylog-why-dotted-directory", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    runGit(dir, ["commit", "--allow-empty", "-m", "chore: bootstrap repo"]);

    await writeText(
      path.join(dir, "src", "api.v1", "service.ts"),
      [
        "export function loadContext() {",
        "  return 'ok';",
        "}",
        "",
      ].join("\n"),
    );
    runGit(dir, ["add", "src/api.v1/service.ts"]);

    const messagePath = path.join(dir, "service.txt");
    await writeText(
      messagePath,
      commitMessageFixture({
        title: "feat(core): add dotted-directory symbol fixture",
        why: "This keeps dotted directory scopes resolvable for path#symbol queries.",
        loreId: "cde345ab67",
      }),
    );
    runGit(dir, ["commit", "-F", messagePath]);

    const result = JSON.parse(runWhylog(dir, ["why", "src/api.v1#loadContext", "--json"]).stdout) as {
      resolvedPath: string;
      resolvedLine?: number;
      resolvedSymbol?: string;
      contextCommit?: { loreId?: string };
    };

    assert.equal(result.resolvedPath, "src/api.v1/service.ts");
    assert.equal(result.resolvedLine, 1);
    assert.equal(result.resolvedSymbol, "loadContext");
    assert.equal(result.contextCommit?.loreId, "cde345ab67");
  });
});

test("validate --rev checks the original committed message text", async () => {
  await withTempDir("whylog-validate-rev", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);

    const malformedMessagePath = path.join(dir, "malformed.txt");
    await writeText(
      malformedMessagePath,
      [
        "feat(core): keep raw message defects visible",
        "",
        "This commit intentionally omits the blank divider before trailers.",
        "Lore-id: abc123def4",
        "Constraint: Must stay Git-only",
        "Confidence: medium",
        "Scope-risk: low",
        "Reversibility: clean",
        "Tested: Unit tests",
        "",
      ].join("\n"),
    );

    runGit(dir, ["commit", "--allow-empty", "-F", malformedMessagePath]);

    const result = runWhylog(dir, ["validate", "--rev", "HEAD", "--json"], { allowFailure: true });
    assert.equal(result.status, 1);
    const parsed = JSON.parse(result.stdout) as {
      ok: boolean;
      findings: Array<{ code: string }>;
    };
    assert.equal(parsed.ok, false);
    assert.ok(parsed.findings.some((finding) => finding.code === "format.missing-divider"));
  });
});

test("invalid range and invalid path fail loudly instead of returning empty success", async () => {
  await withTempDir("whylog-invalid-inputs", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    runGit(dir, ["commit", "--allow-empty", "-m", "chore: bootstrap repo"]);

    const badRange = runWhylog(dir, ["validate", "--range", "does-not-exist..HEAD"], { allowFailure: true });
    assert.equal(badRange.status, 2);
    assert.match(badRange.stderr, /Invalid revision or range 'does-not-exist\.\.HEAD'/);

    const badPath = runWhylog(dir, ["context", "does-not-exist"], { allowFailure: true });
    assert.equal(badPath.status, 2);
    assert.match(badPath.stderr, /does not exist in the working tree/);

    const badLinePath = runWhylog(dir, ["why", "missing.ts:1"], { allowFailure: true });
    assert.equal(badLinePath.status, 2);
    assert.match(badLinePath.stderr, /does not exist in the working tree/);
  });
});

test("line-aware why rejects directory targets as invalid input", async () => {
  await withTempDir("whylog-invalid-line-target", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    runGit(dir, ["commit", "--allow-empty", "-m", "chore: bootstrap repo"]);

    await writeText(path.join(dir, "src", "nested.ts"), "export const value = 1;\n");
    runGit(dir, ["add", "src/nested.ts"]);
    runGit(dir, ["commit", "-m", "feat: add nested fixture"]);

    const result = runWhylog(dir, ["why", "src:1"], { allowFailure: true });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /require a file path/i);
  });
});

test("validate --help prints command help instead of validating HEAD", async () => {
  await withTempDir("whylog-validate-help", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    runGit(dir, ["commit", "--allow-empty", "-m", "chore: bootstrap repo"]);

    const result = runWhylog(dir, ["validate", "--help"]);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Usage:/);
    assert.match(result.stdout, /Exit codes:/);
  });
});

test("validate --rev accepts reference-format revert commits", async () => {
  await withTempDir("whylog-reference-revert", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    runGit(dir, ["config", "revert.reference", "true"]);

    await writeText(path.join(dir, "revertable.ts"), "export const value = 1;\n");
    runGit(dir, ["add", "revertable.ts"]);

    const commitMessagePath = path.join(dir, "structured.txt");
    await writeText(
      commitMessagePath,
      commitMessageFixture({
        title: "feat(core): add revertable fixture",
        why: "This fixture exists so validation can exercise a real git revert commit.",
      }),
    );
    runGit(dir, ["commit", "-F", commitMessagePath]);
    runGit(dir, ["revert", "--no-edit", "HEAD"]);

    const result = runWhylog(dir, ["validate", "--rev", "HEAD", "--json"]);
    const parsed = JSON.parse(result.stdout) as { ok: boolean; findings: Array<{ code: string }> };
    assert.equal(parsed.ok, true);
    assert.equal(parsed.findings.some((finding) => finding.code === "protocol.missing-lore-id"), false);
  });
});

test("validate --skip-unstructured stages adoption for mixed-history ranges", async () => {
  await withTempDir("whylog-skip-unstructured", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);

    runGit(dir, ["commit", "--allow-empty", "-m", "chore: bootstrap history"]);
    runGit(dir, ["commit", "--allow-empty", "-m", "chore: plain bootstrap commit"]);

    const structuredMessagePath = path.join(dir, "structured.txt");
    await writeText(
      structuredMessagePath,
      commitMessageFixture({
        title: "feat(core): adopt structured context",
        why: "This marks the point where the repository starts recording whylog trailers.",
      }),
    );
    runGit(dir, ["commit", "--allow-empty", "-F", structuredMessagePath]);

    const strictRange = runWhylog(dir, ["validate", "--range", "HEAD~2..HEAD", "--strict", "--json"], {
      allowFailure: true,
    });
    assert.equal(strictRange.status, 1);

    const stagedRange = runWhylog(dir, ["validate", "--range", "HEAD~2..HEAD", "--strict", "--skip-unstructured", "--json"]);
    const parsed = JSON.parse(stagedRange.stdout) as {
      ok: boolean;
      commits: Array<{ hash: string; skipped?: boolean }>;
    };
    assert.equal(parsed.ok, true);
    assert.equal(parsed.commits.length, 2);
    assert.equal(parsed.commits[0].skipped, undefined);
    assert.equal(parsed.commits[1].skipped, true);
  });
});

test("validate --range accepts related lore ids introduced within the same range", async () => {
  await withTempDir("whylog-range-related", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);

    runGit(dir, ["commit", "--allow-empty", "-m", "chore: bootstrap history"]);

    const anchorMessagePath = path.join(dir, "anchor.txt");
    await writeText(
      anchorMessagePath,
      commitMessageFixture({
        title: "feat(validate): introduce anchor lore id",
        why: "This provides the same-range lore id that a later commit should be allowed to reference.",
        loreId: "def456abc9",
      }),
    );
    runGit(dir, ["commit", "--allow-empty", "-F", anchorMessagePath]);

    const followerMessagePath = path.join(dir, "follower.txt");
    await writeText(
      followerMessagePath,
      commitMessageFixture({
        title: "fix(validate): reference the same range",
        why: "This keeps the related decision reference inside the same validated range.",
        loreId: "abc123def4",
        related: ["def456abc9"],
      }),
    );
    runGit(dir, ["commit", "--allow-empty", "-F", followerMessagePath]);

    const result = runWhylog(dir, ["validate", "--range", "HEAD~2..HEAD", "--strict", "--json"]);
    const parsed = JSON.parse(result.stdout) as {
      ok: boolean;
      commits: Array<{ hash: string; ok: boolean; findings: Array<{ code: string }> }>;
    };

    assert.equal(parsed.ok, true);
    assert.equal(parsed.commits.length, 2);
    assert.equal(parsed.commits.every((commit) => commit.ok), true);
    assert.equal(
      parsed.commits.some((commit) =>
        commit.findings.some((finding) => finding.code === "relation.missing-reference"),
      ),
      false,
    );
  });
});

test("validate --skip-revs-file preserves same-range lore references for non-skipped commits", async () => {
  await withTempDir("whylog-range-skip-revs", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);

    runGit(dir, ["commit", "--allow-empty", "-m", "chore: bootstrap history"]);

    const skippedMessagePath = path.join(dir, "skipped.txt");
    await writeText(
      skippedMessagePath,
      commitMessageFixture({
        title: "chore(bot): introduce trusted lore id",
        why: "This models a trusted automation commit that should still contribute same-range Lore-id context.",
        loreId: "def456abc9",
      }),
    );
    runGit(dir, ["commit", "--allow-empty", "-F", skippedMessagePath]);
    const skippedHash = runGit(dir, ["rev-parse", "HEAD"]).stdout.trim();

    const followerMessagePath = path.join(dir, "follower.txt");
    await writeText(
      followerMessagePath,
      commitMessageFixture({
        title: "fix(validate): reference lore id from skipped range peer",
        why: "This keeps the batch self-contained even when one commit is explicitly skipped from validation.",
        loreId: "abc123def4",
        related: ["def456abc9"],
      }),
    );
    runGit(dir, ["commit", "--allow-empty", "-F", followerMessagePath]);

    const skippedRevsPath = path.join(dir, "skip.txt");
    await writeText(skippedRevsPath, `${skippedHash}\n`);

    const result = runWhylog(dir, [
      "validate",
      "--range",
      "HEAD~2..HEAD",
      "--strict",
      "--skip-revs-file",
      skippedRevsPath,
      "--json",
    ]);
    const parsed = JSON.parse(result.stdout) as {
      ok: boolean;
      commits: Array<{ hash: string; ok: boolean; skipped?: boolean; skipReason?: string; findings: Array<{ code: string }> }>;
    };
    const skippedCommit = parsed.commits.find((commit) => commit.hash === skippedHash);
    const validatedCommit = parsed.commits.find((commit) => commit.hash !== skippedHash);

    assert.equal(parsed.ok, true);
    assert.equal(parsed.commits.length, 2);
    assert.ok(skippedCommit);
    assert.ok(validatedCommit);
    assert.equal(skippedCommit?.skipped, true);
    assert.match(skippedCommit?.skipReason ?? "", /explicitly skipped/);
    assert.equal(validatedCommit?.ok, true);
    assert.equal(
      validatedCommit?.findings.some((finding) => finding.code === "relation.missing-reference"),
      false,
    );
  });
});

test("validate --skip-unstructured ignores trailer-like body text outside the trailer block", async () => {
  await withTempDir("whylog-skip-body-text", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);

    const plainMessagePath = path.join(dir, "plain-body.txt");
    await writeText(
      plainMessagePath,
      [
        "docs(release): note staged rollout",
        "",
        "Constraint: keep the release note wording aligned with the rollout guide.",
        "This is body text, not a whylog trailer block.",
        "",
      ].join("\n"),
    );
    runGit(dir, ["commit", "--allow-empty", "-F", plainMessagePath]);

    const staged = runWhylog(dir, ["validate", "--rev", "HEAD", "--strict", "--skip-unstructured", "--json"]);
    const parsed = JSON.parse(staged.stdout) as {
      ok: boolean;
      skipped?: boolean;
      findings: Array<{ code: string }>;
    };
    assert.equal(parsed.ok, true);
    assert.equal(parsed.skipped, true);
    assert.equal(parsed.findings.length, 0);
  });
});

test("validate --skip-unstructured skips foreign-footer-only commits during staged rollout", async () => {
  await withTempDir("whylog-skip-foreign-footers", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);

    runGit(dir, ["commit", "--allow-empty", "-m", "chore: bootstrap history"]);

    const footerOnlyPath = path.join(dir, "footer-only.txt");
    await writeText(
      footerOnlyPath,
      [
        "chore: keep DCO footer compatibility",
        "",
        "Signed-off-by: Example Dev <dev@example.com>",
        "",
      ].join("\n"),
    );
    runGit(dir, ["commit", "--allow-empty", "-F", footerOnlyPath]);

    const staged = runWhylog(dir, ["validate", "--range", "HEAD~1..HEAD", "--strict", "--skip-unstructured", "--json"]);
    const parsed = JSON.parse(staged.stdout) as {
      ok: boolean;
      commits: Array<{ skipped?: boolean; findings: Array<{ code: string }> }>;
    };
    assert.equal(parsed.ok, true);
    assert.equal(parsed.commits.length, 1);
    assert.equal(parsed.commits[0]?.skipped, true);
    assert.equal(parsed.commits[0]?.findings.length, 0);
  });
});

test("loadConfig resolves the repository root when invoked from a subdirectory", async () => {
  await withTempDir("whylog-config-root", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    runWhylog(dir, ["init", "--yes"]);

    const configPath = path.join(dir, ".whylog", "config.json");
    await writeFile(
      configPath,
      JSON.stringify({
        version: 1,
        validation: {
          mode: "warn",
          blockedPatterns: ["forbidden-marker"],
          internalHosts: [],
        },
      }, null, 2),
      "utf8",
    );

    const subdir = path.join(dir, "src");
    await mkdir(subdir, { recursive: true });
    const result = runWhylog(subdir, ["validate", "--stdin", "--json"], {
      allowFailure: true,
      input: [
        "feat(core): pick up repo config",
        "",
        "This body includes forbidden-marker so root config should catch it.",
        "",
        "Lore-id: abc123def4",
        "Constraint: Must stay Git-only",
        "Confidence: medium",
        "Scope-risk: low",
        "Reversibility: clean",
        "Tested: Unit tests",
        "",
      ].join("\n"),
    });

    assert.equal(result.status, 1);
    const parsed = JSON.parse(result.stdout) as {
      findings: Array<{ code: string }>;
    };
    assert.ok(parsed.findings.some((finding) => finding.code === "security.custom-block-pattern"));
  });
});

test("context, stale, and squash ignore commits that only carry foreign Git footers", async () => {
  await withTempDir("whylog-foreign-footer-filtering", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    runGit(dir, ["commit", "--allow-empty", "-m", "chore: bootstrap history"]);

    const filePath = path.join(dir, "src", "notes.ts");
    await writeText(filePath, "export const notes = 1;\n");
    runGit(dir, ["add", "src/notes.ts"]);

    const footerOnlyPath = path.join(dir, "footer-only.txt");
    await writeText(
      footerOnlyPath,
      [
        "docs: add DCO-only history",
        "",
        "Signed-off-by: Example Dev <dev@example.com>",
        "",
      ].join("\n"),
    );
    runGit(dir, ["commit", "-F", footerOnlyPath]);

    const context = JSON.parse(runWhylog(dir, ["context", "src/notes.ts", "--json"]).stdout) as {
      empty: boolean;
      matchedCommits: Array<unknown>;
    };
    assert.equal(context.empty, true);
    assert.equal(context.matchedCommits.length, 0);

    const why = JSON.parse(runWhylog(dir, ["why", "src/notes.ts:1", "--json"]).stdout) as {
      empty: boolean;
      contextCommit?: unknown;
      anchorCommit?: { hash: string };
    };
    assert.equal(why.empty, true);
    assert.equal(why.contextCommit, undefined);
    assert.equal(Boolean(why.anchorCommit?.hash), true);

    const stale = JSON.parse(runWhylog(dir, ["stale", "--json"]).stdout) as {
      empty: boolean;
      matchedCommits: Array<unknown>;
    };
    assert.equal(stale.empty, true);
    assert.equal(stale.matchedCommits.length, 0);

    const squash = runWhylog(dir, ["squash", "HEAD~1..HEAD"], { allowFailure: true });
    assert.equal(squash.status, 2);
    assert.match(squash.stderr, /No whylog commit context was found/);
  });
});

test("commit-msg hook ignores commented template lines", async () => {
  await withTempDir("whylog-hook-comments", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);

    const messagePath = path.join(dir, "hook-message.txt");
    await writeText(
      messagePath,
      [
        "feat(core): keep hook parsing aligned",
        "",
        "This validates the same message shape Git will eventually commit.",
        "",
        "Lore-id: abc123def4",
        "Constraint: Must stay Git-only",
        "Confidence: medium",
        "Scope-risk: low",
        "Reversibility: clean",
        "Tested: Unit tests",
        "# Please enter the commit message for your changes.",
        "",
      ].join("\n"),
    );

    const result = runWhylog(dir, ["__hook", "commit-msg", messagePath]);
    assert.equal(result.status, 0);
  });
});

test("commit-msg hook respects merge and revert git state without requiring whylog trailers", async () => {
  await withTempDir("whylog-hook-special-state", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);

    const gitDir = path.join(dir, ".git");

    const mergeMessagePath = path.join(dir, "merge-message.txt");
    await writeText(
      mergeMessagePath,
      [
        "ship merged feature branch",
        "",
        "Custom merge summary without whylog trailers.",
        "",
      ].join("\n"),
    );
    await writeText(path.join(gitDir, "MERGE_HEAD"), "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef\n");
    const mergeResult = runWhylog(dir, ["__hook", "commit-msg", mergeMessagePath]);
    assert.equal(mergeResult.status, 0);

    await writeText(
      mergeMessagePath,
      [
        "fixup! feat(core): tighten merge behavior",
        "",
      ].join("\n"),
    );
    const fixupResult = runWhylog(dir, ["__hook", "commit-msg", mergeMessagePath]);
    assert.equal(fixupResult.status, 0);

    await writeText(path.join(gitDir, "REVERT_HEAD"), "feedfacefeedfacefeedfacefeedfacefeedface\n");
    const revertMessagePath = path.join(dir, "revert-message.txt");
    await writeText(
      revertMessagePath,
      [
        "roll back unstable merge",
        "",
        "Custom revert summary without whylog trailers.",
        "",
      ].join("\n"),
    );
    const revertResult = runWhylog(dir, ["__hook", "commit-msg", revertMessagePath]);
    assert.equal(revertResult.status, 0);
  });
});

test("whylog commit honors configured idLength", async () => {
  await withTempDir("whylog-id-length", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    runWhylog(dir, ["init", "--yes"]);

    const configPath = path.join(dir, ".whylog", "config.json");
    await writeFile(
      configPath,
      JSON.stringify({ version: 1, idLength: 12 }, null, 2),
      "utf8",
    );

    const inputPath = path.join(dir, "decision.json");
    await writeText(
      inputPath,
      JSON.stringify({
        title: "feat(core): honor configured id length",
        why: "This keeps generated Lore-id values aligned with repository configuration.",
        constraints: ["Must remain Git-only"],
        rejected: ["Ignore local config"],
        directives: ["Revisit after rollout"],
        tested: ["Unit tests"],
      }, null, 2),
    );

    const result = runWhylog(dir, ["commit", "--from-json", inputPath, "--print-only"]);
    const loreIdLine = result.stdout
      .split("\n")
      .find((line) => line.startsWith("Lore-id: "));
    assert.ok(loreIdLine);
    assert.equal(loreIdLine!.replace("Lore-id: ", "").length, 12);
  });
});

test("whylog validate accepts generated 16-character Lore-id values when configured", async () => {
  await withTempDir("whylog-id-length-16", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    runWhylog(dir, ["init", "--yes"]);

    await writeFile(
      path.join(dir, ".whylog", "config.json"),
      JSON.stringify({ version: 1, idLength: 16 }, null, 2),
      "utf8",
    );

    const inputPath = path.join(dir, "decision.json");
    await writeText(
      inputPath,
      JSON.stringify({
        title: "feat(core): accept 16-char ids",
        why: "This keeps generated and validated Lore-id policies aligned.",
        constraints: ["Must keep id policy consistent"],
        tested: ["Unit tests"],
      }, null, 2),
    );

    const message = runWhylog(dir, ["commit", "--from-json", inputPath, "--print-only"]);
    assert.equal(message.status, 0);

    const validate = runWhylog(dir, ["validate", "--stdin", "--json"], {
      input: message.stdout,
    });
    const parsed = JSON.parse(validate.stdout) as { ok: boolean };
    assert.equal(parsed.ok, true);
  });
});

test("whylog validate enforces configured idLength for new messages but preserves history compatibility", async () => {
  await withTempDir("whylog-id-length-policy", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    runWhylog(dir, ["init", "--profile", "minimal", "--yes"]);
    await writeFile(
      path.join(dir, ".whylog", "config.json"),
      JSON.stringify({ version: 1, idLength: 12 }, null, 2),
      "utf8",
    );

    const stdinResult = runWhylog(dir, ["validate", "--stdin", "--json"], {
      allowFailure: true,
      input: commitMessageFixture({ loreId: "abc123def4" }),
    });
    assert.equal(stdinResult.status, 1);
    const stdinParsed = JSON.parse(stdinResult.stdout) as {
      findings: Array<{ code: string }>;
    };
    assert.ok(stdinParsed.findings.some((finding) => finding.code === "protocol.unexpected-lore-id-length"));

    const messagePath = path.join(dir, "history.txt");
    await writeText(messagePath, commitMessageFixture({ loreId: "abc123def4" }));
    runGit(dir, ["commit", "--allow-empty", "-F", messagePath]);

    const historyResult = runWhylog(dir, ["validate", "--rev", "HEAD", "--json"]);
    const historyParsed = JSON.parse(historyResult.stdout) as {
      ok: boolean;
      findings: Array<{ code: string }>;
    };
    assert.equal(historyParsed.ok, true);
    assert.equal(historyParsed.findings.some((finding) => finding.code === "protocol.unexpected-lore-id-length"), false);
  });
});

test("whylog search and squash expose reusable history operations", async () => {
  await withTempDir("whylog-search-squash", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);
    runGit(dir, ["commit", "--allow-empty", "-m", "chore: bootstrap repo"]);

    const filePath = path.join(dir, "src", "app.ts");
    await writeText(filePath, "export const feature = true;\n");
    runGit(dir, ["add", "src/app.ts"]);
    const firstMessagePath = path.join(dir, "first.txt");
    await writeText(
      firstMessagePath,
      commitMessageFixture({
        title: "feat(core): add searchable context",
        why: "This commit mentions remote index rejection so search can find it later.",
        loreId: "abc123def4",
        rejected: ["Introduce a remote index for history search"],
      }),
    );
    runGit(dir, ["commit", "-F", firstMessagePath]);

    await writeText(filePath, "export const feature = false;\n");
    runGit(dir, ["add", "src/app.ts"]);
    const secondMessagePath = path.join(dir, "second.txt");
    await writeText(
      secondMessagePath,
      commitMessageFixture({
        title: "fix(core): refine searchable context",
        why: "This follow-up keeps the same path searchable and linked.",
        loreId: "def456abc9",
        supersedes: ["abc123def4"],
        related: ["999aaa888b"],
      }),
    );
    runGit(dir, ["commit", "-F", secondMessagePath]);

    const search = JSON.parse(runWhylog(dir, ["search", "remote index", "--field", "rejected", "--path", "*app.ts", "--json"]).stdout) as {
      empty: boolean;
      matches: Array<{ loreId?: string; matchedFields: string[] }>;
    };
    assert.equal(search.empty, false);
    assert.equal(search.matches.length, 1);
    assert.equal(search.matches[0]?.loreId, "abc123def4");
    assert.deepEqual(search.matches[0]?.matchedFields, ["rejected"]);

    const rootScopedSearch = JSON.parse(runWhylog(dir, ["search", "searchable", "--path", "src/app", "--json"]).stdout) as {
      empty: boolean;
      matches: Array<{ hash: string }>;
    };
    assert.equal(rootScopedSearch.empty, false);
    assert.equal(rootScopedSearch.matches.length >= 2, true);

    await writeText(path.join(dir, "src", "[cache].ts"), "export const bracketed = true;\n");
    runGit(dir, ["add", "src/[cache].ts"]);
    const bracketMessagePath = path.join(dir, "third.txt");
    await writeText(
      bracketMessagePath,
      commitMessageFixture({
        title: "docs(core): add bracket path fixture",
        why: "This ensures search path filters treat bracketed literals as plain substrings when no simple glob is intended.",
        loreId: "abc789de01",
      }),
    );
    runGit(dir, ["commit", "-F", bracketMessagePath]);

    const literalBracketSearch = JSON.parse(runWhylog(dir, ["search", "bracket path fixture", "--path", "src/[cache].ts", "--json"]).stdout) as {
      empty: boolean;
      matches: Array<{ loreId?: string }>;
    };
    assert.equal(literalBracketSearch.empty, false);
    assert.equal(literalBracketSearch.matches.length, 1);
    assert.equal(literalBracketSearch.matches[0]?.loreId, "abc789de01");

    const squash = JSON.parse(runWhylog(dir, ["squash", "--range", "HEAD~3..HEAD", "--title", "chore: combine context", "--json"]).stdout) as {
      input: { title: string; supersedes: string[]; related: string[] };
      source: Array<{ loreId?: string }>;
      message: string;
    };
    assert.equal(squash.input.title, "chore: combine context");
    assert.deepEqual(squash.source.map((record) => record.loreId).filter(Boolean), ["abc123def4", "def456abc9", "abc789de01"]);
    assert.deepEqual(squash.input.supersedes, ["abc123def4", "def456abc9", "abc789de01"]);
    assert.deepEqual(squash.input.related, ["999aaa888b"]);
    assert.match(squash.message, /Supersedes: abc123def4/);
    assert.match(squash.message, /Supersedes: def456abc9/);
    assert.match(squash.message, /Supersedes: abc789de01/);
  });
});

test("whylog why reports dirty line anchors as actionable input errors", async () => {
  await withTempDir("whylog-dirty-line", async (dir) => {
    runGit(dir, ["init", "-b", "main"]);
    runGit(dir, ["config", "user.name", "Whylog Tests"]);
    runGit(dir, ["config", "user.email", "whylog@example.com"]);

    const filePath = path.join(dir, "src", "dirty.ts");
    await writeText(filePath, "export const value = 1;\n");
    runGit(dir, ["add", "src/dirty.ts"]);

    const messagePath = path.join(dir, "decision.txt");
    await writeText(
      messagePath,
      commitMessageFixture({
        title: "feat(core): add dirty line fixture",
        why: "This creates a committed line before the working tree becomes dirty.",
        loreId: "abc123def4",
      }),
    );
    runGit(dir, ["commit", "-F", messagePath]);

    await writeText(filePath, "export const value = 2;\n");

    const result = runWhylog(dir, ["why", "src/dirty.ts:1"], { allowFailure: true });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /has uncommitted changes/);
  });
});

test("npm pack artifact excludes test output and workspace-only directories", async () => {
  const build = spawnSync("npm", ["run", "build"], {
    cwd: process.cwd(),
    encoding: "utf8",
  });
  assert.equal(build.status, 0, build.stderr || build.stdout);

  const result = spawnSync("node", ["scripts/pack-check.mjs"], {
    cwd: process.cwd(),
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /artifact looks clean/i);
});

test("npm tarball installs and exposes the whylog bin", async () => {
  const build = spawnSync("npm", ["run", "build"], {
    cwd: process.cwd(),
    encoding: "utf8",
  });
  assert.equal(build.status, 0, build.stderr || build.stdout);

  const result = spawnSync("npm", ["run", "pack:smoke"], {
    cwd: process.cwd(),
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /exposes the whylog cli/i);
});

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}
