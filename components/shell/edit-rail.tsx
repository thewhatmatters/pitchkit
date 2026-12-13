"use client";

import { Briefcase, Eye, Mail, Pencil, Tag, X } from "lucide-react";
import type { KitSheet } from "@/components/kit-edit-sheet";
import { RailBrandRow, RailGround } from "@/components/shell/kit-rail";
import { ListRow } from "@/components/shell/share-kit";
import { Button, IconButton, SegmentedControl, StickyHeader } from "@/components/wmds";
import {
  EDIT_BACK,
  EDIT_DONE,
  EDIT_FROM_INSTAGRAM,
  EDIT_LOOK,
  EDIT_PREVIEW,
  EDIT_RAIL_LABEL,
  EDIT_SAVES_AS_YOU_GO,
  EDIT_SECTION_BRANDS,
  EDIT_SECTION_CONTACT,
  EDIT_SECTION_PROFILE,
  EDIT_SECTION_RATES,
  EDIT_SECTIONS,
} from "@/lib/copy";
import { PITCHKIT_THEME_LABELS, PITCHKIT_THEMES, isPitchKitTheme, type PitchKitTheme } from "@/lib/kit-profile";

const SECTIONS = [
  { sheet: "profile", title: EDIT_SECTION_PROFILE, icon: Pencil },
  { sheet: "rates", title: EDIT_SECTION_RATES, icon: Tag },
  { sheet: "brands", title: EDIT_SECTION_BRANDS, icon: Briefcase },
  { sheet: "contact", title: EDIT_SECTION_CONTACT, icon: Mail },
] as const satisfies readonly { sheet: KitSheet; title: string; icon: unknown }[];

/**
 * Edit kit, desktop: the rail becomes the form and the white side is the kit itself (in edit mode).
 * Each section opens the existing editor sheet, which saves on its own (as before); the look saves
 * on pick. So the rail ends with Preview and Done rather than Save / Cancel.
 */
export function EditRail({
  theme,
  onThemeChange,
  onSheet,
  preview,
  onPreviewChange,
  onDone,
}: {
  theme: PitchKitTheme;
  onThemeChange: (theme: PitchKitTheme) => void;
  onSheet: (sheet: KitSheet) => void;
  preview: boolean;
  onPreviewChange: (preview: boolean) => void;
  onDone: () => void;
}) {
  return (
    <RailGround>
      <RailBrandRow end={EDIT_RAIL_LABEL} />
      <div className="flex flex-col gap-6 rounded-[var(--radius-surface-md)] bg-surface p-6 shadow-raised">
        <div className="flex flex-col gap-2">
          <h2 data-edit-focus tabIndex={-1} className="type-label text-fg focus-visible:outline-none">{EDIT_LOOK}</h2>
          <SegmentedControl
            aria-label={EDIT_LOOK}
            size="lg"
            layout="stretch"
            value={theme}
            onValueChange={(value) => {
              if (isPitchKitTheme(value)) onThemeChange(value);
            }}
          >
            {PITCHKIT_THEMES.map((t) => (
              <SegmentedControl.Item key={t} value={t}>
                {PITCHKIT_THEME_LABELS[t]}
              </SegmentedControl.Item>
            ))}
          </SegmentedControl>
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="type-label text-fg">{EDIT_SECTIONS}</h2>
          <ul className="flex flex-col">
            {SECTIONS.map((s) => (
              <ListRow key={s.sheet} icon={s.icon} title={s.title} onClick={() => onSheet(s.sheet)} />
            ))}
          </ul>
        </div>
      </div>
      <p className="type-caption text-muted">
        {EDIT_FROM_INSTAGRAM} {EDIT_SAVES_AS_YOU_GO}
      </p>
      <div className="mt-auto grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <Button role="primary" size="lg" onClick={onDone}>
          {EDIT_DONE}
        </Button>
        <Button role="outline" size="lg" icon={preview ? <Pencil /> : <Eye />} onClick={() => onPreviewChange(!preview)}>
          {preview ? EDIT_BACK : EDIT_PREVIEW}
        </Button>
      </div>
    </RailGround>
  );
}

/** Edit kit, phone: a top bar in place of the strip (title, Preview / Back to editing, close). */
export function EditBar({
  preview,
  onPreviewChange,
  onDone,
  title,
}: {
  preview: boolean;
  onPreviewChange: (preview: boolean) => void;
  onDone: () => void;
  title: string;
}) {
  return (
    <StickyHeader
      as="aside"
      aria-label={EDIT_RAIL_LABEL}
      className="border-b border-border"
      collapsed={
        <div className="flex h-full w-full min-w-0 items-center gap-2 px-4">
          <p data-edit-focus tabIndex={-1} className="min-w-0 flex-1 truncate type-heading-5 text-fg focus-visible:outline-none">{title}</p>
          {preview ? (
            <Button data-preview-exit role="outline" size="lg" icon={<Pencil />} onClick={() => onPreviewChange(false)}>
              {EDIT_BACK}
            </Button>
          ) : null}
          <IconButton role="ghost" size="lg" icon={<X />} aria-label={EDIT_DONE} onClick={onDone} />
        </div>
      }
    />
  );
}

