import { describe, expect, it } from "vitest";
import { jobs, policies } from "@/lib/jobs";
import { attendingYears, concept, matchAll, type MatchOptions } from "@/lib/matching";
import type { Profile, Role } from "@/lib/profile";
import { camille, makeProfile } from "./helpers";

const on: MatchOptions = { applyTn: true, asOf: "2026-12" };
const off: MatchOptions = { ...on, applyTn: false };
const get = (p: Profile, id: string, o = on) => matchAll(p, jobs, o).find((r) => r.jobId === id)!;
const req = (p: Profile, id: string, key: string, o = on) => get(p, id, o).requirements.find((r) => r.key === key);

const attending = (specialty: Role["specialty"], start: string, end: string | null = null, focus: Role["focus"] = null): Role => ({
  title: "Attending", kind: "attending", specialty, focus, start, end,
});

describe("every job", () => {
  it("returns all 12 once, each with a reviewed policy", () => {
    const ids = matchAll(camille(), jobs, on).map((r) => r.jobId);
    expect(new Set(ids).size).toBe(12);
    expect(ids).toHaveLength(12);
    expect(Object.keys(policies).sort()).toEqual([...ids].sort());
  });

  it("does not depend on input order", () => {
    expect(matchAll(camille(), [...jobs].reverse(), on)).toEqual(matchAll(camille(), jobs, on));
  });

  it("claims nothing for an empty profile", () => {
    for (const r of matchAll(makeProfile({}), jobs, on)) {
      expect(r.score).toBe(0);
      expect(r.status).toBe("needs_confirmation");
    }
  });
});

describe("TN tag", () => {
  it("blocks jobs without TN support but keeps the match %", () => {
    expect(req(camille(), "job-001", "visa")).toMatchObject({ verdict: "unmet", tag: "TN" });
    expect(get(camille(), "job-001")).toMatchObject({ status: "gap", score: 100 });
  });

  it("clears the blocker when off, without changing any score", () => {
    expect(get(camille(), "job-001", off).status).toBe("listed_requirements_met");
    for (const j of jobs) expect(get(camille(), j.id, off).score).toBe(get(camille(), j.id).score);
  });

  it("leaves other visa needs in force when off", () => {
    const p = camille();
    p.visaNeeds.value = ["h1b"];
    expect(req(p, "job-001", "visa", off)?.verdict).toBe("unmet");
  });
});

describe("posting interpretations", () => {
  it("003 accepts eligible, 012 does not", () => {
    const cards = makeProfile({ boards: [{ discipline: "Cardiovascular Disease", status: "eligible" }] });
    const em = makeProfile({ boards: [{ discipline: "Emergency Medicine", status: "eligible" }] });
    expect(req(cards, "job-003", "board")?.verdict).toBe("met");
    expect(req(em, "job-012", "board")?.verdict).toBe("unmet");
  });

  it("004 accepts licence eligibility, but not a pending application", () => {
    expect(req(makeProfile({ licences: [{ state: "FL", status: "eligible" }] }), "job-004", "licence")?.verdict).toBe("met");
    expect(req(makeProfile({ licences: [{ state: "FL", status: "pending" }] }), "job-004", "licence")?.verdict).toBe("unknown");
  });

  it("006 changes at five years", () => {
    const at = (start: string) => makeProfile({ experience: [attending("Internal Medicine", start)] });
    expect(req(at("2021-12"), "job-006", "experience")?.verdict).toBe("met");
    expect(req(at("2022-01"), "job-006", "experience")?.verdict).toBe("unmet");
  });

  it("010 never rejects for certification or tenure", () => {
    const r = get(makeProfile({ boards: [{ discipline: "Internal Medicine", status: "eligible" }], experience: [] }), "job-010");
    expect(r.requirements.map((q) => q.key)).not.toContain("board");
    expect(r.requirements.map((q) => q.key)).not.toContain("experience");
  });

  it("011 requires fellowship but not ICU years", () => {
    const p = makeProfile({ fellowships: [], experience: [] });
    expect(req(p, "job-011", "fellowship")?.verdict).toBe("unmet");
    expect(req(p, "job-011", "experience")).toBeUndefined();
  });

  it("002 does not count general cardiology years as interventional", () => {
    expect(req(camille(), "job-002", "experience")?.verdict).toBe("unmet");
  });
});

describe("unknown is not no", () => {
  it("separates a missing licence from a denied one", () => {
    const p = camille();
    p.licences.complete = false;
    expect(req(p, "job-003", "licence")?.verdict).toBe("unknown");
    p.licences.complete = true;
    expect(req(p, "job-003", "licence")?.verdict).toBe("unmet");
  });

  it("ignores a flagged value until it is reviewed", () => {
    const p = camille();
    p.boards.state = "needs_review";
    expect(req(p, "job-001", "board")?.verdict).toBe("unknown");
  });
});

describe("experience and skills", () => {
  it("counts overlapping roles once and excludes training", () => {
    const roles: Role[] = [
      attending("Cardiology", "2020-01", "2022-01"),
      attending("Cardiology", "2021-01", "2023-01"),
      { ...attending("Cardiology", "2015-01", "2020-01"), kind: "training" },
    ];
    expect(attendingYears(roles, () => true, "2026-12").min).toBe(3);
  });

  it("keeps year-only dates as a range", () => {
    const { min, max } = attendingYears([attending("Cardiology", "2020", "2022")], () => true, "2026-12");
    expect(min).toBeLessThan(2);
    expect(max).toBeGreaterThan(2);
  });

  it("normalises aliases and ignores duplicates", () => {
    expect(concept("CVC")).toBe(concept("central lines"));
    const p = camille();
    const before = get(p, "job-001").score;
    p.skills.value = [...p.skills.value!, "TTE", "transthoracic echo"];
    expect(get(p, "job-001").score).toBe(before);
  });
});

it("score always equals its own breakdown", () => {
  for (const r of matchAll(camille(), jobs, on)) {
    const total = r.criteria.reduce((s, c) => s + c.weight, 0);
    const earned = r.criteria.reduce((s, c) => s + c.weight * c.earned, 0);
    expect(r.score).toBe(Math.round((100 * earned) / total));
    for (const c of r.criteria) expect(c.earned).toBeLessThanOrEqual(c.assessed);
  }
});
