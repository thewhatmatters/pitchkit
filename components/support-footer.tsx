import { PATTERN_FOOTER_BAND_CLASS, PATTERN_FOOTER_CLASS } from "@/components/pattern-tokens";
import { TextLink } from "@/components/wmds";
import { FOOTER_DELETE_DATA, FOOTER_TERMS, SUPPORT_EMAIL } from "@/lib/copy";

/** 44px hit area on the 24px line without moving the layout (same idea as the sign-in links). */
const TAP_TARGET_CLASS = "inline-block py-2.5 -my-2.5";

/** `deleteHref`: inside pages add "Delete your data" (to Account's danger zone). */
export function SupportFooter({ deleteHref }: { deleteHref?: string } = {}) {
  return (
    <div className={PATTERN_FOOTER_BAND_CLASS}>
      <footer className={PATTERN_FOOTER_CLASS}>
        <TextLink href="/privacy" className={TAP_TARGET_CLASS}>Privacy</TextLink>
        <TextLink href="/terms" className={TAP_TARGET_CLASS}>{FOOTER_TERMS}</TextLink>
        <TextLink href={`mailto:${SUPPORT_EMAIL}`} className={TAP_TARGET_CLASS}>Support</TextLink>
        {deleteHref ? (
          <TextLink href={deleteHref} className={TAP_TARGET_CLASS}>
            {FOOTER_DELETE_DATA}
          </TextLink>
        ) : null}
      </footer>
    </div>
  );
}
