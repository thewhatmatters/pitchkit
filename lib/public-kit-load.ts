/** Server-only: load what `publicKitLayoutProps` needs. Shared by `/k/[handle]` and `/kit-preview`. */

import { hasLiveAuthSecrets, readSecrets } from "./env";
import { loadKitFollowerHistory } from "./owner-history-load";
import { publicKitLayoutProps, publicKitSample, type KitSampleQuery, type PublicKitView } from "./public-kit-view";
import { hiddenOverlayForHandle, loadPublicKit } from "./store";

/** Null when there is no public kit for `handle` (missing or offline): the caller 404s. */
export async function loadPublicKitView(
  handle: string,
  options: {
    now: Date;
    query: KitSampleQuery;
    signedIn: boolean;
    /** `/kit-preview` for an offline owner only: the last saved kit, as brands saw it. Never on `/k/`. */
    includeDisconnected?: boolean;
  },
): Promise<PublicKitView | null> {
  // The public kit reads hidden posts from KV/SQL, never a visitor cookie: so does the preview.
  const overlay = await hiddenOverlayForHandle(handle);
  const loaded = await loadPublicKit(handle, options.now, overlay, { includeDisconnected: options.includeDisconnected });
  if (!loaded) return null;
  const sample = publicKitSample(handle, options.query, hasLiveAuthSecrets(await readSecrets("page")));
  return publicKitLayoutProps({
    loaded,
    now: options.now,
    sample,
    followerHistory: sample ? [] : await loadKitFollowerHistory(loaded.user.id),
    signedIn: options.signedIn,
  });
}
