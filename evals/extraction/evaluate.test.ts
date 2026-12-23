import { describe, expect, it } from "vitest";
import { matchAll } from "@/lib/matching";
import { jobs } from "@/lib/jobs";
import { toProfile, type Draft } from "@/lib/draft";
import { emptyDraft } from "../../tests/helpers";
import { aliases, golds } from "./gold";
import { upgradeDraft } from "./adapters";
import { loadFixtures } from "./fixtures";
import { coverageProblems } from "./load";
import { TIERS } from "./run-live";
import { canonicalSkill, checkQuote, f1, ratio, score } from "./score";

const AS_OF = "2026-12";
const PAGE = [
  "Internal Medicine / Hospitalist J-1 (waiver needed) CVC, ABG, vent mgmt, paracentesis, thora, LP, EKG interp., art. lines " +
    "Spanish (native) English (fluent) Port. (some) NJ/PA/NY or Florida? Open. IM Residency 7/1/2020 - June 2023 " +
    "Hospitalist (locums) Aug '23 - present NJ lic. (active) applied PA 2024 ABIM exam 08/2023 - awaiting (eligible)",
];
const rafael = golds.find((g) => g.id === "cv-02")!;
const jordan = golds.find((g) => g.id === "cv-03")!;
const camille = golds.find((g) => g.id === "cv-01")!;

/** A draft that gets everything in cv-02 right. */
function perfect(): Draft {
  const s = <T,>(items: T[], quote: string, uncertain: string | null = null) => ({ items, quotes: [quote], uncertain });
  return {
    ...emptyDraft(),
    specialty: s(["Internal Medicine"], "Internal Medicine / Hospitalist"),
    subspecialties: s(["Hospital Medicine"], "Hospitalist (locums)"),
    boards: s([{ discipline: "Internal Medicine", status: "eligible", statusDate: "2023-08" }], "ABIM exam 08/2023 - awaiting (eligible)"),
    licences: s([{ state: "NJ", status: "active" }, { state: "PA", status: "pending" }], "NJ lic. (active) applied PA 2024"),
    experience: s(
      [
        { title: "Hospitalist (locums)", kind: "attending", specialty: "Internal Medicine", focus: "Hospital Medicine", start: "2023-08", end: null, isCurrent: true },
        { title: "IM Residency", kind: "training", specialty: "Internal Medicine", focus: null, start: "2020-07", end: "2023-06", isCurrent: false },
      ],
      "IM Residency 7/1/2020 - June 2023 Hospitalist (locums) Aug '23 - present",
    ),
    skills: s(["CVC", "ABG", "Vent mgmt", "Paracentesis", "Thoracentesis", "LP", "EKG interpretation", "Arterial lines"], "CVC, ABG, vent mgmt, paracentesis, thora, LP, EKG interp., art. lines"),
    languages: s(["Spanish", "English", "Portuguese"], "Spanish (native) English (fluent) Port. (some)"),
    visaNeeds: s(["j1Waiver"], "J-1 (waiver needed)"),
    preferredStates: s(["NJ", "PA", "NY"], "NJ/PA/NY or Florida? Open."),
    tentativeStates: s(["FL"], "NJ/PA/NY or Florida? Open."),
  };
}
const run = (draft: Draft, page = PAGE) => ({ draft, profile: toProfile(draft, page, AS_OF) });
const scored = (change: (d: Draft) => void = () => {}) => {
  const d = perfect();
  change(d);
  return score(rafael, aliases, PAGE, run(d));
};

