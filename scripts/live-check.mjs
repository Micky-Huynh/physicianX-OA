// Live check: sends PDFs to a running dev server and prints what was extracted.
// Uses real provider quota. Synthetic CVs only.
// Usage: node scripts/live-check.mjs [file.pdf ...]
import { readdir, readFile } from "node:fs/promises";
import { basename } from "node:path";

const base = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const dir = "fixtures/cvs";
const files = process.argv.length > 2 ? process.argv.slice(2) : (await readdir(dir)).filter((f) => f.endsWith(".pdf")).map((f) => `${dir}/${f}`);

for (const path of files) {
  const form = new FormData();
  form.set("cv", new File([await readFile(path)], basename(path), { type: "application/pdf" }));
  const start = Date.now();
  const res = await fetch(`${base}/api/extract`, { method: "POST", body: form });
  console.log(`\n=== ${basename(path)}: HTTP ${res.status}, ${((Date.now() - start) / 1000).toFixed(1)}s`);
  const body = await res.json().catch(() => null);
  if (!body?.profile) {
    console.log(body?.error ?? "Response was not JSON. Check the server log.");
    if (!body) process.exitCode = 1;
    continue;
  }
  console.log(`route: ${body.route}${body.notice ? ` (${body.notice})` : ""}`);
  for (const [key, f] of Object.entries(body.profile)) {
    console.log(`${key} [${f.state}] ${JSON.stringify(f.value)} | quotes: ${f.evidence.length}${f.note ? ` | ${f.note}` : ""}`);
  }
}
