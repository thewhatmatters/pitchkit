import { PATTERN_SECTION_EYEBROW_CLASS, PATTERN_SUPPORTING_CLASS } from "@/components/pattern-tokens";
import { Card, cardTitleClasses } from "@/components/wmds";

/** "Prepared for {brand}" + optional note and valid-until, above the kit on a pitch link. */
export function PitchBand({
  brandName,
  note,
  validUntil,
}: {
  brandName: string;
  note: string | null;
  validUntil: string | null;
}) {
  return (
    <Card variant="outlined" padding="md" shape="rounded" className="col-span-full" data-pitch-band="">
      <div className="flex min-w-0 flex-col gap-2">
        <span className={PATTERN_SECTION_EYEBROW_CLASS}>Prepared for</span>
        <h2 className={cardTitleClasses}>{brandName}</h2>
        {note ? <p className={`${PATTERN_SUPPORTING_CLASS} whitespace-pre-line`}>{note}</p> : null}
        {validUntil ? <p className={PATTERN_SUPPORTING_CLASS}>Valid until {validUntil}</p> : null}
      </div>
    </Card>
  );
}

/** Brand-facing note (DECISIONS #7): opens are shared with the creator. */
export function PitchViewsNote({ creatorName }: { creatorName: string }) {
  return (
    <p className={`${PATTERN_SUPPORTING_CLASS} col-span-full text-center`}>
      {creatorName} sees when this link is opened: time, country, device type and which sections were viewed. No
      cookies.
    </p>
  );
}
