import { z } from "zod";

/**
 * The only three events, with every property they may carry. Strict schemas mean
 * CV content cannot be attached by accident: unknown keys are dropped with the event.
 */
export const events = {
  extraction_finished: z.strictObject({
    attemptId: z.uuid(),
    outcome: z.enum(["success", "partial", "rejected", "failed"]),
    durationBucket: z.enum(["under_5s", "5_to_15s", "15_to_45s", "over_45s"]),
    flaggedCount: z.number().int().nonnegative(),
  }),
  profile_confirmed: z.strictObject({
    revision: z.number().int().positive(),
    editedCount: z.number().int().nonnegative(),
    unresolvedCount: z.number().int().nonnegative(),
  }),
  match_explanation_opened: z.strictObject({
    revision: z.number().int().positive(),
    syntheticJobId: z.string().regex(/^job-\d{3}$/),
    rank: z.number().int().min(1),
    status: z.enum(["listed_requirements_met", "needs_confirmation", "gap"]),
  }),
};

export type EventName = keyof typeof events;
type Props<E extends EventName> = z.infer<(typeof events)[E]>;
type Sink = (record: Record<string, unknown>) => void;

export function durationBucket(ms: number) {
  return ms < 5_000 ? "under_5s" : ms < 15_000 ? "5_to_15s" : ms < 45_000 ? "15_to_45s" : "over_45s";
}

export function createTracker(flowId?: string, sink: Sink = (r) => console.info("[analytics]", r)) {
  const opened = new Set<string>();
  return function track<E extends EventName>(event: E, props: Props<E>) {
    // Analytics must never break the product.
    try {
      const parsed = events[event].safeParse(props);
      if (!parsed.success) return;
      if (event === "match_explanation_opened") {
        const p = parsed.data as Props<"match_explanation_opened">;
        const key = `${p.revision}:${p.syntheticJobId}`;
        if (opened.has(key)) return;
        opened.add(key);
      }
      // Created on first use: random values are not allowed while prerendering.
      flowId ??= crypto.randomUUID();
      sink({ event, schemaVersion: 1, flowId, ...parsed.data });
    } catch {}
  };
}
