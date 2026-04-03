#!/usr/bin/env node
import { WhylogError } from "../core/errors.js";
import { runCli } from "../cli/index.js";

runCli(process.cwd(), process.argv.slice(2)).catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(error instanceof WhylogError ? error.exitCode : 3);
});
