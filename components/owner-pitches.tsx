"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type RefObject } from "react";
import { ShellSentence } from "@/components/shell/today-view";
import { Plus } from "lucide-react";
import { BarDialog, focusAfterOpen } from "@/components/kit/kit-dialogs";
import {
  DIALOG_SAVE,
  DIALOG_SAVING,
  EDIT_PITCH_DESCRIPTION,
  NEW_PITCH,
  NEW_PITCH_CREATE,
  NEW_PITCH_CREATE_SHORT,
  NEW_PITCH_CREATING,
  NEW_PITCH_LEAD,
  PITCHES_NOT_COUNTED,
  PITCHES_SENTENCE,
  editPitchTitle,
} from "@/lib/copy";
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
  Input,
  TextArea,
  TextLink,
  cardSubtitleClasses,
  cardTitleClasses,
  toast,
} from "@/components/wmds";
import { quoteFromRateCard, quoteTotal } from "@/lib/pitch-quote";
import { pitchBrandIssue } from "@/lib/pitch-brand";
import { nextPitchExpiry, pitchListStatus, pitchRowActions } from "@/lib/pitch-expiry";
import { pitchLine, type PitchSummary } from "@/lib/pitch-views";
import type { RateCard } from "@/lib/rate-card";

const BRAND_MAX = 80;
const NOTE_MAX = 500;
/** Pitch row buttons: WMDS `sm` (36px) with a mouse, 44px tall on touch (QA PX-11); fine pointers unchanged. */
const ROW_BUTTON_CLASS = "pointer-coarse:min-h-11";

/** Server line is UTC; after mount, re-render the times in the owner's zone. */
function useLocalLines(pitches: readonly PitchSummary[]): Map<string, string> {
  const [lines, setLines] = useState(() => new Map(pitches.map((p) => [p.id, p.line])));
  useEffect(() => {
    const now = new Date();
    setLines(new Map(pitches.map((p) => [p.id, pitchLine(p.opens, p.visits[0] ?? null, p.sections, now, undefined)])));
  }, [pitches]);
  return lines;
}

/** Longest setTimeout delay browsers honour (about 24.8 days); later expiries re-arm. */
const MAX_TIMER_MS = 2_147_483_647;

/**
 * "Now" for the Expired label, on the server's clock: the page's render time plus the time elapsed in
 * this tab since it loaded (so a wrong device clock cannot move the label off the public link's rule).
 * A tab left open flips the row at the expiry moment (a timer to the next expiry; re-checked when the
 * tab becomes visible again, since timers sleep with the laptop). An edit to the list re-reads it.
 */
