import { mkdirSync, writeFileSync } from "node:fs";
import { jobs } from "@/lib/jobs";
import { matchAll, POLICY_VERSION } from "@/lib/matching";
import type { ArmId } from "./adapters";
import { DIR, type Variant } from "./fixtures";
import { golds } from "./gold";
import { loadSet, type RunSet, type Scored } from "./load";
import { AS_OF, configId, TIERS } from "./run-live";
import { f1, ratio } from "./score";
import { sourceHash } from "./versions";

/** The first live set, recorded before the shared fixes. */
const BASELINE = "d67429a5be7d";
const F1_TARGET = 0.9;
const SCAN_GAIN = 0.05;
/** Added in version 2. Critical claims must all be cited; the rest nearly all. */
const EVIDENCE_TARGET = 0.95;
/** Added in version 3. */
const ROLE_TARGET = 0.95;
const ARMS: ArmId[] = ["A", "B"];
const NAME = { A: "A direct", B: "B Interfaze" };

const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((n, x) => n + f(x), 0);
const mean = (xs: (number | null)[]) => {
  const ok = xs.filter((x) => x !== null);
  return ok.length ? sum(ok, (x) => x) / ok.length : null;
};
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2 : null;
};
const num = (x: number | null, d = 3) => (x === null ? "N/A" : x.toFixed(d));
const total = (rs: Scored[]) => ({ tp: sum(rs, (r) => r.s.tp), fp: sum(rs, (r) => r.s.fp), fn: sum(rs, (r) => r.s.fn) });
const table = (head: string[], rows: string[][]) =>
  [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
const cell = (s: string) => s.replace(/\|/g, "\\|");

function summarize(rs: Scored[]) {
  const perPhysician = golds.map((g) => f1(total(rs.filter((r) => r.source === g.id))));
  const groups = new Map<string, Scored[]>();
  for (const r of rs) groups.set(`${r.source}/${r.variant}`, [...(groups.get(`${r.source}/${r.variant}`) ?? []), r]);
  const calls = rs.flatMap((r) => r.attempts.flatMap((a) => a.calls));
  const tokens = (p: string, k: "input" | "output") => sum(calls.filter((c) => c.provider === p), (c) => c.tokens?.[k] ?? 0);
  return {
    runs: rs.length,
    valid: rs.filter((r) => r.s.valid).length,
    recoveredByRetry: rs.filter((r) => !r.attempts[0].ok && r.attempts[1]?.ok).length,
    ...total(rs),
    precision: ratio(total(rs).tp, total(rs).tp + total(rs).fp),
    recall: ratio(total(rs).tp, total(rs).tp + total(rs).fn),
    pooledF1: f1(total(rs)),
    meanPhysicianF1: mean(perPhysician),
    perPhysicianF1: Object.fromEntries(golds.map((g, i) => [g.id, perPhysician[i]])),
    criticalIssues: sum(rs, (r) => r.s.issues.filter((i) => i.critical).length),
    runsWithCritical: rs.filter((r) => r.s.issues.some((i) => i.critical)).length,
    unknownKept: sum(rs, (r) => r.s.unknownKept),
    unknownTotal: sum(rs, (r) => r.s.unknownTotal),
    unsupported: total(rs).fp,
    predicted: total(rs).tp + total(rs).fp,
    evidenced: sum(rs, (r) => r.s.evidenced),
    evidenceTotal: sum(rs, (r) => r.s.evidenceTotal),
    criticalUncited: sum(rs, (r) => r.s.criticalUncited),
    roleChecksRight: sum(rs, (r) => r.s.roleChecksRight),
    roleChecksTotal: sum(rs, (r) => r.s.roleChecksTotal),
    quotes: { verbatim: sum(rs, (r) => r.s.quotes.verbatim), stitched: sum(rs, (r) => r.s.quotes.stitched), altered: sum(rs, (r) => r.s.quotes.altered) },
    stableGroups: [...groups.values()].filter((g) => g.length === 3 && g.every((r) => r.s.valid) && new Set(g.map((r) => r.s.fingerprint)).size === 1).length,
    groups: groups.size,
    fieldsFlaggedPerRun: ratio(sum(rs, (r) => r.s.fieldsFlagged), rs.length),
    medianSeconds: median(rs.filter((r) => r.attempts[0].ok).map((r) => r.attempts[0].ms / 1000)),
    tokens: { gemini: [tokens("gemini", "input"), tokens("gemini", "output")], interfaze: [tokens("interfaze", "input"), tokens("interfaze", "output")] },
  };
}
type Summary = ReturnType<typeof summarize>;

const gates = (m: Summary, complete: boolean) => ({
  "Complete, unique pairs": complete,
  "Every draft valid": m.valid === m.runs,
  "No critical errors": m.criticalIssues === 0,
  "Unknowns stay unknown": m.unknownKept === m.unknownTotal,
  "No altered quotes": m.quotes.altered === 0,
  "Every critical claim cited": m.criticalUncited === 0,
  [`At least ${EVIDENCE_TARGET * 100}% of claims cited`]: (ratio(m.evidenced, m.evidenceTotal) ?? 0) >= EVIDENCE_TARGET,
  [`At least ${ROLE_TARGET * 100}% of role titles and focuses right`]: (ratio(m.roleChecksRight, m.roleChecksTotal) ?? 0) >= ROLE_TARGET,
  [`Mean physician F1 at least ${F1_TARGET}`]: (m.meanPhysicianF1 ?? 0) >= F1_TARGET,
});
const passes = (m: Summary, complete: boolean) => Object.values(gates(m, complete)).every(Boolean);

export async function buildReport() {
  const current = await loadSet(configId(), "replay");
  if (current) {
    const failed = writeResults(current);
    await writeComparison(current);
    if (failed) throw new Error("One or more eval gates failed. See RESULTS.md for details.");
  } else {
    console.log("No live runs recorded for the current prompt, schema, models and PDFs.");
    await writeComparison(null);
    throw new Error("No current runs to check.");
  }
}

const COMPARISON_ERRATUM =
  '> **Erratum (2026-12-23).** The "Before" column\'s critical error count (12/18 in both arms) is inflated by a format change: the v2 scorer requires `visaEligibility` and `tentativeStates`, which the v1 format could not represent, guaranteeing failures for Camille and Rafael. Under the v1 scorer the counts were 4/18 (direct) and 7/18 (Interfaze). See [DECISION.md](DECISION.md) for the corrected comparison.';

/** The same scorer over three stages, so any difference comes from the pipeline and not the yardstick. */
async function writeComparison(current: RunSet | null) {
  const before = await loadSet(BASELINE, "recorded");
  const replay = await loadSet(BASELINE, "replay");
  if (!before || !replay) return console.log("The version 1 runs are not on this machine, so there is nothing to compare.");
  const stages = [["Before", before], ["Replay", replay], ["Rerun", current]] as const;
  const sections = ARMS.map((arm) => {
    const cols = stages.map(([, set]) => {
      if (!set) return null;
      const of = (vs: Variant[]) => summarize(set.runs.filter((r) => r.arm === arm && vs.includes(r.variant)));
      return { set, all: of(TIERS.core.variants), original: of(["original"]), scan: of(["scan-200"]) };
    });
    type Col = NonNullable<(typeof cols)[number]>;
    const row = (label: string, f: (c: Col) => string) => [label, ...cols.map((c) => (c ? f(c) : "not run"))];
    return `## ${NAME[arm]}\n\n` + table(["Outcome", ...stages.map(([n]) => n)], [
      row("Valid drafts", (c) => `${c.all.valid}/${c.all.runs}`),
      row("Mean physician F1, original / scan", (c) => `${num(c.original.meanPhysicianF1)} / ${num(c.scan.meanPhysicianF1)}`),
      row("TP / FP / FN", (c) => `${c.all.tp} / ${c.all.fp} / ${c.all.fn}`),
      row("Critical errors (runs affected)", (c) => `${c.all.criticalIssues} (${c.all.runsWithCritical}/${c.all.runs})`),
      row("Unknown fields kept unknown", (c) => `${c.all.unknownKept}/${c.all.unknownTotal}`),
      row("Claims fully cited", (c) => `${c.all.evidenced}/${c.all.evidenceTotal}`),
      row("Role titles and focuses right", (c) => `${c.all.roleChecksRight}/${c.all.roleChecksTotal}`),
      row("Critical claims not fully cited", (c) => `${c.all.criticalUncited}`),
      row("Groups identical across 3 repeats", (c) => `${c.all.stableGroups}/${c.all.groups}`),
      row("Fields flagged per run, original / scan", (c) => `${num(c.original.fieldsFlaggedPerRun, 1)} / ${num(c.scan.fieldsFlaggedPerRun, 1)}`),
      row("Median seconds", (c) => num(c.all.medianSeconds, 1)),
      row("Formats passing every gate", (c) => TIERS.core.variants.filter((v) => passes(v === "original" ? c.original : c.scan, !c.set.problems.length)).join(", ") || "none"),
    ]);
  });
  const text = [
    "# Before and after",
    "All three columns use the version 3 answer key and scorer.",
    COMPARISON_ERRATUM,
    "- **Before:** version 1 drafts with the profiles the app built at the time.\n- **Replay:** the same version 1 drafts, rebuilt with the current rules. No new AI calls.\n- **Rerun:** new drafts from the current prompt, with the current rules.",
    ...sections,
    `Coverage problems: ${stages.map(([n, set]) => `${n} ${set ? set.problems.length : "not run"}`).join(", ")}. Before and replay timings are the same recorded calls.`,
  ].join("\n\n");
  writeFileSync(`${DIR}/reports/COMPARISON.md`, text + "\n");
  console.log(`Wrote ${DIR}/reports/COMPARISON.md`);
}

/** Returns true if any gate failed or coverage problems exist. */
function writeResults({ runs, problems, config: extraction }: RunSet): boolean {
  const complete = problems.length === 0;
  const config = { ...extraction, normalization: sourceHash("normalization"), scoring: sourceHash("scoring"), matching: POLICY_VERSION, asOf: AS_OF };
  const pick = (arm: ArmId, variants: Variant[]) => runs.filter((r) => r.arm === arm && variants.includes(r.variant));
  const formats = [...new Set(runs.map((r) => r.variant))];
  const core = TIERS.core.variants;
  const planned = golds.length * core.length * TIERS.core.repeats;
  const byFormat = Object.fromEntries(formats.map((v) => [v, { A: summarize(pick("A", [v])), B: summarize(pick("B", [v])) }]));
  const all = { A: summarize(pick("A", core)), B: summarize(pick("B", core)) };

  // Paired claim wins: same source, format and repeat.
  const wins: Record<string, { A: number; B: number; shared: number }> = {};
  for (const a of runs.filter((r) => r.arm === "A")) {
    const b = runs.find((r) => r.arm === "B" && r.source === a.source && r.variant === a.variant && r.repeat === a.repeat);
    if (!b) continue;
    for (const c of golds.find((g) => g.id === a.source)!.claims.map((x) => x.match[0])) {
      const [inA, inB] = [a.s.matched.includes(c), b.s.matched.includes(c)];
      if (inA && inB) continue;
      const w = (wins[c.split(":")[0]] ??= { A: 0, B: 0, shared: 0 });
      w[inA ? "A" : inB ? "B" : "shared"]++;
    }
  }

  const failures = new Map<string, { source: string; variant: string; field: string; kind: string; expected: string; observed: string; critical: boolean; A: number[]; B: number[] }>();
  for (const r of runs)
    for (const i of r.s.issues) {
      const key = [r.source, r.variant, i.field, i.kind, i.expected, i.observed].join("~");
      const f = failures.get(key) ?? { source: r.source, variant: r.variant, field: i.field, kind: i.kind, expected: i.expected, observed: i.observed, critical: i.critical, A: [], B: [] };
      f[r.arm].push(r.repeat);
      failures.set(key, f);
    }
  const failureList = [...failures.values()].sort((a, b) => Number(b.critical) - Number(a.critical) || a.source.localeCompare(b.source) || a.field.localeCompare(b.field));

  const topJobs = runs.map((r) => {
    const profile = r.profile;
    if (!profile) return { ...id(r), top: null, status: null, score: null };
    const [m] = matchAll(profile, jobs, { applyTn: true, asOf: AS_OF });
    return { ...id(r), top: m.jobId, status: m.status, score: m.score };
  });

  mkdirSync(`${DIR}/reports`, { recursive: true });
  const results = {
    config, coverageProblems: problems, core: all, byFormat,
    gates: Object.fromEntries(formats.map((v) => [v, { A: gates(byFormat[v].A, complete), B: gates(byFormat[v].B, complete) }])),
    wins, failures: failureList, beforeReviewTopJob: topJobs,
    runs: runs.map((r) => ({ ...id(r), order: r.order, startedAt: r.startedAt, attempts: r.attempts.map(({ ok, error, ms, calls }) => ({ ok, error, ms, calls })), score: { ...r.s, matched: undefined } })),
  };
  writeFileSync(`${DIR}/reports/results.json`, JSON.stringify(results, null, 2) + "\n");

  const row = (label: string, f: (m: Summary) => string) => [label, f(all.A), f(all.B)];
  const md = [
    "# Extraction eval: measured results",
    "Generated by `npm run eval:extraction`. The decision and its limits are in [DECISION.md](DECISION.md).",
    `Core set ${complete ? "complete, each pair present once" : `INCOMPLETE (${problems.length} problems, see results.json)`}: ${all.A.runs} direct and ${all.B.runs} Interfaze runs of ${planned} planned each. Config \`${JSON.stringify(config)}\``,
    "## Core set",
    table(["Outcome", NAME.A, NAME.B], [
      row("Valid drafts on first attempt", (m) => `${m.valid}/${m.runs}`),
      row("Recovered by one retry", (m) => `${m.recoveredByRetry}`),
      ["Mean physician F1, original", num(byFormat.original?.A.meanPhysicianF1 ?? null), num(byFormat.original?.B.meanPhysicianF1 ?? null)],
      ["Mean physician F1, scan", num(byFormat["scan-200"]?.A.meanPhysicianF1 ?? null), num(byFormat["scan-200"]?.B.meanPhysicianF1 ?? null)],
      row("Pooled F1 (precision / recall)", (m) => `${num(m.pooledF1)} (${num(m.precision)} / ${num(m.recall)})`),
      row("TP / FP / FN", (m) => `${m.tp} / ${m.fp} / ${m.fn}`),
      row("Critical errors (runs affected)", (m) => `${m.criticalIssues} (${m.runsWithCritical}/${m.runs})`),
      row("Unknown fields kept unknown", (m) => `${m.unknownKept}/${m.unknownTotal}`),
      row("Unsupported claims", (m) => `${m.unsupported}/${m.predicted}`),
      row("Claims fully cited", (m) => `${m.evidenced}/${m.evidenceTotal}`),
      row("Role titles and focuses right", (m) => `${m.roleChecksRight}/${m.roleChecksTotal}`),
      row("Quotes verbatim / stitched / altered", (m) => `${m.quotes.verbatim} / ${m.quotes.stitched} / ${m.quotes.altered}`),
      row("Groups identical across 3 repeats", (m) => `${m.stableGroups}/${m.groups}`),
      row("Median seconds", (m) => num(m.medianSeconds, 1)),
      row("Gemini tokens in / out", (m) => m.tokens.gemini.join(" / ")),
      row("Interfaze tokens in / out", (m) => m.tokens.interfaze.join(" / ")),
      ["Total cost", "unknown", "unknown"],
    ]),
    "## By physician and format",
    table(["Format", "CV", ...ARMS.flatMap((a) => [`${NAME[a]} TP/FP/FN`, "F1"])],
      formats.flatMap((v) => golds.map((g) => [v, g.id, ...ARMS.flatMap((a) => { const t = total(pick(a, [v]).filter((r) => r.source === g.id)); return [`${t.tp}/${t.fp}/${t.fn}`, num(f1(t))]; })]))),
    "Fields flagged for review per run, out of 13: " + formats.map((v) => `${v} A ${num(byFormat[v].A.fieldsFlaggedPerRun, 1)}, B ${num(byFormat[v].B.fieldsFlaggedPerRun, 1)}`).join("; ") + ".",
    "## Gates",
    table(["Gate", ...formats.flatMap((v) => ARMS.map((a) => `${v} ${a}`))],
      Object.keys(gates(all.A, complete)).map((g) => [g, ...formats.flatMap((v) => ARMS.map((a) => ((gates(byFormat[v][a], complete) as Record<string, boolean>)[g] ? "pass" : "FAIL")))])),
    `Formats passed: ${ARMS.map((a) => `${NAME[a]} ${formats.filter((v) => passes(byFormat[v][a], complete)).join(", ") || "none"}`).join("; ")}. Scan F1 gain from Interfaze: ${num(byFormat["scan-200"] ? (byFormat["scan-200"].B.meanPhysicianF1 ?? 0) - (byFormat["scan-200"].A.meanPhysicianF1 ?? 0) : null)} (needs ${SCAN_GAIN}).`,
    "## Paired claim wins",
    table(["Field", "Only A right", "Only B right", "Both wrong"], Object.entries(wins).map(([k, w]) => [k, `${w.A}`, `${w.B}`, `${w.shared}`])),
    "## Every discrepancy",
    "Numbers are the repeats it happened in.",
    table(["CV", "Format", "Field", "Critical", "Expected", "Observed", "A", "B"],
      failureList.map((f) => [f.source, f.variant, f.field, f.critical ? "yes" : "", cell(f.expected), cell(f.observed), f.A.join(",") || "-", f.B.join(",") || "-"])),
    "## Top job before any review",
    table(["CV", "Format", "Repeat", "A", "B"], golds.flatMap((g) => formats.flatMap((v) => [1, 2, 3].map((n) => [g.id, v, `${n}`, ...ARMS.map((a) => { const t = topJobs.find((x) => x.source === g.id && x.variant === v && x.repeat === n && x.arm === a); return t?.top ? `${t.top} ${t.score}% ${t.status}` : "-"; })])))),
  ].join("\n\n");
  writeFileSync(`${DIR}/reports/RESULTS.md`, md + "\n");
  console.log(`Wrote ${DIR}/reports/RESULTS.md and results.json from ${runs.length} runs.`);

  const anyGateFailed = formats.some((v) => ARMS.some((a) => !passes(byFormat[v][a], complete)));
  if (anyGateFailed) console.error("FAIL: one or more gates did not pass.");
  if (problems.length) console.error(`FAIL: ${problems.length} coverage problem(s).`);
  return anyGateFailed || problems.length > 0;
}

const id = (r: Scored) => ({ arm: r.arm, source: r.source, variant: r.variant, repeat: r.repeat });
