/**
 * `GET /api/places/countries`, `GET /api/places/admin1?country=US`,
 * `GET /api/places/cities?country=US&admin1=US.TX&q=aus&limit=10` — read-only lists for the
 * location fields in Edit profile (design spec 2026-12-17). Owner session only (the editor is the
 * only caller). Never writes: Workers previews share production's database, so nothing here may.
 *
 * Rate: a per-account Workers Rate Limiting binding (`PLACES_RATE_LIMIT`, wrangler.jsonc) when
 * bound; no KV counters (a KV write per keystroke would spend the free plan's daily writes).
 * Cache: browser `private, max-age` plus the Worker cache (`caches.default`) keyed by the
 * normalized query, so a repeated prefix never reaches Postgres; Hyperdrive caches reads too.
 * Tables missing (db/021 not applied) or no database → 503 `places_unavailable`.
 */

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { readHyperdriveBinding } from "./hyperdrive";
import { ADMIN1_FIELD_COPY, admin1Kind, COUNTRY_KEYWORDS } from "./places-label";
import {
  listAdmin1,
  listCountries,
  parseAdmin1ListParams,
  parseCitySearchParams,
  searchCities,
  type PlaceQueryError,
} from "./places-search";
import { createPostgresExecutor, type SqlExecutor } from "./postgres";
import { readRequestCookie, resolveSession, SESSION_COOKIE, type Session } from "./session";

export type PlacesKind = "countries" | "admin1" | "cities";

/** Seconds a browser / the Worker cache keeps an answer. The data changes only on a re-import. */
export const PLACES_MAX_AGE: Record<PlacesKind, number> = {
  countries: 24 * 60 * 60,
  admin1: 24 * 60 * 60,
  cities: 60 * 60,
};

type RateLimiter = { limit(options: { key: string }): Promise<{ success: boolean }> };

type ResponseCache = {
  match(key: Request): Promise<Response | undefined>;
  put(key: Request, response: Response): Promise<void>;
};

export type PlacesDeps = {
  session(request: Request): Promise<Session | null>;
  sql(): Promise<SqlExecutor | null>;
  rateLimiter(): RateLimiter | null;
  cache(): ResponseCache | null;
};

function json(body: unknown, status: number, headers: Record<string, string> = { "Cache-Control": "no-store" }): Response {
  return Response.json(body, { status, headers });
}

const QUERY_ERROR_STATUS: Record<PlaceQueryError, number> = {
  q_required: 400,
  invalid_q: 400,
  q_too_short: 400,
  q_too_long: 400,
  country_required: 400,
  invalid_country: 400,
  invalid_admin1: 400,
  invalid_limit: 400,
};

function rateLimiterFromEnv(): RateLimiter | null {
  try {
    const env = getCloudflareContext().env as unknown as Record<string, unknown>;
    const binding = env.PLACES_RATE_LIMIT as RateLimiter | undefined;
    return binding && typeof binding.limit === "function" ? binding : null;
  } catch {
    return null;
  }
}

function workerCache(): ResponseCache | null {
  const store = (globalThis as { caches?: { default?: ResponseCache } }).caches;
  return store?.default ?? null;
}

export const defaultPlacesDeps: PlacesDeps = {
  session: (request) => resolveSession(readRequestCookie(request, SESSION_COOKIE), "route"),
  async sql() {
    const binding = await readHyperdriveBinding("route");
    return binding ? createPostgresExecutor(binding.connectionString) : null;
  },
  rateLimiter: rateLimiterFromEnv,
  cache: workerCache,
};

/** The URL the Worker cache keys on: same origin, kind and normalized params only (never the cookie). */
function cacheKey(request: Request, kind: PlacesKind, params: Record<string, string | number | null>): Request {
  const url = new URL(`/api/places/${kind}`, request.url);
  for (const [key, value] of Object.entries(params)) {
    if (value != null) url.searchParams.set(key, String(value));
  }
  url.searchParams.set("v", "1");
  return new Request(url.toString(), { method: "GET" });
}

export async function placesRoute(kind: PlacesKind, request: Request, deps: PlacesDeps = defaultPlacesDeps): Promise<Response> {
  const session = await deps.session(request);
  if (!session) return json({ error: "unauthenticated" }, 401);

  const params = new URL(request.url).searchParams;
  let keyParams: Record<string, string | number | null>;
  let run: (sql: SqlExecutor) => Promise<unknown>;

  if (kind === "cities") {
    const parsed = parseCitySearchParams(params);
    if (!parsed.ok) return json({ error: parsed.error }, QUERY_ERROR_STATUS[parsed.error]);
    const query = parsed.query;
    keyParams = { q: query.q, country: query.country, admin1: query.admin1, limit: query.limit };
    run = (sql) => searchCities(sql, query);
  } else if (kind === "admin1") {
    const parsed = parseAdmin1ListParams(params);
    if (!parsed.ok) return json({ error: parsed.error }, QUERY_ERROR_STATUS[parsed.error]);
    const { country } = parsed.query;
    keyParams = { country };
    run = async (sql) => ({ admin1: await listAdmin1(sql, country), field: ADMIN1_FIELD_COPY[admin1Kind(country)] });
  } else {
    keyParams = {};
    run = async (sql) => ({
      countries: (await listCountries(sql)).map((row) => ({ ...row, keywords: COUNTRY_KEYWORDS[row.code] ?? [] })),
    });
  }

  const limiter = deps.rateLimiter();
  if (limiter) {
    try {
      const { success } = await limiter.limit({ key: `places:${session.userId}` });
      if (!success) return json({ error: "rate_limited" }, 429, { "Cache-Control": "no-store", "Retry-After": "60" });
    } catch {
      // A limiter outage does not block the editor; the session gate still holds.
    }
  }

  const headers = {
    "Cache-Control": `private, max-age=${PLACES_MAX_AGE[kind]}`,
    "Content-Type": "application/json; charset=utf-8",
  };
  const cache = deps.cache();
  const key = cacheKey(request, kind, keyParams);
  if (cache) {
    try {
      const hit = await cache.match(key);
      if (hit) return new Response(hit.body, { status: 200, headers });
    } catch {
      // Cache miss path below.
    }
  }

  // Local QA only (`next dev`): slow the answer to see "Searching…" (docs/PLACES.md). Never in a build.
  const devDelay = process.env.NODE_ENV === "development" ? Number(process.env.PITCHKIT_DEV_PLACES_DELAY_MS) : 0;
  if (devDelay > 0) await new Promise((resolve) => setTimeout(resolve, Math.min(devDelay, 10_000)));

  const sql = await deps.sql();
  if (!sql) return json({ error: "places_unavailable" }, 503);
  let body: string;
  try {
    body = JSON.stringify(await run(sql));
  } catch (error) {
    console.warn("pitchkit.places_query_failed", kind, error instanceof Error ? error.message : error);
    return json({ error: "places_unavailable" }, 503);
  }

  if (cache) {
    try {
      await cache.put(
        key,
        new Response(body, {
          headers: { "Content-Type": headers["Content-Type"], "Cache-Control": `public, max-age=${PLACES_MAX_AGE[kind]}` },
        }),
      );
    } catch {
      // Not cached; answer anyway.
    }
  }
  return new Response(body, { status: 200, headers });
}
