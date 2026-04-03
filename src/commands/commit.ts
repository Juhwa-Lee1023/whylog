import { readFile } from "node:fs/promises";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

import { flagBoolean, parseArgs } from "../core/argv.js";
import { withTempFile } from "../core/fs.js";
import { generateAvailableLoreId } from "../core/id.js";
import { printJson } from "../core/json.js";
import { compactText, toArray, uniqueStrings } from "../core/text.js";
import { isGitRepo, runGit } from "../git/repo.js";
import { buildDecisionInput, serializeDecision } from "../protocol/message.js";
import type { DecisionInput } from "../protocol/types.js";
import { validateMessage } from "../validation/validate.js";

export async function runCommitCommand(cwd: string, argv: string[]): Promise<void> {
  const { flags, positionals } = parseArgs(argv);
  if (flagBoolean(flags, "help", "h")) {
    printCommitHelp();
    return;
  }
  const printOnly = flagBoolean(flags, "print-only");
  const interactive = flagBoolean(flags, "i");
  const fromJson = Boolean(flags["from-json"]) || positionals[0] === "--from-json";
  const jsonOutput = flagBoolean(flags, "json");

  let inputData: DecisionInput;
  if (interactive) {
    inputData = await promptForDecision(cwd);
  } else if (fromJson || typeof flags["from-json"] === "string") {
    const source =
      (typeof flags["from-json"] === "string" ? String(flags["from-json"]) : undefined) ??
      positionals.find((value) => value !== "--from-json");
    inputData = await readDecisionInputFromJson(source);
  } else {
    throw new Error("Use 'whylog commit -i' or 'whylog commit --from-json [file|-]'.");
  }

  const message = serializeDecision(await completeDecisionInput(cwd, inputData));
  const validation = await validateMessage({ cwd, message });
  if (!validation.ok) {
    throw new Error(`Generated message failed validation.\n${validation.findings.map((finding) => `- ${finding.message}`).join("\n")}`);
  }

  if (jsonOutput) {
    printJson({ message, validation });
    return;
  }

  if (printOnly) {
    process.stdout.write(message);
    return;
  }

  if (!(await isGitRepo(cwd))) {
    throw new Error("whylog commit without --print-only must run inside a Git repository.");
  }

  await withTempFile("whylog-commit", message, async (filePath) => {
    await runGit(cwd, ["commit", "-F", filePath]);
  });
  process.stdout.write("Created commit with whylog trailers.\n");
}

async function promptForDecision(cwd: string): Promise<DecisionInput> {
  const rl = readline.createInterface({ input, output });
  try {
    const title = await rl.question("Title: ");
    const why = await rl.question("Why: ");
    const constraints = toArray(await rl.question("Constraints (comma-separated): "));
    const rejected = toArray(await rl.question("Rejected alternatives (comma-separated): "));
    const directives = toArray(await rl.question("Directives (comma-separated): "));
    const tested = toArray(await rl.question("Tested (comma-separated): "));
    const notTested = toArray(await rl.question("Not tested (comma-separated): "));
    const confidence = (await rl.question("Confidence [low|medium|high] (default medium): ")) || "medium";
    const scopeRisk = (await rl.question("Scope-risk [low|medium|high] (default medium): ")) || "medium";
    const reversibility =
      (await rl.question("Reversibility [clean|partial|hard] (default clean): ")) || "clean";
    const supersedes = toArray(await rl.question("Supersedes Lore-id(s) (comma-separated): "));
    const dependsOn = toArray(await rl.question("Depends-on Lore-id(s) (comma-separated): "));
    const related = toArray(await rl.question("Related Lore-id(s) (comma-separated): "));
    return buildDecisionInput({
      title,
      why,
      constraints,
      rejected,
      directives,
      tested,
      notTested,
      confidence: confidence as DecisionInput["confidence"],
      scopeRisk: scopeRisk as DecisionInput["scopeRisk"],
      reversibility: reversibility as DecisionInput["reversibility"],
      supersedes,
      dependsOn,
      related,
    });
  } finally {
    rl.close();
  }
}

async function readDecisionInputFromJson(source?: string): Promise<DecisionInput> {
  const raw =
    !source || source === "-"
      ? await readStdin()
      : await readFile(source, "utf8");
  const parsed = JSON.parse(raw) as Partial<DecisionInput>;
  return buildDecisionInput({
    ...parsed,
    constraints: uniqueStrings(parsed.constraints ?? []),
    rejected: uniqueStrings(parsed.rejected ?? []),
    directives: uniqueStrings(parsed.directives ?? []),
    tested: uniqueStrings(parsed.tested ?? []),
    notTested: uniqueStrings(parsed.notTested ?? []),
    supersedes: uniqueStrings(parsed.supersedes ?? []),
    dependsOn: uniqueStrings(parsed.dependsOn ?? []),
    related: uniqueStrings(parsed.related ?? []),
  });
}

async function completeDecisionInput(cwd: string, inputData: DecisionInput): Promise<DecisionInput> {
  const loreId = inputData.loreId ?? (await generateAvailableLoreId(cwd));
  return buildDecisionInput({
    ...inputData,
    title: compactText(inputData.title),
    why: compactText(inputData.why),
    loreId,
  });
}
async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

function printCommitHelp(): void {
  process.stdout.write(`whylog commit

Usage:
  whylog commit -i [--print-only] [--json]
  whylog commit --from-json [file|-] [--print-only] [--json]

Options:
  -i             interactive wizard for humans
  --from-json    read commit decision input from a file or stdin
  --print-only   print the generated commit message instead of creating a commit
  --json         print the generated message and validation result as JSON
`);
}
