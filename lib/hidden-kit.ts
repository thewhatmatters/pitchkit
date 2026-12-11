import {
  resolveHiddenKitStore,
  type HiddenKitAccess,
  type HiddenKitStore,
} from "./hidden-kit-kv";
import { isSameOriginPost } from "./request-guard";
import { resolveHasHyperdrive } from "./hyperdrive";
import type { Media } from "./schema";
import { seedMedia } from "./seed";
import { resolveSqlStore } from "./sql-store";
import {
  HIDDEN_COOKIE,
  resolveSession,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  type Session,
} from "./session";

export { HIDDEN_COOKIE };
export {
  createMemoryHiddenKit,
  hiddenKitKey,
  setHiddenKitNamespaceForTests,
} from "./hidden-kit-kv";

export type HiddenOverlay = {
  userId: string;
  hidden: Record<string, string>;
};

export type HideRestoreResult = {
  mediaId: string;
  hiddenFromKitAt: string | null;
};

export type MediaVisibilityError =
  | "unauthenticated"
  | "invalid_body"
  | "not_found"
  | "forbidden"
  | "persist_failed";

export const MEDIA_VISIBILITY_STATUS: Record<MediaVisibilityError, number> = {
  unauthenticated: 401,
  invalid_body: 400,
  not_found: 404,
  forbidden: 403,
  persist_failed: 500,
};

export type HideRestoreFailure = {
  ok: false;
  status: number;
  error: MediaVisibilityError;
};

export type HideRestoreSuccess = {
  ok: true;
  mediaId: string;
  hiddenFromKitAt: string | null;
  overlay: HiddenOverlay;
};

export type HideRestoreOutcome = HideRestoreFailure | HideRestoreSuccess;

export type HiddenPersist = {
  write(userId: string, mediaId: string, hiddenFromKitAt: string | null): boolean;
};

/** Overlay persist hook. SQL hide/restore writes `media.hidden_from_kit_at` first. */
export const defaultHiddenPersist: HiddenPersist = {
  write() {
    return true;
  },
};

export function parseMediaId(body: unknown): string | null {
  if (!body || typeof body !== "object") {
    return null;
  }
  const mediaId = (body as { mediaId?: unknown }).mediaId;
  if (typeof mediaId !== "string" || mediaId.length === 0) {
    return null;
  }
  return mediaId;
}

export function parseHiddenOverlay(value: string | undefined | null): HiddenOverlay | null {
  if (!value) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(value));
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    const rec = parsed as { userId?: unknown; hidden?: unknown };
    if (typeof rec.userId !== "string" || rec.userId.length === 0) {
      return null;
    }
    if (!rec.hidden || typeof rec.hidden !== "object" || Array.isArray(rec.hidden)) {
      return null;
    }
    const hidden: Record<string, string> = {};
    for (const [mediaId, at] of Object.entries(rec.hidden)) {
      if (typeof at === "string" && at.length > 0) {
        hidden[mediaId] = at;
      }
    }
    return { userId: rec.userId, hidden };
  } catch {
    return null;
  }
}

export function serializeHiddenOverlay(overlay: HiddenOverlay): string {
  return encodeURIComponent(JSON.stringify(overlay));
}

export function hiddenCookieSetOptions(secure: boolean) {
  return {
    httpOnly: true as const,
    sameSite: "lax" as const,
    path: "/",
    secure,
    maxAge: SESSION_MAX_AGE,
  };
}

export function hiddenCookieClearOptions(secure: boolean) {
  return {
    ...hiddenCookieSetOptions(secure),
    maxAge: 0,
  };
}

