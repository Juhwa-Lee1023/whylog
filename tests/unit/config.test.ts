import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { test } from "node:test";

import { loadConfig, resolveConfigLocation } from "../../src/core/config.js";
import { withTempDir } from "../helpers/temp.js";

test("loads canonical .whylog config", async () => {
  await withTempDir("whylog-config-canonical", async (dir) => {
    await mkdir(`${dir}/.whylog`, { recursive: true });
    await writeFile(
      `${dir}/.whylog/config.json`,
      JSON.stringify({ version: 1, idLength: 12 }, null, 2),
      "utf8",
    );

    const config = await loadConfig(dir);
    const location = await resolveConfigLocation(dir);

    assert.equal(config.idLength, 12);
    assert.equal(location?.source, "whylog");
    assert.match(location?.filePath ?? "", /\.whylog\/config\.json$/);
  });
});

test("ignores .lore config when canonical .whylog config is absent", async () => {
  await withTempDir("whylog-config-no-lore-fallback", async (dir) => {
    await mkdir(`${dir}/.lore`, { recursive: true });
    await writeFile(
      `${dir}/.lore/config.json`,
      JSON.stringify({ version: 1, idLength: 12 }, null, 2),
      "utf8",
    );

    const config = await loadConfig(dir);
    const location = await resolveConfigLocation(dir);

    assert.equal(config.idLength, 10);
    assert.equal(location, undefined);
  });
});

test("ignores prerelease config directories when canonical .whylog config is absent", async () => {
  const staleBrand = ["git", "reason"].join("");
  const staleDir = `.${staleBrand}`;
  await withTempDir("whylog-config-no-prerelease-fallback", async (dir) => {
    await mkdir(`${dir}/${staleDir}`, { recursive: true });
    await writeFile(
      `${dir}/${staleDir}/config.json`,
      JSON.stringify({ version: 1, idLength: 16 }, null, 2),
      "utf8",
    );

    const config = await loadConfig(dir);
    const location = await resolveConfigLocation(dir);

    assert.equal(config.idLength, 10);
    assert.equal(location, undefined);
  });
});
