import { Fragment } from "react";
import { HERO } from "@/copy/landing";
import { COURSE_TOTALS } from "@/generated/courseOutline";
import { LandingCtas } from "./CtaLinks";

/** Compact editorial hero: fits cleanly above the fold on desktop and mobile so the live sample starts right below. */
export function Hero() {
  const scopeParts = HERO.scopeParts(COURSE_TOTALS);

  return (
    <section
      aria-labelledby="hero-heading"
      className="px-4 pb-8 pt-10 sm:px-6 sm:pb-10 sm:pt-14 lg:pb-12 lg:pt-16"
    >
      <div className="mx-auto w-full max-w-[1160px]">
        <div className="grid grid-cols-1 gap-7 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-start lg:gap-12">
          <div className="min-w-0">
            <p
              data-testid="hero-scope"
              className="public-num font-mono text-[13px] font-medium tracking-[0.01em] text-[var(--muted)]"
            >
              {scopeParts.map((part, index) => (
                <Fragment key={part}>
                  {index > 0 ? <span aria-hidden="true"> · </span> : null}
                  <span className="whitespace-nowrap">{part}</span>
                </Fragment>
              ))}
            </p>
            <h1
              id="hero-heading"
              className="mt-3 max-w-[16ch] font-display text-[clamp(34px,5.2vw,60px)] font-semibold leading-[1.04] tracking-[-0.036em] text-[var(--ink)]"
            >
              {HERO.title}
            </h1>
          </div>
          <div className="min-w-0 lg:pt-1">
            <p className="max-w-[48ch] text-[clamp(16px,1.45vw,18.5px)] leading-[1.6] text-[var(--ink-2)]">
              {HERO.lead}
            </p>
            <LandingCtas showAlternateLink className="mt-6" />
          </div>
        </div>
      </div>
    </section>
  );
}
