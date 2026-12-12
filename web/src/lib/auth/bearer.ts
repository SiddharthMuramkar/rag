import { createPublicKey, verify, type JsonWebKey } from "node:crypto";

export const JWKS_CACHE_TTL_MS = 15 * 60 * 1000;
const CLOCK_SKEW_SECONDS = 30;
const SUPPORTED_ALGS = new Set(["RS256", "ES256", "EdDSA"] as const);
type SupportedAlg = "RS256" | "ES256" | "EdDSA";

export interface VerifiedBearerSession {
  userId: string;
  sessionId: string | null;
  exp: number;
  iss: string;
}

export interface VerifyBearerOptions {
  clientId?: string;
  issuer?: string | string[];
  nowSeconds?: number;
  fetchFn?: typeof fetch;
}

interface JwkEntry extends JsonWebKey {
  kid?: string;
  kty: string;
  alg?: string;
  use?: string;
}

interface JwksCacheEntry {
  keys: JwkEntry[];
  fetchedAtMs: number;
}

const jwksCache = new Map<string, JwksCacheEntry>();

function decodeBase64UrlJson<T>(segment: string): T | null {
  if (!segment || !/^[A-Za-z0-9_-]+$/.test(segment)) return null;
  try {
    const raw = Buffer.from(segment, "base64url").toString("utf8");
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as T;
  } catch {
    return null;
  }
}

/** Extracts a 3-segment JWT from an `Authorization: Bearer <token>` header or raw token. */
export function extractBearerToken(
  authorizationHeader: string | null | undefined,
): string | null {
  if (!authorizationHeader) return null;
  const trimmed = authorizationHeader.trim();
  if (!trimmed) return null;

  const match = /^Bearer\s+(\S+)$/i.exec(trimmed);
  if (!match) return null;
  const token = match[1]!;
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
    return null;
  }
  return token;
}

/** Reads the unverified `exp` Unix epoch seconds claim from a JWT (used only for client metadata). */
export function parseJwtExpiryEpoch(token: string | null | undefined): number | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const payload = decodeBase64UrlJson<{ exp?: unknown }>(parts[1]!);
  return typeof payload?.exp === "number" && Number.isFinite(payload.exp)
    ? Math.floor(payload.exp)
    : null;
}

export function getWorkosJwksUrl(clientId: string): string {
  const override = process.env.WORKOS_JWKS_URL?.trim();
  if (override) return override;
  const host = (process.env.WORKOS_API_HOSTNAME?.trim() || "api.workos.com").replace(
    /^https?:\/\//i,
    "",
  );
  return `https://${host}/sso/jwks/${encodeURIComponent(clientId)}`;
}

