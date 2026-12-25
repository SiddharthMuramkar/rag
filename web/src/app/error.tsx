"use client";

// Shown in place of a page that broke: styled in Liquid Glass while staying tiny (loaded on every
// route, including /learn/[sessionId]) and self-reliant (no SiteHeader/SiteFooter/courseCatalog).
// ChunkLoadError from a fresh deploy reloads once automatically so work kept on the device stays intact.

import { useEffect, useState } from "react";
import { DiversifiedLogo, swissButtonClass } from "@/components/brand/BrandMark";
import { LOST } from "@/copy/lost";
import { BRAND } from "@/copy/strings";
import { CURRICULUM_HREF, LESSONS_HREF } from "@/lib/links";

interface AppErrorProps {
  error: Error & { digest?: string };
  /** Re-fetches and draws the page again (Next.js 16+). */
  retry?: () => void;
  /** Clears the error boundary state directly. */
  reset?: () => void;
}

/** When somebody last tried again. A page that breaks again straight away won't be helped by another try. */
let triedAt = -Infinity;
const STRAIGHT_AWAY = 20_000;

const RELOADED_AT = "diversified-reloaded-at";

/** Whether to load the page again for them. Not twice in a row, and not when that can't be remembered. */
function isWorthReloading(error: Error | undefined): boolean {
  if (error?.name !== "ChunkLoadError") return false;
  try {
    return Date.now() - Number(window.sessionStorage.getItem(RELOADED_AT) ?? 0) > STRAIGHT_AWAY;
  } catch {
    return false;
  }
}

export default function AppError({ error, retry, reset }: AppErrorProps) {
  const [stuck] = useState(() => performance.now() - triedAt < STRAIGHT_AWAY);
  const [reloading] = useState(() => isWorthReloading(error));

  useEffect(() => {
    if (!reloading) return;
    try {
      window.sessionStorage.setItem(RELOADED_AT, String(Date.now()));
    } catch {
      // Storage unavailable; guard above already prevented reload loops.
    }
    window.location.reload();
  }, [reloading]);

  const tryAgain = () => {
    triedAt = performance.now();
    if (retry) {
      retry();
    } else if (reset) {
      reset();
    } else {
      window.location.reload();
    }
  };

  if (reloading) return null;

  const digest = typeof error?.digest === "string" && error.digest.length > 0 ? error.digest : null;

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <header className="rex-glass-nav sticky top-0 z-40 h-[54px] w-full">
        <div className="mx-auto flex h-full w-full max-w-[1380px] items-center justify-between px-4 sm:px-6">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full page load clears whatever broke */}
          <a href="/" aria-label={BRAND.homeLabel} className="inline-flex min-h-[44px] items-center">
            <DiversifiedLogo compact />
          </a>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        <div className="rex-pane-stack">
          <section className="rex-pane px-[var(--pane-inset)] py-14 sm:py-20">
            <div className="mx-auto w-full max-w-[640px]">
              <p className="font-mono text-[12px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]">
                Something Went Wrong
              </p>
              <h1 className="mt-3 font-display text-[clamp(28px,4vw,42px)] font-semibold leading-[1.08] tracking-[-0.032em] text-[var(--ink)]">
                {LOST.brokenTitle}
              </h1>
              <p className="mt-3.5 text-[15px] leading-[1.65] text-[var(--ink-2)]">
                {LOST.brokenText}
              </p>
              {digest ? (
                <p className="mt-3 font-mono text-[12px] text-[var(--muted)]">
                  Reference: {digest}
                </p>
              ) : null}

              <div className="mt-8 flex flex-wrap items-center gap-3">
                {stuck ? (
                  // Full page load clears whatever broke.
                  <a href={LESSONS_HREF} className={swissButtonClass("primary-lg")}>
                    {LOST.lessons}
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={tryAgain}
                    className={swissButtonClass("primary-lg")}
                  >
                    {LOST.again}
                  </button>
                )}
                <a href={CURRICULUM_HREF} className={swissButtonClass("quiet-lg")}>
                  Explore Curriculum
                </a>
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full page load clears whatever broke */}
                <a
                  href="/"
                  className="inline-flex min-h-[44px] items-center px-3 text-[14px] font-medium text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
                >
                  Back to Home
                </a>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
