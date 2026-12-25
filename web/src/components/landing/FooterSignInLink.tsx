"use client";

import { useDiversifiedAuth } from "@/components/auth/authContext";
import { NAV } from "@/copy/glass/strings";

/** Renders the footer "Sign in" link only when auth is enabled and the visitor is signed out. */
export function FooterSignInLink() {
  const auth = useDiversifiedAuth();
  if (!auth.enabled || auth.user) return null;

  return (
    /* Native anchor prevents prefetch on auth route */
    <a
      href="/login"
      className="inline-flex min-h-[26px] max-[899px]:min-h-11 items-center transition-colors hover:text-[var(--ink)]"
    >
      {NAV.signIn}
    </a>
  );
}
