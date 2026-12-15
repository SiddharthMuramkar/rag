"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Mail,
  RotateCw,
  ShieldCheck,
} from "lucide-react";
import { swissButtonClass } from "@/components/brand/BrandMark";
import { cn } from "@/components/workspace/cn";
import { DEFAULT_POST_LOGIN_PATH, sanitizeReturnTo } from "@/lib/auth/config";

const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SECONDS = 30;
const EMPTY_DIGITS: readonly string[] = ["", "", "", "", "", ""];

type AuthStep = "email" | "code" | "verified";

interface SendResponsePayload {
  ok?: boolean;
  offlineBypass?: boolean;
  redirectTo?: string;
  code?: string;
  message?: string;
}

interface VerifyResponsePayload {
  ok?: boolean;
  redirectTo?: string;
  code?: string;
  message?: string;
}

function defaultNavigate(url: string) {
  window.location.assign(url);
}

function sanitizeUserAuthMessage(message: string | undefined, fallback: string): string {
  const trimmed = message?.trim();
  if (!trimmed) return fallback;
  if (/\bWORKOS_[A-Z0-9_]+\b|\bWorkOS\b/i.test(trimmed)) {
    return "Sign-in is temporarily unavailable. Please try again in a moment.";
  }
  return trimmed;
}

