import { flagBoolean, flagString, parseArgs } from "../core/argv.js";
import { InputError } from "../core/errors.js";
import { printJson } from "../core/json.js";
import { buildContextResult, buildStaleResult, buildTraceGraph, resolveWhyTarget } from "../core/query.js";
import { formatContext, formatFilteredContext, formatStale, formatTrace, formatWhy } from "../output/format.js";

export async function runContextLikeCommand(
  cwd: string,
  command: "context" | "constraints" | "rejected" | "directives" | "why" | "stale" | "trace",
  argv: string[],
): Promise<void> {
  const { flags, positionals } = parseArgs(argv);
  if (flagBoolean(flags, "help", "h")) {
    printContextLikeHelp(command);
    return;
  }
  const json = flagBoolean(flags, "json");
  const since = flagString(flags, "since");
  const max = Number(flagString(flags, "max") ?? 0) || undefined;
  const follow = flagBoolean(flags, "follow");

  switch (command) {
    case "context": {
      const target = positionals[0];
      if (!target) throw new InputError("whylog context <path> is required.");
      const result = await buildContextResult(cwd, target, { since, max, follow });
      if (json) return printJson(result);
      process.stdout.write(`${formatContext(result)}\n`);
      return;
    }
    case "constraints":
    case "rejected":
    case "directives": {
      const target = positionals[0];
      if (!target) throw new InputError(`whylog ${command} <path> is required.`);
      const result = await buildContextResult(cwd, target, { since, max, follow });
      if (json) return printJson(result);
      process.stdout.write(`${formatFilteredContext(result, command)}\n`);
      return;
    }
    case "why": {
      const target = positionals[0];
      if (!target) throw new InputError("whylog why <path|path:line|path#symbol|symbol> is required.");
      const result = await resolveWhyTarget(cwd, target, { since, max, follow });
      if (json) return printJson(result);
      process.stdout.write(`${formatWhy(result)}\n`);
      return;
    }
    case "stale": {
      const result = await buildStaleResult(cwd, { since, max, follow });
      if (json) return printJson(result);
      process.stdout.write(`${formatStale(result)}\n`);
      return;
    }
    case "trace": {
      const loreId = positionals[0];
      if (!loreId) throw new InputError("whylog trace <id> is required.");
      const graph = await buildTraceGraph(cwd, loreId);
      if (json) return printJson(graph);
      process.stdout.write(`${formatTrace(graph)}\n`);
      return;
    }
  }
}

function printContextLikeHelp(
  command: "context" | "constraints" | "rejected" | "directives" | "why" | "stale" | "trace",
): void {
  const usage = {
    context: "whylog context <path> [--json] [--since <rev>] [--max <n>] [--follow]",
    constraints: "whylog constraints <path> [--json] [--since <rev>] [--max <n>] [--follow]",
    rejected: "whylog rejected <path> [--json] [--since <rev>] [--max <n>] [--follow]",
    directives: "whylog directives <path> [--json] [--since <rev>] [--max <n>] [--follow]",
    why: "whylog why <path|path:line|path#symbol|symbol> [--json] [--since <rev>] [--max <n>] [--follow]",
    stale: "whylog stale [--json] [--since <rev>] [--max <n>]",
    trace: "whylog trace <id> [--json]",
  } as const;

  process.stdout.write(`${command === "why" ? "whylog why" : `whylog ${command}`}\n\nUsage:\n  ${usage[command]}\n`);
}
