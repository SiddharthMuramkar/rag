import { CLOSING } from "@/copy/landing";
import { LandingCtas } from "./CtaLinks";

/** Calm editorial closing invitation aligned to the landing grid with auth-aware CTAs. */
export function ClosingCta() {
  return (
    <section
      aria-labelledby="closing-heading"
      className="px-4 pb-16 pt-2 sm:px-6 sm:pb-24 sm:pt-4"
    >
      <div className="mx-auto w-full max-w-[1160px] rounded-[20px] border border-[var(--rule)] bg-[var(--pane)] px-6 py-10 sm:px-10 sm:py-12 lg:px-12 lg:py-14">
        <div className="grid grid-cols-1 gap-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-10">
          <div className="min-w-0">
            <p className="font-mono text-[12px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]">
              {CLOSING.eyebrow}
            </p>
            <h2
              id="closing-heading"
              className="mt-2 max-w-[24ch] font-display text-[clamp(26px,3.4vw,40px)] font-semibold leading-[1.1] tracking-[-0.03em] text-[var(--ink)]"
            >
              {CLOSING.title}
            </h2>
            <p className="mt-3 max-w-[52ch] text-[16.5px] leading-[1.6] text-[var(--ink-2)]">
              {CLOSING.description}
            </p>
          </div>
          <LandingCtas secondary="lessons" className="lg:shrink-0" />
        </div>
      </div>
    </section>
  );
}
