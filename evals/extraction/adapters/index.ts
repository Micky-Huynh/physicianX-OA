import { toProfile, type Draft } from "@/lib/draft";
import type { Profile } from "@/lib/profile";
import { looksScanned, readPdf, withPageMarkers } from "@/server/extract";
import { geminiDraft, interfazeOcr } from "@/server/providers";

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
  return { draft, profile: toProfile(draft, looksScanned(layer) ? null : layer, asOf) };
};

/** B: Interfaze transcribes the PDF. Gemini sees only the transcription. */
export const interfaze: Arm = async (pdf, asOf) => {
  const layer = await readPdf(pdf);
  const ocrPages = await interfazeOcr(base64(pdf));
  const draft = await geminiDraft({ ocrText: withPageMarkers(ocrPages) });
  return { draft, ocrPages, profile: toProfile(draft, looksScanned(layer) ? ocrPages : layer, asOf) };
};

export const arms = { A: direct, B: interfaze };
export type ArmId = keyof typeof arms;
