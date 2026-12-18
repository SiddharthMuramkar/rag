import { Check } from "lucide-react";
import { ClosingBrandMark, DiversifiedAppMark, VisionPill } from "@/components/brand/BrandMark";
import { CLOSING } from "@/copy/landing";
import { LandingCtas } from "./CtaLinks";

// Ported from aed6411 ClosingCtaBand: the obsidian closing band, with plain copy.
export function ClosingCta() {
  return (
    <div className="px-[var(--pane-gap)] pb-[var(--pane-gap)]">
      <section
        aria-labelledby="closing-heading"
        className="rex-pane scoped-obsidian px-[var(--pane-inset)] py-[clamp(3.25rem,6vw,5.25rem)]"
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
          className="pointer-events-none absolute inset-x-0 top-0 h-[280px]"
          style={{
            background:
              "radial-gradient(60% 100% at 50% 0%, color-mix(in srgb, var(--rex-vision-blue) 15%, transparent) 0%, color-mix(in srgb, var(--rex-vision-violet) 10%, transparent) 42%, color-mix(in srgb, var(--rex-vision-rose) 5%, transparent) 68%, transparent 100%)",
          }}
        />
        <div className="relative mx-auto flex w-full max-w-[1120px] flex-col items-start justify-between gap-12 lg:flex-row lg:items-center">
          <div className="max-w-[760px]">
            <DiversifiedAppMark size={52} className="mb-6 lg:hidden" />
            <VisionPill>{CLOSING.eyebrow}</VisionPill>
            <h2
              id="closing-heading"
              className="mt-5 font-display text-[clamp(34px,5vw,64px)] font-semibold leading-[1.06] tracking-[-0.036em]"
            >
              <span className="block text-[var(--ink)]">{CLOSING.title}</span>
              <span className="-mb-[0.14em] block bg-[linear-gradient(135deg,var(--rex-vision-blue),var(--rex-vision-violet)_52%,var(--rex-vision-rose))] bg-clip-text pb-[0.14em] text-transparent forced-colors:bg-none forced-colors:text-[CanvasText]">
                {CLOSING.titleGradient}
              </span>
            </h2>
            <p className="mt-4 max-w-[62ch] text-[17px] leading-[1.62] text-[var(--ink-2)]">
              {CLOSING.description}
            </p>
            <ul className="mt-6 grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-2">
              {CLOSING.highlights.map((item) => (
                <li key={item} className="flex items-center gap-2.5 text-[15px] leading-[1.45] text-[var(--ink-2)]">
                  <Check className="h-4 w-4 shrink-0 text-[var(--positive)]" strokeWidth={2.25} aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <LandingCtas className="mt-8" />
          </div>
          <ClosingBrandMark surface="glass" className="hidden lg:block" />
        </div>
      </section>
    </div>
  );
}
