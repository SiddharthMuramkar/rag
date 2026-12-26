"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { LOGIN } from "@/copy/landing";
import { sanitizeReturnTo } from "@/lib/auth/config";
import type { LoginErrorCode } from "@/lib/auth/googleOAuth";

interface GoogleSignInResponse {
  ok?: boolean;
  url?: string;
  code?: string;
  message?: string;
}

function defaultNavigate(url: string) {
  window.location.assign(url);
}

const LOGIN_ERROR_ALIASES: Readonly<Record<string, LoginErrorCode>> = {
  auth_unconfigured: "auth_unconfigured",
  oauth_cancelled: "oauth_cancelled",
  access_denied: "oauth_cancelled",
  session_expired: "session_expired",
  missing_pkce_cookie: "session_expired",
  oauth_state_mismatch: "session_expired",
  oauth_failed: "oauth_failed",
  auth_failed: "auth_failed",
};

/**
 * Plain-English text for a sign-in error code (from the URL or the sign-in API).
 * Server-provided messages are never shown: they can name internal services.
 */
export function plainLoginError(
  code: string | null | undefined,
  fallback: LoginErrorCode = "auth_failed",
): string | null {
  const normalized = code?.trim().toLowerCase();
  if (!normalized) return null;
  return LOGIN.errors[LOGIN_ERROR_ALIASES[normalized] ?? fallback];
}

export function GoogleLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={18}
      height={18}
      aria-hidden="true"
      data-testid="google-logo"
      className={className}
    >
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export interface LoginCardActionsProps {
  returnTo?: string | null;
  error?: string | null;
  onNavigate?: (url: string) => void;
}

export function LoginCardActions({
  returnTo: rawReturnTo,
  error,
  onNavigate = defaultNavigate,
}: LoginCardActionsProps) {
  const returnTo = sanitizeReturnTo(rawReturnTo);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [errorOverride, setErrorOverride] = useState<{
    forInitialError: string | null | undefined;
    message: string | null;
  } | null>(null);
  const inFlightRef = useRef(false);

  const activeError =
    errorOverride && errorOverride.forInitialError === error
      ? errorOverride.message
      : plainLoginError(error);

  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        inFlightRef.current = false;
        setIsRedirecting(false);
      }
    };
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, []);

  const handleGoogleSignIn = async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setIsRedirecting(true);
    setErrorOverride({ forInitialError: error, message: null });

    try {
      const response = await fetch("/api/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ returnTo }),
      });

      let payload: GoogleSignInResponse = {};
      try {
        payload = (await response.json()) as GoogleSignInResponse;
      } catch {
        payload = {};
      }

      if (!response.ok || !payload.ok || typeof payload.url !== "string" || !payload.url) {
        inFlightRef.current = false;
        setIsRedirecting(false);
        setErrorOverride({
          forInitialError: error,
          message:
            payload.code === "auth_unconfigured"
              ? LOGIN.errors.auth_unconfigured
              : LOGIN.errors.oauth_failed,
        });
        return;
      }

      onNavigate(payload.url);
    } catch {
      inFlightRef.current = false;
      setIsRedirecting(false);
      setErrorOverride({
        forInitialError: error,
        message: LOGIN.errors.network,
      });
    }
  };

  return (
    <div className="mt-7 flex w-full flex-col gap-4">
      {activeError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-3.5 py-3 text-left text-[13px] leading-[1.45] text-[var(--fin-risk-ink)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{activeError}</span>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => void handleGoogleSignIn()}
        disabled={isRedirecting}
        aria-busy={isRedirecting}
        className="lg-btn-glass h-[46px] w-full gap-2.5 px-6 text-[15px] font-medium leading-none tracking-[-0.006em] text-[var(--ink)]"
      >
        {isRedirecting ? (
          <>
            <Loader2
              className="h-[18px] w-[18px] text-[var(--muted)] motion-safe:animate-spin"
              aria-hidden="true"
            />
            <span>{LOGIN.redirecting}</span>
          </>
        ) : (
          <>
            <GoogleLogo className="h-[18px] w-[18px] shrink-0" />
            <span>{LOGIN.google}</span>
          </>
        )}
      </button>
    </div>
  );
}
