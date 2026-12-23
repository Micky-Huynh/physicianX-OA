import { readFileSync } from "node:fs";
import { sha256 } from "./fixtures";

/** Hashing the code itself means a rule can't change without its version changing. */
const SOURCES = {
  requests: ["src/server/providers.ts", "src/server/extract.ts", "evals/extraction/adapters/index.ts"],
  normalization: ["src/lib/draft.ts", "src/lib/evidence.ts", "src/lib/profile.ts", "src/lib/us-states.ts"],
  scoring: [
    "evals/extraction/score.ts",
    ...["aliases", "cv-01", "cv-02", "cv-03"].map((f) => `evals/extraction/gold/${f}.json`),
  ],
};
export const sourceHash = (kind: keyof typeof SOURCES) => sha256(SOURCES[kind].map((f) => readFileSync(f, "utf8")).join("\0")).slice(0, 12);
