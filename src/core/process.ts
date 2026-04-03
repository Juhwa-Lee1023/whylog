import { spawn } from "node:child_process";

export interface ExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export async function runCommand(
  command: string,
  args: string[],
  options: {
    cwd?: string;
    input?: string;
    allowFailure?: boolean;
  } = {},
): Promise<ExecResult> {
  return new Promise<ExecResult>((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      stdio: "pipe",
      env: process.env,
    });

    let stdout = "";
    let stderr = "";

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      if (options.allowFailure) {
        resolve({ stdout, stderr: stderr || error.message, exitCode: 1 });
        return;
      }
      reject(error);
    });
    child.on("close", (exitCode) => {
      const result = { stdout, stderr, exitCode: exitCode ?? 1 };
      if (!options.allowFailure && result.exitCode !== 0) {
        reject(new Error(result.stderr.trim() || `${command} ${args.join(" ")} failed`));
        return;
      }
      resolve(result);
    });

    if (options.input) {
      child.stdin.write(options.input);
    }
    child.stdin.end();
  });
}
