"use client";

// One calm line at the bottom of the screen when the backend can't be reached or wants a sign-in. It moves nothing.

import { useDiversifiedAuth } from "@/components/auth/authContext";
import { LESSONS } from "@/copy/lessons";
import type { ProgressView } from "./useProgress";

export function LostContact({ progress, contact, retry }: ProgressView) {
  const { sessionExpired } = useDiversifiedAuth();
  const lost = contact === "lost";
  // When a session runs out, sign-in says so itself. Saying it twice wouldn't help.
  const out = contact === "signedOut" && !sessionExpired;
  return (
    <div className="lost" role="status" data-shown={lost || out}>
      {lost ? <p>{progress ? LESSONS.lost : LESSONS.lostNew} <button type="button" onClick={retry}>{LESSONS.tryAgain}</button></p> : null}
      {/* A plain link: a prefetch must never start the sign-in flow early. */}
      {out ? <p>{LESSONS.signedOut} <a href={`/login?returnTo=${encodeURIComponent(typeof window === "undefined" ? "/learn" : window.location.pathname)}`}>{LESSONS.signIn}</a></p> : null}
    </div>
  );
}
