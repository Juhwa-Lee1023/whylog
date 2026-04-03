import assert from "node:assert/strict";
import { test } from "node:test";

import { extractDeclarationLocations } from "../../src/core/symbols.js";

test("extractDeclarationLocations recognizes declarations across common languages", () => {
  const cases = [
    {
      file: "src/example.ts",
      symbol: "buildContext",
      source: [
        "export function buildContext() {",
        "  return true;",
        "}",
      ].join("\n"),
      line: 1,
    },
    {
      file: "pkg/example.py",
      symbol: "build_context",
      source: [
        "def build_context():",
        "    return True",
      ].join("\n"),
      line: 1,
    },
    {
      file: "pkg/example.go",
      symbol: "BuildContext",
      source: [
        "func BuildContext() string {",
        "  return \"ok\"",
        "}",
      ].join("\n"),
      line: 1,
    },
    {
      file: "pkg/example.rs",
      symbol: "build_context",
      source: [
        "pub fn build_context() -> bool {",
        "    true",
        "}",
      ].join("\n"),
      line: 1,
    },
    {
      file: "pkg/example.swift",
      symbol: "BuildContext",
      source: [
        "struct BuildContext {",
        "  let value: Int",
        "}",
      ].join("\n"),
      line: 1,
    },
  ];

  for (const entry of cases) {
    const matches = extractDeclarationLocations(entry.file, entry.source, entry.symbol);
    assert.equal(matches.length, 1);
    assert.equal(matches[0]?.line, entry.line);
  }
});

test("extractDeclarationLocations ignores reference-only lines", () => {
  const matches = extractDeclarationLocations(
    "src/example.ts",
    [
      "const value = buildContext();",
      "console.log(buildContext);",
    ].join("\n"),
    "buildContext",
  );

  assert.deepEqual(matches, []);
});

test("extractDeclarationLocations matches method declarations without treating call sites as declarations", () => {
  const matches = extractDeclarationLocations(
    "src/example.ts",
    [
      "class Example {",
      "  buildContext() {",
      "    return true;",
      "  }",
      "}",
      "",
      "buildContext();",
    ].join("\n"),
    "buildContext",
  );

  assert.deepEqual(matches.map((match) => match.line), [2]);
});