export function InlineMagicAuthForm({
  returnTo: rawReturnTo,
  error: initialError,
  onNavigate = defaultNavigate,
}: {
  returnTo?: string | null;
  error?: string | null;
  onNavigate?: (url: string) => void;
}) {
  const returnTo = sanitizeReturnTo(rawReturnTo);
  const emailInputId = useId();
  const emailErrorId = useId();
  const otpErrorId = useId();

  const [step, setStep] = useState<AuthStep>("email");
  const [email, setEmail] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [digits, setDigits] = useState<string[]>(() => [...EMPTY_DIGITS]);

  const [isSending, setIsSending] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [verifiedMessage, setVerifiedMessage] = useState(
    "Verified — opening your lessons…",
  );

  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);
  const verifyInFlightRef = useRef(false);

  // Move focus cleanly when switching between Email and 6-digit OTP steps.
  useEffect(() => {
    if (step === "code") {
      otpRefs.current[0]?.focus();
    } else if (step === "email" && submittedEmail) {
      emailInputRef.current?.focus();
    }
  }, [step, submittedEmail]);

  // 30-second resend cooldown timer.
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const navigateToStudio = useCallback(
    (destination: string | undefined, message: string) => {
      const safeTarget = sanitizeReturnTo(destination ?? returnTo);
      setVerifiedMessage(message);
      setFormError(null);
      setStep("verified");
      onNavigate(safeTarget);
    },
    [onNavigate, returnTo],
  );

  const requestCode = useCallback(
    async (targetEmail: string, { isResend }: { isResend: boolean }) => {
      const normalized = targetEmail.trim().toLowerCase();
      if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
        setFormError("Enter a valid email address to receive your 6-digit code.");
        return;
      }

      setFormError(null);
      setStatusMessage(null);
      if (isResend) {
        setIsResending(true);
      } else {
        setIsSending(true);
      }

      try {
        const response = await fetch("/api/auth/magic-auth/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: normalized, returnTo }),
        });

        let payload: SendResponsePayload = {};
        try {
          payload = (await response.json()) as SendResponsePayload;
        } catch {
          payload = {};
        }

        if (!response.ok || !payload.ok) {
          setFormError(
            sanitizeUserAuthMessage(
              payload.message,
              "We couldn’t send your sign-in code right now. Please try again in a moment.",
            ),
          );
          return;
        }

        if (payload.offlineBypass) {
          navigateToStudio(
            payload.redirectTo,
            "Ready — opening your lessons…",
          );
          return;
        }

        setSubmittedEmail(normalized);
        setDigits([...EMPTY_DIGITS]);
        setResendCooldown(RESEND_COOLDOWN_SECONDS);

        if (isResend) {
          setStatusMessage("Fresh 6-digit code sent. Check your inbox.");
          otpRefs.current[0]?.focus();
        } else {
          setStep("code");
        }
      } catch {
        setFormError("Network error while sending code. Check your connection and try again.");
      } finally {
        if (isResend) {
          setIsResending(false);
        } else {
          setIsSending(false);
        }
      }
    },
    [navigateToStudio, returnTo],
  );

  const verifyCode = useCallback(
    async (codeToVerify: string) => {
      const cleanCode = codeToVerify.replace(/\D/g, "");
      if (cleanCode.length !== OTP_LENGTH) {
        setFormError("Enter all 6 digits from your email.");
        return;
      }

      if (verifyInFlightRef.current) return;
      verifyInFlightRef.current = true;
      setIsVerifying(true);
      setFormError(null);
      setStatusMessage(null);

      try {
        const response = await fetch("/api/auth/magic-auth/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: submittedEmail,
            code: cleanCode,
            returnTo,
          }),
        });

        let payload: VerifyResponsePayload = {};
        try {
          payload = (await response.json()) as VerifyResponsePayload;
        } catch {
          payload = {};
        }

        if (!response.ok || !payload.ok) {
          setFormError(
            sanitizeUserAuthMessage(
              payload.message,
              "That 6-digit code isn’t valid or has expired. Check your latest email or request a new code.",
            ),
          );
          return;
        }

        navigateToStudio(payload.redirectTo, "Verified — opening your lessons…");
      } catch {
        setFormError("Network error while verifying code. Please try again.");
      } finally {
        verifyInFlightRef.current = false;
        setIsVerifying(false);
      }
    },
    [navigateToStudio, returnTo, submittedEmail],
  );

  const handleEmailSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSending) return;
    void requestCode(email, { isResend: false });
  };

  const handleVerifySubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isVerifying) return;
    void verifyCode(digits.join(""));
  };

  const applyDigitSequence = (startIndex: number, rawText: string) => {
    const cleaned = rawText.replace(/\D/g, "");
    if (!cleaned) return;

    const nextDigits = [...digits];
    // Full 6-digit paste or OS one-time-code autofill always starts at cell 0.
    const effectiveStart = cleaned.length >= OTP_LENGTH ? 0 : startIndex;
    const slice = cleaned.slice(0, OTP_LENGTH - effectiveStart);

    for (let offset = 0; offset < slice.length; offset += 1) {
      nextDigits[effectiveStart + offset] = slice[offset] ?? "";
    }

    setDigits(nextDigits);
    setFormError(null);

    const joined = nextDigits.join("");
    if (joined.length === OTP_LENGTH && nextDigits.every((digit) => digit.length === 1)) {
      otpRefs.current[OTP_LENGTH - 1]?.focus();
      void verifyCode(joined);
      return;
    }

    const nextFocusIndex = Math.min(effectiveStart + slice.length, OTP_LENGTH - 1);
    otpRefs.current[nextFocusIndex]?.focus();
  };

  const handleDigitChange = (index: number, rawValue: string) => {
    const cleaned = rawValue.replace(/\D/g, "");

    if (!cleaned) {
      const nextDigits = [...digits];
      nextDigits[index] = "";
      setDigits(nextDigits);
      setFormError(null);
      return;
    }

    if (cleaned.length > 1) {
      applyDigitSequence(index, cleaned);
      return;
    }

    const nextDigits = [...digits];
    nextDigits[index] = cleaned;
    setDigits(nextDigits);
    setFormError(null);

    const joined = nextDigits.join("");
    if (joined.length === OTP_LENGTH && nextDigits.every((digit) => digit.length === 1)) {
      void verifyCode(joined);
      return;
    }

    if (index < OTP_LENGTH - 1) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace") {
      event.preventDefault();
      const nextDigits = [...digits];
      if (nextDigits[index]) {
        nextDigits[index] = "";
        setDigits(nextDigits);
        setFormError(null);
      } else if (index > 0) {
        nextDigits[index - 1] = "";
        setDigits(nextDigits);
        setFormError(null);
        otpRefs.current[index - 1]?.focus();
      }
      return;
    }

    if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      otpRefs.current[index - 1]?.focus();
      return;
    }

    if (event.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      event.preventDefault();
      otpRefs.current[index + 1]?.focus();
      return;
    }

    if (event.key === "Home") {
      event.preventDefault();
      otpRefs.current[0]?.focus();
      return;
    }

    if (event.key === "End") {
      event.preventDefault();
      otpRefs.current[OTP_LENGTH - 1]?.focus();
    }
  };

  const handleDigitPaste = (index: number, event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData("text");
    if (!pasted) return;
    event.preventDefault();
    applyDigitSequence(index, pasted);
  };

  const handleChangeEmail = () => {
    setFormError(null);
    setStatusMessage(null);
    setDigits([...EMPTY_DIGITS]);
    setStep("email");
  };

  const handleResend = () => {
    if (isResending || isVerifying || resendCooldown > 0) return;
    void requestCode(submittedEmail, { isResend: true });
  };

  const filledCount = digits.filter(Boolean).length;
  const isCodeComplete = filledCount === OTP_LENGTH;

  if (step === "verified") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="animate-order-filed mt-7 rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-5 dark:border-[var(--glass-tile-border)] dark:bg-[var(--glass-tile-bg)]"
      >
        <div className="flex items-center gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--fin-cash-bg)] text-[var(--positive)]">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[15px] font-semibold leading-snug text-[var(--ink)]">
              You’re in
            </p>
            <p className="mt-0.5 text-[13px] leading-snug text-[var(--ink-2)]">
              {verifiedMessage}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-6">
      {initialError === "auth_unconfigured" ? (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-[14px] border border-[var(--rule)] bg-[var(--fill-soft)] px-3.5 py-3 text-[13px] leading-[1.45] text-[var(--ink)]"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--fin-debt-ink)]"
            aria-hidden="true"
          />
          <span>
            Sign-in is temporarily unavailable — authentication is not configured in this
            environment yet. Please try again in a moment.
          </span>
        </div>
      ) : null}

      {step === "email" ? (
        <form
          key="email-step"
          onSubmit={handleEmailSubmit}
          noValidate
          className="flex flex-col gap-4"
        >
          <div>
            <label
              htmlFor={emailInputId}
              className="mb-1.5 block text-[13px] font-medium text-[var(--ink)]"
            >
              Email address
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
                aria-hidden="true"
              />
              <input
                ref={emailInputRef}
                id={emailInputId}
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="you@example.com"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (formError) setFormError(null);
                }}
                disabled={isSending}
                aria-invalid={Boolean(formError)}
                aria-describedby={formError ? emailErrorId : undefined}
                className={cn(
                  "lg-glass-input-dark h-[48px] w-full rounded-[12px] border bg-[var(--pane)] pl-10 pr-4 text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] transition-[border-color,box-shadow,background-color] duration-150 focus:bg-[var(--paper)] focus:outline-none focus:ring-2 focus:ring-[color-mix(in_srgb,var(--blue)_24%,transparent)] disabled:cursor-not-allowed disabled:opacity-60",
                  formError
                    ? "border-[var(--fin-risk)] focus:border-[var(--fin-risk)]"
                    : "border-[var(--line)] focus:border-[var(--ink)]",
                )}
              />
            </div>
          </div>

          {formError ? (
            <div
              id={emailErrorId}
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-3.5 py-2.5 text-[13px] leading-[1.45] text-[var(--fin-risk-ink)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={isSending}
            className={swissButtonClass("primary-lg", "w-full")}
          >
            {isSending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Sending 6-digit code…</span>
              </>
            ) : (
              <>
                <span>Continue with Email</span>
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
                  aria-hidden="true"
                />
              </>
            )}
          </button>

          <p className="flex items-start gap-2 pt-1 text-[12.5px] leading-[1.48] text-[var(--muted)]">
            <ShieldCheck
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--positive)]"
              aria-hidden="true"
            />
            <span>
              {returnTo !== DEFAULT_POST_LOGIN_PATH
                ? `New or returning — we’ll email a 6-digit code and return you to ${returnTo}.`
                : "We'll email you a 6-digit sign-in code — no password needed."}
            </span>
          </p>
        </form>
      ) : (
        <form
          key="code-step"
          onSubmit={handleVerifySubmit}
          noValidate
          className="animate-order-filed flex flex-col gap-4"
        >
          <div className="flex items-center justify-between gap-2 rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] px-3.5 py-2.5 dark:border-[var(--glass-tile-border)] dark:bg-[var(--glass-tile-bg)]">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-[var(--fill-soft)] text-[var(--ink-2)]">
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--muted)]">
                  6-digit code sent to
                </p>
                <p className="truncate text-[13.5px] font-medium text-[var(--ink)]">
                  {submittedEmail}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleChangeEmail}
              disabled={isVerifying}
              className="shrink-0 rounded-full px-2.5 py-1 text-[12.5px] font-medium text-[var(--ink-2)] transition-colors duration-150 hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)] disabled:opacity-50"
            >
              Change
            </button>
          </div>

          <fieldset className="border-0 p-0">
            <div className="mb-2.5 flex items-baseline justify-between gap-2">
              <legend className="text-[13px] font-medium text-[var(--ink)]">
                Enter your 6-digit code
              </legend>
              <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
                {filledCount}/{OTP_LENGTH}
              </span>
            </div>

            <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
              {digits.map((digit, index) => (
                <input
                  key={index}
                  ref={(node) => {
                    otpRefs.current[index] = node;
                  }}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete={index === 0 ? "one-time-code" : "off"}
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-label={`Digit ${index + 1} of ${OTP_LENGTH}`}
                  aria-invalid={Boolean(formError)}
                  aria-describedby={formError ? otpErrorId : undefined}
                  data-filled={digit ? "true" : undefined}
                  value={digit}
                  disabled={isVerifying}
                  onFocus={(event) => event.currentTarget.select()}
                  onChange={(event) => handleDigitChange(index, event.target.value)}
                  onKeyDown={(event) => handleDigitKeyDown(index, event)}
                  onPaste={(event) => handleDigitPaste(index, event)}
                  className={cn(
                    "lg-glass-input-dark h-[52px] min-w-0 w-full rounded-[12px] border text-center font-mono text-[22px] font-semibold tabular-nums text-[var(--ink)] transition-[border-color,box-shadow,background-color] duration-150 focus:bg-[var(--paper)] focus:outline-none focus:ring-2 focus:ring-[color-mix(in_srgb,var(--blue)_28%,transparent)] disabled:cursor-not-allowed disabled:opacity-60 sm:h-[56px]",
                    formError
                      ? "border-[var(--fin-risk)] bg-[var(--fin-risk-bg)]/45 focus:border-[var(--fin-risk)]"
                      : digit
                        ? "border-[var(--ink)] bg-[var(--paper)]"
                        : "border-[var(--line)] bg-[var(--pane)] focus:border-[var(--ink)]",
                  )}
                />
              ))}
            </div>
          </fieldset>

          {formError ? (
            <div
              id={otpErrorId}
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-3.5 py-2.5 text-[13px] leading-[1.45] text-[var(--fin-risk-ink)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={!isCodeComplete || isVerifying}
            className={swissButtonClass("primary-lg", "w-full")}
          >
            {isVerifying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Verifying code…</span>
              </>
            ) : (
              <>
                <span>Verify &amp; continue</span>
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
                  aria-hidden="true"
                />
              </>
            )}
          </button>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[12.5px] leading-[1.45] text-[var(--muted)]">
            <span aria-live="polite" className="min-w-0">
              {statusMessage ?? "Tip: paste all 6 digits directly into the first box."}
            </span>
            <button
              type="button"
              onClick={handleResend}
              disabled={resendCooldown > 0 || isResending || isVerifying}
              className="inline-flex shrink-0 items-center gap-1.5 font-medium text-[var(--ink)] tabular-nums transition-colors duration-150 hover:text-[var(--blue)] disabled:cursor-not-allowed disabled:text-[var(--muted)]"
            >
              <RotateCw
                className={cn("h-3.5 w-3.5", isResending && "animate-spin")}
                aria-hidden="true"
              />
              {isResending ? (
                <span>Sending…</span>
              ) : resendCooldown > 0 ? (
                <span>Resend in {resendCooldown}s</span>
              ) : (
                <span>Resend code</span>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
