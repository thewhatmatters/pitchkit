"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type RefObject } from "react";
import { ShellSentence } from "@/components/shell/today-view";
import { PITCHES_NOT_COUNTED, PITCHES_SENTENCE } from "@/lib/copy";
import { PitchQuoteEditor, quoteBody, quoteDraft, type QuoteDraft } from "@/components/pitch-quote-editor";
import {
  PATTERN_CARD_WELL_CLASS,
  PATTERN_HEADER_SECTION_CLASS,
  PATTERN_SUPPORTING_CLASS,
  PATTERN_CONTENT_CLASS,
} from "@/components/pattern-tokens";
import {
  AlertDialog,
  Badge,
  Button,
  Card,
  Dialog,
  Input,
  TextArea,
  TextLink,
  cardSubtitleClasses,
  cardTitleClasses,
  toast,
} from "@/components/wmds";
import { quoteFromRateCard, quoteTotal } from "@/lib/pitch-quote";
import { pitchBrandIssue } from "@/lib/pitch-brand";
import { pitchLine, type PitchSummary } from "@/lib/pitch-views";
import type { RateCard } from "@/lib/rate-card";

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

type FormValues = { brand: string; note: string; validUntil: string; quote: QuoteDraft };

function PitchFields({
  values,
  onChange,
  brandError = null,
  brandRef,
}: {
  values: FormValues;
  onChange: (next: FormValues) => void;
  /** Shown after a submit with no brand (WMDS message slot: aria-invalid, described by, role=alert). */
  brandError?: string | null;
  brandRef?: RefObject<HTMLInputElement | null>;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Input
        ref={brandRef}
        label="Brand"
        value={values.brand}
        maxLength={BRAND_MAX}
        {...(brandError ? { status: "error" as const, message: brandError } : {})}
        onChange={(e) => onChange({ ...values, brand: e.target.value })}
      />
      <TextArea
        label="Note"
        description="Optional. Shown under “Prepared for” on the link."
        value={values.note}
        maxLength={NOTE_MAX}
        rows={3}
        onChange={(e) => onChange({ ...values, note: e.target.value })}
      />
      <Input
        label="Valid until"
        description="Optional. Shown with the prices."
        type="date"
        value={values.validUntil}
        onChange={(e) => onChange({ ...values, validUntil: e.target.value })}
      />
      <PitchQuoteEditor value={values.quote} onChange={(quote) => onChange({ ...values, quote })} />
    </div>
  );
}

function body(values: FormValues) {
  return {
    brand_name: values.brand,
    note: values.note || null,
    valid_until: values.validUntil || null,
    quote: quoteBody(values.quote),
  };
}

/** The server refused the brand (`brand_required`, e.g. whitespace another client let through). */
async function brandRefused(res: Response): Promise<boolean> {
  if (res.status !== 400) return false;
  const data = (await res.clone().json().catch(() => null)) as { error?: unknown } | null;
  return data?.error === "brand_required";
}

const usd = (value: number) => `$${value.toLocaleString("en-US")}`;

/**
 * Owner Pitches tab (V1-PLAN-2026-12 §8), in the PitchKit tab's composition:
 * page header, a "New pitch link" card (brand, note, valid-until and an
 * optional quote for that brand), then one card per pitch with the opens line,
 * Preview (opens the link without counting), Copy link, Edit (Dialog; the
 * form scrolls inside it), and Archive (confirmed) / Restore. Mounted only when pitch storage is available.
 */