function serializeHiddenCookie(value: string, secure: boolean, maxAge: number): string {
  const parts = [
    `${HIDDEN_COOKIE}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  if (secure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function hiddenCookieSetHeader(overlay: HiddenOverlay, secure: boolean): string {
  return serializeHiddenCookie(serializeHiddenOverlay(overlay), secure, SESSION_MAX_AGE);
}

export function cookieValue(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) {
    return undefined;
  }

  for (const part of header.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq === -1) {
      continue;
    }
    if (trimmed.slice(0, eq) === name) {
      return trimmed.slice(eq + 1);
    }
  }
  return undefined;
}

export function overlayForUser(
  overlay: HiddenOverlay | null,
  userId: string,
): HiddenOverlay {
  if (overlay && overlay.userId === userId) {
    return { userId, hidden: { ...overlay.hidden } };
  }
  return { userId, hidden: {} };
}

/**
 * Seed overlay for a user. KV `HIDDEN_KIT` is SoT (`hidden:<userId>`).
 * Cookie fills only when that key is missing (owner reload mirror).
 */
export async function mergeHiddenOverlay(
  userId: string,
  cookie: HiddenOverlay | null = null,
  store?: HiddenKitStore | null,
  access: HiddenKitAccess = "page",
): Promise<HiddenOverlay> {
  const resolved = store === undefined ? await resolveHiddenKitStore(access) : store;
  const stored = resolved ? await resolved.get(userId) : undefined;
  if (stored !== undefined) {
    return { userId, hidden: { ...stored } };
  }
  return overlayForUser(cookie, userId);
}

async function overlayBaseForWrite(
  userId: string,
  cookie: HiddenOverlay | null,
  store: HiddenKitStore,
): Promise<Record<string, string>> {
  const stored = await store.get(userId);
  if (stored !== undefined) {
    return { ...stored };
  }
  return overlayForUser(cookie, userId).hidden;
}

/** Stamp overlay timestamps onto copies. Caller skips this when Hyperdrive owns the column. */
export function applyHiddenOverlay(
  media: Media[],
  overlay: HiddenOverlay | null,
  userId: string,
): Media[] {
  const scoped = overlayForUser(overlay, userId);
  return media.map((row) => ({
    ...row,
    hidden_from_kit_at: scoped.hidden[row.id] ?? row.hidden_from_kit_at ?? null,
  }));
}

export function findMediaRow(
  mediaId: string,
  catalog: readonly Media[] = seedMedia,
): Media | undefined {
  return catalog.find((row) => row.id === mediaId);
}

function failure(error: MediaVisibilityError): HideRestoreFailure {
  return { ok: false, status: MEDIA_VISIBILITY_STATUS[error], error };
}

function authorize(
  session: Session | null,
  mediaId: unknown,
  catalog: readonly Media[],
): HideRestoreFailure | { ok: true; session: Session; mediaId: string; row: Media } {
  if (!session) {
    return failure("unauthenticated");
  }
  const id = typeof mediaId === "string" && mediaId.length > 0 ? mediaId : null;
  if (!id) {
    return failure("invalid_body");
  }
  const row = findMediaRow(id, catalog);
  if (!row) {
    return failure("not_found");
  }
  if (row.user_id !== session.userId) {
    return failure("forbidden");
  }
  return { ok: true, session, mediaId: id, row };
}

export async function hideFromKit(input: {
  session: Session | null;
  mediaId: unknown;
  overlay: HiddenOverlay | null;
  now?: Date;
  catalog?: readonly Media[];
  persist?: HiddenPersist;
  store?: HiddenKitStore | null;
  access?: HiddenKitAccess;
}): Promise<HideRestoreOutcome> {
  const authorized = authorize(input.session, input.mediaId, input.catalog ?? seedMedia);
  if (!authorized.ok) {
    return authorized;
  }

  const access = input.access ?? "route";
  const persist = input.persist ?? defaultHiddenPersist;
  const proposedAt = (input.now ?? new Date()).toISOString();

  const sql = await resolveSqlStore(access);
  if (sql) {
    const sqlRow = await sql.findMediaById(authorized.mediaId);
    if (sqlRow) {
      const hiddenFromKitAt = sqlRow.hidden_from_kit_at ?? proposedAt;
      if (!persist.write(authorized.session.userId, authorized.mediaId, hiddenFromKitAt)) {
        return failure("persist_failed");
      }
      const stamped = await sql.setHiddenFromKitAt(authorized.mediaId, hiddenFromKitAt);
      if (stamped === false) {
        return failure("persist_failed");
      }
      const hidden = { ...(input.overlay?.userId === authorized.session.userId ? input.overlay.hidden : {}) };
      hidden[authorized.mediaId] = stamped ?? hiddenFromKitAt;
      return {
        ok: true,
        mediaId: authorized.mediaId,
        hiddenFromKitAt: stamped ?? hiddenFromKitAt,
        overlay: { userId: authorized.session.userId, hidden },
      };
    }
    if (await resolveHasHyperdrive(access)) {
      return failure("persist_failed");
    }
  } else if (await resolveHasHyperdrive(access)) {
    return failure("persist_failed");
  }

  const store =
    input.store === undefined ? await resolveHiddenKitStore(access) : input.store;
  if (!store) {
    return failure("persist_failed");
  }

  const hidden = await overlayBaseForWrite(authorized.session.userId, input.overlay, store);
  const hiddenFromKitAt = hidden[authorized.mediaId] ?? proposedAt;

  if (!persist.write(authorized.session.userId, authorized.mediaId, hiddenFromKitAt)) {
    return failure("persist_failed");
  }

  hidden[authorized.mediaId] = hiddenFromKitAt;
  if (!(await store.put(authorized.session.userId, hidden))) {
    return failure("persist_failed");
  }

  return {
    ok: true,
    mediaId: authorized.mediaId,
    hiddenFromKitAt,
    overlay: { userId: authorized.session.userId, hidden },
  };
}

export async function restoreToKit(input: {
  session: Session | null;
  mediaId: unknown;
  overlay: HiddenOverlay | null;
  catalog?: readonly Media[];
  persist?: HiddenPersist;
  store?: HiddenKitStore | null;
  access?: HiddenKitAccess;
}): Promise<HideRestoreOutcome> {
  const authorized = authorize(input.session, input.mediaId, input.catalog ?? seedMedia);
  if (!authorized.ok) {
    return authorized;
  }

  const access = input.access ?? "route";
  const persist = input.persist ?? defaultHiddenPersist;

  const sql = await resolveSqlStore(access);
  if (sql) {
    const sqlRow = await sql.findMediaById(authorized.mediaId);
    if (sqlRow) {
      if (!persist.write(authorized.session.userId, authorized.mediaId, null)) {
        return failure("persist_failed");
      }
      const stamped = await sql.setHiddenFromKitAt(authorized.mediaId, null);
      if (stamped === false) {
        return failure("persist_failed");
      }
      const hidden = { ...(input.overlay?.userId === authorized.session.userId ? input.overlay.hidden : {}) };
      delete hidden[authorized.mediaId];
      return {
        ok: true,
        mediaId: authorized.mediaId,
        hiddenFromKitAt: null,
        overlay: { userId: authorized.session.userId, hidden },
      };
    }
    if (await resolveHasHyperdrive(access)) {
      return failure("persist_failed");
    }
  } else if (await resolveHasHyperdrive(access)) {
    return failure("persist_failed");
  }

  const store =
    input.store === undefined ? await resolveHiddenKitStore(access) : input.store;
  if (!store) {
    return failure("persist_failed");
  }

  if (!persist.write(authorized.session.userId, authorized.mediaId, null)) {
    return failure("persist_failed");
  }

  const hidden = await overlayBaseForWrite(authorized.session.userId, input.overlay, store);
  delete hidden[authorized.mediaId];
  if (!(await store.put(authorized.session.userId, hidden))) {
    return failure("persist_failed");
  }

  return {
    ok: true,
    mediaId: authorized.mediaId,
    hiddenFromKitAt: null,
    overlay: { userId: authorized.session.userId, hidden },
  };
}

async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export async function mediaVisibilityResponse(
  request: Request,
  action: "hide" | "restore",
): Promise<Response> {
  // Same-origin POSTs only (as /api/kit/* and /api/pitches/*): a sibling or
  // foreign origin can't hide a creator's posts.
  if (!isSameOriginPost(request)) {
    return Response.json({ error: "forbidden" }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  const session = await resolveSession(cookieValue(request, SESSION_COOKIE), "route");
  const overlay = parseHiddenOverlay(cookieValue(request, HIDDEN_COOKIE));
  const mediaId = parseMediaId(await readJsonBody(request));
  const { loadMediaCatalog } = await import("./store");
  const catalog = session ? await loadMediaCatalog(session.userId, "route") : seedMedia;
  const outcome =
    action === "hide"
      ? await hideFromKit({ session, mediaId, overlay, access: "route", catalog })
      : await restoreToKit({ session, mediaId, overlay, access: "route", catalog });

  if (!outcome.ok) {
    return Response.json(
      { error: outcome.error },
      { status: outcome.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  const headers = new Headers({
    "Cache-Control": "no-store",
    "Content-Type": "application/json",
  });
  headers.append(
    "Set-Cookie",
    hiddenCookieSetHeader(outcome.overlay, new URL(request.url).protocol === "https:"),
  );

  const body: HideRestoreResult = {
    mediaId: outcome.mediaId,
    hiddenFromKitAt: outcome.hiddenFromKitAt,
  };
  return new Response(JSON.stringify(body), { status: 200, headers });
}
