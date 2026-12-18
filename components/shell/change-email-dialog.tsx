"use client";

import { CircleAlert } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { BarDialog, focusAfterOpen } from "@/components/kit/kit-dialogs";
import { Button, CodeInput, Input, ResendButton } from "@/components/wmds";
import {
  CHANGE_EMAIL_CODE_HINT,
  CHANGE_EMAIL_CODE_INPUT_LABEL,
  CHANGE_EMAIL_CODE_LABEL,
  CHANGE_EMAIL_CONFIRM,
  CHANGE_EMAIL_CONFIRMING,
  CHANGE_EMAIL_CURRENT,
  CHANGE_EMAIL_DIFFERENT,
  CHANGE_EMAIL_DONE,
  CHANGE_EMAIL_INTRO,
  CHANGE_EMAIL_NEW_LABEL,
  CHANGE_EMAIL_SEND,
  CHANGE_EMAIL_SENDING,
  CHANGE_EMAIL_SUCCESS_BODY,
  CHANGE_EMAIL_SUCCESS_TITLE,
  CHANGE_EMAIL_TITLE,
  CHANGE_EMAIL_TRIES,
  CODE_STEP_EXPIRED,
  CODE_STEP_SEND_NEW,
  CODE_STEP_SENT_TO,
  CODE_STEP_WRONG,
  EMAIL_PLACEHOLDER,
  RESEND_CODE,
  RESEND_READY_ANNOUNCEMENT,
  RESEND_SENDING,
  changeEmailLimit,
  changeEmailSuccess,
  codeResent,
  emailChangeErrorCopy,
  resendAvailable,
  resendCountdownLabel,
} from "@/lib/copy";
import { changeSendOutcome, changeVerifyOutcome, postChangeStep } from "@/lib/email-change-step";
import { CODE_LENGTH, CODE_MAX_LENGTH, formatResetTime, RESEND_SECONDS, RESENT_NOTE_MS } from "@/lib/sign-in-code";

const START_PATH = "/auth/email/change";
const VERIFY_PATH = "/auth/email/change/verify";
const EMAIL_ID = "change-email-new";
const CODE_ID = "change-email-code";
const CODE_ALERT_ID = "change-email-code-alert";

const RESEND_LABELS = {
  resend: RESEND_CODE,
  pending: RESEND_SENDING,
  countdown: resendCountdownLabel,
  ready: RESEND_READY_ANNOUNCEMENT,
  locked: resendAvailable,
};
const formatLockTime = (date: Date) => formatResetTime(date) ?? "";

type Step = "email" | "code" | "done";
/** Code card: idle, checking, wrong (cells red), expired / tries (alert + Send a new code), error (message). */
type CodeStatus = "idle" | "verifying" | "wrong" | "expired" | "tries" | "error";

/**
 * Account → Email → Change email. Step 1 new address → code to it (`/auth/email/change`); step 2 the
 * sign-in code step's field (WMDS CodeInput, 3 · 3, auto-submit at 6, 60 s ResendButton) →
 * `/auth/email/change/verify`; done shows the new address. Errors sit in the field's own message slot
 * (WMDS: `aria-invalid`, `role="alert"`), as on sign-in. BarDialog returns focus to the opener.
 */
