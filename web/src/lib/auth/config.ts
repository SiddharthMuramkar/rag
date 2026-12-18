export const DEFAULT_POST_LOGIN_PATH = "/learn";

export const OFFLINE_MOCK_COOKIE_NAME = "diversified_offline_mock";
/** Cookie value set by "Sign out" in offline mock mode; visiting /login signs back in. */
export const OFFLINE_MOCK_SIGNED_OUT_VALUE = "0";
export const OFFLINE_MOCK_SESSION_PATH = "/api/auth/offline-mock";

export interface OfflineMockUser {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
}

/**
 * The backend's anonymous learner in local offline mode (api/identity.py DEFAULT_OFFLINE_USER_ID).
 * It is never a signed-in learner: the backend refuses it where sign-in is required, e.g. History.
 */
export const OFFLINE_ANONYMOUS_LEARNER_ID = "offline-learner";

/** The signed-in offline mock learner. Its id must differ from OFFLINE_ANONYMOUS_LEARNER_ID. */
export const OFFLINE_MOCK_USER: Readonly<OfflineMockUser> = Object.freeze({
  id: "offline-mock-learner",
  email: "alex@example.com",
  firstName: "Alex",
  lastName: "Learner",
});

const AUTH_LOOP_PATHS = ["/login", "/sign-in", "/sign-up", "/auth/callback", "/api/auth"] as const;
const VERCEL_PREVIEW_HOST_RE = /^ragbot-[a-z0-9-]+\.vercel\.app$/i;

export function resolvePreviewOrigin(hostHeader: string | null | undefined): string | null {
  if (process.env.VERCEL_ENV !== "preview" || !hostHeader) return null;
  const host = hostHeader.split(",")[0]?.trim().toLowerCase() ?? "";
  if (!VERCEL_PREVIEW_HOST_RE.test(host)) return null;
  return `https://${host}`;
}

export function resolvePreviewRedirectUri(
  hostHeader: string | null | undefined,
): string | undefined {
  const origin = resolvePreviewOrigin(hostHeader);
  return origin ? `${origin}/auth/callback` : undefined;
}

export function isOfflineAuthBypassEnabled(): boolean {
  return (
    process.env.RAGBOT_OFFLINE === "1" &&
    process.env.VERCEL_ENV !== "production" &&
    process.env.VERCEL_ENV !== "preview"
  );
}

/**
 * Offline-ONLY E2E test hook for exercising signed-in quiet chrome without WorkOS credentials.
 * CRITICAL INVARIANT: MUST ONLY activate when BOTH RAGBOT_OFFLINE === "1" AND
 * RAGBOT_OFFLINE_MOCK_USER === "1". In production or standard offline mode this returns false.
 */
export function isOfflineMockUserEnabled(): boolean {
  return (
    isOfflineAuthBypassEnabled() && process.env.RAGBOT_OFFLINE_MOCK_USER === "1"
  );
}

export function getOfflineMockUser(): OfflineMockUser | null {
  return isOfflineMockUserEnabled() ? { ...OFFLINE_MOCK_USER } : null;
}

/**
 * Unsigned learner id the BFF sends in local offline mode. The mock learner, while signed in
 * (mock cookie absent or "1", matching proxy.ts), is a named learner; otherwise the request is
 * the backend's anonymous offline learner.
 */
export function resolveOfflineLearnerId(mockCookieValue: string | undefined): string {
  const mockUser = getOfflineMockUser();
  if (mockUser && mockCookieValue !== OFFLINE_MOCK_SIGNED_OUT_VALUE) return mockUser.id;
  return OFFLINE_ANONYMOUS_LEARNER_ID;
}

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function isWorkosAuthConfigured(): boolean {
  const clientId = process.env.WORKOS_CLIENT_ID?.trim() ?? "";
  const cookiePassword = process.env.WORKOS_COOKIE_PASSWORD?.trim() ?? "";
  const redirectUri = process.env.NEXT_PUBLIC_WORKOS_REDIRECT_URI?.trim() ?? "";
  return Boolean(clientId && cookiePassword.length >= 32 && isHttpUrl(redirectUri));
}

export function hasWorkosApiKey(): boolean {
  return Boolean(process.env.WORKOS_API_KEY?.trim());
}

export function isInlineMagicAuthConfigured(): boolean {
  return isWorkosAuthConfigured() && hasWorkosApiKey();
}

export function isAuthEnforced(): boolean {
  return !isOfflineAuthBypassEnabled();
}

function isAuthLoopPath(pathname: string): boolean {
  const normalized = pathname.toLowerCase();
  return AUTH_LOOP_PATHS.some(
    (blocked) => normalized === blocked || normalized.startsWith(`${blocked}/`),
  );
}

/**
 * Accepts only same-origin relative paths and blocks redirect loops into auth routes.
 * Rejects protocol-relative URLs (//evil.com), backslashes (/\evil), and control chars.
 */
export function sanitizeReturnTo(raw: string | null | undefined): string {
  if (!raw) return DEFAULT_POST_LOGIN_PATH;
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    /[\r\n\0]/.test(trimmed)
  ) {
    return DEFAULT_POST_LOGIN_PATH;
  }

  try {
    const parsed = new URL(trimmed, "http://diversified.local");
    if (parsed.origin !== "http://diversified.local" || isAuthLoopPath(parsed.pathname)) {
      return DEFAULT_POST_LOGIN_PATH;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return DEFAULT_POST_LOGIN_PATH;
  }
}
