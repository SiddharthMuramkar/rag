export const DEFAULT_POST_LOGIN_PATH = "/learn";

export const OFFLINE_MOCK_COOKIE_NAME = "diversified_offline_mock";
/** Cookie value set while signed in in offline mock mode. */
export const OFFLINE_MOCK_SIGNED_IN_VALUE = "1";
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
 * Extract all values for `name` from a raw Cookie header or document.cookie string.
 */
export function parseCookieValues(cookieHeader: string | null | undefined, name: string): string[] {
  if (!cookieHeader) return [];
  const values: string[] = [];
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator !== -1 && part.slice(0, separator).trim() === name) {
      values.push(part.slice(separator + 1).trim());
    }
  }
  return values;
}

/**
 * Fail closed: if any offline-mock cookie is present with a value other than "1"
 * (including "0", empty, malformed, or duplicate "1; 0"), treat the learner as signed out.
 */
export function isOfflineMockSignedOutValues(values: readonly string[]): boolean {
  return values.some((val) => val !== OFFLINE_MOCK_SIGNED_IN_VALUE);
}

/**
 * Unsigned learner id the BFF sends in local offline mode. The mock learner, while signed in
 * (mock cookie absent or strictly "1", matching proxy.ts and session.ts), is a named learner;
 * otherwise the request is the backend's anonymous offline learner.
 */
export function resolveOfflineLearnerId(
  mockCookieValue: string | readonly string[] | undefined,
): string {
  const mockUser = getOfflineMockUser();
  if (!mockUser) return OFFLINE_ANONYMOUS_LEARNER_ID;
  if (mockCookieValue === undefined) return mockUser.id;
  if (Array.isArray(mockCookieValue)) {
    return isOfflineMockSignedOutValues(mockCookieValue)
      ? OFFLINE_ANONYMOUS_LEARNER_ID
      : mockUser.id;
  }
  return mockCookieValue === OFFLINE_MOCK_SIGNED_IN_VALUE
    ? mockUser.id
    : OFFLINE_ANONYMOUS_LEARNER_ID;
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

/** The few people named in RAGBOT_MAINTAINER_IDS. Only they can open the checking pages under /dev. */
export function isMaintainer(userId: string | null | undefined): boolean {
  const named = (process.env.RAGBOT_MAINTAINER_IDS ?? "").split(",").map((id) => id.trim()).filter(Boolean);
  return Boolean(userId) && named.includes(userId as string);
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
 * Rejects protocol-relative URLs (//evil.com), dot-segment normalization into //host,
 * backslashes (/\evil), and all ASCII control chars.
 */
export function sanitizeReturnTo(raw: string | null | undefined): string {
  if (!raw) return DEFAULT_POST_LOGIN_PATH;
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed.includes("\\") ||
    /[\x00-\x1f\x7f]/.test(trimmed)
  ) {
    return DEFAULT_POST_LOGIN_PATH;
  }

  try {
    const parsed = new URL(trimmed, "http://diversified.local");
    if (
      parsed.origin !== "http://diversified.local" ||
      !parsed.pathname.startsWith("/") ||
      parsed.pathname.startsWith("//") ||
      parsed.pathname.startsWith("/\\") ||
      isAuthLoopPath(parsed.pathname)
    ) {
      return DEFAULT_POST_LOGIN_PATH;
    }
    const candidate = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    const verified = new URL(candidate, "http://diversified.local");
    if (
      verified.origin !== "http://diversified.local" ||
      verified.pathname.startsWith("//") ||
      isAuthLoopPath(verified.pathname)
    ) {
      return DEFAULT_POST_LOGIN_PATH;
    }
    return candidate;
  } catch {
    return DEFAULT_POST_LOGIN_PATH;
  }
}

/**
 * Resolve a sanitized returnTo path against requestUrl and guarantee origin equality.
 */
export function resolveSameOriginRedirect(
  rawReturnTo: string | null | undefined,
  requestUrl: string,
): URL {
  const base = new URL(requestUrl);
  const candidate = sanitizeReturnTo(rawReturnTo);
  const destination = new URL(candidate, base);
  if (destination.origin !== base.origin) {
    return new URL(DEFAULT_POST_LOGIN_PATH, base);
  }
  return destination;
}
