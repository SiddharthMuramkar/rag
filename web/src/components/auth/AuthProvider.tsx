"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AuthKitProvider, useAuth } from "@workos-inc/authkit-nextjs/components";
import { signOutAction } from "@/app/auth/actions";
import {
  OFFLINE_MOCK_COOKIE_NAME,
  OFFLINE_MOCK_SESSION_PATH,
} from "@/lib/auth/config";
import { iosBridge, isNativeBridgeHost } from "@/lib/ios/bridge";
import {
  DISABLED_AUTH_STATE,
  DiversifiedAuthContext,
  type AuthUser,
  type DiversifiedAuthState,
} from "./authContext";

const SESSION_RECOVERY_DELAY_MS = 1500;

function hasOfflineMockCookie(): boolean {
  if (typeof document === "undefined" || !document.cookie) {
    return false;
  }
  return document.cookie
    .split(";")
    .some((part) => part.trim() === `${OFFLINE_MOCK_COOKIE_NAME}=1`);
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

function AuthKitBridge({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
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

  return (
    <DiversifiedAuthContext.Provider value={value}>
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

  const value = useMemo<DiversifiedAuthState>(() => {
    if (!activeMockUser) {
      return DISABLED_AUTH_STATE;
    }
    return {
      enabled: true,
      loading: false,
      user: activeMockUser,
      signOutAction,
    };
  }, [activeMockUser]);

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
  const recoveryTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (recoveryTimerRef.current !== null && typeof window !== "undefined") {
        window.clearTimeout(recoveryTimerRef.current);
        recoveryTimerRef.current = null;
      }
    };
  }, []);

  /**
   * Non-reloading `onSessionExpired` handler for `<AuthKitProvider>`.
   * Prevents iOS WKWebView / Mobile Safari wake-up `window.location.reload()` storms when
   * `checkSessionAction()` hits a transient `Failed to fetch` before network radios reconnect.
   */
  const handleSessionExpired = useCallback(() => {
    if (typeof window === "undefined") return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return;
    }
    if (recoveryTimerRef.current !== null) {
      return;
    }
    recoveryTimerRef.current = window.setTimeout(() => {
      recoveryTimerRef.current = null;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }
      if (isNativeBridgeHost()) {
        void iosBridge.auth.refreshSession();
      }
    }, SESSION_RECOVERY_DELAY_MS);
  }, []);

  if (!enabled) {
    return <OfflineAuthBridge mockUser={mockUser}>{children}</OfflineAuthBridge>;
  }

  return (
    <AuthKitProvider onSessionExpired={handleSessionExpired}>
      <AuthKitBridge>{children}</AuthKitBridge>
    </AuthKitProvider>
  );
}
