"use client";

import Link from "next/link";
import { swissButtonClass } from "@/components/brand/BrandMark";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { CURRICULUM_HREF } from "@/lib/curriculum/courseCatalog";

interface AppErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function AppError({ error, reset }: AppErrorProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        <div className="rex-pane-stack">
          <section className="rex-pane px-[var(--pane-inset)] py-14 sm:py-20">
            <div className="mx-auto w-full max-w-[640px]">
              <p className="font-mono text-[12px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]">
                Something Went Wrong
              </p>
              <h1 className="mt-3 font-display text-[clamp(28px,4vw,42px)] font-semibold leading-[1.08] tracking-[-0.032em] text-[var(--ink)]">
                We hit an unexpected snag.
              </h1>
              <p className="mt-3.5 text-[15px] leading-[1.65] text-[var(--ink-2)]">
                Your saved progress is safe. Try reloading this view, or return to the curriculum
                to continue learning.
              </p>
              {error.digest ? (
                <p className="mt-3 font-mono text-[12px] text-[var(--muted)]">
                  Reference: {error.digest}
                </p>
              ) : null}

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => reset()}
                  className={swissButtonClass("primary-lg")}
                >
                  Try Again
                </button>
                <Link href={CURRICULUM_HREF} className={swissButtonClass("quiet-lg")}>
                  Explore Curriculum
                </Link>
                <Link
                  href="/"
                  className="inline-flex min-h-[40px] items-center px-3 text-[14px] font-medium text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
                >
                  Back to Home
                </Link>
              </div>
            </div>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
