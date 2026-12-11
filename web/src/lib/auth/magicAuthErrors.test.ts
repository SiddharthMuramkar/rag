import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AUTH_UNAVAILABLE_MESSAGE,
  extractRequestClientContext,
  mapMagicAuthError,
} from "./magicAuthErrors";

describe("mapMagicAuthError", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("handles non-object errors cleanly in both send and verify phases", () => {
    expect(mapMagicAuthError(null, "send")).toEqual({
      status: 502,
      code: "send_failed",
      message: "We couldn’t send your sign-in code right now. Please try again in a moment.",
    });
    expect(mapMagicAuthError("unexpected", "verify")).toEqual({
      status: 502,
      code: "verify_failed",
      message: "We couldn’t verify your code right now. Please try again in a moment.",
    });
  });

  it("maps missing WorkOS API key exceptions to 503 auth_unconfigured", () => {
    vi.stubEnv("NODE_ENV", "development");
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(mapMagicAuthError({ name: "ApiKeyRequiredException" }, "send")).toEqual({
      status: 503,
      code: "auth_unconfigured",
      message: AUTH_UNAVAILABLE_MESSAGE,
    });
    expect(errSpy).toHaveBeenCalledWith("[auth] Magic Auth unavailable: missing WORKOS_API_KEY.");

    expect(mapMagicAuthError({ message: "No API key provided for SDK call" }, "verify")).toEqual({
      status: 503,
      code: "auth_unconfigured",
      message: AUTH_UNAVAILABLE_MESSAGE,
    });
  });

  it("maps rate-limit errors via status, code, or exception name", () => {
    for (const err of [
      { status: 429 },
      { rawData: { error: "rate_limit_exceeded" } },
      { name: "RateLimitExceededException" },
    ]) {
      expect(mapMagicAuthError(err, "send")).toEqual({
        status: 429,
        code: "rate_limited",
        message: "Too many attempts. Wait a moment before trying again.",
      });
    }
  });

  it("maps signup-restricted codes from nested errors array or rawData", () => {
    expect(mapMagicAuthError({ errors: [{ code: "sign_up_disabled" }] }, "send")).toEqual({
      status: 403,
      code: "sign_up_disabled",
      message: "Sign-up is currently unavailable for this account.",
    });
    expect(mapMagicAuthError({ rawData: { code: "email_domain_blocked" } }, "verify")).toEqual({
      status: 403,
      code: "sign_up_disabled",
      message: "Sign-up is currently unavailable for this account.",
    });
  });

  it("maps invalid verify codes across status codes, error codes, and SDK exception names", () => {
    for (const err of [
      { code: "code_expired" },
      { status: 400 },
      { status: 401 },
      { status: 422 },
      { name: "OauthException" },
      { name: "AuthenticationException" },
    ]) {
      const mapped = mapMagicAuthError(err, "verify");
      expect(mapped.status).toBe(401);
      expect(mapped.code).toBe("invalid_code");
    }
  });

  it("maps send unauthorized to 503 auth_unconfigured and invalid email to 400", () => {
    vi.stubEnv("NODE_ENV", "development");
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(mapMagicAuthError({ status: 401 }, "send")).toEqual({
      status: 503,
      code: "auth_unconfigured",
      message: AUTH_UNAVAILABLE_MESSAGE,
    });
    expect(errSpy).toHaveBeenCalledWith(
      "[auth] Magic Auth send unauthorized — check server auth configuration.",
    );

    expect(mapMagicAuthError({ name: "UnauthorizedException" }, "send").status).toBe(503);
    expect(mapMagicAuthError({ code: "invalid_email" }, "send")).toEqual({
      status: 400,
      code: "invalid_email",
      message: "Enter a valid email address to receive your 6-digit code.",
    });
    expect(mapMagicAuthError({ status: 422 }, "send").code).toBe("invalid_email");
  });
});

describe("extractRequestClientContext", () => {
  it("reads the first x-forwarded-for IP and truncates long user agents", () => {
    const req = new Request("http://localhost/api/auth/magic-auth/send", {
      headers: {
        "x-forwarded-for": "203.0.113.10, 10.0.0.1",
        "user-agent": "A".repeat(600),
      },
    });
    const ctx = extractRequestClientContext(req);
    expect(ctx.ipAddress).toBe("203.0.113.10");
    expect(ctx.userAgent).toHaveLength(512);
  });

  it("falls back to x-real-ip and omits overly long IPs or blank headers", () => {
    const reqReal = new Request("http://localhost/api/auth/magic-auth/send", {
      headers: { "x-real-ip": "198.51.100.7" },
    });
    expect(extractRequestClientContext(reqReal)).toEqual({ ipAddress: "198.51.100.7" });

    const reqEmpty = new Request("http://localhost/api/auth/magic-auth/send", {
      headers: { "x-real-ip": "x".repeat(200), "user-agent": "   " },
    });
    expect(extractRequestClientContext(reqEmpty)).toEqual({});
  });
});
