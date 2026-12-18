import { ArrowRight } from "lucide-react";
import { COURSE_ANCHOR, HERO, START_HREF } from "@/copy/landing";
import { cn } from "@/lib/cn";

const PILL =
  "group inline-flex h-[48px] items-center gap-2.5 px-6 text-[16px] font-medium leading-none tracking-[-0.015em] whitespace-nowrap max-[400px]:h-auto max-[400px]:min-h-[44px] max-[400px]:whitespace-normal max-[400px]:py-2.5";

/**
 * The two landing calls to action. Both are native anchors: a Next.js Link prefetch
 * must never start the sign-in flow early, and #course is an in-page jump.
 */
export function LandingCtas({ className }: { className?: string }) {
  return (
    <div className={cn("rex-cta-group flex flex-wrap items-center gap-3", className)}>
      <a href={START_HREF} className={cn("lg-btn-ink", PILL)}>
        <span>{HERO.primaryCta}</span>
        <ArrowRight
          className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
          strokeWidth={2}
          aria-hidden="true"
        />
      </a>
      <a href={COURSE_ANCHOR} className={cn("lg-btn-glass text-[var(--ink-2)] hover:text-[var(--ink)]", PILL)}>
        <span>{HERO.secondaryCta}</span>
      </a>
    </div>
  );
}
