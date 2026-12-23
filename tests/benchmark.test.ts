import { describe, expect, it } from "vitest";
import { jobs } from "@/lib/jobs";
import { matchAll } from "@/lib/matching";
import type { Profile, Role } from "@/lib/profile";
import { makeProfile } from "./helpers";

/**
 * Seven hand-written physicians with an expected best job and one job that should
 * lose for a stated reason. Expectations come from reading the postings, not from
 * running the scorer. They were known while building, so treat this as a
 * regression suite, not evidence of real-world ranking quality.
 */
const role = (specialty: Role["specialty"], start: string, focus: Role["focus"] = null, kind: Role["kind"] = "attending", end: string | null = null): Role => ({
  title: kind, kind, specialty, focus, start, end,
});

const cases: { name: string; profile: Profile; best: string; loses: [string, string] }[] = [
  {
    name: "NY noninvasive cardiologist, 5 years, full time",
    profile: makeProfile({
      specialty: "Cardiology", subspecialties: ["Noninvasive Cardiology"], fellowships: ["Cardiovascular Disease"],
      boards: [{ discipline: "Cardiovascular Disease", status: "certified" }], licences: [{ state: "NY", status: "active" }],
      experience: [role("Cardiology", "2021-07", "Noninvasive Cardiology")], skills: ["TTE", "TEE", "stress testing"],
      languages: ["English"], visaNeeds: ["none"], preferredStates: ["NY"], employmentTypes: ["full_time"],
    }),
    best: "job-001",
    loses: ["job-009", "employment"],
  },
  {
    name: "MA interventional cardiologist, 4 years, H-1B",
    profile: makeProfile({
      specialty: "Cardiology", subspecialties: ["Interventional Cardiology"], fellowships: ["Interventional Cardiology"],
      boards: [{ discipline: "Interventional Cardiology", status: "certified" }, { discipline: "Cardiovascular Disease", status: "certified" }],
      licences: [{ state: "MA", status: "active" }], experience: [role("Cardiology", "2022-07", "Interventional Cardiology")],
      skills: ["PCI", "cardiac catheterization"], languages: ["English"], visaNeeds: ["h1b"], preferredStates: ["MA"], employmentTypes: ["full_time"],
    }),
    best: "job-002",
    loses: ["job-001", "visa"],
  },
  {
    name: "New internist eligible for a FL licence, J-1 waiver",
    profile: makeProfile({
      specialty: "Internal Medicine", subspecialties: ["Hospital Medicine"], fellowships: [],
      boards: [{ discipline: "Internal Medicine", status: "eligible" }], licences: [{ state: "FL", status: "eligible" }],
      experience: [role("Internal Medicine", "2023-07", null, "training", "2026-06")], skills: ["inpatient medicine", "CVC", "LP"],
      languages: ["English"], visaNeeds: ["j1Waiver"], preferredStates: ["FL"], employmentTypes: ["full_time"],
    }),
    best: "job-004",
    loses: ["job-005", "visa"],
  },
  {
    name: "TX hospitalist, 6 years, Spanish",
    profile: makeProfile({
      specialty: "Internal Medicine", subspecialties: ["Hospital Medicine"], fellowships: [],
      boards: [{ discipline: "Internal Medicine", status: "certified" }], licences: [{ state: "TX", status: "active" }],
      experience: [role("Internal Medicine", "2020-07", "Hospital Medicine")], skills: ["inpatient medicine", "QI", "arterial lines"],
      languages: ["English", "Spanish"], visaNeeds: ["none"], preferredStates: ["TX"], employmentTypes: ["full_time"],
    }),
    best: "job-005",
    loses: ["job-006", "licence"],
  },
  {
    name: "ME emergency medicine graduate, J-1 waiver",
    profile: makeProfile({
      specialty: "Emergency Medicine", subspecialties: [], fellowships: [],
      boards: [{ discipline: "Emergency Medicine", status: "eligible" }], licences: [{ state: "ME", status: "active" }],
      experience: [role("Emergency Medicine", "2023-07", null, "training", "2026-06")], skills: ["ultrasound", "intubation"],
      languages: ["English"], visaNeeds: ["j1Waiver"], preferredStates: ["ME"], employmentTypes: ["full_time"],
    }),
    best: "job-008",
    loses: ["job-007", "visa"],
  },
  {
    name: "OR emergency physician, 5 years",
    profile: makeProfile({
      specialty: "Emergency Medicine", subspecialties: [], fellowships: [],
      boards: [{ discipline: "Emergency Medicine", status: "certified" }], licences: [{ state: "OR", status: "active" }],
      experience: [role("Emergency Medicine", "2021-07")], skills: ["trauma", "intubation", "procedural sedation"],
      languages: ["English"], visaNeeds: ["none"], preferredStates: ["OR"], employmentTypes: ["full_time"],
    }),
    best: "job-012",
    loses: ["job-007", "licence"],
  },
  {
    name: "AZ intensivist, 4 ICU years, H-1B",
    profile: makeProfile({
      specialty: "Internal Medicine", subspecialties: ["Critical Care Medicine"], fellowships: ["Critical Care Medicine"],
      boards: [{ discipline: "Critical Care Medicine", status: "certified" }, { discipline: "Internal Medicine", status: "certified" }],
      licences: [{ state: "AZ", status: "active" }], experience: [role("Internal Medicine", "2022-07", "Critical Care Medicine")],
      skills: ["critical care", "ventilator management", "bronchoscopy"], languages: ["English"], visaNeeds: ["h1b"],
      preferredStates: ["AZ"], employmentTypes: ["full_time"],
    }),
    best: "job-011",
    loses: ["job-010", "licence"],
  },
];

describe.each(cases)("$name", ({ profile, best, loses: [loser, why] }) => {
  const results = matchAll(profile, jobs, { applyTn: true, asOf: "2026-12" });

  it(`ranks ${best} first and meets its requirements`, () => {
    expect(results[0]).toMatchObject({ jobId: best, status: "listed_requirements_met" });
  });

  it(`explains why ${loser} loses: ${why}`, () => {
    const r = results.find((x) => x.jobId === loser)!;
    const barrier = r.requirements.some((q) => q.key === why && q.verdict === "unmet");
    const lostPoints = r.criteria.some((c) => c.key === why && c.earned === 0);
    expect(barrier || lostPoints).toBe(true);
  });
});
