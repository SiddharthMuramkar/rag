"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { AuthKitProvider, useAuth } from "@workos-inc/authkit-nextjs/components";
import { signOutAction } from "@/app/auth/actions";
import { ACCOUNT_MENU, NAV } from "@/copy/strings";
import {
  isOfflineMockSignedOutValues,
  OFFLINE_MOCK_COOKIE_NAME,
  OFFLINE_MOCK_SESSION_PATH,
  OFFLINE_MOCK_SIGNED_IN_VALUE,
  parseCookieValues,
} from "@/lib/auth/config";
import {
  DISABLED_AUTH_STATE,
  DiversifiedAuthContext,
  type AuthUser,
  type DiversifiedAuthState,
} from "./authContext";

function hasOfflineMockCookie(): boolean {
  if (typeof document === "undefined" || !document.cookie) {
    return false;
  }
  const values = parseCookieValues(document.cookie, OFFLINE_MOCK_COOKIE_NAME);
  return (
    values.length > 0 &&
    !isOfflineMockSignedOutValues(values) &&
    values.every((value) => value === OFFLINE_MOCK_SIGNED_IN_VALUE)
  );
}

function hasOfflineSignedOutCookie(): boolean {
  if (typeof document === "undefined" || !document.cookie) {
    return false;
  }
  const values = parseCookieValues(document.cookie, OFFLINE_MOCK_COOKIE_NAME);
  return values.length > 0 && isOfflineMockSignedOutValues(values);
}

function subscribeNoop(): () => void {
  return () => undefined;
}

function getServerSignedOutSnapshot(): boolean {
  return false;
}

function isValidAuthUser(value: unknown): value is AuthUser {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    candidate.id.length > 0 &&
    typeof candidate.email === "string" &&
    candidate.email.length > 0 &&
    (candidate.firstName === null || typeof candidate.firstName === "string") &&
    (candidate.lastName === null || typeof candidate.lastName === "string")
  );
}

function SessionExpiredBanner({ onDismiss }: { onDismiss: () => void }) {
  const [returnTo] = useState(() =>
    typeof window !== "undefined"
      ? `${window.location.pathname}${window.location.search}`
      : "/learn",
  );

  const href = `/login?returnTo=${encodeURIComponent(returnTo)}`;

  // It floats under the header, so nothing on the page moves when it appears.
  return (
    <div
      role="status"
      data-testid="session-expired-banner"
      className="fixed inset-x-3 top-[66px] z-50 mx-auto flex w-fit max-w-[620px] flex-wrap items-center rounded-[18px] border border-[var(--line)] bg-[var(--paper)] py-1 pl-4 pr-1.5 text-[15px] leading-snug text-[var(--ink)] shadow-lg"
    >
      <span className="py-2 pr-1">{ACCOUNT_MENU.timedOut}</span>
      <a href={href} className="inline-flex min-h-11 items-center px-2.5 font-semibold underline underline-offset-[3px]">
        {NAV.signIn}
      </a>
      <button type="button" onClick={onDismiss} className="min-h-11 cursor-pointer px-2.5 font-medium text-[var(--ink-2)]">
        {ACCOUNT_MENU.dismiss}
      </button>
    </div>
  );
}

function AuthKitBridge({
  sessionExpired,
  onClearExpired,
  children,
}: {
  sessionExpired: boolean;
  onClearExpired: () => void;
  children: ReactNode;
}) {
  const { user, loading } = useAuth();

  useEffect(() => {
    if (user && sessionExpired) {
      onClearExpired();
    }
  }, [user, sessionExpired, onClearExpired]);

  const value = useMemo<DiversifiedAuthState>(
    () => ({
      enabled: true,
      loading,
      sessionExpired,
      user: user
        ? {
            id: user.id,
            email: user.email,
            firstName: user.firstName ?? null,
            lastName: user.lastName ?? null,
          }
        : null,
      signOutAction,
    }),
    [loading, sessionExpired, user],
  );

  return (
    <DiversifiedAuthContext.Provider value={value}>
      {sessionExpired && !user ? <SessionExpiredBanner onDismiss={onClearExpired} /> : null}
      {children}
    </DiversifiedAuthContext.Provider>
  );
}

function OfflineAuthBridge({
  mockUser,
  children,
}: {
  mockUser: AuthUser | null;
  children: ReactNode;
}) {
  const [resolvedMockUser, setResolvedMockUser] = useState<AuthUser | null>(mockUser);
  const [signedOutPending, setSignedOutPending] = useState(false);
  const signedOutCookie = useSyncExternalStore(
    subscribeNoop,
    hasOfflineSignedOutCookie,
    getServerSignedOutSnapshot,
  );

  useEffect(() => {
    if (mockUser || !hasOfflineMockCookie()) {
      return;
    }

    const controller = new AbortController();

    async function hydrateOfflineMockUser() {
      try {
        const response = await fetch(OFFLINE_MOCK_SESSION_PATH, {
          cache: "no-store",
          credentials: "same-origin",
          signal: controller.signal,
        });
        if (!response.ok) return;
        const payload = (await response.json()) as {
          enabled?: boolean;
          user?: unknown;
        };
        if (payload.enabled === true && isValidAuthUser(payload.user)) {
          setResolvedMockUser(payload.user);
        }
      } catch {
        // Ignore abort/network errors — fail closed to disabled offline auth state.
      }
    }

    void hydrateOfflineMockUser();
    return () => controller.abort();
  }, [mockUser]);

  const activeMockUser = mockUser ?? resolvedMockUser;

  // The root layout survives client navigation, so drop the hydrated learner before the
  // server action swaps the cookie and redirects home; otherwise "/" keeps the avatar.
  const signOutOfflineMock = useCallback(async () => {
    setResolvedMockUser(null);
    setSignedOutPending(true);
    await signOutAction();
  }, []);

  const value = useMemo<DiversifiedAuthState>(() => {
    if (signedOutCookie || signedOutPending) {
      return {
        enabled: true,
        loading: false,
        user: null,
      };
    }
    if (activeMockUser) {
      return {
        enabled: true,
        loading: false,
        user: activeMockUser,
        signOutAction: signOutOfflineMock,
      };
    }
    return DISABLED_AUTH_STATE;
  }, [activeMockUser, signedOutCookie, signedOutPending, signOutOfflineMock]);

  return (
    <DiversifiedAuthContext.Provider value={value}>
      {children}
    </DiversifiedAuthContext.Provider>
  );
}

export function AuthProvider({
  enabled,
  mockUser = null,
  children,
}: {
  enabled: boolean;
  mockUser?: AuthUser | null;
  children: ReactNode;
}) {
  const [sessionExpired, setSessionExpired] = useState(false);
  const handleSessionExpired = useCallback(() => {
    // Non-reloading expiry handler (B6): show a sticky banner instead of calling window.location.reload().
    setSessionExpired(true);
  }, []);
  const clearSessionExpired = useCallback(() => {
    setSessionExpired(false);
  }, []);

  if (!enabled) {
    return <OfflineAuthBridge mockUser={mockUser}>{children}</OfflineAuthBridge>;
  }

  return (
    <AuthKitProvider onSessionExpired={handleSessionExpired}>
      <AuthKitBridge sessionExpired={sessionExpired} onClearExpired={clearSessionExpired}>
        {children}
      </AuthKitBridge>
    </AuthKitProvider>
  );
}
