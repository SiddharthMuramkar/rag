"use client";

import { createContext, useContext } from "react";

export type AuthUser = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
};

export type DiversifiedAuthState = {
  enabled: boolean;
  loading: boolean;
  user: AuthUser | null;
  sessionExpired?: boolean;
  signOutAction?: () => Promise<void>;
};

export const DISABLED_AUTH_STATE: DiversifiedAuthState = {
  enabled: false,
  loading: false,
  user: null,
};

export const DiversifiedAuthContext =
  createContext<DiversifiedAuthState>(DISABLED_AUTH_STATE);

export function useDiversifiedAuth(): DiversifiedAuthState {
  return useContext(DiversifiedAuthContext);
}
