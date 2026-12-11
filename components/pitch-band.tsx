import { PATTERN_SUPPORTING_CLASS } from "@/components/pattern-tokens";

/** Brand-facing note (DECISIONS #7): opens are shared with the creator. */
export function PitchViewsNote({ creatorName }: { creatorName: string }) {
  return (
    <p className={`${PATTERN_SUPPORTING_CLASS} col-span-full text-center`}>
      {creatorName} sees when this link is opened: time, country, device type and which sections were viewed. No
      cookies.
    </p>
  );
}

/** Owner preview of a pitch link: says it isn't counted. */
export function PitchPreviewBar() {
  return (
    <div role="status" className="border-b border-border bg-surface px-4 py-3 text-center">
      <p className={PATTERN_SUPPORTING_CLASS}>
        Preview. This is what the brand sees. Your visit isn&rsquo;t counted.
      </p>
    </div>
  );
}
