import { expect, it } from "vitest";
import { createTracker } from "@/lib/analytics";

const id = () => crypto.randomUUID();
const finished = (outcome: "success" | "failed") =>
  ({ attemptId: id(), outcome, durationBucket: "under_5s", flaggedCount: 0 }) as const;
const open = { revision: 1, syntheticJobId: "job-001", rank: 1, status: "gap" } as const;

it("one upload, one confirmation and two opens of one job make three records", () => {
  const log: unknown[] = [];
  const track = createTracker(id(), (r) => log.push(r));
  track("extraction_finished", finished("success"));
  track("profile_confirmed", { revision: 1, editedCount: 0, unresolvedCount: 0 });
  track("match_explanation_opened", open);
  track("match_explanation_opened", open);
  expect(log).toHaveLength(3);
  track("match_explanation_opened", { ...open, revision: 2 });
  expect(log).toHaveLength(4);
});

it("a failed read and a retry make two records", () => {
  const log: unknown[] = [];
  const track = createTracker(id(), (r) => log.push(r));
  track("extraction_finished", finished("failed"));
  track("extraction_finished", finished("success"));
  expect(log).toHaveLength(2);
});

it("refuses properties outside the allowlist", () => {
  const log: unknown[] = [];
  const track = createTracker(id(), (r) => log.push(r));
  track("profile_confirmed", { revision: 1, editedCount: 0, unresolvedCount: 0, name: "Dr. Example" } as never);
  expect(log).toHaveLength(0);
});

it("never throws when the sink fails", () => {
  const track = createTracker(id(), () => {
    throw new Error("sink down");
  });
  expect(() => track("match_explanation_opened", open)).not.toThrow();
});
