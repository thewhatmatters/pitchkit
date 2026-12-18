/**
 * Meta deauthorize callback (`POST /api/meta/deauthorize`). Meta calls it when a
 * creator removes Pitchkit in their Instagram settings. Enter
 * `https://pitchkit.app/api/meta/deauthorize` as the Deauthorize callback URL
 * (Instagram > API setup with Instagram login > Business login settings).
 *
 * Same `signed_request` check as the data deletion callback (HMAC-SHA256 with
 * `IG_APP_SECRET`, or `META_APP_SECRET` when set; neither → 503). The creator is
 * found by the professional-account ID or the app-scoped ID and goes through the
 * owner's Disconnect Instagram path (`persistOwnerDisconnect`): tokens deleted,
 * `disconnected_at` stamped, kit offline, polling stops. Data stays until the
 * creator deletes the account or sends a deletion request. Sessions are kept,
 * as with Disconnect Instagram.
 *
 * Logs carry the outcome only, never an ID, handle or secret.
 */

import { persistOwnerDisconnect, readGraphSnapshotByAnyIgId } from "./graph-store";
import { json, parseSignedRequest, readSignedRequestField, readSigningSecrets } from "./meta-deletion";

export const META_DEAUTHORIZE_PATH = "/api/meta/deauthorize";

export async function handleMetaDeauthorize(request: Request, now: Date = new Date()): Promise<Response> {
  const secrets = await readSigningSecrets("route");
  if (secrets.length === 0) {
    return json(503, { error: "deauthorize_callback_disabled" });
  }
  const payload = await parseSignedRequest(await readSignedRequestField(request), secrets);
  if (!payload) {
    return json(400, { error: "invalid_signed_request" });
  }
  const snapshot = await readGraphSnapshotByAnyIgId(payload.user_id, "route");
  if (!snapshot) {
    console.log("pitchkit.meta_deauthorize", JSON.stringify({ outcome: "no_data" }));
    return json(200, { status: "no_data" });
  }
  if (snapshot.user.disconnected_at && !snapshot.user.token_encrypted) {
    console.log("pitchkit.meta_deauthorize", JSON.stringify({ outcome: "already_disconnected" }));
    return json(200, { status: "disconnected" });
  }
  const ok = await persistOwnerDisconnect(
    { handle: snapshot.user.handle, userId: snapshot.user.id },
    "route",
    now.toISOString(),
  );
  console.log("pitchkit.meta_deauthorize", JSON.stringify({ outcome: ok ? "disconnected" : "failed" }));
  // 500 lets Meta retry; nothing about the creator is echoed.
  return ok ? json(200, { status: "disconnected" }) : json(500, { error: "deauthorize_failed" });
}
