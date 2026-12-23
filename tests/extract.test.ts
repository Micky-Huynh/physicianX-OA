import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extractProfile } from "@/server/extract";
import { emptyDraft } from "./helpers";

// Provider calls are faked here. This proves our routing, not extraction quality.
const cv = new Uint8Array(readFileSync("fixtures/cvs/cv-01-camille-fortier.pdf"));

const draft = () => {
  const d = emptyDraft();
  d.specialty = { items: ["Cardiology"], quotes: ["Noninvasive Cardiologist"], uncertain: null };
  return d;
};
const gemini = (d: unknown) => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(d) }] } }] });
const interfaze = (d: unknown) => Response.json({ choices: [{ message: { content: JSON.stringify(d) } }] });

function fakeProviders(onGemini: () => Response, onInterfaze: () => Response) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    const name = url.includes("interfaze") ? "interfaze" : "gemini";
    calls.push(name);
    return name === "gemini" ? onGemini() : onInterfaze();
  });
  return calls;
}
const down = () => new Response("busy", { status: 503 });

beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", "test");
  vi.stubEnv("INTERFAZE_API_KEY", "test");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("provider routing", () => {
  it("uses only Gemini when it works", async () => {
    const calls = fakeProviders(() => gemini(draft()), down);
    const r = await extractProfile(cv, "2026-12");
    expect(r).toMatchObject({ route: "gemini", notice: undefined });
    expect(r.profile.specialty).toMatchObject({ value: "Cardiology", state: "extracted" });
    expect(calls).toEqual(["gemini"]);
  });

  it("falls back to Interfaze and says so", async () => {
    fakeProviders(down, () => interfaze(draft()));
    const r = await extractProfile(cv, "2026-12");
    expect(r.route).toBe("interfaze");
    expect(r.notice).toMatch(/backup/);
  });

  it("falls back when Gemini returns something off-schema", async () => {
    fakeProviders(() => gemini({ hello: "world" }), () => interfaze(draft()));
    expect((await extractProfile(cv, "2026-12")).route).toBe("interfaze");
  });

  it("sends Gemini only the transcription in Interfaze mode", async () => {
    vi.stubEnv("EXTRACTION_MODE", "interfaze");
    const bodies: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url.includes("interfaze")) return interfaze({ pages: [{ page: 1, text: "Noninvasive Cardiologist" }] });
      bodies.push(String(init.body));
      return gemini(draft());
    });
    expect((await extractProfile(cv, "2026-12")).route).toBe("interfaze_then_gemini");
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain("[Page 1]");
    expect(bodies[0]).not.toContain("inlineData");
  });

  it("reports a retryable error, never a blank profile, when both fail", async () => {
    const calls = fakeProviders(down, down);
    await expect(extractProfile(cv, "2026-12")).rejects.toMatchObject({ code: "unavailable", retryable: true });
    expect(calls).toEqual(["gemini", "interfaze"]);
  });
});

describe("bad input", () => {
  it("rejects a non-PDF, a damaged PDF and an oversized file before calling a provider", async () => {
    const calls = fakeProviders(down, down);
    const enc = new TextEncoder();
    await expect(extractProfile(enc.encode("hello"), "2026-12")).rejects.toMatchObject({ code: "not_pdf" });
    await expect(extractProfile(enc.encode("%PDF-1.7 broken"), "2026-12")).rejects.toMatchObject({ code: "corrupt" });
    await expect(extractProfile(new Uint8Array(6 * 1024 * 1024), "2026-12")).rejects.toMatchObject({ code: "too_large" });
    expect(calls).toEqual([]);
  });

  it("rejects a CV that isn't a physician's", async () => {
    fakeProviders(() => gemini({ ...draft(), isPhysicianCv: false }), down);
    await expect(extractProfile(cv, "2026-12")).rejects.toMatchObject({ code: "not_physician" });
  });

  it("explains missing keys", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("INTERFAZE_API_KEY", "");
    await expect(extractProfile(cv, "2026-12")).rejects.toMatchObject({ code: "not_configured" });
  });
});
