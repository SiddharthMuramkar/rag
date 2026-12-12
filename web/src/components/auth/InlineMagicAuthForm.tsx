"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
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
  showInitialError = true,
  onNavigate = defaultNavigate,
}: {
  returnTo?: string | null;
  error?: string | null;
  showInitialError?: boolean;
  onNavigate?: (url: string) => void;
}) {
  const returnTo = sanitizeReturnTo(rawReturnTo);
  const emailInputId = useId();
  const emailErrorId = useId();
  const otpErrorId = useId();

  const [step, setStep] = useState<AuthStep>("email");
  const [email, setEmail] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [code, setCode] = useState("");
  const [otpFocused, setOtpFocused] = useState(false);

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
  const otpInputRef = useRef<HTMLInputElement | null>(null);
  const codeRef = useRef("");
  const verifyInFlightRef = useRef(false);

  useEffect(() => {
    codeRef.current = code;
  }, [code]);

  // Move focus cleanly when switching between Email and 6-digit OTP steps.
  useEffect(() => {
    if (step === "code") {
      otpInputRef.current?.focus();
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
          navigateToStudio(payload.redirectTo, "Ready — opening your lessons…");
          return;
        }

        setSubmittedEmail(normalized);
        codeRef.current = "";
        setCode("");
        setResendCooldown(RESEND_COOLDOWN_SECONDS);

        if (isResend) {
          setStatusMessage("Fresh 6-digit code sent. Check your inbox.");
          otpInputRef.current?.focus();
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
    void verifyCode(code);
  };

  const syncOtpValue = useCallback(
    (rawValue: string) => {
      const cleaned = rawValue.replace(/\D/g, "").slice(0, OTP_LENGTH);
      if (cleaned === codeRef.current) return;
      codeRef.current = cleaned;
      setCode(cleaned);
      setFormError(null);
      if (cleaned.length === OTP_LENGTH) {
        void verifyCode(cleaned);
      }
    },
    [verifyCode],
  );

  const handleOtpPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData("text");
    if (!pasted) return;
    event.preventDefault();
    syncOtpValue(pasted);
  };

  const handleChangeEmail = () => {
    setFormError(null);
    setStatusMessage(null);
    codeRef.current = "";
    setCode("");
    setStep("email");
  };

  const handleResend = () => {
    if (isResending || isVerifying || resendCooldown > 0) return;
    void requestCode(submittedEmail, { isResend: true });
  };

  const filledCount = code.length;
  const isCodeComplete = filledCount === OTP_LENGTH;

  if (step === "verified") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="animate-order-filed mt-6 rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-5"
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
    <div className="mt-5">
      {showInitialError && initialError === "auth_unconfigured" ? (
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
                enterKeyHint="send"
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
                  "h-[48px] w-full rounded-[12px] border bg-[var(--pane)] pl-10 pr-4 text-[16px] text-[var(--ink)] placeholder:text-[var(--muted)] transition-[border-color,box-shadow,background-color] duration-150 focus:bg-[var(--paper)] focus:outline-none focus:ring-2 focus:ring-[color-mix(in_srgb,var(--blue)_24%,transparent)] disabled:cursor-not-allowed disabled:opacity-60",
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
            className={swissButtonClass("primary-lg", "min-h-[46px] w-full")}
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
          <div className="flex items-center justify-between gap-2 rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] px-3.5 py-2">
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
              className="inline-flex min-h-[44px] shrink-0 items-center rounded-full px-3 text-[12.5px] font-medium text-[var(--ink-2)] transition-colors duration-150 hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)] disabled:opacity-50"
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

            {/* Single transparent overlay input guarantees reliable iOS QuickType Mail AutoFill */}
            <div className="relative">
              <input
                ref={otpInputRef}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="one-time-code"
                maxLength={OTP_LENGTH}
                enterKeyHint="done"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-label="Enter 6-digit verification code"
                aria-invalid={Boolean(formError)}
                aria-describedby={formError ? otpErrorId : undefined}
                value={code}
                disabled={isVerifying}
                onFocus={() => setOtpFocused(true)}
                onBlur={() => setOtpFocused(false)}
                onChange={(event) => syncOtpValue(event.target.value)}
                onInput={(event) => syncOtpValue(event.currentTarget.value)}
                onPaste={handleOtpPaste}
                className="absolute inset-0 z-10 h-full w-full cursor-text opacity-0 text-[16px] tracking-[1em] caret-transparent disabled:cursor-not-allowed"
              />
              <div aria-hidden="true" className="grid grid-cols-6 gap-2 sm:gap-2.5">
                {Array.from({ length: OTP_LENGTH }, (_, index) => {
                  const digit = code[index] ?? "";
                  const isActive =
                    otpFocused && index === Math.min(code.length, OTP_LENGTH - 1);
                  return (
                    <div
                      key={index}
                      data-testid={`otp-cell-${index}`}
                      className={cn(
                        "flex min-h-[52px] items-center justify-center rounded-[12px] border font-mono text-[22px] font-semibold tabular-nums text-[var(--ink)] transition-[border-color,box-shadow,background-color] duration-150 sm:min-h-[56px]",
                        isVerifying && "opacity-60",
                        formError
                          ? "border-[var(--fin-risk)] bg-[var(--fin-risk-bg)]/45"
                          : isActive
                            ? "border-[var(--ink)] bg-[var(--paper)] ring-2 ring-[color-mix(in_srgb,var(--blue)_28%,transparent)]"
                            : digit
                              ? "border-[var(--ink)] bg-[var(--paper)]"
                              : "border-[var(--line)] bg-[var(--pane)]",
                      )}
                    >
                      {digit}
                    </div>
                  );
                })}
              </div>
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
            className={swissButtonClass("primary-lg", "min-h-[46px] w-full")}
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
              {statusMessage ?? "Tip: tap or paste your 6-digit code from email."}
            </span>
            <button
              type="button"
              onClick={handleResend}
              disabled={resendCooldown > 0 || isResending || isVerifying}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 font-medium text-[var(--ink)] tabular-nums transition-colors duration-150 hover:text-[var(--blue)] disabled:cursor-not-allowed disabled:text-[var(--muted)]"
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
