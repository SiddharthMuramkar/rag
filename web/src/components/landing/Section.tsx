import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface LandingSectionProps {
  id: string;
  heading: string;
  eyebrow?: string;
  intro?: string;
  headerAction?: ReactNode;
  divider?: boolean;
  children: ReactNode;
  className?: string;
}

/** One editorial landing section: anchor id, optional eyebrow, h2, intro, optional action. */
export function LandingSection({
  id,
  heading,
  eyebrow,
  intro,
  headerAction,
  divider = false,
  children,
  className,
}: LandingSectionProps) {
  const headingId = `${id}-heading`;
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={cn("scroll-mt-20 px-4 py-14 sm:px-6 sm:py-20", className)}
    >
      <div
        className={cn(
          "mx-auto w-full max-w-[1160px]",
          divider && "border-t border-[var(--rule)] pt-14 sm:pt-16",
        )}
      >
        <div
          className={cn(
            headerAction
              ? "flex flex-col gap-5 md:flex-row md:items-end md:justify-between"
              : undefined,
          )}
        >
          <div className="min-w-0">
            {eyebrow ? (
              <p className="font-mono text-[12px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]">
                {eyebrow}
              </p>
            ) : null}
            <h2
              id={headingId}
              className={cn(
                "max-w-[26ch] font-display text-[clamp(26px,3.2vw,40px)] font-semibold leading-[1.1] tracking-[-0.03em] text-[var(--ink)]",
                eyebrow && "mt-2",
              )}
            >
              {heading}
            </h2>
            {intro ? (
              <p className="mt-3 max-w-[44rem] text-[16.5px] leading-[1.6] text-[var(--ink-2)]">
                {intro}
              </p>
            ) : null}
          </div>
          {headerAction ? <div className="shrink-0">{headerAction}</div> : null}
        </div>
        <div className="mt-8">{children}</div>
      </div>
    </section>
  );
}

export const CARD_CLASS =
  "rounded-[16px] border border-[var(--rule)] bg-[var(--paper)] p-5 shadow-[inset_0_1px_0_rgb(255_255_255/0.8)] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]";
