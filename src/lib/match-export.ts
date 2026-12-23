import { z } from "zod";
import { jobs } from "./jobs";
import { matchAll, POLICY_VERSION } from "./matching";
import { profileSchema } from "./profile";

export const EXPORT_VERSION = 2;

export const exportInputSchema = z.object({
  cvId: z.uuid(),
  cvName: z.string().min(1).max(255),
  revision: z.number().int().positive(),
  asOf: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  applyTn: z.boolean(),
  profile: profileSchema,
});
export type ExportInput = z.infer<typeof exportInputSchema>;

const jobById = new Map(jobs.map((j) => [j.id, j]));

/** The saved record. It holds results and reasons, not the CV or the full profile. */
export function buildMatchExport(input: ExportInput, savedAt: string) {
  const { profile, applyTn, asOf } = input;
  return {
    exportVersion: EXPORT_VERSION,
    policyVersion: POLICY_VERSION,
    savedAt,
    cv: input.cvName,
    profileRevision: input.revision,
    scoredAsOf: asOf,
    tnNeedApplied: applyTn,
    matches: matchAll(profile, jobs, { applyTn, asOf }).map((r, i) => {
      const job = jobById.get(r.jobId)!;
      return {
        rank: i + 1,
        jobId: r.jobId,
        title: job.title,
        organization: job.organization,
        city: job.location.city,
        state: job.location.state,
        employmentType: job.employmentType,
        score: r.score,
        coverage: r.coverage,
        status: r.status,
        tags: r.requirements.flatMap((q) => (q.tag ? [{ label: q.tag, verdict: q.verdict }] : [])),
        /** What stands in the way, then any note on how we read the posting. */
        comments: [...r.requirements.filter((q) => q.verdict !== "met").map((q) => q.reason), ...(r.note ? [r.note] : [])],
        requirements: r.requirements.map(({ key, verdict, reason }) => ({ key, verdict, reason })),
        scoreBreakdown: r.criteria.map((c) => ({
          key: c.key,
          label: c.label,
          points: Math.round(c.weight * c.earned * 100) / 100,
          outOf: c.weight,
          /** False means an unanswered preference, left out of the score. */
          counted: c.counted,
          reason: c.reason,
        })),
      };
    }),
  };
}

/** One file per CV. The name is rebuilt from safe characters, so it can't escape its folder. */
export function exportFileName({ cvId, cvName }: Pick<ExportInput, "cvId" | "cvName">) {
  const slug = cvName.replace(/\.pdf$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  return `${slug || "cv"}-${cvId.slice(0, 8)}.json`;
}
