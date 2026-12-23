import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { looksScanned, readPdf } from "@/server/extract";

export const DIR = "evals/extraction";
export const VARIANTS = ["original", "scan-200", "scan-100-gray", "rotated-90"] as const;
export type Variant = (typeof VARIANTS)[number];
export interface Fixture {
  source: string;
  variant: Variant;
  path: string;
  sha256: string;
  pages: number;
  searchableText: boolean;
  transform: string;
}

const SOURCES = { "cv-01": "cv-01-camille-fortier", "cv-02": "cv-02-rafael-montes-vega", "cv-03": "cv-03-jordan-brooks" };
const MANIFEST = `${DIR}/fixtures/manifest.json`;
export const sha256 = (b: Uint8Array | string) => createHash("sha256").update(b).digest("hex");

export function loadFixtures(): Fixture[] {
  const all: Fixture[] = JSON.parse(readFileSync(MANIFEST, "utf8"));
  for (const f of all) if (sha256(readFileSync(f.path)) !== f.sha256) throw new Error(`${f.path} does not match the manifest`);
  return all;
}

/** Needs poppler (pdftoppm) and ImageMagick (magick). Only needed to rebuild the committed files. */
export async function buildFixtures() {
  mkdirSync(`${DIR}/fixtures`, { recursive: true });
  const out: Fixture[] = [];
  const tmp = mkdtempSync(join(tmpdir(), "cv-eval-"));
  for (const [source, name] of Object.entries(SOURCES)) {
    const original = `fixtures/cvs/${name}.pdf`;
    const settings: Record<Variant, { transform: string; dpi?: string; render?: string[]; edit?: string[] }> = {
      original: { transform: "none" },
      "scan-200": { transform: "200 DPI colour render, image only", dpi: "200" },
      "scan-100-gray": { transform: "100 DPI grayscale render, image only", dpi: "100", render: ["-gray"] },
      "rotated-90": { transform: "200 DPI colour render rotated 90 degrees clockwise, image only", dpi: "200", edit: ["-rotate", "90"] },
    };
    for (const variant of VARIANTS) {
      const { transform, dpi, render = [], edit = [] } = settings[variant];
      let path = original;
      if (dpi) {
        const page = join(tmp, `${source}-${variant}`);
        path = `${DIR}/fixtures/${source}-${variant}.pdf`;
        const ext = render.length ? "pgm" : "png";
        execFileSync("pdftoppm", ["-r", dpi, ...(render.length ? render : ["-png"]), "-singlefile", original, page]);
        execFileSync("magick", ["-density", dpi, `${page}.${ext}`, ...edit, "-units", "PixelsPerInch", "-density", dpi, path]);
      }
      // A plain copy: pdf.js takes over the memory behind a Buffer.
      const bytes = new Uint8Array(readFileSync(path));
      const pages = await readPdf(bytes);
      const searchableText = !looksScanned(pages);
      if (dpi && pages.join("").trim()) throw new Error(`${path} still has searchable text`);
      out.push({ source, variant, path, sha256: sha256(bytes), pages: pages.length, searchableText, transform });
    }
  }
  rmSync(tmp, { recursive: true });
  writeFileSync(MANIFEST, JSON.stringify(out, null, 2) + "\n");
  console.log(`Wrote ${out.length} entries to ${MANIFEST}`);
}