function isAllowedIssuer(
  iss: string,
  clientId: string,
  explicitIssuer?: string | string[],
): boolean {
  const configured =
    explicitIssuer !== undefined
      ? Array.isArray(explicitIssuer)
        ? explicitIssuer
        : [explicitIssuer]
      : (process.env.WORKOS_ISSUER ?? "")
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean);

  if (configured.length > 0) {
    return configured.includes(iss);
  }

  let parsed: URL;
  try {
    parsed = new URL(iss);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;

  const customHost = process.env.WORKOS_API_HOSTNAME?.trim()
    ?.replace(/^https?:\/\//i, "")
    .toLowerCase();
  const hostname = parsed.hostname.toLowerCase();

  if (hostname === "api.workos.com" || (customHost && hostname === customHost)) {
    const pathname = parsed.pathname.replace(/\/+$/, "");
    return (
      pathname === `/user_management/${clientId}` ||
      pathname === "" ||
      pathname.startsWith("/user_management/")
    );
  }
  return false;
}

async function fetchJwks(
  jwksUrl: string,
  fetchFn: typeof fetch,
  forceRefresh: boolean,
): Promise<JwkEntry[]> {
  const nowMs = Date.now();
  const cached = jwksCache.get(jwksUrl);
  if (!forceRefresh && cached && nowMs - cached.fetchedAtMs < JWKS_CACHE_TTL_MS) {
    return cached.keys;
  }

  const response = await fetchFn(jwksUrl, {
    method: "GET",
    headers: { accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`JWKS fetch failed (${response.status})`);
  }

  const body = (await response.json()) as { keys?: unknown };
  if (!body || !Array.isArray(body.keys)) {
    throw new Error("Malformed JWKS payload");
  }

  const keys = body.keys.filter(
    (entry): entry is JwkEntry =>
      Boolean(entry) &&
      typeof entry === "object" &&
      typeof (entry as Record<string, unknown>).kty === "string",
  );
  jwksCache.set(jwksUrl, { keys, fetchedAtMs: nowMs });
  return keys;
}

function keyMatchesAlgorithm(jwk: JwkEntry, alg: SupportedAlg): boolean {
  if (jwk.use && jwk.use !== "sig") return false;
  if (jwk.alg && jwk.alg !== alg) return false;
  if (alg === "RS256") return jwk.kty === "RSA";
  if (alg === "ES256") return jwk.kty === "EC";
  return jwk.kty === "OKP";
}

function selectJwk(keys: JwkEntry[], kid: string | undefined, alg: SupportedAlg): JwkEntry | null {
  const compatible = keys.filter((jwk) => keyMatchesAlgorithm(jwk, alg));
  if (kid) {
    return compatible.find((jwk) => jwk.kid === kid) ?? null;
  }
  return compatible.length === 1 ? compatible[0]! : null;
}

function verifySignature(
  alg: SupportedAlg,
  signingInput: Buffer,
  signature: Buffer,
  jwk: JwkEntry,
): boolean {
  const publicKey = createPublicKey({ key: jwk, format: "jwk" });
  if (alg === "RS256") {
    return verify("sha256", signingInput, publicKey, signature);
  }
  if (alg === "ES256") {
    return verify("sha256", signingInput, { key: publicKey, dsaEncoding: "ieee-p1363" }, signature);
  }
  return verify(null, signingInput, publicKey, signature);
}

/**
 * Verifies a WorkOS AuthKit `Authorization: Bearer <jwt>` access token against the
 * WorkOS JWKS endpoint using Node 24 built-in `node:crypto` (zero external dependencies).
 *
 * Returns `{ userId, sessionId, exp, iss }` on success, or `null` for any missing/invalid token.
 */
export async function verifyWorkosBearerToken(
  input: Request | string | null | undefined,
  options: VerifyBearerOptions = {},
): Promise<VerifiedBearerSession | null> {
  const rawHeader =
    typeof input === "string"
      ? input
      : input && typeof input === "object" && "headers" in input
        ? input.headers.get("authorization")
        : null;

  const token = extractBearerToken(rawHeader);
  if (!token) return null;

  const clientId = (options.clientId ?? process.env.WORKOS_CLIENT_ID)?.trim();
  if (!clientId) return null;

  const [headerB64, payloadB64, signatureB64] = token.split(".") as [string, string, string];
  const header = decodeBase64UrlJson<{ alg?: unknown; kid?: unknown }>(headerB64);
  const payload = decodeBase64UrlJson<{
    sub?: unknown;
    sid?: unknown;
    exp?: unknown;
    nbf?: unknown;
    iss?: unknown;
    sub_profile?: unknown;
    sub_type?: unknown;
  }>(payloadB64);

  if (!header || !payload) return null;
  if (typeof header.alg !== "string" || !SUPPORTED_ALGS.has(header.alg as SupportedAlg)) {
    return null;
  }
  const alg = header.alg as SupportedAlg;
  const kid = typeof header.kid === "string" && header.kid.trim() ? header.kid.trim() : undefined;

  if (typeof payload.sub !== "string" || !payload.sub.trim()) return null;
  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) return null;
  if (typeof payload.iss !== "string" || !isAllowedIssuer(payload.iss, clientId, options.issuer)) {
    return null;
  }
  if (payload.sub_profile !== undefined && payload.sub_profile !== "user") return null;
  if (payload.sub_type !== undefined) return null;

  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (nowSeconds > payload.exp + CLOCK_SKEW_SECONDS) return null;
  if (payload.nbf !== undefined) {
    if (typeof payload.nbf !== "number" || !Number.isFinite(payload.nbf)) return null;
    if (nowSeconds + CLOCK_SKEW_SECONDS < payload.nbf) return null;
  }

  const jwksUrl = getWorkosJwksUrl(clientId);
  const fetchFn = options.fetchFn ?? fetch;

  let keys: JwkEntry[];
  try {
    keys = await fetchJwks(jwksUrl, fetchFn, false);
  } catch {
    return null;
  }

  let matchedKey = selectJwk(keys, kid, alg);
  // Single forced JWKS refresh on kid miss to handle seamless WorkOS signing key rotation.
  if (!matchedKey && kid) {
    try {
      keys = await fetchJwks(jwksUrl, fetchFn, true);
      matchedKey = selectJwk(keys, kid, alg);
    } catch {
      return null;
    }
  }
  if (!matchedKey) return null;

  try {
    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, "utf8");
    const signature = Buffer.from(signatureB64, "base64url");
    if (signature.length === 0) return null;
    if (!verifySignature(alg, signingInput, signature, matchedKey)) {
      return null;
    }
  } catch {
    return null;
  }

  const sessionId =
    typeof payload.sid === "string" && payload.sid.trim().length > 0 ? payload.sid.trim() : null;

  return {
    userId: payload.sub.trim(),
    sessionId,
    exp: Math.floor(payload.exp),
    iss: payload.iss,
  };
}

/** Clears the in-memory WorkOS JWKS cache between unit tests. */
export function _clearJwksCacheForTests(): void {
  jwksCache.clear();
}
