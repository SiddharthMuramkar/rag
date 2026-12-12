"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { sanitizeReturnTo } from "@/lib/auth/config";
import {
  APPLE_OAUTH_PROVIDER,
  FRIENDLY_LOGIN_ERRORS,
  getFriendlyLoginErrorMessage,
  getProviderOAuthErrorMessage,
  GOOGLE_OAUTH_PROVIDER,
  sanitizeClientAuthMessage,
} from "@/lib/auth/googleOAuth";
import { useIosBridge } from "@/lib/ios/useIosBridge";

interface OAuthStartResponse {
  ok?: boolean;
  url?: string;
  code?: string;
  message?: string;
}

type ActiveProvider = "apple" | "google";

function defaultNavigate(url: string) {
  window.location.assign(url);
}

export function AppleLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={18}
      height={18}
      fill="currentColor"
      aria-hidden="true"
      data-testid="apple-logo"
      className={className}
    >
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
  );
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
  const { isNative, bridge } = useIosBridge();
  const returnTo = sanitizeReturnTo(rawReturnTo);
  const [redirectingProvider, setRedirectingProvider] = useState<ActiveProvider | null>(null);
  const [errorOverride, setErrorOverride] = useState<{
    forInitialError: string | null | undefined;
    message: string | null;
  } | null>(null);
  const inFlightRef = useRef(false);

  const isRedirecting = redirectingProvider !== null;

  const activeError =
    errorOverride && errorOverride.forInitialError === error
      ? errorOverride.message
      : getFriendlyLoginErrorMessage(error);

  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        inFlightRef.current = false;
        setRedirectingProvider(null);
      }
    };
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, []);

  const handleOAuthSignIn = async (provider: ActiveProvider) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setRedirectingProvider(provider);
    setErrorOverride({ forInitialError: error, message: null });

    const oauthProvider =
      provider === "apple" ? APPLE_OAUTH_PROVIDER : GOOGLE_OAUTH_PROVIDER;
    const defaultFallbackMessage =
      provider === "apple"
        ? getProviderOAuthErrorMessage("oauth_failed", APPLE_OAUTH_PROVIDER)
        : FRIENDLY_LOGIN_ERRORS.oauth_failed;

    if (isNative) {
      try {
        const result = await bridge.auth.signIn({ provider, returnTo });
        if (!result.ok) {
          inFlightRef.current = false;
          setRedirectingProvider(null);
          const message =
            result.error.code === "user_cancelled"
              ? getProviderOAuthErrorMessage("oauth_cancelled", oauthProvider)
              : sanitizeClientAuthMessage(result.error.message, defaultFallbackMessage);
          setErrorOverride({ forInitialError: error, message });
          return;
        }
        onNavigate(sanitizeReturnTo(result.data.redirectTo ?? returnTo));
        return;
      } catch {
        inFlightRef.current = false;
        setRedirectingProvider(null);
        setErrorOverride({
          forInitialError: error,
          message: "We couldn’t reach the sign-in service. Check your connection and try again.",
        });
        return;
      }
    }

    const endpoint = provider === "apple" ? "/api/auth/apple" : "/api/auth/google";

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ returnTo }),
      });

      let payload: OAuthStartResponse = {};
      try {
        payload = (await response.json()) as OAuthStartResponse;
      } catch {
        payload = {};
      }

      if (!response.ok || !payload.ok || typeof payload.url !== "string" || !payload.url) {
        inFlightRef.current = false;
        setRedirectingProvider(null);
        setErrorOverride({
          forInitialError: error,
          message: sanitizeClientAuthMessage(payload.message, defaultFallbackMessage),
        });
        return;
      }

      onNavigate(payload.url);
    } catch {
      inFlightRef.current = false;
      setRedirectingProvider(null);
      setErrorOverride({
        forInitialError: error,
        message: "We couldn’t reach the sign-in service. Check your connection and try again.",
      });
    }
  };

  return (
    <div className="mt-7 flex w-full flex-col gap-3">
      {activeError ? (
        <div
          role="alert"
          className="mb-1 flex items-start gap-2.5 rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-3.5 py-3 text-left text-[13px] leading-[1.45] text-[var(--fin-risk-ink)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{activeError}</span>
        </div>
      ) : null}

      {/* Apple App Store Guideline 4.8: Sign in with Apple above Google, equal prominence >= 46px */}
      <button
        type="button"
        onClick={() => void handleOAuthSignIn("apple")}
        disabled={isRedirecting}
        aria-busy={redirectingProvider === "apple"}
        className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-full bg-[var(--ink)] px-6 text-[15px] font-medium leading-none tracking-[-0.014em] text-[var(--paper)] transition-opacity duration-150 hover:opacity-90 active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {redirectingProvider === "apple" ? (
          <>
            <Loader2 className="h-[18px] w-[18px] animate-spin opacity-80" aria-hidden="true" />
            <span>Redirecting to Apple…</span>
          </>
        ) : (
          <>
            <AppleLogo className="h-[18px] w-[18px] shrink-0" />
            <span>Continue with Apple</span>
          </>
        )}
      </button>

      <button
        type="button"
        onClick={() => void handleOAuthSignIn("google")}
        disabled={isRedirecting}
        aria-busy={redirectingProvider === "google"}
        className="lg-btn-glass min-h-[46px] w-full gap-2.5 px-6 text-[15px] font-medium leading-none tracking-[-0.014em] text-[var(--ink)]"
      >
        {redirectingProvider === "google" ? (
          <>
            <Loader2
              className="h-[18px] w-[18px] animate-spin text-[var(--muted)]"
              aria-hidden="true"
            />
            <span>Redirecting to Google…</span>
          </>
        ) : (
          <>
            <GoogleLogo className="h-[18px] w-[18px] shrink-0" />
            <span>Continue with Google</span>
          </>
        )}
      </button>
    </div>
  );
}
