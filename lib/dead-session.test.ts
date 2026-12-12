import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { GET } from "../app/auth/session/clear/route";
import { createMemoryHiddenKit, setHiddenKitNamespaceForTests } from "./hidden-kit";
import { createServerSession, isDeadSessionToken } from "./session-store";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const DEAD_TOKEN = "A".repeat(43);

describe("a session cookie that can never resolve is cleared; anything else is left alone", () => {
  afterEach(() => setHiddenKitNamespaceForTests(undefined));

  it("dead: not a token, or KV answers with no session", async () => {
    setHiddenKitNamespaceForTests(createMemoryHiddenKit());
    assert.equal(await isDeadSessionToken("demo"), true);
    assert.equal(await isDeadSessionToken(DEAD_TOKEN), true);
  });

  it("alive or unknown: a real session, or no KV to ask", async () => {
    setHiddenKitNamespaceForTests(createMemoryHiddenKit());
    const token = await createServerSession({ handle: "noor", userId: "u1" }, 60);
    assert.ok(token);
    assert.equal(await isDeadSessionToken(token), false);
    setHiddenKitNamespaceForTests(null);
    assert.equal(await isDeadSessionToken(DEAD_TOKEN), false);
  });

  it("the clear route expires only a dead cookie and always 303s to /", async () => {
    setHiddenKitNamespaceForTests(createMemoryHiddenKit());
    const live = await createServerSession({ handle: "noor", userId: "u1" }, 60);
    const call = (cookie: string) =>
      GET(new Request("https://pitchkit.app/auth/session/clear", { headers: { cookie: `pitchkit_session=${cookie}` } }));
    const dead = await call(DEAD_TOKEN);
    assert.equal(dead.status, 303);
    assert.equal(dead.headers.get("location"), "/");
    assert.match(dead.headers.get("set-cookie") ?? "", /pitchkit_session=; .*Max-Age=0/);
    const kept = await call(live!);
    assert.equal(kept.status, 303);
    assert.equal(kept.headers.get("set-cookie"), null);
  });

  it("/ only sends a dead cookie to the clear route, with a loop guard", () => {
    const root = read("app/page.tsx");
    assert.match(root, /!cookieStore\.has\(CLEARED_SESSION_MARKER\) && \(await isDeadSessionToken\(cookie, "page"\)\)/);
  });
});
