import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { draftSchema, EXTRACTION_PROMPT, type Draft } from "@/lib/draft";
import type { Profile } from "@/lib/profile";
import { GEMINI_MODEL, hasGemini, hasInterfaze, INTERFAZE_MODEL } from "@/server/providers";
import { arms, type ArmId } from "./adapters";
import { DIR, loadFixtures, sha256, type Variant } from "./fixtures";
import { golds } from "./gold";
import { sourceHash } from "./versions";

export const AS_OF = "2026-12";
export const RUNS = `${DIR}/runs`;
/** Gap between runs, to stay under the free Gemini tier's per-minute limit. */
const PAUSE_MS = 4_000;
const RETRY_AFTER_MS = 20_000;

export const TIERS: Record<string, { variants: Variant[]; repeats: number }> = {
  smoke: { variants: ["original"], repeats: 1 },
  core: { variants: ["original", "scan-200"], repeats: 3 },
  stress: { variants: ["scan-100-gray", "rotated-90"], repeats: 3 },
};

interface Call {
  provider: "gemini" | "interfaze";
  status: number | "failed";
  ms: number;
  model?: string;
  tokens?: { input: number; output: number };
}
interface Attempt {
  ok: boolean;
  error?: string;
  ms: number;
  calls: Call[];
  draft?: Draft;
  profile?: Profile;
  ocrPages?: string[];
}
export interface Run {
  arm: ArmId;
  source: string;
  variant: Variant;
  repeat: number;
  order: number;
  startedAt: string;
  config: string;
  /** Contents of the PDF that was sent. Absent in version 1 runs. */
  fixture?: string;
  /** Rules that produced the stored profile. Reports rebuild the profile from the draft and never rely on it. */
  normalization?: string;
  /** Only the first attempt is scored. A second one shows whether a retry would have recovered. */
  attempts: Attempt[];
}

/** Everything that can change what a provider returns. A change to any of it starts a new set of runs. */
const config = () => ({
  gemini: GEMINI_MODEL,
  interfaze: INTERFAZE_MODEL,
  prompt: sha256(EXTRACTION_PROMPT).slice(0, 12),
  schema: sha256(JSON.stringify(z.toJSONSchema(draftSchema, { target: "draft-7" }))).slice(0, 12),
  requests: sourceHash("requests"),
  fixtures: sha256(JSON.stringify(loadFixtures().map((f) => [f.source, f.variant, f.sha256]))).slice(0, 12),
});
export const configId = (c = config()) => sha256(JSON.stringify(c)).slice(0, 12);

/** Notes status, time and token counts for each call. Never keeps request bodies or headers. */
function recordCalls(calls: Call[]) {
  const real = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const provider = String(input).includes("interfaze") ? "interfaze" : "gemini";
    const start = Date.now();
    try {
      const res = await real(input, init);
      const text = await res.text();
      const call: Call = { provider, status: res.status, ms: Date.now() - start };
      try {
        const j = JSON.parse(text);
        call.model = j.modelVersion ?? j.model;
        const u = j.usageMetadata ?? j.usage;
        if (u)
          call.tokens = {
            input: u.promptTokenCount ?? u.prompt_tokens ?? 0,
            output: (u.candidatesTokenCount ?? u.completion_tokens ?? 0) + (u.thoughtsTokenCount ?? 0),
          };
      } catch {}
      calls.push(call);
      return new Response(text, { status: res.status, headers: res.headers });
    } catch (e) {
      calls.push({ provider, status: "failed", ms: Date.now() - start });
      throw e;
    }
  };
  return () => void (globalThis.fetch = real);
}

async function attempt(arm: ArmId, path: string): Promise<Attempt> {
  const calls: Call[] = [];
  const restore = recordCalls(calls);
  const start = Date.now();
  try {
    const result = await arms[arm](new Uint8Array(readFileSync(path)), AS_OF);
    return { ok: true, ms: Date.now() - start, calls, ...result };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "unknown", ms: Date.now() - start, calls };
  } finally {
    restore();
  }
}

export async function runLive(tierName: string, confirmed: boolean) {
  const tier = TIERS[tierName];
  if (!tier) throw new Error(`Unknown tier "${tierName}". Use ${Object.keys(TIERS).join(", ")}.`);
  const missing = [!hasGemini() && "GEMINI_API_KEY", !hasInterfaze() && "INTERFAZE_API_KEY"].filter(Boolean);
  if (missing.length) throw new Error(`Missing ${missing.join(" and ")}. That arm would be untested, so nothing was run.`);

  const id = configId();
  const file = (r: Pick<Run, "arm" | "source" | "variant" | "repeat">) => `${RUNS}/${id}/${r.source}_${r.variant}_r${r.repeat}_${r.arm}.json`;
  const fixtures = loadFixtures();
  const plan: Pick<Run, "arm" | "source" | "variant" | "repeat">[] = [];
  for (let repeat = 1; repeat <= tier.repeats; repeat++)
    for (const variant of tier.variants)
      golds.forEach(({ id: source }, s) => {
        // Alternate which arm goes first, so neither always benefits from running second.
        const order: ArmId[] = (repeat + s) % 2 ? ["A", "B"] : ["B", "A"];
        for (const arm of order) plan.push({ arm, source, variant, repeat });
      });
  const todo = plan.filter((p) => !existsSync(file(p)));
  const ocr = todo.filter((p) => p.arm === "B").length;
  console.log(`${tierName}: ${todo.length} of ${plan.length} runs to do. ${todo.length} Gemini and ${ocr} Interfaze calls, at most double with retries.`);
  if (!confirmed) return console.log("Nothing sent. Add --confirm to make these calls.");

  mkdirSync(`${RUNS}/${id}`, { recursive: true });
  writeFileSync(`${RUNS}/${id}/config.json`, JSON.stringify(config(), null, 2));
  for (const [order, p] of todo.entries()) {
    const { path, sha256: fixture } = fixtures.find((f) => f.source === p.source && f.variant === p.variant)!;
    const startedAt = new Date().toISOString();
    const attempts = [await attempt(p.arm, path)];
    if (!attempts[0].ok) {
      await sleep(RETRY_AFTER_MS);
      attempts.push(await attempt(p.arm, path));
    }
    writeFileSync(file(p), JSON.stringify({ ...p, order, startedAt, config: id, fixture, normalization: sourceHash("normalization"), attempts } satisfies Run, null, 2));
    console.log(`${order + 1}/${todo.length} ${p.source} ${p.variant} r${p.repeat} ${p.arm}: ${attempts.map((a) => (a.ok ? `ok ${(a.ms / 1000).toFixed(1)}s` : a.error)).join(" -> ")}`);
    await sleep(PAUSE_MS);
  }
}
