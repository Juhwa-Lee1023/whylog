import { readFile } from "node:fs/promises";

import { InputError } from "../core/errors.js";
import { flagBoolean, flagString, parseArgs } from "../core/argv.js";
import { printJson } from "../core/json.js";
import { buildDecisionIndex, listCommitHashes, readCommitMessages } from "../git/history.js";
import { formatFindings } from "../output/format.js";
import { parseTrailers } from "../protocol/message.js";
import { validateCommit, validateMessage, validateMessageFile } from "../validation/validate.js";

export async function runValidateCommand(cwd: string, argv: string[]): Promise<void> {
  const { flags } = parseArgs(argv);
  if (flagBoolean(flags, "help", "h")) {
    printValidateHelp();
    return;
  }
  const json = flagBoolean(flags, "json");
  const strict = flagBoolean(flags, "strict");
  const skipUnstructured = flagBoolean(flags, "skip-unstructured");
  const messageFile = flagString(flags, "message-file");
  const rev = flagString(flags, "rev");
  const range = flagString(flags, "range");
  const skipRevsFile = flagString(flags, "skip-revs-file");
  const stdin = flagBoolean(flags, "stdin");

  if (messageFile) {
    const result = await validateMessageFile(cwd, messageFile, strict);
    if (json) {
      printJson(result);
    } else {
      process.stdout.write(`${formatFindings(result.findings, result.mode)}\n`);
    }
    process.exitCode = result.ok ? 0 : 1;
    return;
  }

  if (stdin) {
    const message = await readStdin();
    const result = await validateMessage({ cwd, message, strict });
    if (json) {
      printJson(result);
    } else {
      process.stdout.write(`${formatFindings(result.findings, result.mode)}\n`);
    }
    process.exitCode = result.ok ? 0 : 1;
    return;
  }

  if (range) {
    const hashes = await listCommitHashes(cwd, { range });
    const messagesByHash = await readCommitMessages(cwd, hashes);
    const skippedRevs = skipRevsFile
      ? await readSkippedRevsFile(skipRevsFile)
      : new Set<string>();
    const knownLoreIds = new Set(
      (
        await Promise.all(
          hashes.map(async (hash) => {
            const trailers = await parseTrailers(messagesByHash.get(hash) ?? "", { cwd });
            return trailers.loreId ? [trailers.loreId] : [];
          }),
        )
      ).flat(),
    );
    let sharedIndex: Awaited<ReturnType<typeof buildDecisionIndex>> | undefined;
    const indexLoader = async () => {
      sharedIndex ??= await buildDecisionIndex(cwd);
      return sharedIndex;
    };
    const commits = [];
    let ok = true;
    for (const hash of hashes) {
      const result = skippedRevs.has(hash)
        ? await validateCommit(cwd, hash, strict, {
            skipValidation: true,
            skipReason: "Commit is explicitly skipped from range validation.",
          })
        : await validateCommit(cwd, hash, strict, {
            message: messagesByHash.get(hash),
            skipUnstructured,
            index: sharedIndex,
            indexLoader,
            knownLoreIds,
          });
      commits.push({ hash, ...result });
      ok = ok && result.ok;
    }
    if (json) {
      printJson({ ok, commits });
    } else {
      for (const commit of commits) {
        const rendered = commit.skipped
          ? `Validation skipped (${commit.mode}): ${commit.skipReason}`
          : formatFindings(commit.findings, commit.mode);
        process.stdout.write(`${commit.hash}\n${rendered}\n\n`);
      }
    }
    process.exitCode = ok ? 0 : 1;
    return;
  }

  const targetRev = rev ?? "HEAD";
  const result = await validateCommit(cwd, targetRev, strict, { skipUnstructured });
  if (json) {
    printJson({ hash: targetRev, ...result });
  } else {
    const rendered = result.skipped
      ? `Validation skipped (${result.mode}): ${result.skipReason}`
      : formatFindings(result.findings, result.mode);
    process.stdout.write(`${rendered}\n`);
  }
  process.exitCode = result.ok ? 0 : 1;
}

function printValidateHelp(): void {
  process.stdout.write(`whylog validate

Usage:
  whylog validate --message-file <path> [--strict] [--json]
  whylog validate --stdin [--strict] [--json]
  whylog validate --rev <commit> [--strict] [--skip-unstructured] [--json]
  whylog validate --range <a..b> [--strict] [--skip-unstructured] [--skip-revs-file <path>] [--json]

Exit codes:
  0  validation passed or a non-error empty result
  1  validation failed
  2  invalid input such as a bad revision or range
  3  unexpected internal failure
`);
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function readSkippedRevsFile(filePath: string): Promise<Set<string>> {
  try {
    const content = await readFile(filePath, "utf8");
    return new Set(
      content
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new InputError(`Unable to read skip revs file '${filePath}': ${message}`);
  }
}
