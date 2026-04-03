import { readFile, stat } from "node:fs/promises";
import path from "node:path";

import { InputError } from "./errors.js";
import { runCommand } from "./process.js";
import { getRepoRoot } from "../git/repo.js";
import type { ResolvedLocation } from "../protocol/types.js";

export interface SymbolLocation extends ResolvedLocation {
  kind: "declaration" | "reference";
  preview: string;
  language: string;
}

interface PathScope {
  raw?: string;
  repoRoot: string;
  relativePath?: string;
  absolutePath?: string;
  exactFile: boolean;
}

const SOURCE_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".mts",
  ".cts",
  ".py",
  ".go",
  ".rs",
  ".java",
  ".kt",
  ".kts",
  ".cs",
  ".cpp",
  ".cc",
  ".cxx",
  ".c",
  ".h",
  ".hpp",
  ".hh",
  ".hxx",
  ".rb",
  ".php",
  ".swift",
  ".sh",
  ".bash",
  ".zsh",
]);

export async function resolveSymbolLocations(
  cwd: string,
  symbol: string,
  withinPath?: string,
): Promise<ResolvedLocation[]> {
  const scope = await resolvePathScope(cwd, withinPath);
  const declarations = await findDeclarationLocations(cwd, symbol, scope);
  if (declarations.length === 1) {
    return declarations.map(toResolvedLocation);
  }
  if (declarations.length > 1) {
    throw buildAmbiguousSymbolError(symbol, declarations, scope);
  }

  const references = await findReferenceLocations(cwd, symbol, scope);
  if (references.length === 1) {
    return references.map(toResolvedLocation);
  }
  if (references.length > 1) {
    throw buildAmbiguousReferenceError(symbol, references, scope);
  }
  return [];
}

export function extractDeclarationLocations(
  filePath: string,
  contents: string,
  symbol: string,
): SymbolLocation[] {
  if (!isProbablySourceFile(filePath) || symbol.trim().length === 0) {
    return [];
  }
  const patterns = declarationPatternsFor(filePath, symbol);
  if (patterns.length === 0) {
    return [];
  }
  const language = detectLanguage(filePath);
  return contents
    .replace(/\r\n/g, "\n")
    .split("\n")
    .flatMap((lineText, index) => {
      const preview = lineText.trim();
      if (!preview) {
        return [];
      }
      for (const pattern of patterns) {
        if (pattern.test(lineText)) {
          return [{
            path: normalizePath(filePath),
            line: index + 1,
            kind: "declaration" as const,
            preview,
            language,
          }];
        }
      }
      return [];
    });
}

async function resolvePathScope(cwd: string, withinPath?: string): Promise<PathScope> {
  const repoRoot = await getRepoRoot(cwd);
  if (!withinPath) {
    return { repoRoot, exactFile: false };
  }
  const absolutePath = path.isAbsolute(withinPath)
    ? withinPath
    : path.join(repoRoot, withinPath);
  let exactFile = false;
  try {
    exactFile = (await stat(absolutePath)).isFile();
  } catch {
    exactFile = false;
  }
  return {
    raw: withinPath,
    repoRoot,
    absolutePath,
    relativePath: normalizePath(path.relative(repoRoot, absolutePath) || "."),
    exactFile,
  };
}

async function findDeclarationLocations(
  cwd: string,
  symbol: string,
  scope: PathScope,
): Promise<SymbolLocation[]> {
  const candidates = new Map<string, SymbolLocation>();
  const filePaths = await listCandidateFiles(cwd, symbol, scope);
  for (const filePath of filePaths) {
    const absolutePath = path.isAbsolute(filePath)
      ? filePath
      : path.join(scope.repoRoot, filePath);
    const relativePath = normalizePath(path.relative(scope.repoRoot, absolutePath));
    if (!relativePath || !isProbablySourceFile(relativePath)) {
      continue;
    }
    let contents: string;
    try {
      contents = await readFile(absolutePath, "utf8");
    } catch {
      continue;
    }
    for (const match of extractDeclarationLocations(relativePath, contents, symbol)) {
      const key = `${match.path}:${match.line}`;
      if (!candidates.has(key)) {
        candidates.set(key, match);
      }
    }
  }
  return [...candidates.values()].sort(compareSymbolLocations);
}

