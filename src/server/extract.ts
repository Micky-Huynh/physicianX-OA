import "server-only";
import { extractText, getDocumentProxy } from "unpdf";
import { toProfile, type Draft } from "@/lib/draft";
import type { Profile } from "@/lib/profile";
import { geminiDraft, hasGemini, hasInterfaze, interfazeDraft, interfazeOcr, ProviderError } from "./providers";

export const MAX_BYTES = 5 * 1024 * 1024;
export const MAX_PAGES = 10;
/** Fewer characters than this means the PDF is probably a scan. */
const MIN_TEXT = 200;

export type ExtractErrorCode =
  | "not_pdf" | "too_large" | "too_long" | "encrypted" | "corrupt" | "not_physician" | "not_configured" | "unavailable";

const MESSAGES: Record<ExtractErrorCode, string> = {
  not_pdf: "That file isn't a PDF. Export your CV as a PDF and try again.",
  too_large: "That PDF is over 5 MB. Try a smaller export.",
  too_long: `That PDF has more than ${MAX_PAGES} pages. Upload a shorter version of your CV.`,
  encrypted: "That PDF is password protected. Remove the password and try again.",
  corrupt: "We couldn't open that PDF. It may be damaged, so try exporting it again.",
  not_physician: "We couldn't find physician training or experience in that file. Is it the right document?",
  not_configured: "CV reading isn't set up. Add GEMINI_API_KEY to .env.local and restart the app.",
  unavailable: "Our CV reader is busy right now. Your file is fine, so please try again in a minute.",
};

export class ExtractError extends Error {
  constructor(readonly code: ExtractErrorCode) {
    super(MESSAGES[code]);
  }
  get retryable() {
    return this.code === "unavailable";
  }
}

export interface Extraction {
  profile: Profile;
  /** Which route produced the profile, shown to the user when it isn't the usual one. */
  route: "gemini" | "gemini_with_ocr" | "interfaze_then_gemini" | "interfaze";
  notice?: string;
}

export async function readPdf(bytes: Uint8Array): Promise<string[]> {
  if (bytes.length > MAX_BYTES) throw new ExtractError("too_large");
  if (!new TextDecoder("latin1").decode(bytes.slice(0, 1024)).includes("%PDF-")) throw new ExtractError("not_pdf");
  let pages: string[];
  try {
    // pdf.js takes ownership of its input, so give it a copy.
    const doc = await getDocumentProxy(bytes.slice());
    if (doc.numPages > MAX_PAGES) throw new ExtractError("too_long");
    pages = (await extractText(doc, { mergePages: false })).text;
  } catch (e) {
    if (e instanceof ExtractError) throw e;
    throw new ExtractError(e instanceof Error && e.name === "PasswordException" ? "encrypted" : "corrupt");
  }
  return pages;
}

const attempt = async <T>(run: () => Promise<T>): Promise<T | null> => {
  try {
    return await run();
  } catch (e) {
    if (!(e instanceof ProviderError)) throw e;
    console.warn(`[extract] ${e.message}`);
    return null;
  }
};

export const looksScanned = (pages: string[]) => pages.join("").trim().length < MIN_TEXT;

export const withPageMarkers = (pages: string[]) => pages.map((t, i) => `[Page ${i + 1}]\n${t}`).join("\n\n");

/** Off by default. When on, Interfaze reads every CV and Gemini sees only its transcription. */
const interfazeFirst = () => process.env.EXTRACTION_MODE === "interfaze" && hasInterfaze();

const isWeak = (d: Draft) => d.isPhysicianCv && !d.specialty.items.length && !d.experience.items.length;

export async function extractProfile(bytes: Uint8Array, asOf: string): Promise<Extraction> {
  const layer = await readPdf(bytes);
  if (!hasGemini() && !hasInterfaze()) throw new ExtractError("not_configured");

  const base64 = Buffer.from(bytes).toString("base64");
  const isScan = looksScanned(layer);
  const ocrOnly = interfazeFirst();
  const ocr = (isScan || ocrOnly) && hasInterfaze() ? await attempt(() => interfazeOcr(base64)) : null;
  const pages = isScan ? ocr : layer;

  let route: Extraction["route"] = !ocr ? "gemini" : ocrOnly ? "interfaze_then_gemini" : "gemini_with_ocr";
  let draft = await attempt(() => 
    geminiDraft(ocr && ocrOnly ? { ocrText: withPageMarkers(ocr) } : { pdfBase64: base64, ocrText: ocr?.join("\n\n") }),
  );
  if ((!draft || isWeak(draft)) && hasInterfaze()) {
    const backup = await attempt(() => interfazeDraft(base64));
    if (backup) {
      draft = backup;
      route = "interfaze";
    }
  }
  if (!draft) throw new ExtractError("unavailable");
  if (!draft.isPhysicianCv) throw new ExtractError("not_physician");

  const notice = isScan
    ? pages
      ? "Your CV looks like a scan, so some text may have been misread. Please check it carefully."
      : "Your CV looks like a scan and we couldn't double-check what we read. Please review every field."
    : route === "interfaze"
      ? "Our usual reader was unavailable, so a backup read your CV. Please check it carefully."
      : undefined;
  return { profile: toProfile(draft, pages, asOf), route, notice };
}
