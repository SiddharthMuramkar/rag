// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  APPLE_OAUTH_PROVIDER,
  buildWorkosProviderAuthorizationUrl,
  FRIENDLY_LOGIN_ERRORS,
  getFriendlyLoginErrorMessage,
  getProviderOAuthErrorMessage,
  GOOGLE_OAUTH_PROVIDER,
  mapCallbackErrorCode,
  parseOAuthProvider,
  sanitizeClientAuthMessage,
} from "./googleOAuth";

describe("googleOAuth helpers", () => {
  it("parses allowlisted OAuth providers (GoogleOAuth, AppleOAuth, and google/apple shorthands)", () => {
    expect(parseOAuthProvider("GoogleOAuth")).toBe(GOOGLE_OAUTH_PROVIDER);
    expect(parseOAuthProvider("  GoogleOAuth  ")).toBe(GOOGLE_OAUTH_PROVIDER);
    expect(parseOAuthProvider("google")).toBe(GOOGLE_OAUTH_PROVIDER);
    expect(parseOAuthProvider("AppleOAuth")).toBe(APPLE_OAUTH_PROVIDER);
    expect(parseOAuthProvider("  AppleOAuth  ")).toBe(APPLE_OAUTH_PROVIDER);
    expect(parseOAuthProvider("apple")).toBe(APPLE_OAUTH_PROVIDER);
    expect(parseOAuthProvider("googleoauth")).toBeUndefined();
    expect(parseOAuthProvider("appleoauth")).toBeUndefined();
    expect(parseOAuthProvider("authkit")).toBeUndefined();
    expect(parseOAuthProvider("")).toBeUndefined();
    expect(parseOAuthProvider(null)).toBeUndefined();
    expect(parseOAuthProvider(undefined)).toBeUndefined();
  });

  it("rewrites authorization URL for both GoogleOAuth and AppleOAuth while stripping screen_hint", () => {
    const authkitUrl =
      "https://api.workos.com/user_management/authorize?provider=authkit&client_id=client_123&redirect_uri=http%3A%2F%2Flocalhost%3A3000%2Fauth%2Fcallback&response_type=code&state=Fe26.2**sealed_state&code_challenge=abc123&code_challenge_method=S256&screen_hint=sign-in";

    const googleUrl = new URL(
      buildWorkosProviderAuthorizationUrl(authkitUrl, GOOGLE_OAUTH_PROVIDER),
    );
    expect(googleUrl.origin).toBe("https://api.workos.com");
    expect(googleUrl.pathname).toBe("/user_management/authorize");
    expect(googleUrl.searchParams.get("provider")).toBe("GoogleOAuth");
    expect(googleUrl.searchParams.get("screen_hint")).toBeNull();
    expect(googleUrl.searchParams.get("client_id")).toBe("client_123");
    expect(googleUrl.searchParams.get("state")).toBe("Fe26.2**sealed_state");
    expect(googleUrl.searchParams.get("code_challenge")).toBe("abc123");
    expect(googleUrl.searchParams.get("code_challenge_method")).toBe("S256");

    const appleUrl = new URL(
      buildWorkosProviderAuthorizationUrl(authkitUrl, APPLE_OAUTH_PROVIDER),
    );
    expect(appleUrl.searchParams.get("provider")).toBe("AppleOAuth");
    expect(appleUrl.searchParams.get("screen_hint")).toBeNull();
    expect(appleUrl.searchParams.get("state")).toBe("Fe26.2**sealed_state");
  });

  it("provides provider-specific and provider-agnostic error messages without internal jargon", () => {
    expect(getProviderOAuthErrorMessage("oauth_cancelled", APPLE_OAUTH_PROVIDER)).toMatch(
      /Apple sign-in was canceled/i,
    );
    expect(getProviderOAuthErrorMessage("oauth_failed", APPLE_OAUTH_PROVIDER)).toMatch(
      /couldn’t start Apple sign-in/i,
    );
    expect(getProviderOAuthErrorMessage("oauth_cancelled", GOOGLE_OAUTH_PROVIDER)).toMatch(
      /Google sign-in was canceled/i,
    );
    expect(getProviderOAuthErrorMessage("oauth_failed", GOOGLE_OAUTH_PROVIDER)).toMatch(
      /couldn’t start Google sign-in/i,
    );
    expect(getProviderOAuthErrorMessage("oauth_failed")).toBe(FRIENDLY_LOGIN_ERRORS.oauth_failed);
    expect(getProviderOAuthErrorMessage("oauth_cancelled")).toBe(
      FRIENDLY_LOGIN_ERRORS.oauth_cancelled,
    );
  });

  it("maps login error codes to friendly, jargon-free copy", () => {
    expect(getFriendlyLoginErrorMessage(undefined)).toBeNull();
    expect(getFriendlyLoginErrorMessage(null)).toBeNull();
    expect(getFriendlyLoginErrorMessage("   ")).toBeNull();
    expect(getFriendlyLoginErrorMessage("auth_unconfigured")).toBe(
      FRIENDLY_LOGIN_ERRORS.auth_unconfigured,
    );
    expect(getFriendlyLoginErrorMessage("oauth_cancelled")).toBe(
      FRIENDLY_LOGIN_ERRORS.oauth_cancelled,
    );
    expect(getFriendlyLoginErrorMessage("access_denied")).toBe(
      FRIENDLY_LOGIN_ERRORS.oauth_cancelled,
    );
    expect(getFriendlyLoginErrorMessage("session_expired")).toBe(
      FRIENDLY_LOGIN_ERRORS.session_expired,
    );
    expect(getFriendlyLoginErrorMessage("missing_pkce_cookie")).toBe(
      FRIENDLY_LOGIN_ERRORS.session_expired,
    );
    expect(getFriendlyLoginErrorMessage("oauth_state_mismatch")).toBe(
      FRIENDLY_LOGIN_ERRORS.session_expired,
    );
    expect(getFriendlyLoginErrorMessage("oauth_failed")).toBe(
      FRIENDLY_LOGIN_ERRORS.oauth_failed,
    );
    expect(getFriendlyLoginErrorMessage("auth_failed")).toBe(
      FRIENDLY_LOGIN_ERRORS.auth_failed,
    );
    expect(getFriendlyLoginErrorMessage("unexpected_code")).toBe(
      FRIENDLY_LOGIN_ERRORS.auth_failed,
    );

    for (const copy of Object.values(FRIENDLY_LOGIN_ERRORS)) {
      expect(copy).not.toMatch(/WorkOS|AuthKit|WORKOS_/i);
    }
  });

  it("maps OAuth callback errors cleanly", () => {
    expect(mapCallbackErrorCode(undefined, "access_denied")).toBe("oauth_cancelled");
    expect(mapCallbackErrorCode(undefined, "ACCESS_DENIED")).toBe("oauth_cancelled");
    expect(mapCallbackErrorCode(undefined, "server_error")).toBe("oauth_failed");
    expect(mapCallbackErrorCode({ code: "missing_pkce_cookie" })).toBe("session_expired");
    expect(mapCallbackErrorCode({ code: "oauth_state_mismatch" })).toBe("session_expired");
    expect(mapCallbackErrorCode({ code: "missing_tokens" })).toBe("auth_failed");
    expect(mapCallbackErrorCode(new Error("boom"))).toBe("auth_failed");
  });

  it("sanitizes any client-facing error copy containing internal WorkOS strings", () => {
    const fallback = "Fallback error";
    expect(sanitizeClientAuthMessage(undefined, fallback)).toBe(fallback);
    expect(sanitizeClientAuthMessage("   ", fallback)).toBe(fallback);
    expect(sanitizeClientAuthMessage("Missing WORKOS_CLIENT_ID", fallback)).toBe(fallback);
    expect(sanitizeClientAuthMessage("WorkOS AuthKit failed", fallback)).toBe(fallback);
    expect(sanitizeClientAuthMessage("Please try again.", fallback)).toBe("Please try again.");
  });
});
