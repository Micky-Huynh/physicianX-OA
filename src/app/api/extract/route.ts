import { ExtractError, extractProfile, MAX_BYTES } from "@/server/extract";

export const maxDuration = 130;

const fail = (code: string, message: string, status: number, retryable = false) =>
  Response.json({ error: { code, message, retryable } }, { status });

export async function POST(request: Request) {
  // Reject oversized bodies before buffering them. The margin covers form encoding.
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES + 10_000) {
    const e = new ExtractError("too_large");
    return fail(e.code, e.message, 413);
  }
  const file = await request
    .formData()
    .then((f) => f.get("cv"))
    .catch(() => null);
  if (!(file instanceof File)) return fail("no_file", "Choose a PDF to upload.", 400);

  try {
    const asOf = new Date().toISOString().slice(0, 7);
    return Response.json(await extractProfile(new Uint8Array(await file.arrayBuffer()), asOf));
  } catch (e) {
    if (e instanceof ExtractError) return fail(e.code, e.message, e.retryable ? 503 : 422, e.retryable);
    // Name only: messages could contain CV text.
    console.error("[extract] unexpected", e instanceof Error ? e.name : "error");
    return fail("unexpected", "Something went wrong on our side. Please try again.", 500, true);
  }
}
