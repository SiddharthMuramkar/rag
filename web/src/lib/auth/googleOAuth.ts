export const GOOGLE_OAUTH_PROVIDER = "GoogleOAuth" as const;
export const APPLE_OAUTH_PROVIDER = "AppleOAuth" as const;

export type OAuthProvider = typeof GOOGLE_OAUTH_PROVIDER | typeof APPLE_OAUTH_PROVIDER;

export type LoginErrorCode =
  | "auth_unconfigured"
  | "oauth_cancelled"
  | "session_expired"
  | "oauth_failed"
  | "auth_failed";

export const FRIENDLY_LOGIN_ERRORS: Readonly<Record<LoginErrorCode, string>> = Object.freeze({
  auth_unconfigured:
    "Sign-in is temporarily unavailable — authentication is not configured in this environment yet. Please try again in a moment.",
  oauth_cancelled:
    "Apple or Google sign-in was canceled. Choose an option below whenever you’re ready to try again.",
  session_expired:
    "Your sign-in session expired before it could finish. Please try signing in again.",
  oauth_failed:
    "We couldn’t start Google sign-in or Apple sign-in right now. Please try again in a moment.",
  auth_failed:
    "We couldn’t complete your sign-in. Please try again.",
});

const INTERNAL_AUTH_COPY_RE = /\bWORKOS_[A-Z0-9_]+\b|\bWorkOS\b|\bAuthKit\b/i;

export function parseOAuthProvider(raw: string | null | undefined): OAuthProvider | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  if (trimmed === GOOGLE_OAUTH_PROVIDER || trimmed === "google") {
    return GOOGLE_OAUTH_PROVIDER;
  }
  if (trimmed === APPLE_OAUTH_PROVIDER || trimmed === "apple") {
    return APPLE_OAUTH_PROVIDER;
  }
  return undefined;
}

export function getProviderOAuthErrorMessage(
  code: "oauth_cancelled" | "oauth_failed",
  provider?: OAuthProvider,
): string {
  if (provider === APPLE_OAUTH_PROVIDER) {
    return code === "oauth_cancelled"
      ? "Apple sign-in was canceled. Choose an option below whenever you’re ready to try again."
      : "We couldn’t start Apple sign-in right now. Please try again in a moment.";
  }
  if (provider === GOOGLE_OAUTH_PROVIDER) {
    return code === "oauth_cancelled"
      ? "Google sign-in was canceled. Choose an option below whenever you’re ready to try again."
      : "We couldn’t start Google sign-in right now. Please try again in a moment.";
  }
  return FRIENDLY_LOGIN_ERRORS[code];
}

/**
 * Rewrites a WorkOS User Management authorization URL (carrying AuthKit's sealed PKCE state)
 * to launch the specified OAuth provider directly.
 */
export function buildWorkosProviderAuthorizationUrl(
  authorizationUrl: string,
  provider: OAuthProvider,
): string {
  const url = new URL(authorizationUrl);
  url.searchParams.set("provider", provider);
  // WorkOS only permits `screen_hint` for the hosted `authkit` provider.
  url.searchParams.delete("screen_hint");
  return url.toString();
}

export function getFriendlyLoginErrorMessage(error: string | null | undefined): string | null {
  const normalized = error?.trim().toLowerCase();
  if (!normalized) return null;

  switch (normalized) {
    case "auth_unconfigured":
      return FRIENDLY_LOGIN_ERRORS.auth_unconfigured;
    case "oauth_cancelled":
    case "access_denied":
      return FRIENDLY_LOGIN_ERRORS.oauth_cancelled;
    case "session_expired":
    case "missing_pkce_cookie":
    case "oauth_state_mismatch":
      return FRIENDLY_LOGIN_ERRORS.session_expired;
    case "oauth_failed":
      return FRIENDLY_LOGIN_ERRORS.oauth_failed;
    case "auth_failed":
    default:
      return FRIENDLY_LOGIN_ERRORS.auth_failed;
  }
}

export function mapCallbackErrorCode(
  error: unknown,
  oauthErrorParam?: string | null,
): LoginErrorCode {
  const normalizedParam = oauthErrorParam?.trim().toLowerCase();
  if (normalizedParam) {
    return normalizedParam === "access_denied" ? "oauth_cancelled" : "oauth_failed";
  }

  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (code === "missing_pkce_cookie" || code === "oauth_state_mismatch") {
      return "session_expired";
    }
  }

  return "auth_failed";
}

export function sanitizeClientAuthMessage(
  message: string | undefined,
  fallback: string,
): string {
  const trimmed = message?.trim();
  if (!trimmed || INTERNAL_AUTH_COPY_RE.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}
