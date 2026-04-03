import { loadConfig } from "./config.js";
import { buildDecisionIndex } from "../git/history.js";
import { isGitRepo } from "../git/repo.js";
import { generateLoreId } from "../protocol/message.js";

export async function generateAvailableLoreId(cwd: string): Promise<string> {
  const config = await loadConfig(cwd);
  const idLength = config.idLength;
  if (!(await isGitRepo(cwd))) {
    return generateLoreId(idLength);
  }
  const index = await buildDecisionIndex(cwd);
  let value = generateLoreId(idLength);
  while (index.byId.has(value)) {
    value = generateLoreId(idLength);
  }
  return value;
}
