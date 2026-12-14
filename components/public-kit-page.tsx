import type { ReactNode } from "react";
import { KitProfileLayout } from "@/components/kit-profile";
import { KIT_PAGE_CLASS, KIT_THEME_GROUND_CLASS } from "@/components/pattern-tokens";
import { SupportFooter } from "@/components/support-footer";
import { PITCHKIT_WMDS_THEME } from "@/lib/kit-profile";
import type { PublicKitView } from "@/lib/public-kit-view";

/**
 * The public kit page body, shared by `/k/[handle]` and the owner's `/kit-preview` frame: the same
 * themed ground, the same `KitProfileLayout` props (`publicKitLayoutProps`), the same footer.
 * `framed`: inside the owner's phone frame the ground hugs the kit (no full-window min height, so the
 * frame can size to it) and is marked for the frame script.
 */
export function PublicKitPage({ view, framed = false, children }: { view: PublicKitView; framed?: boolean; children?: ReactNode }) {
  const theme = view.theme;
  return (
    <div
      data-theme={PITCHKIT_WMDS_THEME[theme]}
      data-kit-preview={framed ? "" : undefined}
      className={framed ? "bg-body text-fg" : KIT_THEME_GROUND_CLASS}
    >
      <main className={KIT_PAGE_CLASS}>
        <KitProfileLayout {...view.layout} />
        <SupportFooter />
      </main>
      {children}
    </div>
  );
}
