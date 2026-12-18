"use client";

import { CircleAlert } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { freezeSignInColumn } from "@/components/sign-in-layout";
import { Button, CodeInput, Input, Notice, ResendButton } from "@/components/wmds";
import {
  CODE_STEP_CHANGE_EMAIL,
  CODE_STEP_EXPIRED,
  CODE_STEP_HINT,
  CODE_STEP_INPUT_LABEL,
  CODE_STEP_LABEL,
  CODE_STEP_SEND_NEW,
  CODE_STEP_SENT_TO,
  CODE_STEP_SUBMIT,
  CODE_STEP_TITLE,
  CODE_STEP_VERIFY_FAIL,
  CODE_STEP_VERIFYING,
  CODE_STEP_WRONG,
  codeResent,
  RESEND_CODE,
  RESEND_READY_ANNOUNCEMENT,
  RESEND_SENDING,
  resendAvailable,
  resendCountdownLabel,
  EMAIL_PLACEHOLDER,
  EMAIL_RATE_FAIL,
  EMAIL_SEND_ACTION,
  EMAIL_SEND_FAIL,
  EMAIL_SENDING,
  EMAIL_SIGNIN_NOTE,
  landingErrorCopy,
  sendLimitNotice,
  signInTriesCopy,
} from "@/lib/copy";
import {
  CODE_LENGTH,
  CODE_MAX_LENGTH,
  formatResetTime,
  postEmailStep,
  RESEND_SECONDS,
  RESENT_NOTE_MS,
  sendOutcome,
  triesLockedUntil,
  verifyOutcome,
} from "@/lib/sign-in-code";

const EMAIL_PATH = "/auth/email";
const VERIFY_PATH = "/auth/email/verify";
const SIGN_IN_PATH = "/signin";
const EMAIL_INPUT_ID = "pitchkit-email";
const CODE_INPUT_ID = "pitchkit-code";
const CODE_EXPIRED_ID = "pitchkit-code-expired";
/** The link-confirm step's error alert id (PR #89). The email step's error sits in the field's own message slot. */
export const SIGN_IN_ERROR_ID = "sign-in-error";

const READ_ONLY_INPUT_CLASS =
  "[&_input]:!border-border [&_input]:!bg-[color-mix(in_srgb,var(--color-text-primary)_6%,var(--color-background-surface))] [&_input]:!text-muted [&_input]:!shadow-none";

/** 150 ms fade + 8px rise when a card swaps in place; no motion under reduced motion. */
const CARD_IN_CLASS = "motion-safe:animate-[signin-card-in_150ms_ease-out]";

/** WMDS ResendButton words, from lib/copy. */
const RESEND_LABELS = {
  resend: RESEND_CODE,
  pending: RESEND_SENDING,
  countdown: resendCountdownLabel,
  ready: RESEND_READY_ANNOUNCEMENT,
  locked: resendAvailable,
};

/** A field's current value from the form itself (what the person sees), not from React state. */
function formValue(form: HTMLFormElement, name: string): string {
  const value = new FormData(form).get(name);
  return typeof value === "string" ? value : "";
}

/** WMDS ResendButton writes the reset time the same way the send-limit Notice does. */
const formatLockTime = (date: Date) => formatResetTime(date) ?? "";

/**
 * Full-width submit pill with WMDS Button's loading state (spinner, `aria-disabled`, focus kept).
 * WMDS announces "Sending…" / "Checking…" from its own status line after the button, which stays
 * empty while idle, so the card swapping in says nothing.
 */
function SubmitButton({ pending, label, pendingLabel }: { pending: boolean; label: string; pendingLabel: string }) {
  return (
    <Button
      type="submit"
      size="lg"
      className="w-full"
      status={pending ? "loading" : "idle"}
      statusLabels={{ idle: label, loading: pendingLabel }}
    >
      {label}
    </Button>
  );
}

