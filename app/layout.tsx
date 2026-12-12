import type { Metadata } from "next";
import { AppToaster } from "@/components/app-toaster";
import { OG_CARD_SIZE, OG_DEFAULT_ALT, OG_DEFAULT_PATH, SITE_ORIGIN } from "@/lib/og-card";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Pitchkit",
    template: "%s · Pitchkit",
  },
  description: "A hosted media kit for Instagram creators.",
  // Default share card for every page without its own (sign-in, legal, the missing-kit page). Public
  // kits replace openGraph/twitter with their generated card (lib/kit-metadata.ts).
  metadataBase: new URL(SITE_ORIGIN),
  openGraph: {
    siteName: "Pitchkit",
    type: "website",
    images: [{ url: OG_DEFAULT_PATH, ...OG_CARD_SIZE, alt: OG_DEFAULT_ALT, type: "image/png" }],
  },
  twitter: { card: "summary_large_image", images: [{ url: OG_DEFAULT_PATH, alt: OG_DEFAULT_ALT }] },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-body min-h-screen">
        {children}
        <AppToaster />
      </body>
    </html>
  );
}
