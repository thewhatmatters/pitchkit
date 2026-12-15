/** Server-only: load what `publicKitLayoutProps` needs. Shared by `/k/[handle]` and `/kit-preview`. */

import { hasLiveAuthSecrets, readSecrets } from "./env";
import { assemblePublicKit, type PublicKit } from "./kit";
import type { Media } from "./schema";
import { PREVIEW_LOW_FOLLOWERS, lowPreviewPosts, lowPreviewVariant, previewNow } from "./preview-low-insights";
import { kitFixturePosts, kitPostsFixture } from "./preview-kit-posts";
import { DEMO_HANDLE, seedOwnerMedia } from "./seed";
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
  const stored = await loadPublicKit(handle, options.now, overlay, { includeDisconnected: options.includeDisconnected });
  if (!stored) return null;
  const liveSecrets = hasLiveAuthSecrets(await readSecrets("page"));
  const sample = publicKitSample(handle, options.query, liveSecrets);
  // `?state=randy…` (`&at=`): the Randy fixture's posts; `?state=kit-ranked|kit-mixed`: the posts title
  // and label fixtures (docs/QA.md KP-8). Preview builds, seed demo only, never with `sample`.
  const fixtureGate = handle === DEMO_HANDLE && !liveSecrets && !sample;
  const randy = fixtureGate && lowPreviewVariant(options.query.state) != null;
  const postsFixture = fixtureGate ? kitPostsFixture(options.query.state) : null;
  const now = (randy || postsFixture ? previewNow(options.query.at) : null) ?? options.now;
  const loaded = randy
    ? withPosts(stored, lowPreviewPosts(seedOwnerMedia, now), now, PREVIEW_LOW_FOLLOWERS)
    : postsFixture
      ? withPosts(stored, kitFixturePosts(seedOwnerMedia, postsFixture, now), now)
      : stored;
  return publicKitLayoutProps({
    loaded,
    now,
    sample,
    followerHistory: sample ? [] : await loadKitFollowerHistory(loaded.user.id),
    signedIn: options.signedIn,
  });
}

/** The demo kit with fixture posts (and followers), chosen and ranked as a real kit's are. */
function withPosts(stored: PublicKit, media: Media[], now: Date, followers?: number): PublicKit {
  const user = followers == null ? stored.user : { ...stored.user, followers };
  const kit = assemblePublicKit(user, media, now);
  if (!kit) return stored;
  const { posts, postsPick, postsAt, engagementRate, hasInsights, typicalReach, typicalSaves } = kit;
  return { ...stored, user, posts, postsPick, postsAt, engagementRate, hasInsights, typicalReach, typicalSaves };
}
