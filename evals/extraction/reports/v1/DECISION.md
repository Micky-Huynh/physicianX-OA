# Does Interfaze improve CV extraction?

**Decision: keep direct Gemini as the default.** Interfaze-first was no more accurate on these three CVs and took about three times as long. Keep Interfaze for scans, where its transcription lets the app check Gemini's quotes.

Measured 2026-12-23 on the core set: 3 synthetic CVs, 2 formats, 3 repeats, 36 runs. Full numbers are in [RESULTS.md](RESULTS.md).

| Outcome | A direct | B Interfaze first | Evidence |
|---|---|---|---|
| Core valid drafts | 18/18 | 18/18 | No retries needed |
| Original / scan mean F1 | 0.972 / 0.969 | 0.962 / 0.969 | Scan gain 0.000; the gate needs 0.05 |
| Critical errors | 4 | 7 | Same two mistakes in both arms, see below |
| Unknown fields kept unknown | 60/60 | 60/60 | No work preference was inferred from Rafael's locum job |
| Unsupported claims | 2/301 | 4/301 | |
| Correct citations | 293/301 | 294/301 | No altered quotes |
| Repeatability of critical values | 6/6 | 6/6 | Excludes locations, which did vary |
| Median seconds | 2.7 | 8.2 | |
| Total cost | unknown | unknown | Tokens recorded, prices not |

## Neither version passes every gate

- **TN shown as a confirmed need.** Camille's CV says she is eligible for TN status, not that she needs employer support. Both arms report a need. This is the shared profile format and prompt, not OCR.
- **Florida confirmed once in each arm.** Rafael wrote "or Florida? Open." It was flagged in the other 5 of 6 runs per arm. When it slipped through, job 004 scored 91% before he had confirmed anything.

**A's scan "pass" is not a win.** With no text layer to check against, the app flags every field A fills in. Nothing wrong is asserted, but nothing is usable until the physician confirms it, and every job starts at 0%. B left about 10 of 11 fields unflagged.

## Where errors start

- Shared interpretation: TN, Florida, and Jordan's residency start, which both arms gave as 2024 instead of July 2024 in all 12 runs.
- Interpretation in single runs: "Port." left unexpanded or dropped, "chief resident" split into a second role, "US" reported as ultrasound without a flag.
- No failure was traced to OCR. Transcripts were not scored, so there is no OCR error rate.

## Matching problem found on the way

An unanswered work type costs the same points as a wrong one. For Rafael, job 004 is 79% whether his work type is unknown or locum only, and 85% if full-time. The brief asks for no penalty before he answers. **This check fails.** The matcher was not changed.

## Next version

1. Flag TN eligibility for confirmation instead of treating it as a need.
2. Flag tentative locations in code, not only through the prompt.
3. Leave unanswered preferences out of the score.
4. Rerun both arms.

## Limits

- Three CVs, all seen during development. This is a regression check, not proof of accuracy on new CVs.
- The labels were committed before these scored runs (`7a91b2f`), but by someone who had seen earlier output on the same CVs.
- One label gap counts against B: "arterial blood gas sampling and interpretation" is correct but was not in the alias list. It was left as is, so B's true score is slightly higher.
- The app's current scan route sends Gemini both the PDF and the transcription. That combination was not measured.
- Not run: the 100 DPI and rotated scans (files are ready), and the duplicate page, removed licence and planted instruction probes. Corrupt files are covered in `tests/extract.test.ts`.
