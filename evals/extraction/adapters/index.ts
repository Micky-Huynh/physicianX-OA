import { toProfile, type Draft } from "@/lib/draft";
import type { Profile } from "@/lib/profile";
import { looksScanned, readPdf, withPageMarkers } from "@/server/extract";
import { geminiDraft, interfazeOcr } from "@/server/providers";

/** Older drafts lack sections added since. An absent section means the model reported nothing there. */
const NOTHING = { items: [], quotes: [], uncertain: null };
export const upgradeDraft = (draft: Draft): Draft => ({ ...draft, visaEligibility: draft.visaEligibility ?? NOTHING, tentativeStates: draft.tentativeStates ?? NOTHING });

/** The one place a draft becomes a profile, for live runs and for replays. */
export const normalizeDraft = (draft: Draft, layer: string[], ocrPages: string[] | undefined, asOf: string): Profile =>
  toProfile(upgradeDraft(draft), looksScanned(layer) ? (ocrPages ?? null) : layer, asOf);

export interface ArmResult {
  draft: Draft;
  profile: Profile;
  ocrPages?: string[];
}
/** One pass, no fallback to the other arm. Only what Gemini is shown differs. */
export type Arm = (pdf: Uint8Array, asOf: string) => Promise<ArmResult>;

const base64 = (b: Uint8Array) => Buffer.from(b).toString("base64");

/** A: Gemini reads the PDF. A scan has no text to check quotes against, so every field is flagged. */
export const direct: Arm = async (pdf, asOf) => {
  const layer = await readPdf(pdf);
  const draft = await geminiDraft({ pdfBase64: base64(pdf) });
  return { draft, profile: normalizeDraft(draft, layer, undefined, asOf) };
};

/** B: Interfaze transcribes the PDF. Gemini sees only the transcription. */
export const interfaze: Arm = async (pdf, asOf) => {
  const layer = await readPdf(pdf);
  const ocrPages = await interfazeOcr(base64(pdf));
  const draft = await geminiDraft({ ocrText: withPageMarkers(ocrPages) });
  return { draft, ocrPages, profile: normalizeDraft(draft, layer, ocrPages, asOf) };
};

export const arms = { A: direct, B: interfaze };
export type ArmId = keyof typeof arms;
