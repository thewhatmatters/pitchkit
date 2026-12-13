import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import {
  connectCancelledNote,
  connectDialogErrorCopy,
  CONNECT_CANCELLED_NOTE,
  landingErrorCopy,
  RECONNECT_CANCELLED_NOTE,
  settingsCancelledNote,
} from "./copy";
import { emptySecrets, setSecretsForTests } from "./env";
import { writeGraphSnapshot } from "./graph-store";
import { createMemoryHiddenKit, setHiddenKitNamespaceForTests } from "./hidden-kit";
import { oauthCallbackError } from "./instagram-oauth";
import { cancelledOAuth } from "./oauth-cancel";
import { OAUTH_LANDING_ERRORS, oauthCancelledPath, sessionCookieAfterPersist } from "./oauth-finish";
import { snapshotFromMe } from "./poll";
import { SESSION_COOKIE } from "./session";
import { sessionTokenFromSetCookie } from "./session-test-helpers";

/** What Meta sends to the redirect URI on a cancel (Business Login, "Canceled authorization"). */
const META_CANCEL = "error=access_denied&error_reason=user_denied&error_description=The+user+denied+your+request";

function liveSecrets() {
  return { ...emptySecrets(), IG_APP_ID: "id", IG_APP_SECRET: "secret" };
}

afterEach(() => {
  setSecretsForTests(undefined);
  setHiddenKitNamespaceForTests(undefined);
  mock.restoreAll();
});

describe("Cancelled on Instagram's permission page", () => {
  it("Meta's cancel parameters map to their own code, separate from failures", () => {
    assert.equal(oauthCallbackError(new URLSearchParams(META_CANCEL)), "cancelled");
    assert.equal(oauthCallbackError(new URLSearchParams("error=access_denied")), "cancelled");
    assert.equal(oauthCallbackError(new URLSearchParams("error_reason=user_denied")), "cancelled");
    assert.equal(oauthCallbackError(new URLSearchParams("error=personal_account")), "personal");
    assert.equal(oauthCallbackError(new URLSearchParams("error=server_error&error_description=boom")), "denied");
    assert.equal(oauthCallbackError(new URLSearchParams("code=abc")), null);
    assert.equal((OAUTH_LANDING_ERRORS as readonly string[]).includes("oauth_cancelled"), false, "not a failure code");
    assert.equal(oauthCancelledPath(false), "/signin?error=oauth_cancelled");
    assert.equal(oauthCancelledPath(true), "/settings?error=oauth_cancelled");
  });

  it("copy: a neutral note, never the Connect row's error; real failures keep theirs", () => {
    assert.equal(CONNECT_CANCELLED_NOTE, "Instagram wasn’t connected. Try again when you’re ready.");
    assert.equal(connectCancelledNote("oauth_cancelled"), CONNECT_CANCELLED_NOTE);
    assert.equal(connectDialogErrorCopy("oauth_cancelled"), null);
    assert.equal(landingErrorCopy("oauth_cancelled"), CONNECT_CANCELLED_NOTE);
    for (const error of ["oauth_state", "oauth_exchange", "oauth_me", "oauth_poll", "persist", "personal", "oauth_account_taken", undefined]) {
      assert.equal(connectCancelledNote(error), null, String(error));
      assert.notEqual(landingErrorCopy(error), CONNECT_CANCELLED_NOTE, String(error));
    }
    assert.match(connectDialogErrorCopy("oauth_exchange")!, /Press Connect to try again\.$/);
  });

  it("Account settings: its own words that match the Connected card; they follow the real state", () => {
    assert.equal(RECONNECT_CANCELLED_NOTE, "Reconnect cancelled. Your Instagram is still\u00a0connected.");
    assert.equal(settingsCancelledNote("oauth_cancelled", true), RECONNECT_CANCELLED_NOTE);
    // Not connected (not reachable today: /settings needs a connected kit): never claim "still connected".
    assert.equal(settingsCancelledNote("oauth_cancelled", false), CONNECT_CANCELLED_NOTE);
    for (const error of ["oauth_account_connected", "oauth_exchange", undefined]) {
      assert.equal(settingsCancelledNote(error, true), null, String(error));
    }
    assert.equal(connectCancelledNote("oauth_cancelled"), CONNECT_CANCELLED_NOTE, "Connect dialog keeps its words");
  });

  it("no session (Instagram-login mode): /signin with the note; clears leftover cookies; logs info", async () => {
    setSecretsForTests(liveSecrets());
    setHiddenKitNamespaceForTests(createMemoryHiddenKit());
    const info = mock.method(console, "info", () => {});
    const warn = mock.method(console, "warn", () => {});
    const response = await cancelledOAuth(new Request(`http://localhost/auth/instagram?${META_CANCEL}`), false);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "http://localhost/signin?error=oauth_cancelled");
    assert.match(response.headers.get("set-cookie") ?? "", new RegExp(`${SESSION_COOKIE}=;`));
    assert.equal(info.mock.callCount(), 1);
    assert.equal(info.mock.calls[0].arguments[0], "pitchkit.connect_cancelled");
    assert.deepEqual(JSON.parse(String(info.mock.calls[0].arguments[1])), { landing: "signin", account_id: null });
    assert.equal(warn.mock.callCount(), 0, "not logged as a warning");
  });

  it("email account without a kit: /signin with the note; keeps the session", async () => {
    setSecretsForTests(liveSecrets());
    setHiddenKitNamespaceForTests(createMemoryHiddenKit());
    mock.method(console, "info", () => {});
    const response = await cancelledOAuth(new Request(`http://localhost/auth/instagram?${META_CANCEL}`), true);
    assert.equal(response.headers.get("location"), "http://localhost/signin?error=oauth_cancelled");
    assert.equal(response.headers.get("set-cookie"), null);
  });

  it("connected kit owner (Reconnect from Account settings): back to /settings with the note; keeps the session", async () => {
    setSecretsForTests(liveSecrets());
    setHiddenKitNamespaceForTests(createMemoryHiddenKit());
    const info = mock.method(console, "info", () => {});
    const snapshot = snapshotFromMe({
      me: { user_id: "1784", username: "rxndy.dxniel", name: "Randy", account_type: "BUSINESS", followers_count: 200 },
      handle: "rxndy.dxniel",
      userId: "u-rxndy",
      now: new Date("2026-12-12T00:00:00.000Z"),
    });
    assert.ok(snapshot);
    assert.equal(await writeGraphSnapshot(snapshot, "route"), true);
    const minted = await sessionCookieAfterPersist({ persisted: true, handle: "rxndy.dxniel", userId: "u-rxndy", secure: false });
    assert.ok(minted.ok);
    const token = sessionTokenFromSetCookie(minted.cookie);
    const response = await cancelledOAuth(
      new Request(`http://localhost/auth/instagram?${META_CANCEL}`, { headers: { cookie: `${SESSION_COOKIE}=${token}` } }),
      false,
    );
    assert.equal(response.headers.get("location"), "http://localhost/settings?error=oauth_cancelled");
    assert.equal(response.headers.get("set-cookie"), null, "session kept");
    assert.deepEqual(JSON.parse(String(info.mock.calls[0].arguments[1])), { landing: "settings", account_id: "u-rxndy" });
  });
});

