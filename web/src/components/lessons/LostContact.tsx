"use client";

// One calm line at the bottom of the screen when the backend can't be reached or wants a sign-in. It moves nothing.

import { LESSONS } from "@/copy/lessons";
import type { ProgressView } from "./useProgress";

export function LostContact({ progress, contact, retry }: ProgressView) {
  const lost = contact === "lost";
  const out = contact === "signedOut";
  return (
    <div className="lost" role="status" data-shown={lost || out}>
      {lost ? <p>{progress ? LESSONS.lost : LESSONS.lostNew} <button type="button" onClick={retry}>{LESSONS.tryAgain}</button></p> : null}
      {/* A plain link: a prefetch must never start the sign-in flow early. */}
      {out ? <p data-signed-out="">{LESSONS.signedOut} <a href={`/login?returnTo=${encodeURIComponent(typeof window === "undefined" ? "/learn" : window.location.pathname)}`}>{LESSONS.signIn}</a></p> : null}
    </div>
  );
}
