import { describe, expect, it, vi } from "vitest";
import { guard, MAX_READS_PER_DAY, type GuardEnv } from "../cloudflare/guard";

const SITE = "https://demo.example.com";

function setup(over: Partial<GuardEnv> = {}) {
  const env: GuardEnv = {
    SAVED_MATCHES: { get: vi.fn().mockResolvedValue(null), put: vi.fn().mockResolvedValue(undefined) },
    EXTRACT_LIMITER: { limit: vi.fn().mockResolvedValue({ success: true }) },
    SAVE_LIMITER: { limit: vi.fn().mockResolvedValue({ success: true }) },
    ...over,
  };
  const app = vi.fn(async (request: Request) => new Response(`ok ${request.method}`, { headers: { "cache-control": "s-maxage=31536000" } }));
  return { env, app, send: (path: string, init: RequestInit = {}) => guard(new Request(SITE + path, init), env, app) };
}
const post = (headers: Record<string, string> = {}): RequestInit => ({
  method: "POST",
  body: "x",
  headers: { origin: SITE, "content-length": "1", "cf-connecting-ip": "203.0.113.5", ...headers },
});

it("lets anyone open the site, over https", async () => {
  const { env, app, send } = setup();
  expect(await (await send("/")).text()).toBe("ok GET");
  const res = await guard(new Request("http://demo.example.com/"), env, app);
  expect(res.headers.get("location")).toBe(`${SITE}/`);
});

describe("posts", () => {
  it("accepts one from the same site", async () => expect((await setup().send("/api/extract", post())).status).toBe(200));

  it.each([
    ["another site", "/api/extract", post({ origin: "https://evil.example" }), 403],
    ["an oversized file", "/api/extract", post({ "content-length": "6000000" }), 413],
    ["an unknown route", "/", post(), 405],
  ])("refuses %s", async (_, path, init, status) => {
    const { app, send } = setup();
    expect((await send(path, init)).status).toBe(status);
    expect(app).not.toHaveBeenCalled();
  });

  it("limits each visitor, with a message the app can show", async () => {
    const limit = vi.fn().mockResolvedValue({ success: false });
    const { app, send } = setup({ EXTRACT_LIMITER: { limit } });
    const res = await send("/api/extract", post());
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatchObject({ retryable: true, message: expect.stringContaining("wait a minute") });
    expect(limit).toHaveBeenCalledWith({ key: "203.0.113.5" });
    expect(app).not.toHaveBeenCalled();
  });

  it("counts CV reads, but not saves, and stops at the daily limit", async () => {
    const put = vi.fn().mockResolvedValue(undefined);
    const { send } = setup({ SAVED_MATCHES: { get: vi.fn().mockResolvedValue("7"), put } });
    await send("/api/matches", post());
    expect(put).not.toHaveBeenCalled();
    await send("/api/extract", post());
    expect(put).toHaveBeenCalledWith(expect.stringMatching(/^usage\/\d{4}-\d{2}-\d{2}$/), "8", { expirationTtl: 172_800 });

    const full = setup({ SAVED_MATCHES: { get: vi.fn().mockResolvedValue(String(MAX_READS_PER_DAY)), put } });
    const res = await full.send("/api/extract", post());
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatchObject({ code: "daily_limit", retryable: false });
    expect(full.app).not.toHaveBeenCalled();
  });

  it("still reads a CV when the count can't be saved", async () => {
    const { send } = setup({ SAVED_MATCHES: { get: vi.fn().mockResolvedValue(null), put: vi.fn().mockRejectedValue(new Error("429")) } });
    expect((await send("/api/extract", post())).status).toBe(200);
  });
});

it("adds security headers and keeps pages out of shared caches", async () => {
  const { headers } = await setup().send("/");
  expect(headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  expect(headers.get("x-robots-tag")).toContain("noindex");
  expect(headers.get("cache-control")).toBe("private, no-store");
});
