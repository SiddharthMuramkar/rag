"use client";

import { useMemo, type ReactNode } from "react";
import { AuthKitProvider, useAuth } from "@workos-inc/authkit-nextjs/components";
import { signOutAction } from "@/app/auth/actions";
import {
  DISABLED_AUTH_STATE,
  DiversifiedAuthContext,
  type DiversifiedAuthState,
} from "./authContext";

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

export function AuthProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  if (!enabled) {
    return (
      <DiversifiedAuthContext.Provider value={DISABLED_AUTH_STATE}>
        {children}
      </DiversifiedAuthContext.Provider>
    );
  }

  return (
    <AuthKitProvider>
      <AuthKitBridge>{children}</AuthKitBridge>
    </AuthKitProvider>
  );
}
