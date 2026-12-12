// TODO(wmds): replace with WMDS <CodeInput> once released; see thewhatmatters/wmds PR for the one-time code input gap.
"use client";

import {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type PointerEvent,
} from "react";
import { activeCell, CODE_LENGTH, CODE_MAX_LENGTH, shouldAutoSubmit, stripCodeDigits } from "@/lib/sign-in-code";

export type CodeInputSize = "md" | "lg";

export type CodeInputProps = {
  /** Cells drawn (default 6). */
  length?: number;
  /** Digits kept (6–8, default 8). Codes longer than `length` are kept and submitted; cells show the first `length`. */
  maxLength?: number;
  /** Cells per bordered group, split by a decorative divider (default [3, 3]). */
  groups?: number[];
  value: string;
  onChange: (value: string) => void;
  /** Once per change that reaches `length` digits (typed or pasted). */
  onComplete?: (value: string) => void;
  invalid?: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  /** md = 48×56 cells, lg = 58×64; `{ base, sm }` switches at the `sm` breakpoint. */
  size?: CodeInputSize | { base: CodeInputSize; sm?: CodeInputSize };
  /** Muted digits (while the code is being checked). */
  muted?: boolean;
  id?: string;
  name?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  /** Select the whole value on focus (after an error, so retyping replaces the code). */
  selectOnFocus?: boolean;
};

const CELL_SIZE: Record<CodeInputSize, string> = { md: "w-12 h-14", lg: "w-[58px] h-16" };
const CELL_SIZE_SM: Record<CodeInputSize, string> = { md: "sm:w-12 sm:h-14", lg: "sm:w-[58px] sm:h-16" };

function cellSizeClass(size: CodeInputProps["size"]): string {
  if (!size || typeof size === "string") return CELL_SIZE[size ?? "lg"];
  return `${CELL_SIZE[size.base]} ${size.sm ? CELL_SIZE_SM[size.sm] : ""}`;
}

/**
 * One real `<input>` (numeric, `autocomplete="one-time-code"`) laid over the drawn cells, so OS
 * one-time-code autofill, paste, password managers and screen readers see a single field. Its text
 * and caret are transparent; the cells render its value. Without JavaScript the cells are hidden and
 * the input shows as a plain field, so the form still posts.
 */
export const CodeInput = forwardRef<HTMLInputElement, CodeInputProps>(function CodeInput(
  {
    length = CODE_LENGTH,
    maxLength = CODE_MAX_LENGTH,
    groups = [3, 3],
    value,
    onChange,
    onComplete,
    invalid = false,
    readOnly = false,
    disabled = false,
    size = "lg",
    muted = false,
    id,
    name,
    "aria-label": ariaLabel,
    "aria-describedby": describedBy,
    selectOnFocus = false,
  },
  ref,
) {
  const inputRef = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement);
  const cellRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [focused, setFocused] = useState(false);
  const [selection, setSelection] = useState<[number, number]>([0, 0]);

  const syncSelection = useCallback(() => {
    const input = inputRef.current;
    if (!input) return;
    setSelection([input.selectionStart ?? 0, input.selectionEnd ?? 0]);
  }, []);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const next = stripCodeDigits(event.target.value, maxLength);
    const previous = value;
    onChange(next);
    // Keep the caret where the edit left it (stripping can shorten the value).
    const caret = Math.min(event.target.selectionStart ?? next.length, next.length);
    requestAnimationFrame(() => {
      inputRef.current?.setSelectionRange(caret, caret);
      syncSelection();
    });
    if (shouldAutoSubmit(previous, next, length)) onComplete?.(next);
  };

  const handleFocus = (event: FocusEvent<HTMLInputElement>) => {
    setFocused(true);
    if (selectOnFocus && event.target.value) {
      event.target.select();
    }
    requestAnimationFrame(syncSelection);
  };

  // A tap on a cell puts the caret at that cell (or the end of the value, whichever is first).
  const handlePointerUp = (event: PointerEvent<HTMLInputElement>) => {
    if (selectOnFocus && invalid) return;
    const input = inputRef.current;
    if (!input) return;
    const index = cellRefs.current.findIndex((cell) => {
      if (!cell) return false;
      const rect = cell.getBoundingClientRect();
      return event.clientX >= rect.left && event.clientX <= rect.right;
    });
    if (index < 0) return;
    const caret = Math.min(index, value.length);
    input.setSelectionRange(caret, caret);
    syncSelection();
  };

  const [selStart, selEnd] = selection;
  const ranged = selEnd > selStart;
  const caretCell = activeCell(selStart, length);
  const cellSize = cellSizeClass(size);

  let offset = 0;
  const drawn = groups.map((count, g) => {
    const start = offset;
    offset += count;
    return (
      <div
        key={g}
        className={[
          "flex shrink-0 overflow-clip rounded-xl border",
          invalid
            ? "border-error bg-error-muted shadow-[inset_0_0_0_1px_var(--color-error)]"
            : "border-border-control bg-surface",
        ].join(" ")}
      >
        {Array.from({ length: count }, (_, k) => {
          const i = start + k;
          const digit = value[i] ?? "";
          // A whole-value selection (select-all after an error) draws no ring: typing replaces it.
          const active = focused && !readOnly && !ranged && i === caretCell;
          const showCaret = active && digit === "";
          return (
            <div
              key={i}
              ref={(el) => {
                cellRefs.current[i] = el;
              }}
              className={[
                "flex items-center justify-center",
                cellSize,
                k < count - 1 ? "border-r border-border" : "",
                active ? "shadow-[inset_0_0_0_2px_var(--color-primary)]" : "",
                active && k === 0 ? "rounded-l-[11px]" : "",
                active && k === count - 1 ? "rounded-r-[11px]" : "",
              ].join(" ")}
            >
              {digit ? (
                <span className={`text-[26px] font-medium tabular-nums ${muted ? "text-muted" : "text-fg"}`}>{digit}</span>
              ) : showCaret ? (
                <span className="block h-7 w-0.5 bg-fg" />
              ) : null}
            </div>
          );
        })}
      </div>
    );
  });

  const withDividers = drawn.flatMap((group, g) =>
    g === 0 ? [group] : [<span key={`d${g}`} className="block h-0.5 w-3 shrink-0 rounded-full bg-skeleton sm:w-4" />, group],
  );

  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className="flex items-center justify-between sm:justify-start sm:gap-3 [@media(scripting:none)]:hidden"
      >
        {withDividers}
      </div>
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={maxLength}
        // Assistive tech and the no-JS fallback still get the real limits; JS strips non-digits first.
        required
        value={value}
        readOnly={readOnly}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        onChange={handleChange}
        onFocus={handleFocus}
        onBlur={() => setFocused(false)}
        onSelect={syncSelection}
        onKeyUp={syncSelection}
        onPointerUp={handlePointerUp}
        spellCheck={false}
        autoCapitalize="none"
        autoCorrect="off"
        className={[
          // Over the cells: transparent text, caret and selection; 16px+ so iOS doesn't zoom.
          "absolute inset-0 h-full w-full cursor-text bg-transparent text-base text-transparent caret-transparent outline-none selection:bg-transparent",
          // No JS: a plain visible field instead of the cells.
          "[@media(scripting:none)]:static [@media(scripting:none)]:h-12 [@media(scripting:none)]:rounded-xl [@media(scripting:none)]:border [@media(scripting:none)]:border-border-control [@media(scripting:none)]:px-3.5 [@media(scripting:none)]:text-fg [@media(scripting:none)]:caret-auto",
        ].join(" ")}
      />
    </div>
  );
});