function usePitchClock(serverNowIso: string | undefined, pitches: readonly PitchSummary[]): Date {
  const [anchor] = useState(() => ({ server: serverNowIso ? Date.parse(serverNowIso) : Date.now(), client: Date.now() }));
  const [nowMs, setNowMs] = useState(anchor.server);
  useEffect(() => {
    const read = () => anchor.server + Math.max(0, Date.now() - anchor.client);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      clearTimeout(timer);
      const current = read();
      setNowMs(current);
      const next = nextPitchExpiry(pitches, current);
      if (next != null) timer = setTimeout(arm, Math.min(next - current, MAX_TIMER_MS));
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") arm();
    };
    arm();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [anchor, pitches]);
  return new Date(nowMs);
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

type PitchDialog = { mode: "new" } | { mode: "edit"; id: string };

/**
 * Owner Pitches tab (V1-PLAN-2026-12 §8; top-bar-frame spec): the serif sentence with **New pitch**
 * beside it (full width under it on phones), then one card per pitch with the opens line, Preview
 * (opens the link without counting), Copy link, Edit and Archive (confirmed) / Restore. New pitch and
 * Edit pitch are the bar dialog (full screen on phones; closing with changes asks first). Brand is
 * required: the action is disabled while Brand is empty; a spaces-only brand or a server refusal
 * shows PITCH_BRAND_REQUIRED on the field, focuses it, and the dialog stays open. Request bodies are
 * main's, unchanged. Mounted only when pitch storage is available.
 */
export function OwnerPitches({
  initialPitches,
  rateCard = null,
  serverNowIso,
}: {
  initialPitches: PitchSummary[];
  rateCard?: RateCard | null;
  /** The server's clock at render (the same rule as the public link); see usePitchClock. */
  serverNowIso?: string;
}) {
  const kitQuote = useMemo(() => quoteFromRateCard(rateCard), [rateCard]);
  const emptyForm = (): FormValues => ({ brand: "", note: "", validUntil: "", quote: quoteDraft(null, kitQuote) });
  const [pitches, setPitches] = useState(initialPitches);
  const [dialog, setDialog] = useState<PitchDialog | null>(null);
  const [values, setValues] = useState<FormValues>(emptyForm);
  const [initial, setInitial] = useState<FormValues>(emptyForm);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [focusRow, setFocusRow] = useState<string | null>(null);
  const brandRef = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const brandError = checked ? pitchBrandIssue(values.brand) : null;
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  const [archiving, setArchiving] = useState<PitchSummary | null>(null);
  const lines = useLocalLines(pitches);
  const now = usePitchClock(serverNowIso, pitches);

  const replace = (pitch: PitchSummary) => setPitches((rows) => rows.map((row) => (row.id === pitch.id ? pitch : row)));

  // Brand takes focus when a dialog opens.
  useEffect(() => {
    if (!dialog) return;
    return focusAfterOpen(() => brandRef.current);
  }, [dialog]);

  // After a create, focus the new row's title.
  useEffect(() => {
    if (!focusRow) return;
    document.querySelector<HTMLElement>(`[data-pitch-title="${CSS.escape(focusRow)}"]`)?.focus();
    setFocusRow(null);
  }, [focusRow, pitches]);

  function open(next: PitchDialog, start: FormValues) {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setValues(start);
    setInitial(start);
    setChecked(false);
    setDialog(next);
  }

  function close(focusOpener = true) {
    setDialog(null);
    if (focusOpener) {
      const el = opener.current;
      window.requestAnimationFrame(() => el?.focus());
    }
  }

  function refuseBrand() {
    setChecked(true);
    brandRef.current?.focus();
  }

  async function submit() {
    if (!dialog || busy) return;
    if (pitchBrandIssue(values.brand)) return refuseBrand();
    setBusy(true);
    try {
      const res =
        dialog.mode === "new"
          ? await postJson("/api/pitches", body(values))
          : await postJson("/api/pitches/update", { pitchId: dialog.id, ...body(values) });
      if (await brandRefused(res)) return refuseBrand();
      if (!res.ok) throw new Error(String(res.status));
      const { pitch } = (await res.json()) as { pitch: PitchSummary };
      if (dialog.mode === "new") {
        setPitches((rows) => [pitch, ...rows]);
        close(false);
        setFocusRow(pitch.id);
        // Not awaited: a clipboard write can hang (permission prompt) and must not keep the form busy.
        void copyLink(pitch.path);
      } else {
        replace(pitch);
        close();
        toast.add({ title: "Pitch saved", description: "The link shows the new details. Its address didn't change." });
      }
    } catch {
      toast.add(
        dialog.mode === "new"
          ? { title: "Couldn't create the pitch link", description: "Check the prices and try again." }
          : { title: "Couldn't save the pitch", description: "Check the prices and try again." },
      );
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

  const isNew = dialog?.mode === "new";
  const action = (
    <Button
      role="primary"
      size="md"
      disabled={values.brand.length === 0 || (!isNew && !dirty)}
      status={busy ? "loading" : undefined}
      statusLabels={{ loading: isNew ? NEW_PITCH_CREATING : DIALOG_SAVING }}
      onClick={() => void submit()}
    >
      {isNew ? (
        <>
          <span className="max-[479px]:hidden">{NEW_PITCH_CREATE}</span>
          <span className="min-[480px]:hidden">{NEW_PITCH_CREATE_SHORT}</span>
        </>
      ) : (
        DIALOG_SAVE
      )}
    </Button>
  );

  return (
    <div className={`col-span-full min-w-0 ${PATTERN_CONTENT_CLASS}`}>
      <section className={`${PATTERN_HEADER_SECTION_CLASS} flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between`}>
        <div className="flex min-w-0 flex-col gap-2">
          <ShellSentence>{PITCHES_SENTENCE}</ShellSentence>
          <p className={PATTERN_SUPPORTING_CLASS}>{PITCHES_NOT_COUNTED}</p>
        </div>
        <Button
          role="primary"
          size="lg"
          icon={<Plus />}
          className="shrink-0 max-sm:w-full"
          onClick={() => open({ mode: "new" }, emptyForm())}
        >
          {NEW_PITCH}
        </Button>
      </section>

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
                        <h3
                          data-pitch-title={pitch.id}
                          tabIndex={-1}
                          aria-describedby={pitchListStatus(pitch, now) ? `pitch-status-${pitch.id}` : undefined}
                          className="type-label min-w-0 max-w-full text-fg [overflow-wrap:anywhere] focus-visible:outline-none"
                        >
                          {pitch.brand_name}
                        </h3>
                        <PitchStatusBadge id={`pitch-status-${pitch.id}`} status={pitchListStatus(pitch, now)} />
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
                    <TextLink href={pitch.path} external className="[overflow-wrap:anywhere]">
                      {pitch.path}
                    </TextLink>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        role="secondary"
                        size="sm"
                        className={ROW_BUTTON_CLASS}
                        render={<a href={`${pitch.path}?preview=1`} target="_blank" rel="noopener" />}
                      >
                        Preview
                      </Button>
                      {pitch.archived_at ? (
                        <Button role="secondary" size="sm" className={ROW_BUTTON_CLASS} onClick={() => void setArchived(pitch, false)}>
                          Restore
                        </Button>
                      ) : (
                        <>
                          {pitchRowActions(pitchListStatus(pitch, now)).order.map((action) => {
                            const roles = pitchRowActions(pitchListStatus(pitch, now));
                            return action === "copy" ? (
                              <Button key="copy" role={roles.copy} size="sm" className={ROW_BUTTON_CLASS} onClick={() => void copyLink(pitch.path)}>
                                Copy link
                              </Button>
                            ) : (
                              <Button
                                key="edit"
                                role={roles.edit}
                                size="sm"
                                className={ROW_BUTTON_CLASS}
                                onClick={() =>
                                  open(
                                    { mode: "edit", id: pitch.id },
                                    {
                                      brand: pitch.brand_name,
                                      note: pitch.note ?? "",
                                      validUntil: pitch.valid_until ?? "",
                                      quote: quoteDraft(pitch.quote, kitQuote),
                                    },
                                  )
                                }
                              >
                                Edit
                              </Button>
                            );
                          })}
                          <Button role="ghost" size="sm" className={ROW_BUTTON_CLASS} onClick={() => setArchiving(pitch)}>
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

      <BarDialog
        open={dialog != null}
        onClose={() => close()}
        title={isNew ? NEW_PITCH : initial.brand.trim() ? editPitchTitle(initial.brand.trim()) : "Edit pitch"}
        description={isNew ? undefined : EDIT_PITCH_DESCRIPTION}
        dirty={dirty}
        action={action}
      >
        <form
          className="flex min-w-0 flex-col gap-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void submit();
          }}
        >
          {isNew ? <p className="type-supporting text-muted">{NEW_PITCH_LEAD}</p> : null}
          <PitchFields values={values} onChange={setValues} brandError={brandError} brandRef={brandRef} />
        </form>
      </BarDialog>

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

/**
 * One status label per row (Archived wins over Expired). Muted neutral like Archived: a closed link is a
 * state, not an error. Words, not colour, carry it; the brand's heading points at it (`aria-describedby`),
 * so the heading reads "Brand, Expired".
 */
function PitchStatusBadge({ id, status }: { id: string; status: "archived" | "expired" | null }) {
  if (!status) return null;
  return (
    <Badge id={id} variant="neutral" emphasis="muted" size="sm">
      {status === "archived" ? "Archived" : "Expired"}
    </Badge>
  );
}
