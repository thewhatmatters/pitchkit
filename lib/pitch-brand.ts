/**
 * Brand name rule for a pitch, shared by the Pitches form (client) and the pitch routes (server).
 * Required: empty or whitespace-only is refused with `PITCH_BRAND_REQUIRED`. The server trims and
 * collapses inner whitespace (`parsePitchInput`); the 80-character limit stays there.
 */
import { PITCH_BRAND_REQUIRED } from "./copy";

/** The field error for a brand value, or null when it is fine to submit. */
export function pitchBrandIssue(brand: string): string | null {
  return brand.trim() ? null : PITCH_BRAND_REQUIRED;
}