async function findReferenceLocations(
  cwd: string,
  symbol: string,
  scope: PathScope,
): Promise<SymbolLocation[]> {
  const output = await gitGrep(cwd, ["-n", "--full-name", "-I", "--fixed-strings", "-e", symbol], scope);
  return parseGrepLocations(output, scope, "reference");
}

async function listCandidateFiles(
  cwd: string,
  symbol: string,
  scope: PathScope,
): Promise<string[]> {
  if (scope.exactFile && scope.relativePath) {
    return [scope.relativePath];
  }
  const output = await gitGrep(cwd, ["-l", "--full-name", "-I", "--fixed-strings", "-e", symbol], scope);
  return output
    .split("\n")
    .map((line) => normalizePath(line.trim()))
    .filter(Boolean);
}

async function gitGrep(
  cwd: string,
  args: string[],
  scope: PathScope,
): Promise<string> {
  const fullArgs = ["grep", ...args];
  if (scope.relativePath) {
    fullArgs.push("--", scope.relativePath);
  }
  const result = await runCommand("git", fullArgs, {
    cwd,
    allowFailure: true,
  });
  return result.exitCode === 0 ? result.stdout : "";
}

function parseGrepLocations(
  output: string,
  scope: PathScope,
  kind: "declaration" | "reference",
): SymbolLocation[] {
  const candidates = new Map<string, SymbolLocation>();
  for (const line of output.split("\n")) {
    const match = line.trim().match(/^(.+?):(\d+):(.*)$/);
    if (!match) {
      continue;
    }
    const filePath = normalizePath(match[1]);
    if (!filePath || !isProbablySourceFile(filePath)) {
      continue;
    }
    const key = `${filePath}:${match[2]}`;
    if (candidates.has(key)) {
      continue;
    }
    candidates.set(key, {
      path: filePath,
      line: Number(match[2]),
      kind,
      preview: match[3]?.trim() ?? "",
      language: detectLanguage(filePath),
    });
  }
  return [...candidates.values()].sort(compareSymbolLocations);
}

function declarationPatternsFor(filePath: string, symbol: string): RegExp[] {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(symbol)) {
    return [];
  }
  const identifier = escapeRegExp(symbol);
  switch (detectLanguage(filePath)) {
    case "typescript":
    case "javascript":
      return [
        new RegExp(`^\\s*(?:export\\s+)?(?:default\\s+)?(?:async\\s+)?function\\s+${identifier}\\b`),
        new RegExp(`^\\s*(?:export\\s+)?(?:default\\s+)?class\\s+${identifier}\\b`),
        new RegExp(`^\\s*(?:export\\s+)?interface\\s+${identifier}\\b`),
        new RegExp(`^\\s*(?:export\\s+)?type\\s+${identifier}\\b`),
        new RegExp(`^\\s*(?:export\\s+)?enum\\s+${identifier}\\b`),
        new RegExp(`^\\s*(?:export\\s+)?(?:const|let|var)\\s+${identifier}\\b`),
        new RegExp(`^\\s*(?:public\\s+|private\\s+|protected\\s+|static\\s+|readonly\\s+|async\\s+)*${identifier}\\s*\\([^)]*\\)\\s*(?::|\\{)`),
      ];
    case "python":
      return [
        new RegExp(`^\\s*def\\s+${identifier}\\b`),
        new RegExp(`^\\s*class\\s+${identifier}\\b`),
      ];
    case "go":
      return [
        new RegExp(`^\\s*func\\s+(?:\\([^)]*\\)\\s*)?${identifier}\\b`),
        new RegExp(`^\\s*type\\s+${identifier}\\b`),
        new RegExp(`^\\s*(?:const|var)\\s+${identifier}\\b`),
      ];
    case "rust":
      return [
        new RegExp(`^\\s*(?:pub(?:\\([^)]*\\))?\\s+)?fn\\s+${identifier}\\b`),
        new RegExp(`^\\s*(?:pub(?:\\([^)]*\\))?\\s+)?(?:struct|enum|trait|type|const|static|mod)\\s+${identifier}\\b`),
      ];
    case "jvm":
      return [
        new RegExp(`^\\s*(?:public|private|protected|internal|open|final|sealed|abstract|static|data|inline|suspend|override|virtual|partial|readonly|\\s)+(?:class|interface|enum|record|object)\\s+${identifier}\\b`),
        new RegExp(`^\\s*(?:public|private|protected|internal|open|final|sealed|abstract|static|data|inline|suspend|override|virtual|partial|readonly|\\s)+[A-Za-z0-9_<>,?.\\[\\]]+\\s+${identifier}\\s*\\(`),
      ];
    case "cpp":
      return [
        new RegExp(`^\\s*(?:template\\s*<.*>\\s*)?(?:class|struct|enum|union)\\s+${identifier}\\b`),
        new RegExp(`^\\s*[A-Za-z_][A-Za-z0-9_:<>*&\\s]+\\s+${identifier}\\s*\\(`),
      ];
    case "ruby":
      return [
        new RegExp(`^\\s*def\\s+${identifier}\\b`),
        new RegExp(`^\\s*(?:class|module)\\s+${identifier}\\b`),
      ];
    case "php":
      return [
        new RegExp(`^\\s*(?:public|private|protected|static|final|abstract|\\s)*(?:function|class|interface|trait)\\s+${identifier}\\b`),
      ];
    case "swift":
      return [
        new RegExp(`^\\s*(?:public|private|fileprivate|internal|open|final|actor|indirect|\\s)*(?:class|struct|enum|protocol|actor|typealias)\\s+${identifier}\\b`),
        new RegExp(`^\\s*(?:public|private|fileprivate|internal|open|final|static|mutating|nonmutating|async|throws|rethrows|\\s)*func\\s+${identifier}\\b`),
        new RegExp(`^\\s*(?:public|private|fileprivate|internal|open|final|static|lazy|\\s)*(?:let|var)\\s+${identifier}\\b`),
      ];
    case "shell":
      return [
        new RegExp(`^\\s*${identifier}\\s*\\(\\)\\s*\\{`),
      ];
    default:
      return [];
  }
}

