import { ImageResponse } from "next/og";
import {
  KitCard,
  kitCardData,
  OG_CARD_CACHE_CONTROL,
  OG_CARD_SIZE,
  ogFonts,
} from "@/lib/og-card";
import { hiddenOverlayForHandle, loadPublicKit } from "@/lib/store";

/**
 * Share card for `/k/[handle]` (og:image / twitter:image). Same load as the kit page: a disconnected,
 * deleted, parked or missing kit is a 404 here too, never a card. Public kit fields only.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const overlay = await hiddenOverlayForHandle(handle);
  const kit = await loadPublicKit(handle, new Date(), overlay);
  if (!kit) {
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  return new ImageResponse(<KitCard data={kitCardData(kit)} />, {
    ...OG_CARD_SIZE,
    fonts: ogFonts(),
    headers: { "Cache-Control": OG_CARD_CACHE_CONTROL },
  });
}