/** Step 1: email → POST /auth/email (sends code + backup link). Posts as a plain form without JS. */
export function EmailStartForm({
  error,
  email,
  onEmailChange,
  sending = false,
  onSubmit,
  inputRef,
}: {
  /** Server error for the email step (shown under the field). */
  error?: string | null;
  email?: string;
  onEmailChange?: (email: string) => void;
  sending?: boolean;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  inputRef?: React.Ref<HTMLInputElement>;
} = {}) {
  return (
    <form action={EMAIL_PATH} method="post" className="flex flex-col gap-3" onSubmit={onSubmit}>
      <div className="flex flex-col gap-2">
        <label htmlFor={EMAIL_INPUT_ID} className="type-label w-fit font-medium">
          Email
        </label>
        {/* Sending: read-only on the fill ground (WMDS Input has no read-only look yet; WMDS has no
            --color-fill token, so 6% text on the surface stands in). */}
        <span className={sending ? READ_ONLY_INPUT_CLASS : undefined}>
          <Input
            ref={inputRef}
            id={EMAIL_INPUT_ID}
            name="email"
            type="email"
            size="lg"
            placeholder={EMAIL_PLACEHOLDER}
            required
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            readOnly={sending}
            {...(onEmailChange ? { value: email ?? "", onChange: (e) => onEmailChange(e.target.value) } : {})}
            // Server error (JS or the no-JS `?error=`) under the field in WMDS Input's message slot:
            // aria-invalid, aria-describedby → `${id}-message`, role="alert" come from WMDS.
            {...(error ? { status: "error" as const, message: error } : {})}
          />
        </span>
      </div>
      <SubmitButton pending={sending} label={EMAIL_SEND_ACTION} pendingLabel={EMAIL_SENDING} />
      <p className="type-supporting text-[13px] text-muted">{EMAIL_SIGNIN_NOTE}</p>
    </form>
  );
}

type CodeStatus = "idle" | "verifying" | "wrong" | "expired" | "error";

export type EmailSignInFlowProps = {
  /** "code" when the server already holds a pending email (`?step=code` reload, no-JS redirect). */
  initialStep: "email" | "code";
  /** The pending email (httpOnly cookie, read by the server). */
  initialEmail: string | null;
  /** A `?error=` alert from the no-JS path. */
  failCopy: string | null;
  /** Local `?preview=signin&state=…` only: open on one state for review. */
  previewState?: string;
};

const PREVIEW_CODE = "752187";

/**
 * Email sign-in, in place: email card → code card without a navigation (Product Designer's
 * "01b Sign-in code step"). Both cards are real forms, so without JS they still post to
 * `/auth/email` and `/auth/email/verify` and the server's 303s drive the steps.
 */
