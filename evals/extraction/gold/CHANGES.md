# Answer key changes

## Version 2

The facts are the same as version 1. What changed is how strictly they are checked and where they are stored.

- **TN (cv-01):** now expected as `visaEligibility:tn`, with `visaNeeds` unknown. Version 1 had to accept `visaNeeds:tn` if flagged, because the profile had no field for eligibility. The brief's label always read "TN eligibility stated, employer support needed unknown".
- **Florida (cv-02):** now a required claim, `tentativeStates:FL`, and must be flagged. `preferredStates:FL` is always a critical error. Version 1 did not penalise a missing or flagged Florida.
- **Evidence:** a role must cite both its title and its dates, a wanted work type must cite "Seeking", and the board claim must show its eligible status. Version 1 accepted any one fragment.
- **Skill aliases:** unchanged, including the known gap for "arterial blood gas sampling and interpretation", which counts against whichever version produces it.

## Scoring change after the version 2 live runs

A wrong or missing fellowship is now a critical error. One direct run invented an Interventional Cardiology fellowship and still passed every gate as first written. The change is stricter and applies to both versions. The answer key itself did not change.
