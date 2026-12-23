/** Protects the public demo. Runs before the app on every request that isn't a static file. */

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}
interface UsageStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options: { expirationTtl: number }): Promise<void>;
}
export interface GuardEnv {
  SAVED_MATCHES: UsageStore;
  EXTRACT_LIMITER: RateLimiter;
  SAVE_LIMITER: RateLimiter;
}

/** Anyone can open the demo, so this caps what strangers can take from the Gemini quota. */
export const MAX_READS_PER_DAY = 200;
const USAGE_TTL_SECONDS = 2 * 86_400;
/** The app applies its own, tighter limits. The margin covers form encoding. */
const POST_ROUTES: Record<string, { maxBytes: number; limiter: "EXTRACT_LIMITER" | "SAVE_LIMITER" }> = {
  "/api/extract": { maxBytes: 5 * 1024 * 1024 + 10_000, limiter: "EXTRACT_LIMITER" },
  "/api/matches": { maxBytes: 800_000, limiter: "SAVE_LIMITER" },
};

const SECURITY_HEADERS = {
  // Next.js puts inline scripts in the page, so script-src can't drop 'unsafe-inline' without per-request nonces.
  "content-security-policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "referrer-policy": "same-origin",
  "strict-transport-security": "max-age=31536000",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "x-robots-tag": "noindex, nofollow",
};

const isLocal = (url: URL) => url.hostname === "localhost" || url.hostname === "127.0.0.1";

/** Same shape as the app's own errors, so the screens can show the message. */
const refuse = (status: number, code: string, message: string, retryable = false) =>
  Response.json({ error: { code, message, retryable } }, { status });

/** Approximate: reads at the same moment can be counted once. Returns false when today's reads are used up. */
async function countRead(store: UsageStore): Promise<boolean> {
  const key = `usage/${new Date().toISOString().slice(0, 10)}`;
  const used = Number((await store.get(key)) ?? 0);
  if (used >= MAX_READS_PER_DAY) return false;
  try {
    await store.put(key, String(used + 1), { expirationTtl: USAGE_TTL_SECONDS });
  } catch {
    // KV takes one write a second per key. Missing a count is better than refusing a visitor.
    console.warn("[guard] couldn't count a read");
  }
  return true;
}

async function check(request: Request, env: GuardEnv, url: URL): Promise<Response | null> {
  if (url.protocol === "http:" && !isLocal(url)) return Response.redirect(url.href.replace(/^http:/, "https:"), 301);
  if (request.method === "GET" || request.method === "HEAD") return null;
  const route = POST_ROUTES[url.pathname];
  if (request.method !== "POST" || !route) return refuse(405, "not_allowed", "That isn't allowed.");
  // Stops other websites from using this one's Gemini quota through their visitors' browsers.
  if (request.headers.get("origin") !== url.origin) return refuse(403, "wrong_origin", "That request came from another site.");
  const length = request.headers.get("content-length");
  if (!length) return refuse(411, "no_length", "The file size is missing.");
  if (Number(length) > route.maxBytes) return refuse(413, "too_large", "That file is too large.");
  const { success } = await env[route.limiter].limit({ key: request.headers.get("cf-connecting-ip") ?? "unknown" });
  if (!success) return refuse(429, "busy", "That's a lot of requests at once. Please wait a minute and try again.", true);
  if (route.limiter === "EXTRACT_LIMITER" && !(await countRead(env.SAVED_MATCHES)))
    return refuse(429, "daily_limit", "This demo has read all the CVs it can today. Please try again tomorrow.");
  return null;
}

export async function guard(request: Request, env: GuardEnv, app: (request: Request) => Promise<Response>): Promise<Response> {
  const blocked = await check(request, env, new URL(request.url));
  const response = blocked ?? (await app(request));
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
  // Responses can hold profile details, so nothing is kept in shared caches.
  headers.set("cache-control", "private, no-store");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
