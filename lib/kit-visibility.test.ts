import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  applyHide,
  applyOverlayToMedia,
  applyRestore,
  clearHiddenFromKit,
  hiddenIdsFromOverlay,
  hideFromKit,
  hideInOverlay,
  MEDIA_HIDE_PATH,
  MEDIA_RESTORE_PATH,
  mediaVisibleOnKit,
  mediaVisibilityErrorMessage,
  mediaVisibilityStatus,
  parseHiddenCookie,
  parseMediaIdBody,
  partitionOwnerProofPosts,
  restoreInOverlay,
  restoreToKit,
  serializeHiddenCookie,
  stampHiddenFromKit,
} from "./kit-visibility";
import { sortPosts } from "./post-sort";
import type { Media } from "./schema";

describe("kit visibility overlay", () => {
  it("parses and serializes mediaId → ISO timestamps", () => {
    const overlay = hideInOverlay({}, "media-1", "2026-09-02T12:00:00.000Z");
    assert.deepEqual(hiddenIdsFromOverlay(overlay), ["media-1"]);
    assert.equal(parseHiddenCookie(serializeHiddenCookie(overlay))["media-1"], "2026-09-02T12:00:00.000Z");
    assert.deepEqual(parseHiddenCookie("not-json"), {});
    assert.deepEqual(parseHiddenCookie(undefined), {});
    assert.deepEqual(parseHiddenCookie('{"demo":["media-1"]}'), {});
  });

  it("hides and restores the same media id (idempotent)", () => {
    let overlay = hideInOverlay({}, "a", "2026-09-02T12:00:00.000Z");
    overlay = hideInOverlay(overlay, "a", "2026-09-03T00:00:00.000Z");
    assert.equal(overlay.a, "2026-09-02T12:00:00.000Z");
    overlay = restoreInOverlay(overlay, "a");
    assert.deepEqual(overlay, {});
    overlay = restoreInOverlay(overlay, "a");
    assert.deepEqual(overlay, {});
  });

  it("filters hidden media before kit assembly", () => {
    const rows = [
      { id: "keep", hidden_from_kit_at: null },
      { id: "drop", hidden_from_kit_at: "2026-09-02T12:00:00.000Z" },
    ];
    assert.deepEqual(
      mediaVisibleOnKit(rows).map((row) => row.id),
      ["keep"],
    );
    assert.deepEqual(
      mediaVisibleOnKit(
        [
          { id: "keep", hidden_from_kit_at: null },
          { id: "overlay-drop", hidden_from_kit_at: null },
        ],
        { "overlay-drop": "2026-09-02T12:00:00.000Z" },
      ).map((row) => row.id),
      ["keep"],
    );
  });

  it("stamps overlay onto media.hidden_from_kit_at without dropping owner rows", () => {
    const rows = [
      { id: "keep", hidden_from_kit_at: null as string | null },
      { id: "hide", hidden_from_kit_at: null as string | null },
    ];
    const stamped = applyOverlayToMedia(rows, { hide: "2026-09-02T12:00:00.000Z" });
    assert.equal(stamped.length, 2);
    assert.equal(stamped[1]?.hidden_from_kit_at, "2026-09-02T12:00:00.000Z");
    assert.equal(stamped[0]?.hidden_from_kit_at, null);
  });

  it("partitions owner proof so init with hidden_from_kit_at set excludes from shown", () => {
    const posts = [
      { id: "keep", hidden_from_kit_at: null },
      { id: "drop", hidden_from_kit_at: "2026-09-09T01:30:00.000Z" },
      { id: "also-keep", hidden_from_kit_at: null },
    ];
    const { shown, hidden } = partitionOwnerProofPosts(posts);
    assert.deepEqual(
      shown.map((post) => post.id),
      ["keep", "also-keep"],
    );
    assert.deepEqual(
      hidden.map((post) => post.id),
      ["drop"],
    );
    assert.equal(shown.length, 2);
    assert.equal(hidden[0]?.hidden_from_kit_at, "2026-09-09T01:30:00.000Z");
  });

  it("N shown and rank count only hidden_from_kit_at == null; hidden stay for Restore", () => {
    const posts: Array<Pick<Media, "id" | "hidden_from_kit_at" | "like_count" | "comments_count" | "reach" | "saves">> = [
      {
        id: "shown-low",
        hidden_from_kit_at: null,
        like_count: 2,
        comments_count: 0,
        reach: 10,
        saves: 1,
      },
      {
        id: "hidden-restore",
        hidden_from_kit_at: "2026-09-09T01:30:00.000Z",
        like_count: 99,
        comments_count: 9,
        reach: 999,
        saves: 50,
      },
      {
        id: "shown-high",
        hidden_from_kit_at: null,
        like_count: 4,
        comments_count: 1,
        reach: 80,
        saves: 3,
      },
    ];
    const { shown, hidden } = partitionOwnerProofPosts(posts);
    const shownLabel = `${shown.length} shown`;
    const ranked = sortPosts(shown as Media[], "reach");

    assert.equal(shownLabel, "2 shown");
    assert.ok(shown.every((post) => post.hidden_from_kit_at == null));
    assert.ok(hidden.every((post) => post.hidden_from_kit_at != null));
    assert.deepEqual(
      shown.map((post) => post.id),
      ["shown-low", "shown-high"],
    );
    assert.deepEqual(
      hidden.map((post) => post.id),
      ["hidden-restore"],
    );
    assert.deepEqual(
      ranked.map((post) => post.id),
      ["shown-high", "shown-low"],
    );
    assert.ok(!ranked.some((post) => post.id === "hidden-restore"));
    assert.equal(hidden[0]?.hidden_from_kit_at, "2026-09-09T01:30:00.000Z");

    const proof = readFileSync(join(process.cwd(), "components/proof-posts.tsx"), "utf8");
    const ownerKit = readFileSync(join(process.cwd(), "components/kit/posts-dialog.tsx"), "utf8");
    assert.match(proof, /partitionOwnerProofPosts\(ownerPosts\)/);
    assert.match(proof, /sortPosts\(shown,/);
    assert.match(proof, /shown\.length\} shown/);
    assert.doesNotMatch(proof, /Restore to kit|MoreMenu/);
    assert.match(ownerKit, /\{POST_RESTORE\}/);
    assert.match(ownerKit, /hidden_from_kit_at != null/);
    assert.match(ownerKit, /restoreToKit\(post\.id\)/);
  });

  it("restore path clears hidden_from_kit_at so the row returns to shown", () => {
    const hiddenAt = "2026-09-09T01:30:00.000Z";
    const posts = [
      { id: "keep", hidden_from_kit_at: null as string | null },
      { id: "drop", hidden_from_kit_at: hiddenAt },
    ];
    const afterHide = stampHiddenFromKit(
      posts.map((post) => ({ ...post, hidden_from_kit_at: null })),
      "drop",
      hiddenAt,
    );
    assert.equal(afterHide[1]?.hidden_from_kit_at, hiddenAt);
    assert.equal(partitionOwnerProofPosts(afterHide).shown.length, 1);

    const restored = clearHiddenFromKit(afterHide, "drop");
    const { shown, hidden } = partitionOwnerProofPosts(restored);
    assert.equal(restored[1]?.hidden_from_kit_at, null);
    assert.deepEqual(
      shown.map((post) => post.id),
      ["keep", "drop"],
    );
    assert.deepEqual(hidden, []);
  });

  it("confirm hide then undo restores the same record", () => {
    const posts = [{ id: "coastal-table" }, { id: "morning-studio" }];
    const hidden = posts[0]!;
    const afterHide = applyHide(posts, hidden.id);
    assert.deepEqual(
      afterHide.map((post) => post.id),
      ["morning-studio"],
    );
    const afterUndo = applyRestore(afterHide, hidden);
    assert.deepEqual(
      afterUndo.map((post) => post.id),
      ["morning-studio", "coastal-table"],
    );
    assert.equal(applyRestore(afterUndo, hidden).length, 2);
  });

  it("maps stamped failure codes to honest copy and HTTP status", () => {
    assert.equal(mediaVisibilityStatus("unauthenticated"), 401);
    assert.equal(mediaVisibilityStatus("invalid_body"), 400);
    assert.equal(mediaVisibilityStatus("not_found"), 404);
    assert.equal(mediaVisibilityStatus("forbidden"), 403);
    assert.equal(mediaVisibilityStatus("persist_failed"), 500);
    assert.equal(mediaVisibilityErrorMessage("unauthenticated"), "Sign in to change kit posts.");
    assert.equal(mediaVisibilityErrorMessage("invalid_body", "hide"), "That hide request was invalid.");
    assert.equal(mediaVisibilityErrorMessage("invalid_body", "restore"), "That restore request was invalid.");
    assert.equal(mediaVisibilityErrorMessage("not_found"), "That post was not found.");
    assert.equal(mediaVisibilityErrorMessage("forbidden"), "You cannot change this post.");
    assert.equal(mediaVisibilityErrorMessage("persist_failed", "hide"), "Hide could not be saved.");
    assert.equal(mediaVisibilityErrorMessage("persist_failed", "restore"), "Restore could not be saved.");
  });

  it("accepts { mediaId } and rejects invalid bodies", () => {
    assert.equal(parseMediaIdBody({ mediaId: "abc" }), "abc");
    assert.equal(parseMediaIdBody({ mediaId: "" }), null);
    assert.equal(parseMediaIdBody({ mediaId: 1 }), null);
    assert.equal(parseMediaIdBody({}), null);
    assert.equal(parseMediaIdBody(null), null);
  });
});

