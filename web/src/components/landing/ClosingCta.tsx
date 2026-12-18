import { ClosingBrandMark, DiversifiedAppMark, VisionPill } from "@/components/brand/BrandMark";
import { CLOSING } from "@/copy/landing";
import { LandingCtas } from "./CtaLinks";

/** Calm obsidian closing invitation with auth-aware CTA and catalog link. */
export function ClosingCta() {
  return (
    <div className="px-[var(--pane-gap)] pb-[var(--pane-gap)]">
      <section
        aria-labelledby="closing-heading"
        className="rex-pane scoped-obsidian px-[var(--pane-inset)] py-[clamp(3rem,5.5vw,4.75rem)]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px"
          style={{
            background:
              "linear-gradient(90deg, transparent, color-mix(in srgb, var(--rex-vision-blue) 48%, transparent) 26%, color-mix(in srgb, var(--rex-vision-violet) 50%, transparent) 52%, color-mix(in srgb, var(--rex-vision-rose) 42%, transparent) 76%, transparent)",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[260px]"
          style={{
            background:
              "radial-gradient(60% 100% at 50% 0%, color-mix(in srgb, var(--rex-vision-blue) 15%, transparent) 0%, color-mix(in srgb, var(--rex-vision-violet) 10%, transparent) 42%, color-mix(in srgb, var(--rex-vision-rose) 5%, transparent) 68%, transparent 100%)",
          }}
        />
        <div className="relative mx-auto flex w-full max-w-[1160px] flex-col items-start justify-between gap-10 lg:flex-row lg:items-center">
          <div className="min-w-0 max-w-[700px]">
            <DiversifiedAppMark size={48} className="mb-5 lg:hidden" />
            <VisionPill>{CLOSING.eyebrow}</VisionPill>
            <h2
              id="closing-heading"
              className="mt-5 font-display text-[clamp(30px,4.6vw,54px)] font-semibold leading-[1.06] tracking-[-0.035em]"
            >
              <span className="block text-[var(--ink)]">{CLOSING.title}</span>
              <span className="-mb-[0.14em] block bg-[linear-gradient(135deg,var(--rex-vision-blue),var(--rex-vision-violet)_52%,var(--rex-vision-rose))] bg-clip-text pb-[0.14em] text-transparent forced-colors:bg-none forced-colors:text-[CanvasText]">
                {CLOSING.titleGradient}
              </span>
            </h2>
            <p className="mt-4 max-w-[54ch] text-[17px] leading-[1.62] text-[var(--ink-2)]">
              {CLOSING.description}
            </p>
            <LandingCtas secondary="lessons" className="mt-8" />
          </div>
          <ClosingBrandMark surface="glass" className="hidden lg:block" />
        </div>
      </section>
    </div>
  );
}
