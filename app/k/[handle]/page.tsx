import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { PublicKitPage } from "@/components/public-kit-page";
import { kitPath } from "@/lib/kit";
import { kitShareMetadata } from "@/lib/kit-metadata";
import { loadPublicKitView } from "@/lib/public-kit-load";
import { resolveSession, SESSION_COOKIE } from "@/lib/session";
import { hiddenOverlayForHandle, loadPublicKit } from "@/lib/store";

type KitPageProps = {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ sample?: string; theme?: string; state?: string; at?: string }>;
};

export async function generateMetadata({ params }: KitPageProps): Promise<Metadata> {
  const { handle } = await params;
  const overlay = await hiddenOverlayForHandle(handle);
  const kit = await loadPublicKit(handle, new Date(), overlay);
  if (!kit) {
    return { title: "Not found" };
  }

  const title = `${kit.user.name} (@${kit.user.handle})`;
  const description = "Instagram media kit on Pitchkit.";
  return {
    title,
    description,
    ...kitShareMetadata(kit, { title, description, url: kitPath(kit.user.handle) }),
  };
}

export default async function KitPage({ params, searchParams }: KitPageProps) {
  const { handle } = await params;
  const cookieStore = await cookies();
  const session = await resolveSession(cookieStore.get(SESSION_COOKIE)?.value, "page");
  // One data shaping for brands and the owner's preview frame (lib/public-kit-view.ts).
  const view = await loadPublicKitView(handle, { now: new Date(), query: await searchParams, signedIn: session != null });
  if (!view) {
    notFound();
  }
  return <PublicKitPage view={view} />;
}
