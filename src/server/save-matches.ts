import "server-only";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { buildMatchExport, exportFileName, type ExportInput } from "@/lib/match-export";

export const SAVE_FOLDER = "saved-matches";
const KEEP_DAYS = 7;
const SECONDS_PER_DAY = 86_400;
/** Cloudflare KV accepts one write a second to the same key. */
const KV_RETRY_MS = 1_100;

interface MatchStore {
  put(key: string, value: string, options: { expirationTtl: number }): Promise<void>;
}

const toJson = (input: ExportInput) => JSON.stringify(buildMatchExport(input, new Date().toISOString()), null, 2) + "\n";

/** Saves the matches and says where, for the screen. On Cloudflare there is no lasting disk, so they go to KV. */
export async function saveMatches(input: ExportInput): Promise<string> {
  if (process.env.MATCH_STORE !== "kv") return saveToDisk(input);
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = await getCloudflareContext({ async: true });
  return saveToKv(input, (env as unknown as { SAVED_MATCHES: MatchStore }).SAVED_MATCHES);
}

export async function saveToKv(input: ExportInput, store: MatchStore, retryMs = KV_RETRY_MS): Promise<string> {
  const put = () => store.put(`${SAVE_FOLDER}/${input.cvId}.json`, toJson(input), { expirationTtl: KEEP_DAYS * SECONDS_PER_DAY });
  await put().catch(async () => {
    await sleep(retryMs);
    await put();
  });
  return `private demo storage for ${KEEP_DAYS} days`;
}

/** Writes to a temporary file first, so a crash can't leave half a JSON file. */
export async function saveToDisk(input: ExportInput, root = process.cwd()): Promise<string> {
  const folder = join(/* turbopackIgnore: true */ root, SAVE_FOLDER);
  const name = exportFileName(input);
  const target = join(folder, name);
  const temporary = `${target}.${crypto.randomUUID()}.tmp`;
  await mkdir(folder, { recursive: true });
  await writeFile(temporary, toJson(input));
  await rename(temporary, target);
  return `${SAVE_FOLDER}/${name}`;
}
