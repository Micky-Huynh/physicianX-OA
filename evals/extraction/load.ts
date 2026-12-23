import { existsSync, readdirSync, readFileSync } from "node:fs";
import type { Profile } from "@/lib/profile";
import { readPdf } from "@/server/extract";
import { normalizeDraft, upgradeDraft } from "./adapters";
import { loadFixtures, type Fixture, type Variant } from "./fixtures";
import { aliases, golds } from "./gold";
import { AS_OF, RUNS, TIERS, type Run } from "./run-live";
import { score, type Score } from "./score";

export type Scored = Omit<Run, "attempts"> & { attempts: Run["attempts"]; profile: Profile | null; s: Score };

type Models = Record<"gemini" | "interfaze", string>;
/** The calls a successful run in each arm must have made. */
const REQUIRED_CALLS = { A: ["gemini"], B: ["interfaze", "gemini"] } as const;

/** Lists what is wrong with a set of runs. Empty means every planned pair is there exactly once. */
export function coverageProblems(runs: Pick<Run, "arm" | "source" | "variant" | "repeat" | "config" | "fixture" | "attempts">[], fixtures: Fixture[], setId: string, models: Models, requireFixture = true): string[] {
  const problems: string[] = [];
  const seen = new Map<string, number>();
  const key = (r: { arm: string; source: string; variant: string; repeat: number }) => `${r.source}/${r.variant}/r${r.repeat}/${r.arm}`;
  for (const r of runs) {
    seen.set(key(r), (seen.get(key(r)) ?? 0) + 1);
    if (r.config !== setId) problems.push(`${key(r)} belongs to another configuration`);
    const expected = fixtures.find((f) => f.source === r.source && f.variant === r.variant)?.sha256;
    if (r.fixture ? r.fixture !== expected : requireFixture) problems.push(`${key(r)} used a different or unrecorded PDF`);
    const first = r.attempts[0];
    if (first?.ok) {
      for (const provider of REQUIRED_CALLS[r.arm])
        if (!first.calls.some((c) => c.provider === provider)) problems.push(`${key(r)} has no recorded ${provider} call`);
      for (const call of first.calls) {
        if (typeof call.status !== "number" || call.status < 200 || call.status > 299)
          problems.push(`${key(r)} has a non-success HTTP status: ${call.status}`);
        if (call.model !== models[call.provider]) problems.push(`${key(r)} used ${call.model ?? "an unrecorded model"} instead of ${models[call.provider]}`);
      }
    }
  }
  for (const [k, n] of seen) if (n > 1) problems.push(`${k} appears ${n} times`);

  // Honest repeats can return the same draft, but not with the same timings too.
  const recorded = new Map<string, string>();
  for (const r of runs) {
    const content = JSON.stringify(r.attempts);
    const earlier = recorded.get(content);
    if (earlier && earlier !== key(r)) problems.push(`${key(r)} is a copy of ${earlier}`);
    recorded.set(content, earlier ?? key(r));
  }

  for (const { id: source } of golds)
    for (const variant of TIERS.core.variants)
      for (let repeat = 1; repeat <= TIERS.core.repeats; repeat++)
        for (const arm of ["A", "B"]) if (!seen.has(key({ arm, source, variant, repeat }))) problems.push(`${key({ arm, source, variant, repeat })} is missing`);
  return problems;
}

const EMPTY = { value: null, state: "unknown", origin: "cv", evidence: [], complete: false } as const;

/**
 * `replay` rebuilds each profile from its recorded draft with today's rules. `recorded` scores the profile
 * as it was stored, and exists only to show where an older set started from.
 */
export async function loadSet(setId: string, from: "replay" | "recorded") {
  const dir = `${RUNS}/${setId}`;
  if (!existsSync(`${dir}/config.json`)) return null;
  const fixtures = loadFixtures();
  const text = new Map<string, string[]>();
  for (const f of fixtures) text.set(`${f.source}/${f.variant}`, await readPdf(new Uint8Array(readFileSync(f.path))));
  const original = (source: string) => text.get(`${source}/original`)!;
  const raw: Run[] = readdirSync(dir)
    .filter((f) => f.endsWith(".json") && f !== "config.json")
    .sort()
    .map((f) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8")));
  const runs = raw.map((run): Scored => {
    const first = run.attempts[0];
    const gold = golds.find((g) => g.id === run.source)!;
    if (!first.ok || !first.draft) return { ...run, profile: null, s: score(gold, aliases, original(run.source), null) };
    const draft = upgradeDraft(first.draft);
    const profile =
      from === "replay"
        ? normalizeDraft(draft, text.get(`${run.source}/${run.variant}`)!, first.ocrPages, AS_OF)
        : ({ visaEligibility: EMPTY, tentativeStates: EMPTY, ...first.profile } as unknown as Profile);
    return { ...run, profile, s: score(gold, aliases, original(run.source), { draft, profile }) };
  });
  const config = JSON.parse(readFileSync(`${dir}/config.json`, "utf8"));
  // Version 1 didn't record PDF hashes. Its files are unchanged in git, so only that check is relaxed.
  const problems = coverageProblems(raw, fixtures, setId, config, !!config.fixtures);
  return { setId, config, runs, problems, variants: [...new Set(raw.map((r) => r.variant))] as Variant[] };
}
export type RunSet = NonNullable<Awaited<ReturnType<typeof loadSet>>>;
