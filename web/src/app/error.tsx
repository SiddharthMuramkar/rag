"use client";

// Shown in place of a page that broke: one sentence and one button. It leans on as little as possible, with no header and
// no saved state. One kind of break mends itself: a page left open while a new version went live asks for files that are
// gone, so it's loaded again, once, and what they were doing is still on the device.

import "@/components/look/look.css";
import "@/components/landing/site.css";
import { useEffect, useState } from "react";
import { LOST } from "@/copy/lost";

interface AppErrorProps {
  error: Error;
  /** Fetches and draws the page again. */
  retry: () => void;
}

/** When somebody last tried again. A page that breaks again straight away won't be helped by another try. */
let triedAt = -Infinity;
const STRAIGHT_AWAY = 20_000;

const RELOADED_AT = "diversified-reloaded-at";

/** Whether to load the page again for them. Not twice in a row, and not when that can't be remembered. */
function isWorthReloading(error: Error): boolean {
  if (error.name !== "ChunkLoadError") return false;
  try {
    return Date.now() - Number(window.sessionStorage.getItem(RELOADED_AT) ?? 0) > STRAIGHT_AWAY;
  } catch {
    return false;
  }
}

export default function AppError({ error, retry }: AppErrorProps) {
  const [stuck] = useState(() => performance.now() - triedAt < STRAIGHT_AWAY);
  const [reloading] = useState(() => isWorthReloading(error));
  useEffect(() => {
    if (!reloading) return;
    window.sessionStorage.setItem(RELOADED_AT, String(Date.now()));
    window.location.reload();
  }, [reloading]);
  const tryAgain = () => {
    triedAt = performance.now();
    retry();
  };
  if (reloading) return null;
  return (
    <div className="pl site">
      <main id="main-content" tabIndex={-1} className="site-read outline-none">
        <h1 className="pl-title">{LOST.brokenTitle}</h1>
        <p className="pl-text">{LOST.brokenText}</p>
        <div className="site-ways">
          {stuck ? (
            // eslint-disable-next-line @next/next/no-html-link-for-pages -- a full page load clears whatever broke
            <a href="/learn" className="pl-go site-go" data-ready="true">{LOST.lessons}</a>
          ) : <button type="button" className="pl-go site-go" data-ready="true" onClick={tryAgain}>{LOST.again}</button>}
        </div>
      </main>
    </div>
  );
}