describe("hideFromKit / restoreToKit", () => {
  const originalFetch = globalThis.fetch;

  function mockFetch(handler: typeof fetch) {
    globalThis.fetch = handler;
  }

  function restoreFetch() {
    globalThis.fetch = originalFetch;
  }

  it("posts { mediaId } to the stamped hide and restore routes", async () => {
    const calls: Array<{ path: string; body: unknown }> = [];
    mockFetch(async (input, init) => {
      calls.push({
        path: String(input),
        body: JSON.parse(String(init?.body)),
      });
      const mediaId = (calls.at(-1)?.body as { mediaId: string }).mediaId;
      const hiddenFromKitAt = String(input) === MEDIA_HIDE_PATH ? "2026-09-02T12:00:00.000Z" : null;
      return new Response(JSON.stringify({ mediaId, hiddenFromKitAt }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    try {
      assert.deepEqual(await hideFromKit("media-1"), {
        ok: true,
        mediaId: "media-1",
        hiddenFromKitAt: "2026-09-02T12:00:00.000Z",
      });
      assert.deepEqual(await restoreToKit("media-1"), {
        ok: true,
        mediaId: "media-1",
        hiddenFromKitAt: null,
      });
      assert.deepEqual(calls, [
        { path: MEDIA_HIDE_PATH, body: { mediaId: "media-1" } },
        { path: MEDIA_RESTORE_PATH, body: { mediaId: "media-1" } },
      ]);
    } finally {
      restoreFetch();
    }
  });

  it("returns stamped persist_failed when the API is unreachable", async () => {
    mockFetch(async () => {
      throw new TypeError("Failed to fetch");
    });
    try {
      const hide = await hideFromKit("media-1");
      const restore = await restoreToKit("media-1");
      assert.deepEqual(hide, {
        ok: false,
        code: "persist_failed",
        error: "Hide could not be saved.",
      });
      assert.deepEqual(restore, {
        ok: false,
        code: "persist_failed",
        error: "Restore could not be saved.",
      });
    } finally {
      restoreFetch();
    }
  });

  it("returns stamped HTTP errors without a local persist", async () => {
    mockFetch(async () => {
      return new Response(JSON.stringify({ error: "unauthenticated" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      });
    });
    try {
      assert.deepEqual(await hideFromKit("media-1"), {
        ok: false,
        code: "unauthenticated",
        error: "Sign in to change kit posts.",
      });
    } finally {
      restoreFetch();
    }
  });
});
