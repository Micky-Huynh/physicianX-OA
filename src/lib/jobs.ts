import { z } from "zod";
import raw from "@/data/jobs.json";
import { BOARD_DISCIPLINES, SUBSPECIALTIES } from "./profile";

const jobSchema = z.object({
  id: z.string(),
  title: z.string(),
  specialty: z.enum(["Cardiology", "Internal Medicine", "Emergency Medicine"]),
  subspecialty: z.enum(SUBSPECIALTIES).nullable(),
  employmentType: z.enum(["full_time", "part_time", "locum_tenens"]),
  organization: z.string(),
  location: z.object({ city: z.string(), state: z.string(), country: z.string() }),
  requiredLicenses: z.array(z.string()),
  boardRequirement: z.enum(["certified", "eligible"]),
  visaSponsorship: z.object({ h1b: z.boolean(), j1Waiver: z.boolean(), tn: z.boolean() }),
  minYearsExperience: z.number(),
  preferredSkills: z.array(z.string()),
  preferredProcedures: z.array(z.string()),
  preferredLanguages: z.array(z.string()),
  description: z.string(),
});

export type Job = z.infer<typeof jobSchema>;
export const jobs: Job[] = z.array(jobSchema).parse(raw.jobs);

export interface JobPolicy {
  board: (typeof BOARD_DISCIPLINES)[number];
  boardIsPreference?: boolean;
  yearsArePreference?: boolean;
  /** Experience must be in this focus, not just the wider specialty. */
  experienceFocus?: (typeof SUBSPECIALTIES)[number];
  acceptsLicenceEligibility?: boolean;
  fellowship?: (typeof BOARD_DISCIPLINES)[number];
  /** Shown to the user where the posting contradicts itself. */
  note?: string;
}

/** Reviewed readings of each posting. jobs.json itself is never edited. */
export const policies: Record<string, JobPolicy> = {
  "job-001": { board: "Cardiovascular Disease" },
  "job-002": { board: "Interventional Cardiology", experienceFocus: "Interventional Cardiology" },
  "job-003": { board: "Cardiovascular Disease" },
  "job-004": {
    board: "Internal Medicine",
    acceptsLicenceEligibility: true,
    note: "The description accepts eligibility for a Florida licence, so we do too.",
  },
  "job-005": { board: "Internal Medicine" },
  "job-006": { board: "Internal Medicine" },
  "job-007": { board: "Emergency Medicine" },
  "job-008": { board: "Emergency Medicine" },
  "job-009": { board: "Cardiovascular Disease" },
  "job-010": {
    board: "Internal Medicine",
    boardIsPreference: true,
    yearsArePreference: true,
    note: "The posting lists certification and one year of experience as required in one place and preferred in another. We treat both as preferred.",
  },
  "job-011": {
    board: "Critical Care Medicine",
    yearsArePreference: true,
    experienceFocus: "Critical Care Medicine",
    fellowship: "Critical Care Medicine",
    note: "The description says two years of ICU experience is preferred, so it is not treated as required.",
  },
  "job-012": { board: "Emergency Medicine" },
};