export function EmailSignInFlow({ initialStep, initialEmail, failCopy, previewState }: EmailSignInFlowProps) {
  const p = previewState;
  const [step, setStep] = useState<"email" | "code">(
    p === "sending" ? "email" : (initialStep === "code" || p) && initialEmail ? "code" : "email",
  );
  const [email, setEmail] = useState(initialEmail ?? "");
  const [sending, setSending] = useState(p === "sending");
  const [emailError, setEmailError] = useState<string | null>(failCopy);
  const [animate, setAnimate] = useState(false);

  const [code, setCode] = useState(p === "verifying" || p === "wrong" ? PREVIEW_CODE : "");
  // A no-JS `?step=code&error=…` lands with the alert on the code card.
  const [status, setStatus] = useState<CodeStatus>(
    p === "verifying" || p === "wrong" || p === "expired"
      ? p
      : p === "tries" || (initialStep === "code" && failCopy)
        ? "error"
        : "idle",
  );
  const [previewTriesAt] = useState(() => (p === "tries" ? new Date(Date.now() + 12 * 60 * 1000) : null));
  const [errorCopy, setErrorCopy] = useState<string | null>(
    previewTriesAt ? signInTriesCopy(formatResetTime(previewTriesAt)) : failCopy,
  );
  // Too many tries: no Resend until the time the message names (it would only be refused), and the
  // message stays while the cells change, so it is the one thing the step says.
  const [triesUntil, setTriesUntil] = useState<Date | null>(previewTriesAt);
  const [limit, setLimit] = useState<{ resetAt: Date | null } | null>(
    p === "limit" ? { resetAt: new Date(Date.now() + 40 * 60 * 1000) } : null,
  );
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [resendSeconds, setResendSeconds] = useState(p === "resend" ? 0 : RESEND_SECONDS);

  useEffect(() => {
    if (!triesUntil) return;
    // Longest delay setTimeout honours; a longer lock re-arms when it fires.
    const wait = Math.min(Math.max(0, triesUntil.getTime() - Date.now()), 2_147_483_647);
    const timer = window.setTimeout(() => {
      if (Date.now() >= triesUntil.getTime()) {
        // The named time has come: Resend is offered at once (no new 60 s wait), the message goes.
        setTriesUntil(null);
        setStatus((current) => (current === "error" ? "idle" : current));
        setResendSeconds(0);
        setCountdown((n) => n + 1);
      } else setTriesUntil(new Date(triesUntil));
    }, wait);
    return () => window.clearTimeout(timer);
  }, [triesUntil]);

  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  // One request at a time, even when Enter and auto-submit (or two Enters) land before a re-render.
  const inFlight = useRef(false);
  const focusNext = useRef<"email" | "code" | null>(step === "code" ? "code" : null);

  // Initial focus and focus after each swap / resend.
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    (target === "code" ? codeRef : emailRef).current?.focus();
  });

  useEffect(() => {
    if (!resent) return;
    const timer = window.setTimeout(() => setResent(false), RESENT_NOTE_MS);
    return () => window.clearTimeout(timer);
  }, [resent]);

  const swapTo = (next: "email" | "code") => {
    // Hold the headline where it is while the card changes height (desktop centres the column).
    freezeSignInColumn();
    setAnimate(true);
    setStep(next);
    focusNext.current = next;
    window.history.replaceState(window.history.state, "", next === "code" ? `${SIGN_IN_PATH}?step=code` : SIGN_IN_PATH);
  };

  const onEmailSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending || inFlight.current) return;
    // Send what the field shows, read from the form itself: a value typed before hydration or filled
    // by a password manager without an input event is on screen but never reached `email` state.
    const typed = formValue(event.currentTarget, "email").trim();
    setEmail(typed);
    // Clear the last error so the same error, sent back again, is a new alert (announced again).
    setEmailError(null);
    inFlight.current = true;
    setSending(true);
    const outcome = sendOutcome(await postEmailStep(EMAIL_PATH, { email: typed }));
    inFlight.current = false;
    setSending(false);
    if (outcome.kind === "sent") {
      if (outcome.email) setEmail(outcome.email);
      setEmailError(null);
      setCode("");
      setStatus("idle");
      setLimit(null);
      setResent(false);
      setCountdown((n) => n + 1);
      swapTo("code");
      return;
    }
    setEmailError(outcome.kind === "limit" ? EMAIL_RATE_FAIL : (landingErrorCopy(outcome.error) ?? EMAIL_SEND_FAIL));
  };

  const verify = async (value: string) => {
    if (status === "verifying" || inFlight.current) return;
    if (value.length < CODE_LENGTH) {
      setStatus("wrong");
      codeRef.current?.focus();
      return;
    }
    inFlight.current = true;
    setStatus("verifying");
    const outcome = verifyOutcome(await postEmailStep(VERIFY_PATH, { code: value }));
    inFlight.current = false;
    if (outcome.kind === "signed-in") {
      window.location.assign(outcome.redirect);
      return;
    }
    if (outcome.kind === "wrong") {
      setStatus("wrong");
    } else if (outcome.kind === "expired") {
      setStatus("expired");
      setCode("");
    } else if (outcome.kind === "tries") {
      // Too many tries is the verify limit, not the send limit ("Too many codes sent…").
      setStatus("error");
      setErrorCopy(signInTriesCopy(formatResetTime(outcome.resetAt)));
      setTriesUntil(triesLockedUntil(outcome.resetAt));
    } else {
      setStatus("error");
      setErrorCopy(landingErrorCopy(outcome.error) ?? CODE_STEP_VERIFY_FAIL);
    }
    focusNext.current = "code";
  };

  /** Resend (and the expired card's "Send a new code"): older codes stop working, so the cells clear. */
  const resend = async (announce: boolean): Promise<boolean> => {
    if (resending) return false;
    setResending(true);
    const outcome = sendOutcome(await postEmailStep(EMAIL_PATH, { email }));
    setResending(false);
    focusNext.current = "code";
    if (outcome.kind === "sent") {
      setCode("");
      setStatus("idle");
      setLimit(null);
      setResent(announce);
      setResendSeconds(RESEND_SECONDS);
      setCountdown((n) => n + 1);
      return true;
    }
    if (outcome.kind === "limit") {
      setLimit({ resetAt: outcome.resetAt });
      if (status === "expired") setStatus("idle");
      return false;
    }
    setStatus("error");
    setErrorCopy(landingErrorCopy(outcome.error) ?? EMAIL_SEND_FAIL);
    return false;
  };

  /**
   * WMDS ResendButton: pending while the promise runs. A sent code remounts it (`key`), so the wait
   * starts over and focus goes back to the code; a refused resend rejects, so the button stays (or the
   * send-limit line takes over) — the wait does not restart.
   */
  const onResend = () =>
    resend(true).then((sent) => {
      if (!sent) throw new Error("resend not sent");
    });

  const onCodeSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (status === "expired") {
      void resend(false);
      return;
    }
    // The field's own value (see onEmailSubmit): digits typed before hydration count too.
    const typed = formValue(event.currentTarget, "code").replace(/\D/g, "");
    if (typed !== code) setCode(typed);
    void verify(typed);
  };

  const onChangeEmail = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    setEmailError(null);
    swapTo("email");
  };

  if (step === "email") {
    return (
      <div key="email" className={`flex flex-col gap-3 lg:gap-3.5 ${animate ? CARD_IN_CLASS : ""}`}>
        <EmailStartForm
          error={emailError}
          email={email}
          onEmailChange={(next) => {
            setEmail(next);
            // Like the code step (a typed digit clears "wrong"): editing the address clears the error
            // and aria-invalid; the next submit checks it again.
            if (emailError) setEmailError(null);
          }}
          sending={sending}
          onSubmit={onEmailSubmit}
          inputRef={emailRef}
        />
      </div>
    );
  }

  const invalid = status === "wrong" || status === "error";
  const message = status === "wrong" ? CODE_STEP_WRONG : status === "error" ? errorCopy : null;
  const lockedUntil = limit ? (limit.resetAt ?? true) : null;

  return (
    <form
      key="code"
      action={VERIFY_PATH}
      method="post"
      noValidate
      onSubmit={onCodeSubmit}
      className={`flex flex-col gap-5 ${animate ? CARD_IN_CLASS : ""}`}
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-[20px] leading-[1.3] font-semibold text-fg">{CODE_STEP_TITLE}</h2>
        <p className="text-[15px] text-muted">
          {CODE_STEP_SENT_TO} <strong className="font-semibold text-fg [overflow-wrap:anywhere]">{email}</strong>
        </p>
        {/* A link, so it still works without JS; with JS it swaps back in place. 44px hit area. */}
        <a
          href={SIGN_IN_PATH}
          onClick={onChangeEmail}
          className="-my-1.5 inline-block w-fit py-3 text-sm font-medium text-fg underline underline-offset-[3px]"
        >
          {CODE_STEP_CHANGE_EMAIL}
        </a>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={CODE_INPUT_ID} className="w-fit text-sm font-medium text-fg">
          {CODE_STEP_LABEL}
        </label>
        <CodeInput
          ref={codeRef}
          id={CODE_INPUT_ID}
          name="code"
          length={CODE_LENGTH}
          maxLength={CODE_MAX_LENGTH}
          groups={[3, 3]}
          value={code}
          onChange={(next) => {
            setCode(next);
            if (status !== "idle" && status !== "verifying" && next.length > 0 && !triesUntil) setStatus("idle");
          }}
          onComplete={(next) => void verify(next)}
          status={invalid ? "error" : undefined}
          message={message ?? undefined}
          readOnly={status === "verifying"}
          aria-label={CODE_STEP_INPUT_LABEL}
          aria-describedby={status === "expired" ? CODE_EXPIRED_ID : undefined}
        />
        {/* Expired is not a wrong code (the cells stay plain) but still an alert, as before. */}
        {status === "expired" ? (
          <p id={CODE_EXPIRED_ID} role="alert" className="flex items-start gap-2 pt-1 text-sm leading-[1.45] text-error">
            <CircleAlert aria-hidden="true" className="mt-[3px] size-4 shrink-0" />
            <span className="flex-1">{CODE_STEP_EXPIRED}</span>
          </p>
        ) : null}
        {limit ? (
          <Notice tone="info" live="status" className="mt-1">
            {sendLimitNotice(formatResetTime(limit.resetAt))}
          </Notice>
        ) : null}
      </div>

      {status === "expired" ? (
        <SubmitButton key="send-new" pending={resending} label={CODE_STEP_SEND_NEW} pendingLabel={EMAIL_SENDING} />
      ) : (
        <SubmitButton
          key="sign-in"
          pending={status === "verifying"}
          label={CODE_STEP_SUBMIT}
          pendingLabel={CODE_STEP_VERIFYING}
        />
      )}

      <div className="flex flex-col gap-1">
        {resent ? null : <p className="text-[13px] text-muted">{CODE_STEP_HINT}</p>}
        {/* Always mounted so the polite announcement is heard; replaces the hint for 6 s. */}
        <p role="status" className={resent ? "text-[13px] text-success" : "sr-only"}>
          {resent ? codeResent(email) : ""}
        </p>
        {status === "expired" || triesUntil ? null : (
          // Without JS the countdown can't run: "Use a different email" starts over instead.
          <div className="[@media(scripting:none)]:hidden">
            <ResendButton
              key={countdown}
              seconds={resendSeconds}
              onResend={onResend}
              lockedUntil={lockedUntil}
              formatTime={formatLockTime}
              labels={RESEND_LABELS}
            />
          </div>
        )}
      </div>
    </form>
  );
}
