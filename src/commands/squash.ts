import { flagBoolean, flagString, parseArgs } from "../core/argv.js";
import { InputError } from "../core/errors.js";
import { generateAvailableLoreId } from "../core/id.js";
import { printJson } from "../core/json.js";
import { uniqueStrings } from "../core/text.js";
import { listCommitHashes, readDecisionRecords } from "../git/history.js";
import { buildDecisionInput, isWhylogTrailer, serializeDecision } from "../protocol/message.js";

export async function runSquashCommand(cwd: string, argv: string[]): Promise<void> {
  const { flags, positionals } = parseArgs(argv);
  if (flagBoolean(flags, "help", "h")) {
    printSquashHelp();
    return;
  }

  const range = positionals[0] ?? flagString(flags, "range");
  if (!range) {
    throw new InputError("whylog squash <range> is required.");
  }

  const json = flagBoolean(flags, "json");
  const title = flagString(flags, "title");
  const hashes = await listCommitHashes(cwd, { range });
  const records = (await readDecisionRecords(cwd, hashes))
    .filter((record) => record.loreId || record.trailers.raw.some((entry) => isWhylogTrailer(entry.key)))
    .reverse();

  if (records.length === 0) {
    throw new InputError(`No whylog commit context was found in range '${range}'.`);
  }

  const sourceIds = uniqueStrings(records.map((record) => record.loreId).filter((value): value is string => Boolean(value)));
  const latest = records.at(-1)!;
  const relatedCandidates = uniqueStrings(records.flatMap((record) => record.trailers.related));
  const dependsOnCandidates = uniqueStrings(records.flatMap((record) => record.trailers.dependsOn));

  const input = buildDecisionInput({
    title: title ?? `chore: squash whylog context for ${range}`,
    why: uniqueStrings(records.map((record) => record.body).filter(Boolean)).join("\n\n"),
    constraints: uniqueStrings(records.flatMap((record) => record.trailers.constraints)),
    rejected: uniqueStrings(records.flatMap((record) => record.trailers.rejected)),
    directives: uniqueStrings(records.flatMap((record) => record.trailers.directives)),
    tested: uniqueStrings(records.flatMap((record) => record.trailers.tested)),
    notTested: uniqueStrings(records.flatMap((record) => record.trailers.notTested)),
    confidence: latest.trailers.confidence ?? "medium",
    scopeRisk: latest.trailers.scopeRisk ?? "medium",
    reversibility: latest.trailers.reversibility ?? "clean",
    supersedes: sourceIds,
    dependsOn: dependsOnCandidates.filter((value) => !sourceIds.includes(value)),
    related: relatedCandidates.filter((value) => !sourceIds.includes(value)),
    loreId: await generateAvailableLoreId(cwd),
  });
  const message = serializeDecision(input);
  const source = records.map((record) => ({
    hash: record.hash,
    loreId: record.loreId,
    subject: record.subject,
  }));

  if (json) {
    printJson({ range, input, message, source });
    return;
  }
  process.stdout.write(message);
}

function printSquashHelp(): void {
  process.stdout.write(`whylog squash

Usage:
  whylog squash <range> [--title <title>] [--json]
  whylog squash --range <range> [--title <title>] [--json]

This command prints a draft whylog commit message that folds the structured context
from a commit range into a single replacement decision.
`);
}
