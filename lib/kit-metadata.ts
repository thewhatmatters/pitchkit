import type { Metadata } from "next";
import type { PublicKit } from "./kit";
import { kitCardAlt, kitCardData, kitCardPath, OG_CARD_SIZE, SITE_ORIGIN } from "./og-card";

/**
 * og:image + twitter:image for a public kit (QA KP-7): the generated share card at an absolute https
 * URL, with width, height and alt. `metadata.openGraph` replaces the layout's, so every kit page
 * passes its own title/description/url through here.
 */
export function kitShareMetadata(
  kit: PublicKit,
  { title, description, url }: { title: string; description: string; url: string },
): Pick<Metadata, "openGraph" | "twitter"> {
  const image = {
    url: `${SITE_ORIGIN}${kitCardPath(kit.user.handle)}`,
    width: OG_CARD_SIZE.width,
    height: OG_CARD_SIZE.height,
    alt: kitCardAlt(kitCardData(kit)),
    type: "image/png",
  };
  return {
    openGraph: { title, description, url: `${SITE_ORIGIN}${url}`, siteName: "Pitchkit", type: "profile", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [{ url: image.url, alt: image.alt }] },
  };
}
