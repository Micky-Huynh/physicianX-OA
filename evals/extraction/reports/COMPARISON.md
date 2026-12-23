# Before and after

All three columns use the version 2 answer key and scorer.

- **Before:** version 1 drafts with the profiles the app built at the time.
- **Replay:** the same version 1 drafts, rebuilt with the current rules. No new AI calls.
- **Rerun:** new drafts from the current prompt, with the current rules.

## A direct

| Outcome | Before | Replay | Rerun |
|---|---|---|---|
| Valid drafts | 18/18 | 18/18 | not run |
| Mean physician F1, original / scan | 0.942 / 0.940 | 0.972 / 0.970 | not run |
| TP / FP / FN | 293 / 14 / 19 | 305 / 2 / 7 | not run |
| Critical errors (runs affected) | 30 (12/18) | 0 (0/18) | not run |
| Unknown fields kept unknown | 78/84 | 84/84 | not run |
| Claims fully cited | 281/307 | 293/307 | not run |
| Critical claims not fully cited | 0 | 0 | not run |
| Groups identical across 3 repeats | 1/6 | 1/6 | not run |
| Fields flagged per run, original / scan | 1.1 / 8.0 | 1.2 / 8.3 | not run |
| Median seconds | 2.7 | 2.7 | not run |
| Formats passing every gate | none | scan-200 | not run |

## B Interfaze

| Outcome | Before | Replay | Rerun |
|---|---|---|---|
| Valid drafts | 18/18 | 18/18 | not run |
| Mean physician F1, original / scan | 0.933 / 0.940 | 0.962 / 0.970 | not run |
| TP / FP / FN | 291 / 16 / 21 | 303 / 4 / 9 | not run |
| Critical errors (runs affected) | 30 (12/18) | 0 (0/18) | not run |
| Unknown fields kept unknown | 78/84 | 84/84 | not run |
| Claims fully cited | 282/307 | 294/307 | not run |
| Critical claims not fully cited | 2 | 2 | not run |
| Groups identical across 3 repeats | 0/6 | 0/6 | not run |
| Fields flagged per run, original / scan | 1.0 / 0.9 | 1.0 / 1.0 | not run |
| Median seconds | 8.2 | 8.2 | not run |
| Formats passing every gate | none | none | not run |

Coverage problems: Before 0, Replay 0, Rerun not run. Before and replay timings are the same recorded calls.
