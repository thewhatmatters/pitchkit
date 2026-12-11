"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  PATTERN_HEADER_COPY_CLASS,
  PATTERN_HEADER_SECTION_CLASS,
  PATTERN_SUPPORTING_CLASS,
} from "@/components/pattern-tokens";
import {
  Badge,
  Button,
  Card,
  Input,
  PageHeader,
  TextArea,
  TextLink,
  cardSubtitleClasses,
  cardTitleClasses,
  toast,
} from "@/components/wmds";
import { pitchLine, type PitchSummary } from "@/lib/pitch-views";

const BRAND_MAX = 80;
const NOTE_MAX = 500;

/** Server line is UTC; after mount, re-render the times in the owner's zone. */
function useLocalLines(pitches: readonly PitchSummary[]): Map<string, string> {
  const [lines, setLines] = useState(() => new Map(pitches.map((p) => [p.id, p.line])));
  useEffect(() => {
    const now = new Date();
    setLines(new Map(pitches.map((p) => [p.id, pitchLine(p.opens, p.visits[0] ?? null, p.sections, now, undefined)])));
  }, [pitches]);
  return lines;
}

async function postJson(url: string, body: unknown): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function copyLink(path: string) {
  try {
    await navigator.clipboard.writeText(new URL(path, window.location.origin).toString());
    toast.add({ title: "Pitch link copied", description: "Send it to the brand. Opens show up here." });
  } catch {
    toast.add({ title: "Couldn't copy the link", description: "Copy it from the address bar after opening it." });
  }
}

/**
 * Owner Pitches tab (V1-PLAN-2026-12 §8): create a link per brand, one row per
 * brand ("Opened 3 times · last Tue 14:02 · US · desktop · looked at Rates and
 * Audience"), archive to stop tracking. Mounted only when SQL is available.
 */
export function OwnerPitches({ initialPitches }: { initialPitches: PitchSummary[] }) {
  const [pitches, setPitches] = useState(initialPitches);
  const [brand, setBrand] = useState("");
  const [note, setNote] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [busy, setBusy] = useState(false);
  const lines = useLocalLines(pitches);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!brand.trim() || busy) return;
    setBusy(true);
    try {
      const res = await postJson("/api/pitches", {
        brand_name: brand,
        note: note || null,
        valid_until: validUntil || null,
      });
      if (!res.ok) throw new Error(String(res.status));
      const { pitch } = (await res.json()) as { pitch: PitchSummary };
      setPitches((rows) => [pitch, ...rows]);
      setBrand("");
      setNote("");
      setValidUntil("");
      await copyLink(pitch.path);
    } catch {
      toast.add({ title: "Couldn't create the pitch link", description: "Try again in a moment." });
    } finally {
      setBusy(false);
    }
  }

  async function archive(id: string) {
    try {
      const res = await postJson("/api/pitches/archive", { pitchId: id });
      if (!res.ok) throw new Error(String(res.status));
      const { pitch } = (await res.json()) as { pitch: PitchSummary };
      setPitches((rows) => rows.map((row) => (row.id === id ? { ...row, archived_at: pitch.archived_at } : row)));
      toast.add({ title: "Pitch archived", description: "The link now shows your plain kit and is no longer tracked." });
    } catch {
      toast.add({ title: "Couldn't archive the pitch", description: "Try again in a moment." });
    }
  }

  return (
    <>
      <section className={PATTERN_HEADER_SECTION_CLASS}>
        <PageHeader variant="page" title="Pitches" />
        <div className={PATTERN_HEADER_COPY_CLASS}>
          <p className={PATTERN_SUPPORTING_CLASS}>
            One link per brand. You see when it is opened and what they looked at. Your own views are not counted.
          </p>
        </div>
      </section>

      <Card variant="outlined" padding="md" shape="rounded" className="col-span-full">
        <form className="flex min-w-0 flex-col gap-4" onSubmit={create}>
          <h2 className={cardTitleClasses}>New pitch link</h2>
          <Input label="Brand" value={brand} maxLength={BRAND_MAX} onChange={(e) => setBrand(e.target.value)} />
          <TextArea
            label="Note"
            description="Optional. Shown under “Prepared for” on the link."
            value={note}
            maxLength={NOTE_MAX}
            rows={3}
            onChange={(e) => setNote(e.target.value)}
          />
          <Input
            label="Valid until"
            description="Optional."
            type="date"
            value={validUntil}
            onChange={(e) => setValidUntil(e.target.value)}
          />
          <div>
            <Button type="submit" role="primary" size="sm" disabled={!brand.trim() || busy}>
              Create and copy link
            </Button>
          </div>
        </form>
      </Card>

      <Card variant="outlined" padding="md" shape="rounded" className="col-span-full">
        <div className="flex min-w-0 flex-col gap-4">
          <h2 className={cardTitleClasses}>Your pitches</h2>
          {pitches.length === 0 ? (
            <p className={cardSubtitleClasses}>No pitch links yet.</p>
          ) : (
            <ul className="flex min-w-0 flex-col gap-4">
              {pitches.map((pitch) => (
                <li key={pitch.id} className="flex min-w-0 flex-col gap-1" data-pitch-row={pitch.slug}>
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="type-body font-medium">{pitch.brand_name}</span>
                    {pitch.archived_at ? (
                      <Badge variant="neutral" emphasis="muted" size="sm">
                        Archived
                      </Badge>
                    ) : null}
                  </div>
                  <p className={PATTERN_SUPPORTING_CLASS}>{lines.get(pitch.id) ?? pitch.line}</p>
                  <div className="flex flex-wrap items-center gap-3">
                    <TextLink href={pitch.path} external>
                      {pitch.path}
                    </TextLink>
                    {pitch.archived_at ? null : (
                      <>
                        <Button role="secondary" size="sm" onClick={() => copyLink(pitch.path)}>
                          Copy link
                        </Button>
                        <Button role="ghost" size="sm" onClick={() => archive(pitch.id)}>
                          Archive
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </>
  );
}
