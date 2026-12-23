import { describe, expect, it } from "vitest";
import { findQuote, toProfile } from "@/lib/draft";
import { emptyDraft } from "./helpers";

const AS_OF = "2026-12";

describe("evidence", () => {
  it("finds quotes across line breaks and reports the page", () => {
    expect(findQuote("New York State physician license", ["Page one", "New York State\nphysician license, active"])).toBe(2);
  });

  it("flags a claim whose quote is not in the document", () => {
    const d = emptyDraft();
    d.licences = { items: [{ state: "CA", status: "active" }], quotes: ["California license, active"], uncertain: null };
    const f = toProfile(d, ["Licensed in New York."], AS_OF).licences;
    expect(f.state).toBe("needs_review");
    expect(f.evidence).toEqual([]);
  });

  it("flags everything when the document text could not be read", () => {
    const d = emptyDraft();
    d.specialty = { items: ["Cardiology"], quotes: ["Cardiologist"], uncertain: null };
    expect(toProfile(d, null, AS_OF).specialty.state).toBe("needs_review");
  });
});

describe("review states", () => {
  it("leaves absent sections unknown", () => {
    const p = toProfile(emptyDraft(), ["text"], AS_OF);
    for (const f of Object.values(p)) expect(f).toMatchObject({ value: null, state: "unknown" });
  });

  it("flags board eligibility more than two years old, but not recent eligibility", () => {
    const at = (statusDate: string) => {
      const d = emptyDraft();
      d.boards = { items: [{ discipline: "Internal Medicine", status: "eligible", statusDate }], quotes: ["ABIM exam"], uncertain: null };
      return toProfile(d, ["ABIM exam"], AS_OF).boards.state;
    };
    expect(at("2023-08")).toBe("needs_review");
    expect(at("2026-06")).toBe("extracted");
  });

  it("drops licences outside the US and never marks a list complete", () => {
    const d = emptyDraft();
    d.licences = {
      items: [{ state: "ON", status: "active" }, { state: "ny", status: "active" }],
      quotes: ["Licensed in Ontario and New York"],
      uncertain: null,
    };
    const f = toProfile(d, ["Licensed in Ontario and New York"], AS_OF).licences;
    expect(f.value).toEqual([{ state: "NY", status: "active" }]);
    expect(f.complete).toBe(false);
  });

  it("keeps a past end date even if the model calls the role current", () => {
    const endOf = (end: string) => {
      const d = emptyDraft();
      d.experience = {
        items: [{ title: "Residency", kind: "training", specialty: "Emergency Medicine", focus: null, start: "2023-07", end, isCurrent: true }],
        quotes: ["Residency"],
        uncertain: null,
      };
      return toProfile(d, ["Residency"], AS_OF).experience.value![0].end;
    };
    expect(endOf("2026-06")).toBe("2026-06");
    expect(endOf("2027-06")).toBeNull();
  });

  it("flags a role with unusable dates", () => {
    const d = emptyDraft();
    d.experience = {
      items: [{ title: "Hospitalist", kind: "attending", specialty: "Internal Medicine", focus: null, start: "sometime", end: null, isCurrent: true }],
      quotes: ["Hospitalist"],
      uncertain: null,
    };
    expect(toProfile(d, ["Hospitalist"], AS_OF).experience).toMatchObject({ state: "needs_review", value: [{ start: null }] });
  });

  it("treats a current locum job as context, not as a preference for locum work", () => {
    const workTypes = (quote: string, uncertain: string | null) => {
      const d = emptyDraft();
      d.experience = {
        items: [{ title: "Locum Hospitalist", kind: "attending", specialty: "Internal Medicine", focus: null, start: "2024-01", end: null, isCurrent: true }],
        quotes: ["Locum Hospitalist"],
        uncertain: null,
      };
      d.employmentTypes = { items: ["locum_tenens"], quotes: [quote], uncertain };
      return toProfile(d, [`Locum Hospitalist. ${quote}`], AS_OF).employmentTypes;
    };
    const notSpecified = { state: "unknown", value: null, evidence: [] };
    expect(workTypes("Locum Hospitalist", null)).toMatchObject(notSpecified);
    expect(workTypes("Locum Hospitalist", "You mention locum work but no preference.")).toMatchObject(notSpecified);
    expect(workTypes("Open to locum work", null)).toMatchObject({ state: "extracted", value: ["locum_tenens"] });
    expect(workTypes("Would consider locum work", "Is this still true?")).toMatchObject({ state: "needs_review", value: ["locum_tenens"] });
  });
});