describe("scoring", () => {
  it("gives a correct draft full marks", () => {
    const s = scored();
    expect(s.issues).toEqual([]);
    expect(s).toMatchObject({ fp: 0, fn: 0, unknownKept: 2, unknownTotal: 2, evidenced: s.tp, evidenceTotal: s.tp });
    expect(f1(s)).toBe(1);
  });

  it("counts a wrong status as one false positive and one miss, both critical", () => {
    const s = scored((d) => (d.licences.items[1].status = "active"));
    expect(s).toMatchObject({ fp: 1, fn: 1 });
    expect(s.issues.filter((i) => i.critical)).toHaveLength(2);
  });

  it("counts a duplicate role once as correct and once as wrong", () => {
    expect(scored((d) => d.experience.items.push({ ...d.experience.items[0] }))).toMatchObject({ fp: 1, fn: 0 });
  });

  it("fails an unknown that gets filled in, even if flagged", () => {
    const s = scored((d) => (d.employmentTypes = { items: ["locum_tenens"], quotes: ["Would consider locums"], uncertain: "Is this right?" }));
    expect(s).toMatchObject({ fp: 1, unknownKept: 1 });
    expect(s.issues).toContainEqual(expect.objectContaining({ kind: "unknown_filled", critical: true }));
  });

  it("rejects Florida as a confirmed preference", () => {
    const good = run(perfect());
    good.profile.preferredStates.value!.push("FL");
    good.profile.tentativeStates = { ...good.profile.tentativeStates, value: null, state: "unknown" };
    const { issues } = score(rafael, aliases, PAGE, good);
    expect(issues).toContainEqual(expect.objectContaining({ expected: "never: Florida is tentative", critical: true }));
    expect(issues).toContainEqual(expect.objectContaining({ kind: "missing", expected: "tentativeStates:FL" }));
  });

  it("keeps Florida tentative even when the model calls it firm", () => {
    const s = scored((d) => {
      d.preferredStates.items.push("FL");
      d.tentativeStates = { items: [], quotes: [], uncertain: null };
    });
    expect(s.issues).toEqual([]);
  });

  it("does not credit a citation that is missing or belongs to another fact", () => {
    const s = scored((d) => {
      d.visaNeeds.quotes = [];
      d.specialty.quotes = ["Port. (some)"];
    });
    expect(s.evidenceTotal - s.evidenced).toBe(2);
  });

  it("wants a role's title and its dates, not just one of them", () => {
    const s = scored((d) => (d.experience.quotes = ["Hospitalist (locums)", "IM Residency 7/1/2020 - June 2023"]));
    expect(s.evidenceTotal - s.evidenced).toBe(1);
    expect(s.criticalUncited).toBe(0);
  });

  it("counts a critical claim backed by unrelated text", () => {
    expect(scored((d) => (d.licences.quotes = ["Spanish (native)"])).criticalUncited).toBe(2);
  });

  it("notices any change in a value or a review state between repeats", () => {
    const base = scored().fingerprint;
    expect(scored((d) => d.skills.items.pop()).fingerprint).not.toBe(base);
    expect(scored((d) => (d.languages.uncertain = "Is this right?")).fingerprint).not.toBe(base);
    expect(scored((d) => d.skills.items.reverse()).fingerprint).toBe(base);
  });

  it("treats an invented fellowship as critical", () => {
    const bad = run(perfect());
    bad.profile.fellowships = { ...bad.profile.fellowships, value: ["Critical Care Medicine"], state: "extracted" };
    expect(score(rafael, aliases, PAGE, bad).issues).toContainEqual(expect.objectContaining({ field: "fellowships", critical: true }));
  });

  it("checks each role's title and focus, critically for independent practice", () => {
    expect(scored()).toMatchObject({ roleChecksRight: 4, roleChecksTotal: 4 });
    const focus = scored((d) => (d.experience.items[0].focus = "Interventional Cardiology"));
    expect(focus).toMatchObject({ roleChecksRight: 3, fp: 0, fn: 0 });
    expect(focus.issues).toEqual([expect.objectContaining({ kind: "role", observed: "Interventional Cardiology", critical: true })]);
    const title = scored((d) => (d.experience.items[1].title = "Chief of Surgery"));
    expect(title.issues).toEqual([expect.objectContaining({ kind: "role", observed: "Chief of Surgery", critical: false })]);
    expect(title.fingerprint).not.toBe(scored().fingerprint);
  });

  it("scores an invalid draft as missing everything", () => {
    const s = score(jordan, aliases, PAGE, null);
    expect(s).toMatchObject({ valid: false, tp: 0, fn: jordan.claims.length, unknownKept: 0 });
  });

  it("catches residency counted as attending experience", () => {
    const d = emptyDraft();
    d.experience = {
      items: [{ title: "Resident", kind: "attending", specialty: "Emergency Medicine", focus: null, start: "2024-07", end: null, isCurrent: true }],
      quotes: [], uncertain: null,
    };
    expect(score(jordan, aliases, PAGE, run(d)).issues).toContainEqual(expect.objectContaining({ field: "experience", kind: "state", critical: true }));
  });

  it("treats catheterization exposure as a wrong skill and a TN need as unsupported", () => {
    const d = emptyDraft();
    d.skills = { items: ["Diagnostic cardiac catheterization"], quotes: [], uncertain: null };
    d.visaNeeds = { items: ["tn"], quotes: ["TN status"], uncertain: null };
    const old = run(d, ["TN status"]);
    old.profile.visaNeeds = { ...old.profile.visaNeeds, value: ["tn"], state: "extracted" };
    const { issues } = score(camille, aliases, ["TN status"], old);
    expect(issues).toContainEqual(expect.objectContaining({ field: "skills", kind: "wrong" }));
    expect(issues).toContainEqual(expect.objectContaining({ field: "visaNeeds", kind: "unknown_filled", critical: true }));
  });

  it("reports nothing to divide by as null", () => expect(ratio(0, 0)).toBeNull());
});

