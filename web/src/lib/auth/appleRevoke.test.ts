// @vitest-environment node
import { generateKeyPairSync, verify } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AppleRevokeError,
  createAppleClientSecret,
  exchangeAppleAuthorizationCode,
  getAppleRevokeConfig,
  isAppleRevokeConfigured,
  revokeAppleToken,
  type AppleRevokeConfig,
} from "./appleRevoke";

function createTestAppleKeyPair() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  return { privatePem, publicKey };
}

beforeEach(() => {
  vi.stubEnv("APPLE_KEY_ID", "");
  vi.stubEnv("APPLE_TEAM_ID", "");
  vi.stubEnv("APPLE_CLIENT_ID", "");
  vi.stubEnv("APPLE_SERVICES_ID", "");
  vi.stubEnv("APPLE_PRIVATE_KEY", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("web/src/lib/auth/appleRevoke", () => {
  it("reads Apple env configuration and normalizes escaped newlines in APPLE_PRIVATE_KEY", () => {
    expect(isAppleRevokeConfigured()).toBe(false);
    expect(getAppleRevokeConfig()).toBeNull();

    const { privatePem } = createTestAppleKeyPair();
    vi.stubEnv("APPLE_KEY_ID", "KEY1234567");
    vi.stubEnv("APPLE_TEAM_ID", "TEAM123456");
    vi.stubEnv("APPLE_SERVICES_ID", "com.diversified.app.auth");
    vi.stubEnv("APPLE_PRIVATE_KEY", privatePem.replace(/\n/g, "\\n"));

    expect(isAppleRevokeConfigured()).toBe(true);
    const config = getAppleRevokeConfig()!;
    expect(config.keyId).toBe("KEY1234567");
    expect(config.teamId).toBe("TEAM123456");
    expect(config.clientId).toBe("com.diversified.app.auth");
    expect(config.privateKey).toContain("\n");
  });

  it("generates a verifiable ES256 IEEE-P1363 Apple client_secret JWT", () => {
    const { privatePem, publicKey } = createTestAppleKeyPair();
    const config: AppleRevokeConfig = {
      keyId: "ABC1234567",
      teamId: "TEAM999999",
      clientId: "com.diversified.app.auth",
      privateKey: privatePem,
    };

    const now = 1_765_500_000;
    const jwt = createAppleClientSecret(config, now);
    const [headerB64, payloadB64, sigB64] = jwt.split(".") as [string, string, string];

    const header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));

    expect(header).toEqual({ alg: "ES256", kid: "ABC1234567", typ: "JWT" });
    expect(payload).toEqual({
      iss: "TEAM999999",
      iat: now,
      exp: now + 300,
      aud: "https://appleid.apple.com",
      sub: "com.diversified.app.auth",
    });

    const sigBytes = Buffer.from(sigB64, "base64url");
    expect(sigBytes.length).toBe(64); // IEEE-P1363 P-256 r||s is always 64 bytes
    const isValid = verify(
      "sha256",
      Buffer.from(`${headerB64}.${payloadB64}`, "utf8"),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      sigBytes,
    );
    expect(isValid).toBe(true);
  });

  it("exchanges an Apple authorization code at /auth/token and handles failures", async () => {
    const { privatePem } = createTestAppleKeyPair();
    const config: AppleRevokeConfig = {
      keyId: "K1",
      teamId: "T1",
      clientId: "com.diversified.app.auth",
      privateKey: privatePem,
    };

    // Unconfigured / empty code failures
    await expect(exchangeAppleAuthorizationCode("   ")).rejects.toMatchObject({
      name: "AppleRevokeError",
      code: "apple_exchange_failed",
    });
    await expect(exchangeAppleAuthorizationCode("code_123")).rejects.toMatchObject({
      code: "apple_unconfigured",
    });

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            refresh_token: "apple_refresh_xyz",
            access_token: "apple_access_abc",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(new Response("invalid_grant", { status: 400 }))
      .mockResolvedValueOnce(new Response("not-json", { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }))
      .mockRejectedValueOnce(new Error("network down"));

    const result = await exchangeAppleAuthorizationCode("auth_code_1", {
      config,
      fetchFn: fetchMock,
      nowSeconds: 1_765_500_000,
    });
    expect(result).toEqual({
      refreshToken: "apple_refresh_xyz",
      accessToken: "apple_access_abc",
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://appleid.apple.com/auth/token");
    expect(init?.method).toBe("POST");
    const params = new URLSearchParams(String(init?.body));
    expect(params.get("grant_type")).toBe("authorization_code");
    expect(params.get("code")).toBe("auth_code_1");
    expect(params.get("client_id")).toBe("com.diversified.app.auth");
    expect(params.get("client_secret")?.split(".")).toHaveLength(3);

    await expect(
      exchangeAppleAuthorizationCode("bad_code", { config, fetchFn: fetchMock }),
    ).rejects.toMatchObject({ code: "apple_exchange_failed", status: 400 });

    await expect(
      exchangeAppleAuthorizationCode("bad_json", { config, fetchFn: fetchMock }),
    ).rejects.toMatchObject({ code: "apple_exchange_failed" });

    await expect(
      exchangeAppleAuthorizationCode("empty_tokens", { config, fetchFn: fetchMock }),
    ).rejects.toMatchObject({ code: "apple_exchange_failed" });

    await expect(
      exchangeAppleAuthorizationCode("net_fail", { config, fetchFn: fetchMock }),
    ).rejects.toBeInstanceOf(AppleRevokeError);
  });

  it("revokes an Apple token at /auth/revoke and handles errors cleanly", async () => {
    const { privatePem } = createTestAppleKeyPair();
    const config: AppleRevokeConfig = {
      keyId: "K1",
      teamId: "T1",
      clientId: "com.diversified.app.auth",
      privateKey: privatePem,
    };

    await expect(revokeAppleToken("")).rejects.toMatchObject({ code: "apple_revoke_failed" });
    await expect(revokeAppleToken("tok_1")).rejects.toMatchObject({ code: "apple_unconfigured" });

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("", { status: 200 }))
      .mockResolvedValueOnce(new Response("bad_request", { status: 400 }))
      .mockRejectedValueOnce(new Error("timeout"));

    expect(
      await revokeAppleToken("refresh_abc", {
        config,
        fetchFn: fetchMock,
        tokenTypeHint: "refresh_token",
      }),
    ).toEqual({ revoked: true });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://appleid.apple.com/auth/revoke");
    const params = new URLSearchParams(String(init?.body));
    expect(params.get("token")).toBe("refresh_abc");
    expect(params.get("token_type_hint")).toBe("refresh_token");
    expect(params.get("client_id")).toBe("com.diversified.app.auth");

    await expect(
      revokeAppleToken("refresh_bad", { config, fetchFn: fetchMock }),
    ).rejects.toMatchObject({ code: "apple_revoke_failed", status: 400 });

    await expect(
      revokeAppleToken("refresh_net", { config, fetchFn: fetchMock }),
    ).rejects.toMatchObject({ code: "apple_revoke_failed" });
  });
});
