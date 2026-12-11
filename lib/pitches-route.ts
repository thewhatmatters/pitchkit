/**
 * Owner pitch routes: `GET /api/pitches` (list), `POST /api/pitches` (create),
 * `POST /api/pitches/archive` `{ pitchId }`. Owner session only; POSTs must
 * be same-origin. No Hyperdrive → 503 `unavailable` (pitch links off).
 */

import { isSameOriginPost } from "./request-guard";
import { readRequestCookie, resolveSession, SESSION_COOKIE } from "./session";
import { createPitch, parsePitchInput, resolvePitchStore, type PitchStore } from "./pitches";
import { summarizePitches } from "./pitch-views";
import { markOwnerBrowser } from "./pitch-owner-mark";

const NO_STORE = { "Cache-Control": "no-store" };
/** Postgres throws on a non-uuid literal; reject it here as a 400, not a 500. */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

async function owner(request: Request): Promise<{ userId: string; handle: string; store: PitchStore } | Response> {
  const session = await resolveSession(readRequestCookie(request, SESSION_COOKIE), "route");
  if (!session) return json({ error: "unauthenticated" }, 401);
  const store = await resolvePitchStore("route");
  if (!store) return json({ error: "unavailable" }, 503);
  return { userId: session.userId, handle: session.handle, store };
}

export async function listPitchesRoute(request: Request, now: Date = new Date()): Promise<Response> {
  const ctx = await owner(request);
  if (ctx instanceof Response) return ctx;
  try {
    const [pitches, views] = await Promise.all([ctx.store.listPitches(ctx.userId), ctx.store.viewsForUser(ctx.userId)]);
    return json({ pitches: summarizePitches(ctx.handle, pitches, views, now) });
  } catch {
    return json({ error: "unavailable" }, 503);
  }
}

export async function createPitchRoute(request: Request, now: Date = new Date()): Promise<Response> {
  if (!isSameOriginPost(request)) return json({ error: "forbidden" }, 403);
  const ctx = await owner(request);
  if (ctx instanceof Response) return ctx;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_body" }, 400);
  }
  const parsed = parsePitchInput(body);
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  try {
    const pitch = await createPitch(ctx.store, ctx.userId, parsed.input, now);
    if (!pitch) return json({ error: "persist_failed" }, 500);
    await markOwnerBrowser(ctx.userId, request.headers.get("cf-connecting-ip"), "route", now);
    return json({ pitch: summarizePitches(ctx.handle, [pitch], [], now)[0] }, 201);
  } catch {
    return json({ error: "persist_failed" }, 500);
  }
}

export async function archivePitchRoute(request: Request, now: Date = new Date()): Promise<Response> {
  if (!isSameOriginPost(request)) return json({ error: "forbidden" }, 403);
  const ctx = await owner(request);
  if (ctx instanceof Response) return ctx;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_body" }, 400);
  }
  const pitchId = (body as { pitchId?: unknown } | null)?.pitchId;
  if (typeof pitchId !== "string" || !UUID_PATTERN.test(pitchId)) return json({ error: "invalid_body" }, 400);
  try {
    const pitch = await ctx.store.archivePitch(ctx.userId, pitchId, now.toISOString());
    if (!pitch) return json({ error: "not_found" }, 404);
    return json({ pitch: summarizePitches(ctx.handle, [pitch], [], now)[0] });
  } catch {
    return json({ error: "persist_failed" }, 500);
  }
}
