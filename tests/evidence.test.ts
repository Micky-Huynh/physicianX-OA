import { describe, expect, it } from "vitest";
import { toProfile, type Draft } from "@/lib/draft";
import { locate, preferenceStates, supportsBoard, supportsLicence, visaStatement, workTypeStatement } from "@/lib/evidence";
import { emptyDraft } from "./helpers";

const states = (text: string) => {
  const { firm, tentative } = preferenceStates([text]);
  return [[...firm].sort().join(), [...tentative].sort().join()];
};
const section = <T,>(items: T[], quote: string, uncertain: string | null = null) => ({ items, quotes: [quote], uncertain });
const profile = (page: string, change: Partial<Draft>) => toProfile({ ...emptyDraft(), ...change }, [page], "2026-12");

describe("finding quotes", () => {
  it("matches short quotes only as whole words", () => {
    expect(locate("LP", ["Will help patients"])).toBeNull();
    expect(locate("LP", ["CVC, LP, ABG"])?.page).toBe(1);
  });

  it("returns the rest of the sentence, even when the quote left it out", () => {
    expect(locate("OH or Texas", ["Prefers OH or Texas? Flexible."])?.context).toBe("Prefers OH or Texas?");
  });
});

describe("firm and tentative places", () => {
  it.each([
    ["Ohio, Texas", "OH,TX", ""],
    ["OH/TX or Georgia? Open.", "OH,TX", "GA"],
    ["Ohio, maybe Texas or Georgia", "OH", "GA,TX"],
    ["Ohio or Texas maybe", "OH", "TX"],
    ["Possibly West Virginia", "", "WV"],
    ["Ohio. Texas (tentative).", "OH", "TX"],
    ["Would consider Oregon", "", "OR"],
  ])("%s", (text, firm, tentative) => expect(states(text)).toEqual([firm, tentative]));

  it("uses the document, not the model, to spot doubt", () => {
    const p = profile("Prefers OH or Texas? Flexible.", { preferredStates: section(["OH", "TX"], "OH or Texas") });
    expect(p.preferredStates).toMatchObject({ value: ["OH"], state: "extracted" });
    expect(p.tentativeStates).toMatchObject({ value: ["TX"], state: "needs_review" });
  });

  it("never accepts a state the evidence doesn't name", () => {
    const p = profile("Open to the Midwest.", { preferredStates: section(["OH"], "Open to the Midwest") });
    expect(p.preferredStates.value).toBeNull();
    expect(p.tentativeStates).toMatchObject({ value: ["OH"], state: "needs_review" });
  });
});

describe("visa eligibility and need", () => {
  it.each([
    ["tn", "Eligible to work under TN status", "eligible"],
    ["tn", "Requires TN support from an employer", "need"],
    ["h1b", "H-1B sponsorship required", "need"],
    ["h1b", "Does not require H-1B sponsorship", "unclear"],
    ["j1Waiver", "J-1 (waiver needed)", "need"],
    ["h1b", "H-1B", "unclear"],
  ] as const)("%s: %s", (route, text, expected) => expect(visaStatement(route, [text])).toBe(expected));

  it("moves eligibility reported as a need, leaving the need unknown", () => {
    const p = profile("Eligible to work under TN status.", { visaNeeds: section(["tn"], "TN status") });
    expect(p.visaNeeds).toMatchObject({ value: null, state: "unknown" });
    expect(p.visaEligibility).toMatchObject({ value: ["tn"], state: "extracted" });
  });
});

describe("credentials", () => {
  it.each([
    [{ state: "OH", status: "active" }, "Ohio medical licence, active", true],
    [{ state: "OH", status: "active" }, "Applied for an OH licence", false],
    [{ state: "OH", status: "pending" }, "Applied for an OH licence", true],
    [{ state: "OH", status: "active" }, "Clinic in Columbus, Ohio", false],
    [{ state: "TX", status: "active" }, "Ohio medical licence, active", false],
  ])("licence %o from %s", (item, text, ok) => expect(supportsLicence(item, [text])).toBe(ok));

  it.each([
    [{ discipline: "Emergency Medicine", status: "certified" }, "ABEM certified, 2020", true],
    [{ discipline: "Emergency Medicine", status: "certified" }, "ABEM exam, awaiting result", false],
    [{ discipline: "Emergency Medicine", status: "eligible" }, "Emergency Medicine Residency", false],
    [{ discipline: "Critical Care Medicine", status: "certified" }, "ABIM certified, Internal Medicine", false],
  ])("board %o from %s", (item, text, ok) => expect(supportsBoard(item, [text])).toBe(ok));

  it("leaves out a fellowship the quote doesn't name, and flags the list", () => {
    const page = "Fellowship, Critical Care Medicine\nFellowship, Medical Education";
    const p = toProfile(
      { ...emptyDraft(), fellowships: { items: ["Critical Care Medicine", "Interventional Cardiology"], quotes: page.split("\n"), uncertain: null } },
      [page],
      "2026-12",
    );
    expect(p.fellowships).toMatchObject({ value: ["Critical Care Medicine"], state: "needs_review" });
  });

  it("flags a licence whose quote is real but about something else", () => {
    const p = profile("Clinic in Columbus, Ohio", { licences: section([{ state: "OH", status: "active" as const }], "Columbus, Ohio") });
    expect(p.licences.state).toBe("needs_review");
  });
});

describe("work type", () => {
  it.each([
    ["Seeking full-time work", "wanted"],
    ["Would consider full-time work", "tentative"],
    ["Hospitalist, full-time, 2020 - present", "job_history"],
    ["Full-time", "unclear"],
  ])("%s", (text, expected) => expect(workTypeStatement("full_time", [text], ["Hospitalist"])).toBe(expected));
});
