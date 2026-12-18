/**
 * Owner kit routes: `POST /api/kit/profile` (a patch: missing fields keep their
 * stored values) and `POST /api/kit/rates`. Owner session only; same-origin
 * POSTs only (a sibling or foreign origin can't overwrite a creator's kit).
 */

import { patchOwnerKitProfile, readGraphSnapshot } from "./graph-store";
import { KIT_PROFILE_STATUS, parseKitProfileBody, type KitProfileError } from "./kit-profile";
import { defaultPlacesDeps } from "./places-route";
import { resolvePlaceSelection } from "./places-resolve";
import type { SqlExecutor } from "./postgres";
import { RATES_STATUS, saveOwnerRates } from "./rates-route";
import { isSameOriginPost } from "./request-guard";
import { DEMO_HANDLE, seedOwnerMedia } from "./seed";
import { readRequestCookie, resolveSession, SESSION_COOKIE } from "./session";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

async function readJson(request: Request): Promise<{ ok: true; body: unknown } | { ok: false }> {
  try {
    return { ok: true, body: await request.json() };
  } catch {
    return { ok: false };
  }
}

export async function kitProfileRoute(
  request: Request,
  placesSql: () => Promise<SqlExecutor | null> = defaultPlacesDeps.sql,
): Promise<Response> {
  if (!isSameOriginPost(request)) return json({ error: "forbidden" }, 403);
  const session = await resolveSession(readRequestCookie(request, SESSION_COOKIE), "route");
  const fail = (error: KitProfileError) => json({ error }, KIT_PROFILE_STATUS[error]);
  if (!session) return fail("unauthenticated");
  const read = await readJson(request);
  if (!read.ok) return fail("invalid_body");
  const parsed = parseKitProfileBody(read.body);
  if (!parsed.ok) return fail(parsed.error);
  if (parsed.place) {
    // Location ids → names + kit line from the place tables (read-only); never trust client names.
    const sql = await placesSql();
    if (!sql) return fail("place_unavailable");
    try {
      const resolved = await resolvePlaceSelection(sql, parsed.place);
      if (!resolved.ok) return fail(resolved.error);
      parsed.profile.details = { ...parsed.profile.details, place: resolved.place };
    } catch {
      return fail("place_unavailable");
    }
  }
  // Missing fields keep their stored values (older clients send only some).
  const persisted = await patchOwnerKitProfile(session, parsed.profile, "route");
  if (!persisted) return fail("persist_failed");
  return json(persisted, 200);
}

export async function kitRatesRoute(request: Request): Promise<Response> {
  if (!isSameOriginPost(request)) return json({ error: "forbidden" }, 403);
  const session = await resolveSession(readRequestCookie(request, SESSION_COOKIE), "route");
  const read = await readJson(request);
  if (!read.ok) return json({ error: "invalid_body" }, 400);
  // Stored posts only (no Graph poll on save). The seed demo uses its example Insights rows.
  const result = await saveOwnerRates(session, read.body, async (handle) => {
    const snapshot = session ? await readGraphSnapshot(session.userId, "route") : null;
    return snapshot?.media ?? (handle === DEMO_HANDLE ? seedOwnerMedia : []);
  });
  if (!result.ok) return json({ error: result.error }, RATES_STATUS[result.error]);
  return json(result.card, 200);
}
