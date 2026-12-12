// @vitest-environment node
import { generateKeyPairSync, sign, type JsonWebKey, type KeyObject } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  _clearJwksCacheForTests,
  extractBearerToken,
  getWorkosJwksUrl,
  JWKS_CACHE_TTL_MS,
  parseJwtExpiryEpoch,
  verifyWorkosBearerToken,
} from "./bearer";

const CLIENT_ID = "client_test_123";
const VALID_ISSUER = `https://api.workos.com/user_management/${CLIENT_ID}`;

function createSignedJwt(options: {
  alg: "RS256" | "ES256" | "EdDSA";
  kid?: string;
  privateKey: KeyObject;
  payload: Record<string, unknown>;
}): string {
  const headerObj: Record<string, unknown> = { alg: options.alg, typ: "JWT" };
  if (options.kid) headerObj.kid = options.kid;
  const headerB64 = Buffer.from(JSON.stringify(headerObj), "utf8").toString("base64url");
  const payloadB64 = Buffer.from(JSON.stringify(options.payload), "utf8").toString("base64url");
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, "utf8");

  let sig: Buffer;
  if (options.alg === "RS256") {
    sig = sign("sha256", signingInput, options.privateKey);
  } else if (options.alg === "ES256") {
    sig = sign("sha256", signingInput, { key: options.privateKey, dsaEncoding: "ieee-p1363" });
  } else {
    sig = sign(null, signingInput, options.privateKey);
  }
  return `${headerB64}.${payloadB64}.${sig.toString("base64url")}`;
}

