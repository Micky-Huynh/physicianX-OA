import { exportInputSchema } from "@/lib/match-export";
import { saveMatches } from "@/server/save-matches";

const MAX_BODY_CHARS = 200_000;

export async function POST(request: Request) {
  // Requiring JSON stops other websites from posting here without a CORS check.
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return Response.json({ error: "Expected JSON." }, { status: 415 });
  }
  const text = await request.text();
  if (text.length > MAX_BODY_CHARS) return Response.json({ error: "Profile is too large." }, { status: 413 });

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const input = exportInputSchema.safeParse(body);
  if (!input.success) return Response.json({ error: "Invalid profile." }, { status: 400 });

  try {
    return Response.json({ file: await saveMatches(input.data) });
  } catch (e) {
    console.error("[matches] save failed", (e as NodeJS.ErrnoException).code ?? "error");
    return Response.json({ error: "Couldn't save the file." }, { status: 500 });
  }
}
