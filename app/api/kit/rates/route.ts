import { saveOwnerRates, RATES_STATUS } from "@/lib/rates-route";
import { resolveSession, SESSION_COOKIE } from "@/lib/session";
import { readGraphSnapshot } from "@/lib/graph-store";
import { DEMO_HANDLE, seedOwnerMedia } from "@/lib/seed";

export const dynamic = "force-dynamic";

function cookieValue(request: Request, name: string): string | undefined {
  const raw = request.headers.get("cookie");
  if (!raw) {
    return undefined;
  }
  for (const part of raw.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return undefined;
}

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const session = await resolveSession(cookieValue(request, SESSION_COOKIE), "route");
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_body" }, { status: 400, headers: NO_STORE });
  }
  // Stored posts only (no Graph poll on save). The seed demo uses its example Insights rows.
  const result = await saveOwnerRates(session, body, async (handle) => {
    const snapshot = session ? await readGraphSnapshot(session.userId, "route") : null;
    return snapshot?.media ?? (handle === DEMO_HANDLE ? seedOwnerMedia : []);
  });
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: RATES_STATUS[result.error], headers: NO_STORE });
  }
  return Response.json(result.card, { status: 200, headers: NO_STORE });
}
