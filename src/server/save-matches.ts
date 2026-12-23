import "server-only";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { buildMatchExport, exportFileName, type ExportInput } from "@/lib/match-export";

export const SAVE_FOLDER = "saved-matches";

/** Writes to a temporary file first, so a crash can't leave half a JSON file. */
export async function saveMatches(input: ExportInput, root = process.cwd()): Promise<string> {
  const folder = join(/* turbopackIgnore: true */ root, SAVE_FOLDER);
  const name = exportFileName(input);
  const target = join(folder, name);
  const temporary = `${target}.${crypto.randomUUID()}.tmp`;
  await mkdir(folder, { recursive: true });
  await writeFile(temporary, JSON.stringify(buildMatchExport(input, new Date().toISOString()), null, 2) + "\n");
  await rename(temporary, target);
  return `${SAVE_FOLDER}/${name}`;
}
