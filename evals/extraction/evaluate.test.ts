import { describe, expect, it } from "vitest";
import { matchAll } from "@/lib/matching";
import { jobs } from "@/lib/jobs";
import { toProfile, type Draft } from "@/lib/draft";
import { emptyDraft } from "../../tests/helpers";
import { aliases, golds } from "./gold";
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
    preferredStates: s(["NJ", "PA", "NY", "FL"], "NJ/PA/NY or Florida? Open.", "Is Florida a firm choice?"),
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
    const s = scored((d) => (d.preferredStates.uncertain = null));
    expect(s.issues).toEqual([expect.objectContaining({ field: "preferredStates", kind: "state", critical: true })]);
  });

  it("does not credit a citation that is missing or belongs to another fact", () => {
    const s = scored((d) => {
      d.visaNeeds.quotes = [];
      d.specialty.quotes = ["Port. (some)"];
    });
    expect(s.evidenceTotal - s.evidenced).toBe(2);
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

  it("treats catheterization exposure as a wrong skill and TN as needing review", () => {
    const d = emptyDraft();
    d.skills = { items: ["Diagnostic cardiac catheterization"], quotes: [], uncertain: null };
    d.visaNeeds = { items: ["tn"], quotes: ["TN status"], uncertain: null };
    const { issues } = score(camille, aliases, ["TN status"], run(d, ["TN status"]));
    expect(issues).toContainEqual(expect.objectContaining({ field: "skills", kind: "wrong" }));
    expect(issues).toContainEqual(expect.objectContaining({ field: "visaNeeds", kind: "state", critical: true }));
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
