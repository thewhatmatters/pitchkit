import type { ReactNode } from "react";
import { KitProfileLayout } from "@/components/kit-profile";
import { KIT_PAGE_CLASS, KIT_THEME_GROUND_CLASS } from "@/components/pattern-tokens";
import { SupportFooter } from "@/components/support-footer";
import { PITCHKIT_WMDS_THEME } from "@/lib/kit-profile";
import type { PublicKitView } from "@/lib/public-kit-view";

/** Only inside a desktop frame: full frame height, scrolls, no bar, 32px fades (`--kit-preview-fade`). */
const KIT_PREVIEW_SCROLLER_CLASS = [
  "in-data-kit-scroll:h-dvh in-data-kit-scroll:overflow-y-auto in-data-kit-scroll:overscroll-contain",
  "in-data-kit-scroll:[scrollbar-width:none] in-data-kit-scroll:[&::-webkit-scrollbar]:hidden",
  "in-data-kit-scroll:scroll-fade-y in-data-kit-scroll:[--scroll-fade-size:var(--kit-preview-fade,32px)]",
  // The phone kit's fixed Rates / Email bar is the bottom edge there, so it is not faded (top fade only).
  "in-data-kit-scroll:max-lg:has-[[data-kit-phone-bar]]:[--scroll-fade-b-size:0px]",
  "in-data-kit-scroll:focus:outline-none",
].join(" ");

/**
 * The public kit page body, shared by `/k/[handle]` and the owner's `/kit-preview` frame: the same
 * themed ground, the same `KitProfileLayout` props (`publicKitLayoutProps`), the same footer.
 * `framed`: inside the owner's phone frame the ground hugs the kit (no full-window min height, so the
 * frame can size to it) and is marked for the frame script. In a desktop frame (`data-kit-scroll` on
 * `<html>`, set by the Kit page) the kit scrolls inside its own wrapper, which carries the WMDS
 * `scroll-fade-y` mask (32px on screen) and no scroll bar; the theme ground stays on the outer element,
 * so only content fades, into the kit's own page colour.
 */
export function PublicKitPage({ view, framed = false, children }: { view: PublicKitView; framed?: boolean; children?: ReactNode }) {
  const theme = view.theme;
  const body = (
    <main className={KIT_PAGE_CLASS}>
      <KitProfileLayout {...view.layout} />
      <SupportFooter />
    </main>
  );
  return (
    <div
      data-theme={PITCHKIT_WMDS_THEME[theme]}
      data-kit-preview={framed ? "" : undefined}
      className={framed ? "bg-body text-fg" : KIT_THEME_GROUND_CLASS}
    >
      {framed ? (
        <div data-kit-scroller="" className={KIT_PREVIEW_SCROLLER_CLASS}>
          {body}
        </div>
      ) : (
        body
      )}
      {children}
    </div>
  );
}