describe("quotes and aliases", () => {
  it("tells verbatim, stitched and altered quotes apart", () => {
    expect(checkQuote("NJ lic. (active)", PAGE)).toBe("verbatim");
    expect(checkQuote("NJ active", PAGE)).toBe("stitched");
    expect(checkQuote("NJ licence number 123", PAGE)).toBe("altered");
  });

  it("maps abbreviations without inferring a skill", () => {
    expect(canonicalSkill("TTE", aliases)).toBe(canonicalSkill("Transthoracic echocardiography (level III)", aliases));
    expect(canonicalSkill("Intubation", aliases)).toBe("?intubation");
  });
});

describe("downstream matching", () => {
  it("never treats Rafael's locum job as a stated preference", () => {
    const d = perfect();
    d.employmentTypes = { items: ["locum_tenens"], quotes: ["Hospitalist (locums) Aug '23 - present"], uncertain: null };
    const { profile } = run(d);
    expect(profile.employmentTypes).toMatchObject({ value: null, state: "unknown" });
    for (const id of ["job-004", "job-010"]) {
      const c = matchAll(profile, jobs, { applyTn: true, asOf: AS_OF }).find((r) => r.jobId === id)!.criteria.find((x) => x.key === "employment")!;
      expect(c.assessed).toBe(0);
    }
  });
});

describe("run sets", () => {
  const fixtures = loadFixtures();
  const MODELS = { gemini: "g", interfaze: "i" };
  const calls = { A: ["gemini"], B: ["interfaze", "gemini"] } as const;
  const full = () =>
    golds.flatMap((g) =>
      TIERS.core.variants.flatMap((variant) =>
        [1, 2, 3].flatMap((repeat) =>
          (["A", "B"] as const).map((arm) => ({
            arm, source: g.id, variant, repeat, config: "x", fixture: fixtures.find((f) => f.source === g.id && f.variant === variant)!.sha256, attempts: [{ ok: true, ms: [g.id, variant, repeat, arm].join().split("").reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 1e9, 0), calls: calls[arm].map((provider) => ({ provider, status: 200, ms: 100, model: MODELS[provider] })) }],
          })),
        ),
      ),
    );

  it("accepts a complete set and names whatever is missing, repeated or stale", () => {
    expect(coverageProblems(full(), fixtures, "x", MODELS)).toEqual([]);
    expect(coverageProblems(full().slice(1), fixtures, "x", MODELS)).toEqual(["cv-01/original/r1/A is missing"]);
    expect(coverageProblems([...full(), full()[0]], fixtures, "x", MODELS)).toEqual(["cv-01/original/r1/A appears 2 times"]);
    expect(coverageProblems(full().map((r, i) => (i ? r : { ...r, fixture: "old" })), fixtures, "x", MODELS)).toHaveLength(1);
    expect(coverageProblems(full().map((r, i) => (i ? r : { ...r, config: "y" })), fixtures, "x", MODELS)).toHaveLength(1);
  });

  it("catches a copied run and a failed call, but allows repeats that agree", () => {
    const copied = full().map((r, i, all) => (i === 2 ? { ...r, attempts: all[0].attempts } : r));
    expect(coverageProblems(copied, fixtures, "x", MODELS)).toEqual(["cv-01/original/r2/A is a copy of cv-01/original/r1/A"]);
    const failed = full().map((r, i) => (i ? r : { ...r, attempts: r.attempts.map((a) => ({ ...a, calls: a.calls.map((c) => ({ ...c, status: 503 })) })) }));
    expect(coverageProblems(failed, fixtures, "x", MODELS)).toEqual(["cv-01/original/r1/A has a non-success HTTP status: 503"]);
    const agreeing = full().map((r) => ({ ...r, attempts: r.attempts.map((a) => ({ ...a, draft: perfect() })) }));
    expect(coverageProblems(agreeing, fixtures, "x", MODELS)).toEqual([]);
  });

  it("catches a different model and a missing provider call", () => {
    const first = (change: (c: { provider: "gemini" | "interfaze"; status: number; ms: number; model: string }[]) => typeof c, arm: number) =>
      full().map((r, i) => (i === arm ? { ...r, attempts: r.attempts.map((a) => ({ ...a, calls: change(a.calls) })) } : r));
    expect(coverageProblems(first((c) => c.map((x) => ({ ...x, model: "other" })), 0), fixtures, "x", MODELS)).toEqual(["cv-01/original/r1/A used other instead of g"]);
    expect(coverageProblems(first((c) => c.filter((x) => x.provider !== "interfaze"), 1), fixtures, "x", MODELS)).toEqual(["cv-01/original/r1/B has no recorded interfaze call"]);
  });

  it("replays a draft recorded before the newer sections existed", () => {
    const old = perfect() as Partial<Draft>;
    old.preferredStates!.items.push("FL");
    delete old.tentativeStates;
    delete old.visaEligibility;
    expect(score(rafael, aliases, PAGE, run(upgradeDraft(old as Draft))).issues).toEqual([]);
  });
});
