import { describe, expect, it } from "vitest";
import { jobs } from "@/lib/jobs";
import { exportInputSchema } from "@/lib/match-export";
import { matchAll } from "@/lib/matching";
import { hasOnlyProvincesWithoutJobs, PLACE_NAMES, PROVINCES } from "@/lib/places";
import { profileSchema } from "@/lib/profile";
import { US_STATES } from "@/lib/us-states";
import { camille } from "./helpers";

const options = { applyTn: true, asOf: "2026-12" };
const preferring = (places: string[]) => {
  const profile = camille();
  return { ...profile, preferredStates: { ...profile.preferredStates, value: places } };
};
const locationPoints = (places: string[]) =>
  matchAll(preferring(places), jobs, options).map((r) => [r.jobId, r.criteria.find((c) => c.key === "state")?.earned]);

describe("Canadian provinces and territories", () => {
  it("lists all 13 without clashing with a US state code", () => {
    expect(new Set(PROVINCES).size).toBe(13);
    expect(PROVINCES.filter((p) => US_STATES.includes(p))).toEqual([]);
    expect(Object.keys(PLACE_NAMES)).toHaveLength(US_STATES.length + 13);
  });

  it("are accepted in a profile and when saving matches", () => {
    const profile = preferring(PROVINCES);
    const input = { cvId: crypto.randomUUID(), cvName: "cv.pdf", revision: 1, asOf: "2026-12", applyTn: true, profile };
    expect(profileSchema.safeParse(profile).success).toBe(true);
    expect(exportInputSchema.safeParse(input).success).toBe(true);
  });

  it("don't change which US jobs count as a preferred place", () => {
    expect(locationPoints(["NY", "ON"])).toEqual(locationPoints(["NY"]));
    expect(locationPoints(["ON"]).every(([, earned]) => earned === 0)).toBe(true);
  });

  it("explain low results only when nothing but provinces is chosen", () => {
    expect(hasOnlyProvincesWithoutJobs(["ON", "QC"])).toBe(true);
    expect(hasOnlyProvincesWithoutJobs(["ON", "NY"])).toBe(false);
    expect(hasOnlyProvincesWithoutJobs(["ANY"])).toBe(false);
    expect(hasOnlyProvincesWithoutJobs([])).toBe(false);
  });
});
