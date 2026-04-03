import { access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { runGit } from "../git/repo.js";
import { isWhylogTrailer, parseTrailers } from "../protocol/message.js";
import { renderPrepareSeed } from "../templates/index.js";
import { validateMessageFile } from "../validation/validate.js";

export async function runHookCommand(cwd: string, argv: string[]): Promise<void> {
  const hook = argv[0];
  switch (hook) {
    case "prepare-commit-msg":
      await runPrepareHook(argv.slice(1));
      return;
    case "commit-msg":
      await runCommitMsgHook(cwd, argv.slice(1));
      return;
    default:
      throw new Error(`Unknown hook '${hook}'.`);
  }
}

async function runPrepareHook(argv: string[]): Promise<void> {
  const [messageFile, source] = argv;
  if (!messageFile) {
    throw new Error("prepare-commit-msg requires a message file.");
  }
  if (source && ["merge", "squash", "commit", "message"].includes(source)) {
    return;
  }
  const current = await readFile(messageFile, "utf8");
  if (current.trim().length > 0) {
    return;
  }
  await writeFile(messageFile, renderPrepareSeed(), "utf8");
}

async function runCommitMsgHook(cwd: string, argv: string[]): Promise<void> {
  const [messageFile] = argv;
  if (!messageFile) {
    throw new Error("commit-msg requires a message file.");
  }
  if (await shouldBypassCommitMsgValidation(cwd, messageFile)) {
    return;
  }
  const result = await validateMessageFile(cwd, messageFile, false, { stripComments: true });
  if (!result.ok) {
    process.stderr.write(
      `whylog commit-msg hook blocked the commit.\n${result.findings
        .map((finding) => `- [${finding.level}] ${finding.message}${finding.hint ? ` Hint: ${finding.hint}` : ""}`)
        .join("\n")}\n`,
    );
    process.exitCode = 1;
  }
}

async function shouldBypassCommitMsgValidation(cwd: string, messageFile: string): Promise<boolean> {
  const message = await readFile(messageFile, "utf8");
  const trailers = await parseTrailers(message, { cwd });
  if (trailers.raw.some((entry) => isWhylogTrailer(entry.key))) {
    return false;
  }

  const subject = message.replace(/\r\n/g, "\n").split("\n", 1)[0] ?? "";
  if (subject.startsWith("fixup! ") || subject.startsWith("squash! ")) {
    return true;
  }

  const gitDir = await resolveGitDir(cwd);
  for (const specialFile of ["MERGE_HEAD", "REVERT_HEAD"]) {
    if (await exists(path.join(gitDir, specialFile))) {
      return true;
    }
  }
  return false;
}

async function resolveGitDir(cwd: string): Promise<string> {
  const gitDir = (await runGit(cwd, ["rev-parse", "--git-dir"])).trim();
  return path.isAbsolute(gitDir) ? gitDir : path.join(cwd, gitDir);
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}
