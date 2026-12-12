import { createPrivateKey, sign } from "node:crypto";

const APPLE_AUDIENCE = "https://appleid.apple.com";
const APPLE_TOKEN_ENDPOINT = "https://appleid.apple.com/auth/token";
const APPLE_REVOKE_ENDPOINT = "https://appleid.apple.com/auth/revoke";
const CLIENT_SECRET_TTL_SECONDS = 300;

export interface AppleRevokeConfig {
  keyId: string;
  teamId: string;
  clientId: string;
  privateKey: string;
}

export class AppleRevokeError extends Error {
  readonly code: "apple_unconfigured" | "apple_exchange_failed" | "apple_revoke_failed";
  readonly status?: number;

  constructor(
    code: "apple_unconfigured" | "apple_exchange_failed" | "apple_revoke_failed",
    message: string,
    status?: number,
  ) {
    super(message);
    this.name = "AppleRevokeError";
    this.code = code;
    this.status = status;
  }
}

function normalizePem(raw: string): string {
  return raw.replace(/\\n/g, "\n").trim();
}

export function getAppleRevokeConfig(): AppleRevokeConfig | null {
  const keyId = process.env.APPLE_KEY_ID?.trim() ?? "";
  const teamId = process.env.APPLE_TEAM_ID?.trim() ?? "";
  const clientId = (process.env.APPLE_CLIENT_ID || process.env.APPLE_SERVICES_ID || "").trim();
  const rawPrivateKey = process.env.APPLE_PRIVATE_KEY?.trim() ?? "";
  if (!keyId || !teamId || !clientId || !rawPrivateKey) {
    return null;
  }
  return {
    keyId,
    teamId,
    clientId,
    privateKey: normalizePem(rawPrivateKey),
  };
}

export function isAppleRevokeConfigured(): boolean {
  return getAppleRevokeConfig() !== null;
}

/**
 * Generates an ES256-signed Apple `client_secret` JWT using Node 24 built-in `node:crypto`
 * with IEEE-P1363 signature encoding (zero external dependencies).
 */
export function createAppleClientSecret(
  config: AppleRevokeConfig,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): string {
  const header = Buffer.from(
    JSON.stringify({
      alg: "ES256",
      kid: config.keyId,
      typ: "JWT",
    }),
    "utf8",
  ).toString("base64url");

  const payload = Buffer.from(
    JSON.stringify({
      iss: config.teamId,
      iat: nowSeconds,
      exp: nowSeconds + CLIENT_SECRET_TTL_SECONDS,
      aud: APPLE_AUDIENCE,
      sub: config.clientId,
    }),
    "utf8",
  ).toString("base64url");

  const signingInput = `${header}.${payload}`;
  const key = createPrivateKey(normalizePem(config.privateKey));
  const signature = sign("sha256", Buffer.from(signingInput, "utf8"), {
    key,
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");

  return `${signingInput}.${signature}`;
}

export interface AppleTokenExchangeResult {
  refreshToken: string | null;
  accessToken: string | null;
}

/** Exchanges a fresh one-time Apple `authorizationCode` for tokens at `appleid.apple.com/auth/token`. */
export async function exchangeAppleAuthorizationCode(
  authorizationCode: string,
  options: {
    config?: AppleRevokeConfig;
    fetchFn?: typeof fetch;
    nowSeconds?: number;
  } = {},
): Promise<AppleTokenExchangeResult> {
  const trimmedCode = authorizationCode.trim();
  if (!trimmedCode) {
    throw new AppleRevokeError("apple_exchange_failed", "Apple authorization code is empty.");
  }

  const config = options.config ?? getAppleRevokeConfig();
  if (!config) {
    throw new AppleRevokeError(
      "apple_unconfigured",
      "Sign in with Apple revocation credentials are not configured.",
    );
  }

  const clientSecret = createAppleClientSecret(config, options.nowSeconds);
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: clientSecret,
    code: trimmedCode,
    grant_type: "authorization_code",
  });

  const fetchFn = options.fetchFn ?? fetch;
  let response: Response;
  try {
    response = await fetchFn(APPLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      cache: "no-store",
    });
  } catch (err) {
    throw new AppleRevokeError(
      "apple_exchange_failed",
      err instanceof Error ? err.message : "Failed to reach Apple token endpoint.",
    );
  }

  if (!response.ok) {
    throw new AppleRevokeError(
      "apple_exchange_failed",
      `Apple token exchange failed (${response.status}).`,
      response.status,
    );
  }

  let parsed: { refresh_token?: unknown; access_token?: unknown };
  try {
    parsed = (await response.json()) as { refresh_token?: unknown; access_token?: unknown };
  } catch {
    throw new AppleRevokeError("apple_exchange_failed", "Apple token response was not valid JSON.");
  }

  const refreshToken =
    typeof parsed.refresh_token === "string" && parsed.refresh_token.trim()
      ? parsed.refresh_token.trim()
      : null;
  const accessToken =
    typeof parsed.access_token === "string" && parsed.access_token.trim()
      ? parsed.access_token.trim()
      : null;

  if (!refreshToken && !accessToken) {
    throw new AppleRevokeError(
      "apple_exchange_failed",
      "Apple token response did not include a revocable token.",
    );
  }

  return { refreshToken, accessToken };
}

/** Revokes an Apple Sign-In refresh or access token via `POST https://appleid.apple.com/auth/revoke`. */
export async function revokeAppleToken(
  token: string,
  options: {
    tokenTypeHint?: "refresh_token" | "access_token";
    config?: AppleRevokeConfig;
    fetchFn?: typeof fetch;
    nowSeconds?: number;
  } = {},
): Promise<{ revoked: true }> {
  const trimmedToken = token.trim();
  if (!trimmedToken) {
    throw new AppleRevokeError("apple_revoke_failed", "Apple token to revoke is empty.");
  }

  const config = options.config ?? getAppleRevokeConfig();
  if (!config) {
    throw new AppleRevokeError(
      "apple_unconfigured",
      "Sign in with Apple revocation credentials are not configured.",
    );
  }

  const clientSecret = createAppleClientSecret(config, options.nowSeconds);
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: clientSecret,
    token: trimmedToken,
    token_type_hint: options.tokenTypeHint ?? "refresh_token",
  });

  const fetchFn = options.fetchFn ?? fetch;
  let response: Response;
  try {
    response = await fetchFn(APPLE_REVOKE_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      cache: "no-store",
    });
  } catch (err) {
    throw new AppleRevokeError(
      "apple_revoke_failed",
      err instanceof Error ? err.message : "Failed to reach Apple revoke endpoint.",
    );
  }

  if (!response.ok) {
    throw new AppleRevokeError(
      "apple_revoke_failed",
      `Apple token revocation failed (${response.status}).`,
      response.status,
    );
  }

  return { revoked: true };
}
