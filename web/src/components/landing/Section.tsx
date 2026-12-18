import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface LandingSectionProps {
  id: string;
  heading: string;
  intro?: string;
  children: ReactNode;
  className?: string;
}

/** One landing section: an anchor id, an h2 and an optional plain intro line. */
export function LandingSection({ id, heading, intro, children, className }: LandingSectionProps) {
  const headingId = `${id}-heading`;
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={cn("scroll-mt-20 px-5 py-14 sm:py-16", className)}
    >
      <div className="mx-auto w-full max-w-[1120px]">
        <h2
          id={headingId}
          className="max-w-[28ch] font-display text-[clamp(26px,3.2vw,38px)] font-semibold leading-[1.12] tracking-[-0.03em] text-[var(--ink)]"
        >
          {heading}
        </h2>
        {intro ? (
          <p className="mt-3 max-w-[44rem] text-[17px] leading-[1.6] text-[var(--ink-2)]">{intro}</p>
        ) : null}
        <div className="mt-8">{children}</div>
      </div>
    </section>
  );
}

export const CARD_CLASS =
  "rounded-[16px] border border-[var(--rule)] bg-[var(--paper)] p-5 shadow-[inset_0_1px_0_rgb(255_255_255/0.8)] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]";
