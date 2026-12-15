import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { KitPreviewFrameScript } from "@/components/kit/kit-preview-frame-script";
import { PublicKitPage } from "@/components/public-kit-page";
import { loadPublicKitView } from "@/lib/public-kit-load";
import { resolvePreviewOwner, SESSION_COOKIE } from "@/lib/session";

/**
 * The owner's Kit page phone frame loads this page in an iframe: the signed-in owner's own public kit,
 * rendered exactly as `/k/[handle]` renders it for a signed-in visitor (same loader, same component).
 * No handle in the URL: it only ever shows the session's own kit. Signed out, or no kit → 404. A
 * disconnected (offline) owner sees the last saved kit as brands saw it before the disconnect, while
 * `/k/<handle>` itself 404s for brands. Headers (next.config.ts): noindex, private no-store, framed by this origin only.
 * No beacon: `/k/[handle]` counts no visits, and this page mounts nothing that does.
 */
export const metadata: Metadata = { title: "Preview of your kit", robots: { index: false, follow: false } };

export default async function KitPreviewPage({ searchParams }: { searchParams: Promise<{ sample?: string; theme?: string; state?: string; at?: string }> }) {
  const cookieStore = await cookies();
  const owner = await resolvePreviewOwner(cookieStore.get(SESSION_COOKIE)?.value, "page");
  if (!owner) notFound();
  const view = await loadPublicKitView(owner.handle, {
    now: new Date(),
    query: await searchParams,
    signedIn: true,
    includeDisconnected: owner.offline,
  });
  if (!view) notFound();
  return (
    <PublicKitPage view={view} framed>
      <KitPreviewFrameScript />
    </PublicKitPage>
  );
}
