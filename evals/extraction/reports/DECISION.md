# Extraction eval, version 2

**Decision: keep direct Gemini as the default, and keep Interfaze for scans.** The shared errors are fixed in both versions. Interfaze still gives no accuracy gain, but it makes scans usable.

Measured 2026-12-23: 3 synthetic CVs, 2 formats, 3 repeats, 36 new runs. See [COMPARISON.md](COMPARISON.md) for before and after, [RESULTS.md](RESULTS.md) for every discrepancy, and [v1/](v1/DECISION.md) for the first eval.

## Before and after

> **Erratum (2026-12-23).** The "before" critical error count of 12/18 in both arms is misleading. The v2 scorer requires `visaEligibility` and `tentativeStates`, fields the v1 format had no place for, so all 12 Camille and Rafael runs in each arm failed automatically. Under the v1 scorer the actual counts were **4/18 (direct) and 7/18 (Interfaze)**. The honest v2-to-v2 comparison is: direct went from 1/18 (an invented fellowship, fixed after the live run) to 0/18; Interfaze was 0/18 throughout. About three quarters of A's F1 gain comes from the two new fields having somewhere to go, not from better reading by the model.

Both columns use the version 2 scorer.

| | A direct, before | A, now | B Interfaze, before | B, now |
|---|---|---|---|---|
| Mean F1, original | 0.942 | 0.983 | 0.933 | 0.974 |
| Mean F1, scan | 0.940 | 0.979 | 0.940 | 0.974 |
| Runs with a critical error | 12/18 | 0/18 | 12/18 | 0/18 |
| Unknowns kept unknown | 78/84 | 84/84 | 78/84 | 84/84 |
| Claims fully cited | 281/307 | 305/308 | 282/307 | 305/306 |
| Identical across repeats | 1/6 | 1/6 | 0/6 | 5/6 |
| Median seconds | 2.7 | 2.9 | 8.2 | 7.5 |

"Before" is lower than the published version 1 figures because the version 2 scorer is stricter. Replaying the old drafts through the new rules also gives 0 critical errors, so the rules fixed them rather than a lucky rerun.

## Does Interfaze add measurable value?

- **Accuracy: no.** Scan F1 is 0.004 lower. The gate asks for a gain of 0.05.
- **Usable scans: yes.** About 1 of 13 fields needs review with Interfaze, against 8 with direct Gemini, which has no text to check quotes against.
- **Repeatability: better in this run,** 5 of 6 groups against 1 of 6. The version 1 drafts showed no such advantage, so treat it as unproven.
- **Speed: worse,** about 2.6 times slower.

## Version 3 key: role titles and focus

The tables above are version 2 results. Version 3 also checks each role's title and practice focus, on the same 36 recorded runs with no new calls. F1 and critical errors did not change, and the same formats pass.

- **Titles and focuses right:** 108/110 for direct Gemini, 96/96 for Interfaze. One title included the hospital's name, and one fellowship got a focus the CV doesn't give it. Both are training roles, so neither is critical.
- **Repeatability:** direct Gemini drops from 1 of 6 identical groups to 0 of 6. Interfaze stays at 5 of 6.
- **Deliberate errors:** 21 of 23 now fail a gate, up from 18. The other two, an unrelated quote for languages and a very short quote for skills, lower the citation count but still pass.
- **Not caught by any gate:** an invented "Other" board, a removed Northeast warning, a job backdated ten years, an invented language or preferred state, and lost location preferences.

## Gates

A passes on original PDFs and fails on scans. B passes on scans and fails on originals.

- **A on scans:** one quote contained a misread word. The app flagged that field.
- **B on originals:** one specialty quote followed the transcription's line order, not the PDF's. The app flagged a correct specialty, and that run's top score fell to 18% until reviewed.

## A gate that was too weak

As first run, A passed on originals although one run **invented an Interventional Cardiology fellowship**. Two changes followed: the app now leaves out a fellowship its evidence doesn't name, and the scorer treats fellowship errors as critical. Both were checked by replaying the same 36 drafts, not with new calls. The numbers above include them.

## Remaining failures

- **Jordan's start date:** still 2024 instead of July 2024 in 10 of 12 runs. The prompt change only partly helped.
- **"US" as ultrasound:** still not flagged as uncertain in most of Jordan's runs. The prompt tells the model to read it that way.
- **New York marked tentative** in one direct scan run. It asks a needless question but asserts nothing wrong.

## Limits

- The same three CVs were used to find and fix these errors. This shows the fixes work here, not on new CVs. That needs fresh CVs labelled by someone else.
- The evidence rules are English word patterns. Unusual wording should end up flagged, but that is not guaranteed.
- The answer key changes are listed in [gold/CHANGES.md](../gold/CHANGES.md). Labels and gates were committed (`19554f8`) before the 36 runs; the fellowship change came after.
- Replay needs the recorded drafts, which stay on the machine that made them.
- Not run: 100 DPI and rotated scans, and the duplicate page, removed licence and planted instruction probes. Cost is unknown.
- The app's own scan route sends Gemini both the PDF and the transcription. It was not measured.
