// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_POST_LOGIN_PATH,
  hasWorkosApiKey,
  isAuthEnforced,
  isInlineMagicAuthConfigured,
  isOfflineAuthBypassEnabled,
  isWorkosAuthConfigured,
  OFFLINE_ANONYMOUS_LEARNER_ID,
  OFFLINE_MOCK_USER,
  resolveOfflineLearnerId,
  resolvePreviewOrigin,
  resolvePreviewRedirectUri,
  sanitizeReturnTo,
} from "./config";

const VALID_PASSWORD = "a".repeat(32);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("auth config", () => {
  it("toggles offline bypass strictly on RAGBOT_OFFLINE=1", () => {
    vi.stubEnv("RAGBOT_OFFLINE", "1");
    expect(isOfflineAuthBypassEnabled()).toBe(true);
    expect(isAuthEnforced()).toBe(false);

    vi.stubEnv("RAGBOT_OFFLINE", "0");
    expect(isOfflineAuthBypassEnabled()).toBe(false);
    expect(isAuthEnforced()).toBe(true);

    vi.stubEnv("RAGBOT_OFFLINE", "");
    expect(isOfflineAuthBypassEnabled()).toBe(false);
    expect(isAuthEnforced()).toBe(true);
  });

  it("keeps the signed-in mock learner apart from the anonymous offline learner", () => {
    expect(OFFLINE_ANONYMOUS_LEARNER_ID).toBe("offline-learner");
    expect(OFFLINE_MOCK_USER.id).not.toBe(OFFLINE_ANONYMOUS_LEARNER_ID);

    vi.stubEnv("RAGBOT_OFFLINE", "1");
    vi.stubEnv("RAGBOT_OFFLINE_MOCK_USER", "1");
    expect(resolveOfflineLearnerId(undefined)).toBe(OFFLINE_MOCK_USER.id);
    expect(resolveOfflineLearnerId("1")).toBe(OFFLINE_MOCK_USER.id);
    expect(resolveOfflineLearnerId("0")).toBe(OFFLINE_ANONYMOUS_LEARNER_ID);
    expect(resolveOfflineLearnerId("invalid")).toBe(OFFLINE_ANONYMOUS_LEARNER_ID);
    expect(resolveOfflineLearnerId("")).toBe(OFFLINE_ANONYMOUS_LEARNER_ID);

    vi.stubEnv("RAGBOT_OFFLINE_MOCK_USER", "");
    expect(resolveOfflineLearnerId("1")).toBe(OFFLINE_ANONYMOUS_LEARNER_ID);
  });

  it("validates keyless WorkOS PKCE configuration without requiring WORKOS_API_KEY", () => {
    vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
    vi.stubEnv("WORKOS_API_KEY", "");
    expect(isWorkosAuthConfigured()).toBe(true);

    vi.stubEnv("WORKOS_COOKIE_PASSWORD", "too-short");
    expect(isWorkosAuthConfigured()).toBe(false);

    vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "javascript:alert(1)");
    expect(isWorkosAuthConfigured()).toBe(false);

    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "https://shipped-it.dev/auth/callback");
    vi.stubEnv("WORKOS_CLIENT_ID", "   ");
    expect(isWorkosAuthConfigured()).toBe(false);
  });

  it("gates inline Magic Auth strictly on WORKOS_API_KEY plus core WorkOS config", () => {
    vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
    vi.stubEnv("WORKOS_API_KEY", "");
    expect(hasWorkosApiKey()).toBe(false);
    expect(isInlineMagicAuthConfigured()).toBe(false);

    vi.stubEnv("WORKOS_API_KEY", "sk_test_12345");
    expect(hasWorkosApiKey()).toBe(true);
    expect(isInlineMagicAuthConfigured()).toBe(true);

    vi.stubEnv("WORKOS_COOKIE_PASSWORD", "short");
    expect(isInlineMagicAuthConfigured()).toBe(false);
  });

  it("sanitizes returnTo paths and rejects open redirects or auth loops", () => {
    expect(sanitizeReturnTo("/learn/valuation?lesson=val-01-intrinsic-value-narrative-numbers#top")).toBe(
      "/learn/valuation?lesson=val-01-intrinsic-value-narrative-numbers#top",
    );
    expect(sanitizeReturnTo(null)).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeReturnTo("")).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeReturnTo("https://evil.example/steal")).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeReturnTo("//evil.example/steal")).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeReturnTo("/\\evil.example/steal")).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeReturnTo("/learn\r\nSet-Cookie: a=b")).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeReturnTo("/login?returnTo=/learn")).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeReturnTo("/sign-in")).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeReturnTo("/sign-up")).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeReturnTo("/auth/callback?code=123")).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeReturnTo("/api/auth/magic-auth/send")).toBe(DEFAULT_POST_LOGIN_PATH);
    // Dot-segment / backslash / control-char open-redirect bypasses (DEF-0022)
    expect(sanitizeReturnTo("/..//evil.example")).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeReturnTo("/.//evil.example")).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeReturnTo("/learn/../../..//evil.example")).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeReturnTo("/login/..//evil.example")).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeReturnTo("/..\\\\evil.example")).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeReturnTo("/learn/%2e%2e/..//evil.example")).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeReturnTo("/learn\x07bad")).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeReturnTo("/learn\x1fbad")).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeReturnTo("/learn\x7fbad")).toBe(DEFAULT_POST_LOGIN_PATH);
  });

  it("resolves dynamic callback origins strictly for ragbot Vercel Preview hosts", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(resolvePreviewOrigin("ragbot-git-workos-acme-ef4b.vercel.app")).toBeNull();
    expect(resolvePreviewRedirectUri("ragbot-git-workos-acme-ef4b.vercel.app")).toBeUndefined();

    vi.stubEnv("VERCEL_ENV", "preview");
    expect(resolvePreviewOrigin("ragbot-git-workos-acme-ef4b.vercel.app")).toBe(
      "https://ragbot-git-workos-acme-ef4b.vercel.app",
    );
    expect(resolvePreviewRedirectUri("ragbot-git-workos-acme-ef4b.vercel.app")).toBe(
      "https://ragbot-git-workos-acme-ef4b.vercel.app/auth/callback",
    );
    expect(resolvePreviewOrigin("evil.example")).toBeNull();
    expect(resolvePreviewOrigin("ragbot.evil.example")).toBeNull();
    expect(resolvePreviewRedirectUri(null)).toBeUndefined();
  });
});
