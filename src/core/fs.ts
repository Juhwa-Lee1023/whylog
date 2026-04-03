import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export async function withTempFile(
  prefix: string,
  contents: string,
  callback: (filePath: string) => Promise<void>,
): Promise<void> {
  const dir = await mkdtemp(path.join(tmpdir(), `${prefix}-`));
  const filePath = path.join(dir, "message.txt");
  await writeFile(filePath, contents, "utf8");
  try {
    await callback(filePath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