function jwksResponse(keys: JsonWebKey[]): Response {
  return new Response(JSON.stringify({ keys }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  _clearJwksCacheForTests();
  vi.stubEnv("WORKOS_CLIENT_ID", CLIENT_ID);
  vi.stubEnv("WORKOS_ISSUER", "");
  vi.stubEnv("WORKOS_JWKS_URL", "");
  vi.stubEnv("WORKOS_API_HOSTNAME", "");
});

afterEach(() => {
  _clearJwksCacheForTests();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("web/src/lib/auth/bearer", () => {
  it("extracts valid 3-segment Bearer tokens and rejects malformed headers", () => {
    expect(extractBearerToken(null)).toBeNull();
    expect(extractBearerToken("")).toBeNull();
    expect(extractBearerToken("Basic abc")).toBeNull();
    expect(extractBearerToken("Bearer only.two")).toBeNull();
    expect(extractBearerToken("Bearer a..c")).toBeNull();
    expect(extractBearerToken("bearer a.b.c")).toBe("a.b.c");
    expect(extractBearerToken("  Bearer  head.pay.sig  ")).toBe("head.pay.sig");
  });

  it("parses JWT expiry epoch safely and constructs WorkOS JWKS URLs", () => {
    const payload = Buffer.from(JSON.stringify({ exp: 1765503600.9 }), "utf8").toString("base64url");
    expect(parseJwtExpiryEpoch(`hdr.${payload}.sig`)).toBe(1765503600);
    expect(parseJwtExpiryEpoch("invalid")).toBeNull();
    expect(parseJwtExpiryEpoch("a.!!!.c")).toBeNull();
    expect(parseJwtExpiryEpoch(null)).toBeNull();

    expect(getWorkosJwksUrl(CLIENT_ID)).toBe(`https://api.workos.com/sso/jwks/${CLIENT_ID}`);
    vi.stubEnv("WORKOS_API_HOSTNAME", "auth.diversified.app");
    expect(getWorkosJwksUrl(CLIENT_ID)).toBe(`https://auth.diversified.app/sso/jwks/${CLIENT_ID}`);
    vi.stubEnv("WORKOS_JWKS_URL", "https://custom.example/jwks.json");
    expect(getWorkosJwksUrl(CLIENT_ID)).toBe("https://custom.example/jwks.json");
  });

  it("verifies RS256, ES256, and EdDSA WorkOS JWTs using Node crypto", async () => {
    const now = 1_765_500_000;
    const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const ec = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const ed = generateKeyPairSync("ed25519");

    const rsaJwk = { ...(rsa.publicKey.export({ format: "jwk" }) as JsonWebKey), kid: "rsa-1", use: "sig" };
    const ecJwk = { ...(ec.publicKey.export({ format: "jwk" }) as JsonWebKey), kid: "ec-1", use: "sig" };
    const edJwk = { ...(ed.publicKey.export({ format: "jwk" }) as JsonWebKey), kid: "ed-1", use: "sig" };

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(jwksResponse([rsaJwk, ecJwk, edJwk]));

    const rsaToken = createSignedJwt({
      alg: "RS256",
      kid: "rsa-1",
      privateKey: rsa.privateKey,
      payload: { sub: "user_rsa", sid: "sess_rsa", iss: VALID_ISSUER, exp: now + 300, nbf: now - 10 },
    });
    const ecToken = createSignedJwt({
      alg: "ES256",
      kid: "ec-1",
      privateKey: ec.privateKey,
      payload: { sub: "user_ec", sid: "sess_ec", iss: VALID_ISSUER, exp: now + 300 },
    });
    const edToken = createSignedJwt({
      alg: "EdDSA",
      kid: "ed-1",
      privateKey: ed.privateKey,
      payload: { sub: "user_ed", iss: VALID_ISSUER, exp: now + 300 },
    });

    const req = new Request("http://localhost/api/rag/health", {
      headers: { authorization: `Bearer ${rsaToken}` },
    });

    expect(
      await verifyWorkosBearerToken(req, { nowSeconds: now, fetchFn: fetchMock }),
    ).toEqual({
      userId: "user_rsa",
      sessionId: "sess_rsa",
      exp: now + 300,
      iss: VALID_ISSUER,
    });

    // Cached JWKS is reused across subsequent verifications (no extra fetch!)
    expect(
      await verifyWorkosBearerToken(`Bearer ${ecToken}`, { nowSeconds: now, fetchFn: fetchMock }),
    ).toEqual({
      userId: "user_ec",
      sessionId: "sess_ec",
      exp: now + 300,
      iss: VALID_ISSUER,
    });
    expect(
      await verifyWorkosBearerToken(`Bearer ${edToken}`, { nowSeconds: now, fetchFn: fetchMock }),
    ).toEqual({
      userId: "user_ed",
      sessionId: null,
      exp: now + 300,
      iss: VALID_ISSUER,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refreshes JWKS once on kid miss (key rotation) and expires cache after 15 minutes", async () => {
    const now = 1_765_500_000;
    const oldEc = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const newEc = generateKeyPairSync("ec", { namedCurve: "P-256" });

    const oldJwk = { ...(oldEc.publicKey.export({ format: "jwk" }) as JsonWebKey), kid: "old-kid" };
    const newJwk = { ...(newEc.publicKey.export({ format: "jwk" }) as JsonWebKey), kid: "new-kid" };

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jwksResponse([oldJwk]))
      .mockResolvedValueOnce(jwksResponse([oldJwk, newJwk]))
      .mockResolvedValueOnce(jwksResponse([newJwk]));

    const oldToken = createSignedJwt({
      alg: "ES256",
      kid: "old-kid",
      privateKey: oldEc.privateKey,
      payload: { sub: "user_1", sid: "s1", iss: VALID_ISSUER, exp: now + 300 },
    });
    const rotatedToken = createSignedJwt({
      alg: "ES256",
      kid: "new-kid",
      privateKey: newEc.privateKey,
      payload: { sub: "user_1", sid: "s2", iss: VALID_ISSUER, exp: now + 300 },
    });

    const dateNowSpy = vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    expect(
      await verifyWorkosBearerToken(`Bearer ${oldToken}`, { nowSeconds: now, fetchFn: fetchMock }),
    ).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Unknown kid triggers forced refresh -> finds new-kid
    expect(
      await verifyWorkosBearerToken(`Bearer ${rotatedToken}`, { nowSeconds: now, fetchFn: fetchMock }),
    ).toMatchObject({ userId: "user_1", sessionId: "s2" });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Advance past 15-min TTL -> cache expires and refetches
    dateNowSpy.mockReturnValue(1_000_000 + JWKS_CACHE_TTL_MS + 1);
    expect(
      await verifyWorkosBearerToken(`Bearer ${rotatedToken}`, { nowSeconds: now, fetchFn: fetchMock }),
    ).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("rejects tampered signatures, expired/not-yet-valid tokens, bad issuers, unsupported algs, and JWKS failures", async () => {
    const now = 1_765_500_000;
    const ec = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const otherEc = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const ecJwk = { ...(ec.publicKey.export({ format: "jwk" }) as JsonWebKey), kid: "k1" };

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => jwksResponse([ecJwk]));

    // Missing token / missing client ID
    expect(await verifyWorkosBearerToken(null, { fetchFn: fetchMock })).toBeNull();
    expect(
      await verifyWorkosBearerToken("Bearer a.b.c", { clientId: "", fetchFn: fetchMock }),
    ).toBeNull();

    // Tampered signature (signed by another key)
    const badSig = createSignedJwt({
      alg: "ES256",
      kid: "k1",
      privateKey: otherEc.privateKey,
      payload: { sub: "u1", iss: VALID_ISSUER, exp: now + 300 },
    });
    expect(
      await verifyWorkosBearerToken(`Bearer ${badSig}`, { nowSeconds: now, fetchFn: fetchMock }),
    ).toBeNull();

    // Expired token (past 30s skew)
    const expired = createSignedJwt({
      alg: "ES256",
      kid: "k1",
      privateKey: ec.privateKey,
      payload: { sub: "u1", iss: VALID_ISSUER, exp: now - 60 },
    });
    expect(
      await verifyWorkosBearerToken(`Bearer ${expired}`, { nowSeconds: now, fetchFn: fetchMock }),
    ).toBeNull();

    // Future nbf
    const futureNbf = createSignedJwt({
      alg: "ES256",
      kid: "k1",
      privateKey: ec.privateKey,
      payload: { sub: "u1", iss: VALID_ISSUER, exp: now + 600, nbf: now + 120 },
    });
    expect(
      await verifyWorkosBearerToken(`Bearer ${futureNbf}`, { nowSeconds: now, fetchFn: fetchMock }),
    ).toBeNull();

    // Untrusted issuer & non-user sub_profile
    const badIss = createSignedJwt({
      alg: "ES256",
      kid: "k1",
      privateKey: ec.privateKey,
      payload: { sub: "u1", iss: "https://evil.example/user_management/x", exp: now + 300 },
    });
    expect(
      await verifyWorkosBearerToken(`Bearer ${badIss}`, { nowSeconds: now, fetchFn: fetchMock }),
    ).toBeNull();

    const agentSubProfile = createSignedJwt({
      alg: "ES256",
      kid: "k1",
      privateKey: ec.privateKey,
      payload: { sub: "u1", iss: VALID_ISSUER, exp: now + 300, sub_profile: "agent" },
    });
    expect(
      await verifyWorkosBearerToken(`Bearer ${agentSubProfile}`, { nowSeconds: now, fetchFn: fetchMock }),
    ).toBeNull();

    // Explicit issuer override works for custom AuthKit domains
    const customIssToken = createSignedJwt({
      alg: "ES256",
      kid: "k1",
      privateKey: ec.privateKey,
      payload: { sub: "u1", iss: "https://auth.diversified.app", exp: now + 300 },
    });
    expect(
      await verifyWorkosBearerToken(`Bearer ${customIssToken}`, {
        nowSeconds: now,
        issuer: "https://auth.diversified.app",
        fetchFn: fetchMock,
      }),
    ).toMatchObject({ userId: "u1", iss: "https://auth.diversified.app" });

    // Token without kid matches single compatible JWK
    const noKidToken = createSignedJwt({
      alg: "ES256",
      privateKey: ec.privateKey,
      payload: { sub: "u2", iss: VALID_ISSUER, exp: now + 300 },
    });
    expect(
      await verifyWorkosBearerToken(`Bearer ${noKidToken}`, { nowSeconds: now, fetchFn: fetchMock }),
    ).toMatchObject({ userId: "u2" });

    // Unsupported alg (HS256) rejected before network
    const hsHeader = Buffer.from(JSON.stringify({ alg: "HS256" })).toString("base64url");
    const hsPayload = Buffer.from(JSON.stringify({ sub: "u1", iss: VALID_ISSUER, exp: now + 300 })).toString("base64url");
    expect(
      await verifyWorkosBearerToken(`Bearer ${hsHeader}.${hsPayload}.sig`, {
        nowSeconds: now,
        fetchFn: fetchMock,
      }),
    ).toBeNull();

    // JWKS endpoint HTTP failure returns null cleanly
    _clearJwksCacheForTests();
    const failingFetch = vi.fn<typeof fetch>().mockResolvedValue(new Response("err", { status: 500 }));
    expect(
      await verifyWorkosBearerToken(`Bearer ${noKidToken}`, { nowSeconds: now, fetchFn: failingFetch }),
    ).toBeNull();

    // Malformed JWKS JSON returns null cleanly
    const badJwksFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ notKeys: true }), { status: 200 }));
    expect(
      await verifyWorkosBearerToken(`Bearer ${noKidToken}`, { nowSeconds: now, fetchFn: badJwksFetch }),
    ).toBeNull();
  });
});
