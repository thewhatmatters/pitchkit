// Writes public/og.png, the default share card (non-kit pages, the missing-kit page), from the same
// drawing code as the kit cards. Run: `npx tsx scripts/og-default.tsx`.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";
import { DefaultCard, OG_CARD_SIZE, ogFonts } from "../lib/og-card";

void (async () => {
  const response = new ImageResponse(<DefaultCard />, { ...OG_CARD_SIZE, fonts: ogFonts() });
  writeFileSync(path.join(process.cwd(), "public/og.png"), Buffer.from(await response.arrayBuffer()));
  console.log("wrote public/og.png");
})();
