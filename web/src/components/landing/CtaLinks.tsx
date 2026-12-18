"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { HERO, LESSONS_HREF, SAMPLE_ANCHOR, START_HREF } from "@/copy/landing";
import { COURSE_TOTALS } from "@/generated/courseOutline";
import { cn } from "@/lib/cn";

const PILL =
  "group inline-flex min-h-[44px] h-[48px] max-w-full items-center justify-center gap-2.5 px-6 text-[16px] font-medium leading-none tracking-[-0.015em] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] max-[420px]:h-auto max-[420px]:min-h-[44px] max-[420px]:whitespace-normal max-[420px]:px-5 max-[420px]:py-3 max-[420px]:text-center";

const QUIET_LINK =
  "group inline-flex min-h-[44px] w-fit max-w-full items-center gap-1.5 rounded-md px-1 text-[15px] font-medium text-[var(--ink-2)] underline decoration-[var(--rule)] underline-offset-4 transition-colors hover:text-[var(--ink)] hover:decoration-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]";

export interface LandingCtasProps {
  /** Which secondary pill to render. Defaults to "sample" when signed out and "lessons" when signed in. */
  secondary?: "sample" | "lessons";
  /** Render the complementary quiet link underneath the pills (used in the Hero). */
  showAlternateLink?: boolean;
  className?: string;
}

/**
 * Auth-aware landing calls to action.
 * Signed-out primary uses a native anchor so Next.js Link prefetch never starts sign-in early.
 */
export function LandingCtas({ secondary, showAlternateLink = false, className }: LandingCtasProps) {
  const { user } = useDiversifiedAuth();
  const isSignedIn = user !== null;
  const resolvedSecondary = secondary ?? (isSignedIn ? "lessons" : "sample");
  const browseLabel = HERO.browseCta(COURSE_TOTALS.lessons);

  return (
    <div className={cn("flex flex-col items-start gap-2", className)}>
      <div className="rex-cta-group flex max-w-full flex-wrap items-center gap-3">
        {isSignedIn ? (
          <Link href="/learn" className={cn("lg-btn-ink", PILL)}>
            <span>{HERO.continueCta}</span>
            <ArrowRight
              className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
              strokeWidth={2}
              aria-hidden="true"
            />
          </Link>
        ) : (
          <a href={START_HREF} className={cn("lg-btn-ink", PILL)}>
            <span>{HERO.primaryCta}</span>
            <ArrowRight
              className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
              strokeWidth={2}
              aria-hidden="true"
            />
          </a>
        )}

        {resolvedSecondary === "lessons" ? (
          <Link
            href={LESSONS_HREF}
            className={cn("lg-btn-glass text-[var(--ink-2)] hover:text-[var(--ink)]", PILL)}
          >
            <span>{browseLabel}</span>
          </Link>
        ) : (
          <a
            href={SAMPLE_ANCHOR}
            className={cn("lg-btn-glass text-[var(--ink-2)] hover:text-[var(--ink)]", PILL)}
          >
            <span>{HERO.secondaryCta}</span>
          </a>
        )}
      </div>

      {showAlternateLink ? (
        resolvedSecondary === "sample" ? (
          <Link href={LESSONS_HREF} className={QUIET_LINK}>
            <span>{browseLabel}</span>
            <ArrowRight
              className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
              strokeWidth={2}
              aria-hidden="true"
            />
          </Link>
        ) : (
          <a href={SAMPLE_ANCHOR} className={QUIET_LINK}>
            <span>{HERO.secondaryCta}</span>
            <ArrowRight
              className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
              strokeWidth={2}
              aria-hidden="true"
            />
          </a>
        )
      ) : null}
    </div>
  );
}
