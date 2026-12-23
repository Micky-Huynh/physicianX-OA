import { z } from "zod";

export const SPECIALTIES = ["Cardiology", "Internal Medicine", "Emergency Medicine", "Other"] as const;
export const SUBSPECIALTIES = [
  "Noninvasive Cardiology",
  "Interventional Cardiology",
  "Hospital Medicine",
  "Critical Care Medicine",
] as const;
export const BOARD_DISCIPLINES = [
  "Internal Medicine",
  "Cardiovascular Disease",
  "Interventional Cardiology",
  "Critical Care Medicine",
  "Emergency Medicine",
  "Other",
] as const;
export const BOARD_STATUSES = ["certified", "eligible", "neither"] as const;
export const LICENCE_STATUSES = ["active", "pending", "eligible", "inactive"] as const;
export const VISA_NEEDS = ["none", "h1b", "j1Waiver", "tn"] as const;
/** Visas a CV can say someone qualifies for. Never treated as a need for employer support. */
export const VISA_ROUTES = ["h1b", "j1Waiver", "tn"] as const;
export const EMPLOYMENT_TYPES = ["full_time", "part_time", "locum_tenens"] as const;

/** "No preference" is a real answer, distinct from not having answered. */
export const ANY = "ANY";

const stateCode = z.string().regex(/^[A-Z]{2}$/);
/** Year-only dates are kept as written; the matcher treats them as a range. */
const partialDate = z.string().regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/);

export const boardSchema = z.object({ discipline: z.enum(BOARD_DISCIPLINES), status: z.enum(BOARD_STATUSES) });
export const licenceSchema = z.object({ state: stateCode, status: z.enum(LICENCE_STATUSES) });
export const roleSchema = z.object({
  title: z.string().min(1),
  kind: z.enum(["attending", "training", "other"]),
  specialty: z.enum(SPECIALTIES),
  focus: z.enum(SUBSPECIALTIES).nullable(),
  start: partialDate.nullable(),
  /** null means the role is current. */
  end: partialDate.nullable(),
});

const evidenceSchema = z.object({ quote: z.string().min(1), page: z.number().int().positive().optional() });

function field<T extends z.ZodType>(value: T) {
  return z.object({
    value: value.nullable(),
    state: z.enum(["extracted", "needs_review", "unknown", "confirmed"]),
    origin: z.enum(["cv", "user"]),
    evidence: z.array(evidenceSchema).default([]),
    note: z.string().optional(),
    /** Only when true does an item missing from a list count as a "no". */
    complete: z.boolean().default(false),
  });
}

export const profileSchema = z.object({
  specialty: field(z.enum(SPECIALTIES)),
  subspecialties: field(z.array(z.enum(SUBSPECIALTIES))),
  fellowships: field(z.array(z.enum(BOARD_DISCIPLINES))),
  boards: field(z.array(boardSchema)),
  licences: field(z.array(licenceSchema)),
  experience: field(z.array(roleSchema)),
  skills: field(z.array(z.string().min(1))),
  languages: field(z.array(z.string().min(1))),
  visaNeeds: field(z.array(z.enum(VISA_NEEDS))),
  visaEligibility: field(z.array(z.enum(VISA_ROUTES))),
  preferredStates: field(z.array(z.union([stateCode, z.literal(ANY)]))),
  /** Places the CV mentions as a "maybe". Not a preference until the physician says so. */
  tentativeStates: field(z.array(stateCode)),
  employmentTypes: field(z.array(z.union([z.enum(EMPLOYMENT_TYPES), z.literal(ANY)]))),
});

export type Profile = z.infer<typeof profileSchema>;
export type ProfileKey = keyof Profile;
export type Role = z.infer<typeof roleSchema>;
export type FieldState = Profile["specialty"]["state"];

/** Flagged or unknown fields never reach the score as facts. */
export function usable<T>(f: { value: T | null; state: FieldState }): T | null {
  return f.state === "extracted" || f.state === "confirmed" ? f.value : null;
}