export function ChangeEmailDialog({
  open,
  onClose,
  currentEmail,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  currentEmail: string;
  onChanged: (email: string) => void;
}) {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [sending, setSending] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<CodeStatus>("idle");
  const [errorCopy, setErrorCopy] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState<Date | true | null>(null);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const inFlight = useRef(false);
  const focusNext = useRef<"email" | "code" | "done" | null>(null);

  // Every open starts over on the address field.
  useEffect(() => {
    if (!open) return;
    setStep("email");
    setEmail("");
    setEmailError(null);
    setCode("");
    setStatus("idle");
    setLockedUntil(null);
    setResent(false);
    return focusAfterOpen(() => emailRef.current);
  }, [open]);

  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    (target === "code" ? codeRef : target === "done" ? doneRef : emailRef).current?.focus();
  });

  useEffect(() => {
    if (!resent) return;
    const timer = window.setTimeout(() => setResent(false), RESENT_NOTE_MS);
    return () => window.clearTimeout(timer);
  }, [resent]);

  const send = async (address: string): Promise<"sent" | "refused"> => {
    const outcome = changeSendOutcome(await postChangeStep(START_PATH, { email: address }));
    if (outcome.kind === "sent") {
      setSentTo(outcome.email);
      setCode("");
      setStatus("idle");
      setLockedUntil(null);
      setCountdown((n) => n + 1);
      return "sent";
    }
    const copy =
      outcome.kind === "limit" ? changeEmailLimit(formatResetTime(outcome.resetAt)) : emailChangeErrorCopy(outcome.error);
    if (step === "code" || outcome.kind === "limit") setLockedUntil(outcome.kind === "limit" ? (outcome.resetAt ?? true) : null);
    if (step === "code") {
      setStatus("error");
      setErrorCopy(copy);
      focusNext.current = "code";
    } else {
      setEmailError(copy);
      focusNext.current = "email";
    }
    return "refused";
  };

  const onEmailSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending || inFlight.current) return;
    const typed = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    setEmail(typed);
    setEmailError(null);
    inFlight.current = true;
    setSending(true);
    const result = await send(typed);
    inFlight.current = false;
    setSending(false);
    if (result === "sent") {
      setResent(false);
      setStep("code");
      focusNext.current = "code";
    }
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
    const outcome = changeVerifyOutcome(await postChangeStep(VERIFY_PATH, { code: value }));
    inFlight.current = false;
    if (outcome.kind === "changed") {
      onChanged(outcome.email);
      setSentTo(outcome.email);
      setStep("done");
      focusNext.current = "done";
      return;
    }
    if (outcome.kind === "wrong") setStatus("wrong");
    else if (outcome.kind === "expired" || outcome.kind === "tries") {
      setStatus(outcome.kind);
      setCode("");
    } else {
      setStatus("error");
      setErrorCopy(emailChangeErrorCopy(outcome.error));
    }
    focusNext.current = "code";
  };

  /** Resend and "Send a new code": the older code stops working, so the cells clear. */
  const resend = async (announce: boolean): Promise<boolean> => {
    if (resending) return false;
    setResending(true);
    const result = await send(sentTo);
    setResending(false);
    focusNext.current = "code";
    if (result === "sent") setResent(announce);
    return result === "sent";
  };

  const onCodeSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (status === "expired" || status === "tries") {
      void resend(false);
      return;
    }
    const typed = String(new FormData(event.currentTarget).get("code") ?? "").replace(/\D/g, "");
    if (typed !== code) setCode(typed);
    void verify(typed);
  };

  let body;
  if (step === "done") {
    body = (
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1" role="status">
          <h3 className="text-[20px] leading-[1.3] font-semibold text-fg">{CHANGE_EMAIL_SUCCESS_TITLE}</h3>
          <p className="text-[15px] text-fg [overflow-wrap:anywhere]">{changeEmailSuccess(sentTo)}</p>
          <p className="text-[15px] text-muted">{CHANGE_EMAIL_SUCCESS_BODY}</p>
        </div>
        <Button ref={doneRef} size="lg" className="w-full" onClick={onClose}>
          {CHANGE_EMAIL_DONE}
        </Button>
      </div>
    );
  } else if (step === "email") {
    body = (
      <form className="flex flex-col gap-4" noValidate onSubmit={onEmailSubmit}>
        <p className="text-[15px] text-muted">{CHANGE_EMAIL_INTRO}</p>
        <div className="flex flex-col gap-0.5">
          <p className="type-supporting text-muted">{CHANGE_EMAIL_CURRENT}</p>
          <p className="type-label text-fg [overflow-wrap:anywhere]">{currentEmail}</p>
        </div>
        <div className="flex flex-col gap-2">
          <label id={`${EMAIL_ID}-label`} htmlFor={EMAIL_ID} className="type-label w-fit font-medium">
            {CHANGE_EMAIL_NEW_LABEL}
          </label>
          <Input
            ref={emailRef}
            id={EMAIL_ID}
            aria-labelledby={`${EMAIL_ID}-label`}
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
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (emailError) setEmailError(null);
            }}
            {...(emailError ? { status: "error" as const, message: emailError } : {})}
          />
        </div>
        <Button
          type="submit"
          size="lg"
          className="w-full"
          status={sending ? "loading" : "idle"}
          statusLabels={{ idle: CHANGE_EMAIL_SEND, loading: CHANGE_EMAIL_SENDING }}
        >
          {CHANGE_EMAIL_SEND}
        </Button>
      </form>
    );
  } else {
    const invalid = status === "wrong" || status === "error";
    const message = status === "wrong" ? CODE_STEP_WRONG : status === "error" ? errorCopy : null;
    const alert = status === "expired" ? CODE_STEP_EXPIRED : status === "tries" ? CHANGE_EMAIL_TRIES : null;
    body = (
      <form className="flex flex-col gap-5" noValidate onSubmit={onCodeSubmit}>
        <div className="flex flex-col gap-1">
          <p className="text-[15px] text-muted">
            {CODE_STEP_SENT_TO} <strong className="font-semibold text-fg [overflow-wrap:anywhere]">{sentTo}</strong>
          </p>
          <button
            type="button"
            onClick={() => {
              setStep("email");
              setEmailError(null);
              focusNext.current = "email";
            }}
            className="-my-1.5 inline-block w-fit py-3 text-left text-sm font-medium text-fg underline underline-offset-[3px]"
          >
            {CHANGE_EMAIL_DIFFERENT}
          </button>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor={CODE_ID} className="w-fit text-sm font-medium text-fg">
            {CHANGE_EMAIL_CODE_LABEL}
          </label>
          <CodeInput
            ref={codeRef}
            id={CODE_ID}
            name="code"
            length={CODE_LENGTH}
            maxLength={CODE_MAX_LENGTH}
            groups={[3, 3]}
            value={code}
            onChange={(next) => {
              setCode(next);
              if (status !== "idle" && status !== "verifying" && next.length > 0) setStatus("idle");
            }}
            onComplete={(next) => void verify(next)}
            status={invalid ? "error" : undefined}
            message={message ?? undefined}
            readOnly={status === "verifying"}
            aria-label={CHANGE_EMAIL_CODE_INPUT_LABEL}
            aria-describedby={alert ? CODE_ALERT_ID : undefined}
          />
          {alert ? (
            <p id={CODE_ALERT_ID} role="alert" className="flex items-start gap-2 pt-1 text-sm leading-[1.45] text-error">
              <CircleAlert aria-hidden="true" className="mt-[3px] size-4 shrink-0" />
              <span className="flex-1">{alert}</span>
            </p>
          ) : null}
        </div>
        {alert ? (
          <Button
            key="send-new"
            type="submit"
            size="lg"
            className="w-full"
            status={resending ? "loading" : "idle"}
            statusLabels={{ idle: CODE_STEP_SEND_NEW, loading: CHANGE_EMAIL_SENDING }}
          >
            {CODE_STEP_SEND_NEW}
          </Button>
        ) : (
          <Button
            key="confirm"
            type="submit"
            size="lg"
            className="w-full"
            status={status === "verifying" ? "loading" : "idle"}
            statusLabels={{ idle: CHANGE_EMAIL_CONFIRM, loading: CHANGE_EMAIL_CONFIRMING }}
          >
            {CHANGE_EMAIL_CONFIRM}
          </Button>
        )}
        <div className="flex flex-col gap-1">
          {resent ? null : <p className="text-[13px] text-muted">{CHANGE_EMAIL_CODE_HINT}</p>}
          <p role="status" className={resent ? "text-[13px] text-success" : "sr-only"}>
            {resent ? codeResent(sentTo) : ""}
          </p>
          {alert ? null : (
            <ResendButton
              key={countdown}
              seconds={RESEND_SECONDS}
              onResend={() =>
                resend(true).then((sent) => {
                  if (!sent) throw new Error("resend not sent");
                })
              }
              lockedUntil={lockedUntil}
              formatTime={formatLockTime}
              labels={RESEND_LABELS}
            />
          )}
        </div>
      </form>
    );
  }

  return (
    <BarDialog open={open} onClose={onClose} title={CHANGE_EMAIL_TITLE} dirty={false}>
      {body}
    </BarDialog>
  );
}