export function OwnerPitches({
  initialPitches,
  rateCard = null,
}: {
  initialPitches: PitchSummary[];
  rateCard?: RateCard | null;
}) {
  const kitQuote = useMemo(() => quoteFromRateCard(rateCard), [rateCard]);
  const emptyForm = (): FormValues => ({ brand: "", note: "", validUntil: "", quote: quoteDraft(null, kitQuote) });
  const [pitches, setPitches] = useState(initialPitches);
  const [form, setForm] = useState<FormValues>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: string; values: FormValues; checked?: boolean } | null>(null);
  // Brand is required (PITCH_BRAND_REQUIRED): the buttons stay enabled and a submit without one
  // shows the error under the field and focuses it. The error follows the value, so typing clears it.
  const [createChecked, setCreateChecked] = useState(false);
  const createBrandRef = useRef<HTMLInputElement>(null);
  const editBrandRef = useRef<HTMLInputElement>(null);
  const createBrandError = createChecked ? pitchBrandIssue(form.brand) : null;
  const editBrandError = editing?.checked ? pitchBrandIssue(editing.values.brand) : null;
  const [archiving, setArchiving] = useState<PitchSummary | null>(null);
  const lines = useLocalLines(pitches);

  const replace = (pitch: PitchSummary) => setPitches((rows) => rows.map((row) => (row.id === pitch.id ? pitch : row)));

  async function create(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (pitchBrandIssue(form.brand)) {
      setCreateChecked(true);
      createBrandRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const res = await postJson("/api/pitches", body(form));
      if (await brandRefused(res)) {
        setCreateChecked(true);
        createBrandRef.current?.focus();
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      const { pitch } = (await res.json()) as { pitch: PitchSummary };
      setPitches((rows) => [pitch, ...rows]);
      setForm(emptyForm());
      setCreateChecked(false);
      // Not awaited: a clipboard write can hang (permission prompt) and must not keep the form busy.
      void copyLink(pitch.path);
    } catch {
      toast.add({ title: "Couldn't create the pitch link", description: "Check the prices and try again." });
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit() {
    if (!editing || busy) return;
    if (pitchBrandIssue(editing.values.brand)) {
      setEditing({ ...editing, checked: true });
      editBrandRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const res = await postJson("/api/pitches/update", { pitchId: editing.id, ...body(editing.values) });
      if (await brandRefused(res)) {
        setEditing({ ...editing, checked: true });
        editBrandRef.current?.focus();
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      const { pitch } = (await res.json()) as { pitch: PitchSummary };
      replace(pitch);
      setEditing(null);
      toast.add({ title: "Pitch saved", description: "The link shows the new details. Its address didn't change." });
    } catch {
      toast.add({ title: "Couldn't save the pitch", description: "Check the prices and try again." });
    } finally {
      setBusy(false);
    }
  }

  async function setArchived(pitch: PitchSummary, archived: boolean) {
    try {
      const res = await postJson(archived ? "/api/pitches/archive" : "/api/pitches/unarchive", { pitchId: pitch.id });
      if (!res.ok) throw new Error(String(res.status));
      const { pitch: saved } = (await res.json()) as { pitch: PitchSummary };
      replace({ ...pitch, archived_at: saved.archived_at });
      toast.add(
        archived
          ? { title: "Pitch archived", description: "The link now shows your plain kit and is no longer tracked." }
          : { title: "Pitch restored", description: "The link shows this pitch again and opens are tracked." },
      );
    } catch {
      toast.add({
        title: archived ? "Couldn't archive the pitch" : "Couldn't restore the pitch",
        description: "Try again in a moment.",
      });
    }
  }

  return (
    // One white surface in the shell (no grey ground); the shell's quiet h1 names the tab, and the
    // view opens with its serif sentence, as Today and Insights do.
    <div className={`col-span-full min-w-0 ${PATTERN_CONTENT_CLASS}`}>
      <section className={`${PATTERN_HEADER_SECTION_CLASS} flex flex-col gap-2`}>
        <ShellSentence>{PITCHES_SENTENCE}</ShellSentence>
        <p className={PATTERN_SUPPORTING_CLASS}>{PITCHES_NOT_COUNTED}</p>
      </section>

      <Card as="section" variant="outlined" shape="rounded" aria-labelledby="new-pitch" className="col-span-full min-w-0">
        <Card.Header
          start={
            <>
              <h2 id="new-pitch" className={cardTitleClasses}>
                New pitch link
              </h2>
              <p className={cardSubtitleClasses}>Your kit, prepared for one brand, with your prices for them.</p>
            </>
          }
        />
        <Card.Body>
          <form className={PATTERN_CARD_WELL_CLASS} onSubmit={create}>
            <PitchFields values={form} onChange={setForm} brandError={createBrandError} brandRef={createBrandRef} />
            <div>
              <Button
                type="submit"
                role="primary"
                status={busy && !editing ? "loading" : undefined}
                statusLabels={{ loading: "Creating…" }}
              >
                Create and copy link
              </Button>
            </div>
          </form>
        </Card.Body>
      </Card>

      <section aria-labelledby="your-pitches" className="col-span-full flex min-w-0 flex-col gap-3">
        <div>
          <h2 id="your-pitches" className={cardTitleClasses}>
            Your pitches
          </h2>
          {pitches.length === 0 ? <p className={PATTERN_SUPPORTING_CLASS}>No pitch links yet.</p> : null}
        </div>
        <ul className="flex min-w-0 flex-col gap-3">
          {pitches.map((pitch) => (
            <li key={pitch.id} data-pitch-row={pitch.slug}>
              <Card as="article" variant="outlined" shape="rounded" className="min-w-0">
                <Card.Header
                  start={
                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <h3 className="type-label text-fg">{pitch.brand_name}</h3>
                        {pitch.archived_at ? (
                          <Badge variant="neutral" emphasis="muted" size="sm">
                            Archived
                          </Badge>
                        ) : null}
                        <Badge variant="neutral" emphasis="muted" size="sm">
                          {pitch.quote ? `Quote ${usd(quoteTotal(pitch.quote))}` : "Kit rates"}
                        </Badge>
                      </div>
                      <p className={cardSubtitleClasses}>{lines.get(pitch.id) ?? pitch.line}</p>
                    </div>
                  }
                />
                <Card.Body>
                  <div className={`${PATTERN_CARD_WELL_CLASS} sm:flex-row sm:flex-wrap sm:items-center sm:justify-between`}>
                    <TextLink href={pitch.path} external>
                      {pitch.path}
                    </TextLink>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        role="secondary"
                        size="sm"
                        render={<a href={`${pitch.path}?preview=1`} target="_blank" rel="noopener" />}
                      >
                        Preview
                      </Button>
                      {pitch.archived_at ? (
                        <Button role="secondary" size="sm" onClick={() => void setArchived(pitch, false)}>
                          Restore
                        </Button>
                      ) : (
                        <>
                          <Button role="secondary" size="sm" onClick={() => void copyLink(pitch.path)}>
                            Copy link
                          </Button>
                          <Button
                            role="ghost"
                            size="sm"
                            onClick={() =>
                              setEditing({
                                id: pitch.id,
                                values: {
                                  brand: pitch.brand_name,
                                  note: pitch.note ?? "",
                                  validUntil: pitch.valid_until ?? "",
                                  quote: quoteDraft(pitch.quote, kitQuote),
                                },
                              })
                            }
                          >
                            Edit
                          </Button>
                          <Button role="ghost" size="sm" onClick={() => setArchiving(pitch)}>
                            Archive
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </Card.Body>
              </Card>
            </li>
          ))}
        </ul>
      </section>

      {/* WMDS ≥ f6a532f4 caps the Dialog height: the form scrolls inside, Save stays on screen. */}
      <Dialog open={editing != null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <Dialog.Content
          size="md"
          title={editing?.values.brand.trim() ? `Edit the ${editing.values.brand.trim()} pitch` : "Edit pitch"}
          description="The link stays the same."
          footer={
            <div className="flex w-full flex-wrap justify-end gap-2">
              <Button role="secondary" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button
                role="primary"
                status={busy && editing ? "loading" : undefined}
                statusLabels={{ loading: "Saving…" }}
                onClick={() => void saveEdit()}
              >
                Save
              </Button>
            </div>
          }
        >
          {editing ? (
            <PitchFields
              values={editing.values}
              onChange={(values) => setEditing({ ...editing, values })}
              brandError={editBrandError}
              brandRef={editBrandRef}
            />
          ) : null}
        </Dialog.Content>
      </Dialog>

      <AlertDialog
        open={archiving != null}
        onOpenChange={(open) => (open ? null : setArchiving(null))}
        title={archiving ? `Archive the ${archiving.brand_name} pitch?` : "Archive this pitch?"}
        description="The link keeps working but shows your plain kit, and opens stop being tracked. You can restore it later."
        cancelLabel="Keep pitch"
        confirmLabel="Archive"
        onConfirm={() => {
          if (archiving) void setArchived(archiving, true);
          setArchiving(null);
        }}
      />
    </div>
  );
}