function detectLanguage(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if ([".ts", ".tsx", ".mts", ".cts"].includes(ext)) {
    return "typescript";
  }
  if ([".js", ".jsx", ".mjs", ".cjs"].includes(ext)) {
    return "javascript";
  }
  if (ext === ".py") {
    return "python";
  }
  if (ext === ".go") {
    return "go";
  }
  if (ext === ".rs") {
    return "rust";
  }
  if ([".java", ".kt", ".kts", ".cs"].includes(ext)) {
    return "jvm";
  }
  if ([".c", ".cc", ".cpp", ".cxx", ".h", ".hh", ".hpp", ".hxx"].includes(ext)) {
    return "cpp";
  }
  if (ext === ".rb") {
    return "ruby";
  }
  if (ext === ".php") {
    return "php";
  }
  if (ext === ".swift") {
    return "swift";
  }
  if ([".sh", ".bash", ".zsh"].includes(ext)) {
    return "shell";
  }
  return "unknown";
}

function isProbablySourceFile(filePath: string): boolean {
  return SOURCE_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function buildAmbiguousSymbolError(
  symbol: string,
  candidates: SymbolLocation[],
  scope: PathScope,
): InputError {
  const rendered = candidates.slice(0, 6).map((candidate) => `${candidate.path}:${candidate.line}`).join(", ");
  const scopeHint = scope.raw ? ` inside '${scope.raw}'` : "";
  return new InputError(
    `Symbol '${symbol}' is ambiguous${scopeHint}. Narrow it with 'path#symbol' or 'path:line'. Candidates: ${rendered}`,
  );
}

function buildAmbiguousReferenceError(
  symbol: string,
  candidates: SymbolLocation[],
  scope: PathScope,
): InputError {
  const rendered = candidates.slice(0, 6).map((candidate) => `${candidate.path}:${candidate.line}`).join(", ");
  const scopeHint = scope.raw ? ` inside '${scope.raw}'` : "";
  return new InputError(
    `Symbol '${symbol}' matched multiple references${scopeHint} and no unique declaration was found. Narrow it with 'path#symbol' or 'path:line'. Candidates: ${rendered}`,
  );
}

function toResolvedLocation(candidate: SymbolLocation): ResolvedLocation {
  return {
    path: candidate.path,
    line: candidate.line,
  };
}

function compareSymbolLocations(left: SymbolLocation, right: SymbolLocation): number {
  if (left.path !== right.path) {
    return left.path.localeCompare(right.path);
  }
  return (left.line ?? 0) - (right.line ?? 0);
}

function normalizePath(value: string): string {
  return value.replace(/\\/g, "/").replace(/^\.\//, "");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
