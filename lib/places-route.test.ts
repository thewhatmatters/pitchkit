import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { placesRoute, type PlacesDeps } from "./places-route";
import { fixturePlacesDb } from "./places-test-helpers";
import type { SqlExecutor } from "./postgres";

const SESSION = { handle: "maya", userId: "00000000-0000-4000-8000-000000000001" };

function memoryCache() {
  const store = new Map<string, Response>();
  return {
    store,
    async match(key: Request) {
      return store.get(key.url)?.clone();
    },
    async put(key: Request, response: Response) {
      store.set(key.url, response);
    },
  };
}

function deps(overrides: Partial<PlacesDeps>, sql: SqlExecutor | null): PlacesDeps {
  return {
    session: async () => SESSION,
    sql: async () => sql,
    rateLimiter: () => null,
    cache: () => null,
    ...overrides,
  };
}

const get = (path: string) => new Request(`https://pitchkit.app${path}`);

describe("GET /api/places/*", () => {
  let db: Awaited<ReturnType<typeof fixturePlacesDb>>;
  before(async () => {
    db = await fixturePlacesDb();
  });
  after(async () => {
    await db.close();
  });

  it("401 without an owner session, before any query", async () => {
    let queried = false;
    const sql: SqlExecutor = { query: async () => ((queried = true), []) };
    const res = await placesRoute("cities", get("/api/places/cities?q=au&country=US"), deps({ session: async () => null }, sql));
    assert.equal(res.status, 401);
    assert.equal(queried, false);
  });

  it("400 with the validation code; never cached", async () => {
    const res = await placesRoute("cities", get("/api/places/cities?q=a&country=US"), deps({}, db));
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: "q_too_short" });
    assert.equal(res.headers.get("cache-control"), "no-store");
    const admin1 = await placesRoute("admin1", get("/api/places/admin1"), deps({}, db));
    assert.deepEqual(await admin1.json(), { error: "country_required" });
  });

  it("cities: rows with admin1 names, total, private cache header", async () => {
    const res = await placesRoute("cities", get("/api/places/cities?q=Springf&country=us&limit=1"), deps({}, db));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "private, max-age=3600");
    const body = (await res.json()) as { cities: { name: string; admin1_name: string }[]; total: number };
    assert.equal(body.total, 2);
    assert.deepEqual(body.cities.map((c) => [c.name, c.admin1_name]), [["Springfield", "Missouri"]]);
  });

  it("countries carry keywords; admin1 carries the field words", async () => {
    const countries = (await (await placesRoute("countries", get("/api/places/countries"), deps({}, db))).json()) as {
      countries: { code: string; keywords: string[] }[];
    };
    assert.ok(countries.countries.find((c) => c.code === "US")!.keywords.includes("USA"));
    assert.deepEqual(countries.countries.find((c) => c.code === "BR")!.keywords, []);
    const ca = (await (await placesRoute("admin1", get("/api/places/admin1?country=CA"), deps({}, db))).json()) as {
      admin1: unknown[];
      field: { label: string };
    };
    assert.equal(ca.admin1.length, 2);
    assert.equal(ca.field.label, "Province");
  });

  it("a cached answer is served without a query, keyed by the normalized query", async () => {
    const cache = memoryCache();
    let queries = 0;
    const counting: SqlExecutor = { query: (text, values) => ((queries += 1), db.query(text, values)) };
    const d = deps({ cache: () => cache }, counting);
    await placesRoute("cities", get("/api/places/cities?q=Montr%C3%A9al&country=CA"), d);
    const second = await placesRoute("cities", get("/api/places/cities?q=montreal&country=ca&x=1"), d);
    assert.equal(queries, 1);
    assert.equal(second.status, 200);
    assert.equal(((await second.json()) as { cities: { name: string }[] }).cities[0]!.name, "Montréal");
    assert.deepEqual([...cache.store.keys()], ["https://pitchkit.app/api/places/cities?q=montreal&country=CA&limit=10&v=1"]);
  });

  it("429 when the account's rate limit is spent; a limiter error does not block", async () => {
    const keys: string[] = [];
    const limited = await placesRoute(
      "cities",
      get("/api/places/cities?q=au&country=US"),
      deps({ rateLimiter: () => ({ limit: async ({ key }) => (keys.push(key), { success: false }) }) }, db),
    );
    assert.equal(limited.status, 429);
    assert.deepEqual(keys, [`places:${SESSION.userId}`]);
    const broken = await placesRoute(
      "cities",
      get("/api/places/cities?q=au&country=US"),
      deps({ rateLimiter: () => ({ limit: async () => Promise.reject(new Error("down")) }) }, db),
    );
    assert.equal(broken.status, 200);
  });

  it("503 with no database or missing tables", async () => {
    const none = await placesRoute("countries", get("/api/places/countries"), deps({}, null));
    assert.equal(none.status, 503);
    const missing: SqlExecutor = { query: async () => Promise.reject(new Error('relation "place_countries" does not exist')) };
    const res = await placesRoute("countries", get("/api/places/countries"), deps({}, missing));
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: "places_unavailable" });
  });

  it("only reads: no statement the route sends writes", async () => {
    const seen: string[] = [];
    const spy: SqlExecutor = { query: (text, values) => (seen.push(text), db.query(text, values)) };
    for (const path of ["/api/places/countries", "/api/places/admin1?country=US", "/api/places/cities?q=au&country=US"]) {
      const kind = path.split("/")[3]!.split("?")[0] as "countries" | "admin1" | "cities";
      await placesRoute(kind, get(path), deps({}, spy));
    }
    assert.equal(seen.length, 3);
    for (const text of seen) assert.doesNotMatch(text, /\b(INSERT|UPDATE|DELETE|TRUNCATE|ALTER|CREATE|DROP)\b/i);
  });
});
