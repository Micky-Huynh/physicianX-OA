import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { buildMatchExport, exportFileName, exportInputSchema, type ExportInput } from "@/lib/match-export";
import { saveMatches } from "@/server/save-matches";
import { camille } from "./helpers";

const input = (over: Partial<ExportInput> = {}): ExportInput => ({
  cvId: "11111111-1111-4111-8111-111111111111",
  cvName: "cv-01-camille-fortier.pdf",
  revision: 1,
  asOf: "2026-12",
  applyTn: true,
  profile: camille(),
  ...over,
});

it("exports all 12 jobs in order with scores, tags and comments", () => {
  const { matches } = buildMatchExport(input(), "2026-12-23T00:00:00.000Z");
  expect(matches.map((m) => m.rank)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  const job = matches.find((m) => m.jobId === "job-001")!;
  expect(job).toMatchObject({ score: 100, status: "gap" });
  expect(job.tags).toContainEqual({ label: "TN", verdict: "unmet" });
  expect(job.comments).toContain("You need TN support, which this job doesn't offer.");
  expect(matches.find((m) => m.jobId === "job-010")!.comments.join(" ")).toMatch(/treat both as preferred/);
});

it("records the TN setting", () => {
  const off = buildMatchExport(input({ applyTn: false }), "2026-12-23T00:00:00.000Z");
  expect(off.tnNeedApplied).toBe(false);
  expect(off.matches[0]).toMatchObject({ jobId: "job-001", status: "listed_requirements_met" });
});

it("builds file names that cannot leave the folder", () => {
  expect(exportFileName(input({ cvName: "../../etc/passwd.pdf" }))).toBe("etc-passwd-11111111.json");
  expect(exportFileName(input({ cvName: "履歴書.pdf" }))).toBe("cv-11111111.json");
  expect(exportInputSchema.safeParse({ ...input(), cvId: "../x" }).success).toBe(false);
});

it("replaces the file for the same CV and leaves no temporary files", async () => {
  const root = await mkdtemp(join(tmpdir(), "matches-"));
  try {
    const first = await saveMatches(input(), root);
    expect(await saveMatches(input({ revision: 2 }), root)).toBe(first);
    expect(await readdir(join(root, "saved-matches"))).toHaveLength(1);
    expect(JSON.parse(await readFile(join(root, first), "utf8"))).toMatchObject({ profileRevision: 2 });
  } finally {
    await rm(root, { recursive: true });
  }
});
