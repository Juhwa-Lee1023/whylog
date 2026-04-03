import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { InputError } from "./errors.js";
import { getRepoRoot } from "../git/repo.js";
import {
  DEFAULT_ID_LENGTH,
  MAX_ID_LENGTH,
  DEFAULT_MAX_COMMITS,
  MIN_ID_LENGTH,
  DEFAULT_STALE_AGE_DAYS,
  DEFAULT_STALE_DRIFT_COMMITS,
  WHYLOG_CONFIG_PATH,
} from "../protocol/constants.js";
import type { WhylogConfig } from "../protocol/types.js";

export interface ResolvedConfigLocation {
  baseDir: string;
  filePath: string;
  source: "whylog";
}

interface LoadConfigOptions {
  resolved?: ResolvedConfigLocation;
}

export const DEFAULT_CONFIG: WhylogConfig = {
  version: 1,
  idLength: DEFAULT_ID_LENGTH,
  validation: {
    mode: "warn",
    blockedPatterns: [],
    internalHosts: [],
  },
  query: {
    maxCommits: DEFAULT_MAX_COMMITS,
  },
  stale: {
    ageDays: DEFAULT_STALE_AGE_DAYS,
    driftCommits: DEFAULT_STALE_DRIFT_COMMITS,
  },
  instructions: {
    targets: ["claude", "copilot", "cursor", "windsurf", "agents"],
  },
};

export async function loadConfig(cwd: string, options: LoadConfigOptions = {}): Promise<WhylogConfig> {
  const resolved = options.resolved ?? await resolveConfigLocation(cwd);
  if (!resolved) {
    return { ...DEFAULT_CONFIG };
  }
  const raw = await readFile(resolved.filePath, "utf8");
  const parsed = JSON.parse(raw) as Partial<WhylogConfig>;
  const idLength = normalizeConfiguredIdLength(parsed.idLength);
  return {
    ...DEFAULT_CONFIG,
    ...parsed,
    idLength,
    validation: { ...DEFAULT_CONFIG.validation, ...parsed.validation },
    query: { ...DEFAULT_CONFIG.query, ...parsed.query },
    stale: { ...DEFAULT_CONFIG.stale, ...parsed.stale },
    instructions: { ...DEFAULT_CONFIG.instructions, ...parsed.instructions },
  };
}

export async function saveConfig(
  cwd: string,
  config: WhylogConfig,
): Promise<string> {
  const outputPath = path.join(cwd, WHYLOG_CONFIG_PATH);
  const normalized: WhylogConfig = {
    ...config,
    idLength: normalizeConfiguredIdLength(config.idLength),
  };
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(normalized, null, 2)}\n`, "utf8");
  return outputPath;
}

export async function resolveConfigLocation(
  cwd: string,
): Promise<ResolvedConfigLocation | undefined> {
  for (const baseDir of await resolveConfigDirectories(cwd)) {
    const filePath = path.join(baseDir, WHYLOG_CONFIG_PATH);
    try {
      await access(filePath);
      return {
        baseDir,
        filePath,
        source: "whylog",
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
  }
  return undefined;
}

export function normalizeConfiguredIdLength(value: number | undefined): number {
  const idLength = value ?? DEFAULT_ID_LENGTH;
  if (!Number.isInteger(idLength) || idLength < MIN_ID_LENGTH || idLength > MAX_ID_LENGTH) {
    throw new InputError(`Config idLength must be an integer between ${MIN_ID_LENGTH} and ${MAX_ID_LENGTH}.`);
  }
  return idLength;
}

async function resolveConfigDirectories(cwd: string): Promise<string[]> {
  const candidates = [cwd];
  try {
    const repoRoot = await getRepoRoot(cwd);
    if (!candidates.includes(repoRoot)) {
      candidates.unshift(repoRoot);
    }
  } catch {
    // Outside a Git repository, fall back to the current working directory.
  }
  return candidates;
}
