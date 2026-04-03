import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { runGit } from "../git/repo.js";

export interface PackageManifest {
  name?: string;
  version?: string;
  repository?: string | { type?: string; url?: string };
  packageManager?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

export interface WhylogInstallSource {
  packageName: string;
  installSpec: string;
  packageRoot: string;
}

export interface DependencyUpdateResult {
  alreadyPresent: boolean;
  updated: boolean;
  manifestPath?: string;
  installSpec?: string;
}

export async function resolveWhylogInstallSource(): Promise<WhylogInstallSource | undefined> {
  const packageRoot = await findNearestPackageRoot(path.dirname(fileURLToPath(import.meta.url)));
  if (!packageRoot) {
    return undefined;
  }

  const manifest = await readManifest(path.join(packageRoot, "package.json"));
  const packageName = manifest.name ?? "whylog";
  const repositoryUrl = await resolveRepositoryUrl(packageRoot, manifest);
  if (!repositoryUrl) {
    return undefined;
  }

  const revision = await resolveRevision(packageRoot);
  return {
    packageName,
    installSpec: revision ? `${repositoryUrl}#${revision}` : `${repositoryUrl}#main`,
    packageRoot,
  };
}

export async function readPackageManifest(repoRoot: string): Promise<{ manifestPath: string; manifest: PackageManifest } | undefined> {
  const manifestPath = path.join(repoRoot, "package.json");
  try {
    return {
      manifestPath,
      manifest: await readManifest(manifestPath),
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

export function hasPackageDependency(manifest: PackageManifest, packageName: string): boolean {
  return Boolean(resolvePackageDependencySpec(manifest, packageName));
}

export function resolvePackageDependencySpec(
  manifest: PackageManifest,
  packageName: string,
): string | undefined {
  return (
    manifest.dependencies?.[packageName] ||
    manifest.devDependencies?.[packageName] ||
    manifest.optionalDependencies?.[packageName]
  );
}

export async function ensurePackageDependency(
  repoRoot: string,
  packageName: string,
  installSpec: string,
): Promise<DependencyUpdateResult> {
  const loaded = await readPackageManifest(repoRoot);
  if (!loaded) {
    return { alreadyPresent: false, updated: false };
  }

  if (hasPackageDependency(loaded.manifest, packageName)) {
    return {
      alreadyPresent: true,
      updated: false,
      manifestPath: loaded.manifestPath,
      installSpec,
    };
  }

  const nextManifest: PackageManifest = {
    ...loaded.manifest,
    devDependencies: sortKeys({
      ...(loaded.manifest.devDependencies ?? {}),
      [packageName]: installSpec,
    }),
  };
  await writeFile(loaded.manifestPath, `${JSON.stringify(nextManifest, null, 2)}\n`, "utf8");
  return {
    alreadyPresent: false,
    updated: true,
    manifestPath: loaded.manifestPath,
    installSpec,
  };
}

async function findNearestPackageRoot(startDir: string): Promise<string | undefined> {
  let current = startDir;
  while (true) {
    try {
      await readFile(path.join(current, "package.json"), "utf8");
      return current;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return undefined;
    }
    current = parent;
  }
}

async function readManifest(filePath: string): Promise<PackageManifest> {
  return JSON.parse(await readFile(filePath, "utf8")) as PackageManifest;
}

async function resolveRepositoryUrl(packageRoot: string, manifest: PackageManifest): Promise<string | undefined> {
  const fromManifest =
    typeof manifest.repository === "string"
      ? manifest.repository
      : manifest.repository?.url;
  const normalizedManifest = normalizeRepositoryUrl(fromManifest);
  if (normalizedManifest) {
    return normalizedManifest;
  }

  const remote = (await runGit(packageRoot, ["config", "--get", "remote.origin.url"], undefined, true)).trim();
  return normalizeRepositoryUrl(remote);
}

async function resolveRevision(packageRoot: string): Promise<string | undefined> {
  const revision = (await runGit(packageRoot, ["rev-parse", "HEAD"], undefined, true)).trim();
  return revision || undefined;
}

function normalizeRepositoryUrl(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  let normalized = value.trim();
  if (!normalized) {
    return undefined;
  }

  if (normalized.startsWith("github:")) {
    normalized = `https://github.com/${normalized.slice("github:".length)}`;
  }
  if (normalized.startsWith("git+")) {
    normalized = normalized.slice("git+".length);
  }
  if (normalized.startsWith("git@github.com:")) {
    normalized = `https://github.com/${normalized.slice("git@github.com:".length)}`;
  }
  if (normalized.startsWith("ssh://git@github.com/")) {
    normalized = `https://github.com/${normalized.slice("ssh://git@github.com/".length)}`;
  }
  if (normalized.startsWith("git://github.com/")) {
    normalized = `https://github.com/${normalized.slice("git://github.com/".length)}`;
  }
  if (normalized.startsWith("http://")) {
    normalized = `https://${normalized.slice("http://".length)}`;
  }

  if (!normalized.startsWith("https://")) {
    return undefined;
  }
  if (!normalized.endsWith(".git")) {
    normalized = `${normalized}.git`;
  }
  return `git+${normalized}`;
}

function sortKeys(values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).sort(([left], [right]) => left.localeCompare(right)));
}
