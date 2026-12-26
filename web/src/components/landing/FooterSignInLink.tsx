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
      className="transition-colors hover:text-[var(--ink)] max-[899px]:relative max-[899px]:inline-flex max-[899px]:min-h-11 max-[899px]:min-w-11 max-[899px]:items-center max-[899px]:justify-center min-[900px]:relative min-[900px]:inline-flex min-[900px]:items-center min-[900px]:after:content-[''] min-[900px]:after:absolute min-[900px]:after:-inset-y-3.5 min-[900px]:after:-inset-x-1.5"
    >
      {NAV.signIn}
    </a>
  );
}