describe("Cancelled: where each surface lands", () => {
  it("callback routes the cancel before any failure; /signin forwards a kit owner to Account settings; /settings shows the note", async () => {
    const { readFileSync } = await import("node:fs");
    const read = (file: string) => readFileSync(file, "utf8");
    const route = read("app/auth/instagram/route.ts");
    assert.ok(route.indexOf('denied === "cancelled"') < route.indexOf("if (denied) {"), "cancel handled first");
    assert.match(route, /return cancelledOAuth\(request, await emailAccountMode\(/);
    const signin = read("app/signin/page.tsx");
    assert.match(signin, /if \(params\.error === "oauth_cancelled"\) \{\s*redirect\(oauthCancelledPath\(true\)\);/);
    assert.equal(signin.match(/cancelledNote=\{connectCancelledNote\(/g)?.length, 2, "real + preview Connect screens");
    const settings = read("app/settings/page.tsx");
    assert.match(settings, /settingsCancelledNote\(params\.error, user\.disconnected_at == null\)/);
    assert.equal(settings.match(/cancelledNote=\{cancelledNote\(kit\.user\)\} \/>/g)?.length, 1, "dev preview");
    // Shell C: the signed-in /settings forwards oauth_cancelled to Account in the shell, which shows the note.
    assert.match(settings, /params\.error === "oauth_cancelled"/);
    const insights = read("app/insights/page.tsx");
    assert.match(insights, /cancelledNote=\{settingsCancelledNote\(errorParam, ownerKit\.user\.disconnected_at == null\)\}/);
    assert.match(read("components/shell/account-view.tsx"), /<Notice tone="info" live="status"/);
    assert.doesNotMatch(settings, /connectCancelledNote/, "settings never uses the Connect dialog's words directly");
    const dialog = read("components/account-settings.tsx");
    assert.match(dialog, /<Notice tone="info" live="status">\s*\{shownCancelled\}/);
  });
});
