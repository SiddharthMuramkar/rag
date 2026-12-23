"use client";

import { useSyncExternalStore } from "react";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { OFFLINE_ANONYMOUS_LEARNER_ID } from "@/lib/auth/config";

const never = () => () => undefined;

/**
 * Whose numbers to look for on this device. Null until we know who is signed in, and on the server, which can't look: what
 * it sends has to match the first thing the browser draws.
 */
export function useOwner(): string | null {
  const { user, loading } = useDiversifiedAuth();
  const here = useSyncExternalStore(never, () => true, () => false);
  return !here || loading ? null : (user?.id ?? OFFLINE_ANONYMOUS_LEARNER_ID);
}
