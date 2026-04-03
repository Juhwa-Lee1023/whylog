export interface ParsedArgs {
  positionals: string[];
  flags: Record<string, string | boolean>;
}

export function parseArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("-")) {
      positionals.push(token);
      continue;
    }
    if (token.startsWith("--")) {
      const eqIndex = token.indexOf("=");
      if (eqIndex >= 0) {
        const key = token.slice(2, eqIndex);
        flags[key] = token.slice(eqIndex + 1);
        continue;
      }
      const key = token.slice(2);
      const next = argv[index + 1];
      if (next && !next.startsWith("-")) {
        flags[key] = next;
        index += 1;
      } else {
        flags[key] = true;
      }
      continue;
    }
    for (const char of token.slice(1)) {
      flags[char] = true;
    }
  }

  return { positionals, flags };
}

export function flagString(
  flags: Record<string, string | boolean>,
  ...keys: string[]
): string | undefined {
  for (const key of keys) {
    const value = flags[key];
    if (typeof value === "string") {
      return value;
    }
  }
  return undefined;
}

export function flagBoolean(
  flags: Record<string, string | boolean>,
  ...keys: string[]
): boolean {
  return keys.some((key) => flags[key] === true || flags[key] === "true");
}
