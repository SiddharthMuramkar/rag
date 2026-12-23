"use client";

import "@/components/look/look.css";
import "./account.css";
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
import { bffGet } from "@/lib/bff";
import { signInHref } from "@/lib/links";
import { putAway, readSignIn, signedIn, watchSignIn } from "@/lib/signIn";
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

const signInHere = (): string => signInHref(`${window.location.pathname}${window.location.search}`);

/** Said once, under the header, whichever request found out. Signing in leads back to the page it was said on. */
function SignedOutNotice() {
  const out = useSyncExternalStore(watchSignIn, readSignIn, () => "in") === "out";
  return (
    <div role="status">
      {out ? (
        <div className="pl signed-out" data-testid="signed-out">
          <p>{ACCOUNT_MENU.signedOut}</p>
          {/* A plain link: a prefetch must never start the sign-in early. The page may have changed since this appeared. */}
          <a className="pl-go" data-ready="true" href={signInHere()} onClick={(e) => { e.currentTarget.href = signInHere(); }}>{NAV.signIn}</a>
          <button type="button" className="pl-chip" onClick={putAway}>{ACCOUNT_MENU.dismiss}</button>
        </div>
      ) : null}
    </div>
  );
}

/** AuthKit calls this whenever it couldn't ask, so also without a connection. Our own backend knows for sure. */
const checkSignIn = (): void => void bffGet("/api/course/history?limit=1").catch(() => undefined);

function AuthKitBridge({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const id = user?.id;
  // They've signed in again, perhaps in another tab.
  useEffect(() => { if (id) signedIn(); }, [id]);

  const value = useMemo<DiversifiedAuthState>(
    () => ({
      enabled: true,
      loading,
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
    [loading, user],
  );

  return <DiversifiedAuthContext.Provider value={value}>{children}</DiversifiedAuthContext.Provider>;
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
  return (
    <>
      <SignedOutNotice />
      {enabled ? (
        <AuthKitProvider onSessionExpired={checkSignIn}><AuthKitBridge>{children}</AuthKitBridge></AuthKitProvider>
      ) : (
        <OfflineAuthBridge mockUser={mockUser}>{children}</OfflineAuthBridge>
      )}
    </>
  );
}
