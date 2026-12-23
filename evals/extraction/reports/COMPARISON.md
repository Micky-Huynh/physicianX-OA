# Before and after

All three columns use the version 3 answer key and scorer.

> **Erratum (2026-12-23).** The "Before" column's critical error count (12/18 in both arms) is inflated by a format change: the v2 scorer requires `visaEligibility` and `tentativeStates`, which the v1 format could not represent, guaranteeing failures for Camille and Rafael. Under the v1 scorer the counts were 4/18 (direct) and 7/18 (Interfaze). See [DECISION.md](DECISION.md) for the corrected comparison.

- **Before:** version 1 drafts with the profiles the app built at the time.
- **Replay:** the same version 1 drafts, rebuilt with the current rules. No new AI calls.
- **Rerun:** new drafts from the current prompt, with the current rules.

## A direct

| Outcome | Before | Replay | Rerun |
|---|---|---|---|
| Valid drafts | 18/18 | 18/18 | 18/18 |
| Mean physician F1, original / scan | 0.942 / 0.940 | 0.972 / 0.970 | 0.983 / 0.979 |
| TP / FP / FN | 293 / 14 / 19 | 305 / 2 / 7 | 307 / 1 / 5 |
| Critical errors (runs affected) | 30 (12/18) | 0 (0/18) | 0 (0/18) |
| Unknown fields kept unknown | 78/84 | 84/84 | 84/84 |
| Claims fully cited | 281/307 | 293/307 | 305/308 |
| Role titles and focuses right | 106/106 | 106/106 | 108/110 |
| Critical claims not fully cited | 0 | 0 | 0 |
| Groups identical across 3 repeats | 1/6 | 1/6 | 0/6 |
| Fields flagged per run, original / scan | 1.1 / 8.0 | 1.2 / 8.3 | 1.1 / 8.1 |
| Median seconds | 2.7 | 2.7 | 2.9 |
| Formats passing every gate | none | scan-200 | original |

## B Interfaze

| Outcome | Before | Replay | Rerun |
|---|---|---|---|
| Valid drafts | 18/18 | 18/18 | 18/18 |
| Mean physician F1, original / scan | 0.933 / 0.940 | 0.962 / 0.970 | 0.974 / 0.974 |
| TP / FP / FN | 291 / 16 / 21 | 303 / 4 / 9 | 306 / 0 / 6 |
| Critical errors (runs affected) | 30 (12/18) | 0 (0/18) | 0 (0/18) |
| Unknown fields kept unknown | 78/84 | 84/84 | 84/84 |
| Claims fully cited | 282/307 | 294/307 | 305/306 |
| Role titles and focuses right | 95/96 | 95/96 | 96/96 |
| Critical claims not fully cited | 2 | 2 | 1 |
| Groups identical across 3 repeats | 0/6 | 0/6 | 5/6 |
| Fields flagged per run, original / scan | 1.0 / 0.9 | 1.0 / 1.0 | 1.0 / 1.0 |
| Median seconds | 8.2 | 8.2 | 7.5 |
| Formats passing every gate | none | none | scan-200 |

Coverage problems: Before 0, Replay 0, Rerun 0. Before and replay timings are the same recorded calls.
