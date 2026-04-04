import { runCommitCommand } from "../commands/commit.js";
import { runDoctorCommand } from "../commands/doctor.js";
import { runHookCommand } from "../commands/hook.js";
import { runInitCommand } from "../commands/init.js";
import { runContextLikeCommand } from "../commands/query.js";
import { runSearchCommand } from "../commands/search.js";
import { runSquashCommand } from "../commands/squash.js";
import { runValidateCommand } from "../commands/validate.js";
import { InputError } from "../core/errors.js";

export async function runCli(cwd: string, argv: string[]): Promise<void> {
  const [command, ...rest] = argv;
  switch (command) {
    case undefined:
    case "help":
    case "--help":
    case "-h":
      printHelp();
      return;
    case "init":
      await runInitCommand(cwd, rest);
      return;
    case "commit":
      await runCommitCommand(cwd, rest);
      return;
    case "context":
    case "constraints":
    case "rejected":
    case "directives":
    case "why":
    case "stale":
    case "trace":
      await runContextLikeCommand(cwd, command, rest);
      return;
    case "validate":
      await runValidateCommand(cwd, rest);
      return;
    case "doctor":
      await runDoctorCommand(cwd, rest);
      return;
    case "search":
      await runSearchCommand(cwd, rest);
      return;
    case "squash":
      await runSquashCommand(cwd, rest);
      return;
    case "__hook":
      await runHookCommand(cwd, rest);
      return;
    default:
      throw new InputError(`Unknown command '${command}'. Run 'whylog help' for usage.`);
  }
}

function printHelp(): void {
  process.stdout.write(`whylog - Git-native decision memory for AI coding agents

Usage:
  whylog init [--profile minimal|team|ai] [--ai all|agents|claude,copilot,cursor,windsurf] [--no-hooks] [--no-package] [--yes]
  whylog commit -i [--print-only]
  whylog commit --from-json [file|-] [--print-only]
  whylog context <path> [--json] [--since <rev>] [--max <n>] [--follow]
  whylog constraints <path> [--json]
  whylog rejected <path> [--json]
  whylog directives <path> [--json]
  whylog why <path|path:line|path#symbol|symbol> [--json]
  whylog search <query> [--field all|subject|body|trailer|constraints|rejected|directives|tested|not-tested] [--path <substring-or-simple-glob>] [--max <n>] [--json]
  whylog squash <range> [--title <title>] [--json]
  whylog squash --range <range> [--title <title>] [--json]
  whylog stale [--json] [--since <rev>] [--max <n>]
  whylog validate [--message-file <path>|--stdin|--rev <commit>|--range <a..b>] [--strict] [--skip-unstructured] [--skip-revs-file <path>] [--json]
  whylog doctor [--json]
  whylog trace <id> [--json]
`);
}
