import { useId, type ReactNode } from "react";
import { Check } from "lucide-react";
import {
  DiversifiedAppMark,
  StudioPillLink,
  VisionPill,
} from "@/components/brand/BrandMark";
import { CLOSING } from "@/copy/glass/landing";

export interface ClosingCtaAction {
  label: string;
  href: string;
  showBars?: boolean;
}

export interface ClosingCtaBandProps {
  /** Optional explicit aria-label (falls back to heading via aria-labelledby). */
  ariaLabel?: string;
  /** Optional section id for anchor navigation. */
  id?: string;
  /** Eyebrow label inside the closing VisionPill (defaults to CLOSING.eyebrow). */
  eyebrow?: string;
  /** Optional href for the closing VisionPill. */
  eyebrowHref?: string;
  /** Primary display headline line rendered in --ink (defaults to CLOSING.title). */
  title?: string;
  /** Optional second display line rendered with the signature iridescent gradient. */
  titleGradient?: string;
  /** Optional editorial body copy below the heading. */
  description?: ReactNode;
  /** Optional concise proof highlights rendered in a clean frosted grid. */
  highlights?: readonly string[];
  /** Optional quiet callout note rendered inside a frosted glass tile. */
  note?: ReactNode;
  /** Primary editorial CTA action. */
  primaryAction: ClosingCtaAction;
  /** Optional secondary frosted CTA action. */
  secondaryAction?: ClosingCtaAction;
  /** Heading scale: "hero" for homepage closing band, "editorial" for narrative bands. */
  headingSize?: "hero" | "editorial";
}

/**
 * Shared obsidian Liquid Glass closing band used across public marketing pages.
 * Relies exclusively on semantic CSS custom properties from globals.css / rex-fusion.css.
 */
export function ClosingCtaBand({
  ariaLabel,
  id,
  eyebrow = CLOSING.eyebrow,
  eyebrowHref,
  title = CLOSING.title,
  titleGradient,
  description,
  highlights,
  note,
  primaryAction,
  secondaryAction,
  headingSize = "hero",
}: ClosingCtaBandProps) {
  const headingId = useId();

  return (
    <section
      id={id}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabel ? undefined : headingId}
      className="rex-pane scoped-obsidian px-[var(--pane-inset)] py-[clamp(2rem,3.4vw,3rem)]"
    >
      {/* Luminous iridescent top hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px"
        style={{
          background:
            "linear-gradient(90deg, transparent, color-mix(in srgb, var(--rex-vision-blue) 48%, transparent) 26%, color-mix(in srgb, var(--rex-vision-violet) 50%, transparent) 52%, color-mix(in srgb, var(--rex-vision-rose) 42%, transparent) 76%, transparent)",
        }}
      />
      {/* Soft radial zenith aura so dark Liquid Glass chrome catches top light */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[280px]"
        style={{
          background:
            "radial-gradient(60% 100% at 50% 0%, color-mix(in srgb, var(--rex-vision-blue) 15%, transparent) 0%, color-mix(in srgb, var(--rex-vision-violet) 10%, transparent) 42%, color-mix(in srgb, var(--rex-vision-rose) 5%, transparent) 68%, transparent 100%)",
        }}
      />

      <div className="relative mx-auto flex w-full max-w-[1240px] flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
        <div className="max-w-[720px]">
          <DiversifiedAppMark size={36} className="mb-4 lg:hidden" />

          <VisionPill
            href={eyebrowHref}
            className={
              eyebrowHref
                ? "relative after:content-[''] after:absolute after:-inset-y-[10px] after:inset-x-0"
                : undefined
            }
          >
            {eyebrow}
          </VisionPill>

          <h2
            id={headingId}
            className={
              headingSize === "hero"
                ? "mt-4 font-display text-[clamp(28px,3vw,40px)] font-semibold leading-[1.08] tracking-[-0.032em]"
                : "mt-3 font-display text-[clamp(26px,2.8vw,36px)] font-semibold leading-[1.08] tracking-[-0.03em]"
            }
          >
            <span className="block text-[var(--ink)]">{title}</span>
            {titleGradient ? (
              <span className="block pb-[0.14em] -mb-[0.14em] bg-[linear-gradient(135deg,var(--rex-vision-blue),var(--rex-vision-violet)_52%,var(--rex-vision-rose))] bg-clip-text text-transparent forced-colors:bg-none forced-colors:text-[CanvasText]">
                {titleGradient}
              </span>
            ) : null}
          </h2>

          {description ? (
            <div className="mt-3 max-w-[62ch] space-y-3 text-[14.5px] leading-[1.6] text-[var(--ink-2)]">
              {description}
            </div>
          ) : null}

          {highlights && highlights.length > 0 ? (
            <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
              {highlights.map((item) => (
                <li
                  key={item}
                  className="flex items-center gap-2.5 text-[13.5px] leading-[1.45] text-[var(--ink-2)]"
                >
                  <Check
                    className="h-4 w-4 shrink-0 text-[var(--positive)]"
                    strokeWidth={2.25}
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          ) : null}

          {note ? (
            <div className="lg-glass-tile mt-6 inline-flex items-start gap-2.5 rounded-[12px] px-4 py-3 text-[13.5px] leading-[1.52] text-[var(--ink-2)]">
              {note}
            </div>
          ) : null}

          <div className="rex-cta-group mt-5">
            <StudioPillLink
              href={primaryAction.href}
              variant="primary"
              showBars={primaryAction.showBars}
            >
              {primaryAction.label}
            </StudioPillLink>
            {secondaryAction ? (
              <StudioPillLink
                href={secondaryAction.href}
                variant="secondary"
                showBars={secondaryAction.showBars}
              >
                {secondaryAction.label}
              </StudioPillLink>
            ) : null}
          </div>
        </div>

        <DiversifiedAppMark size={44} className="hidden lg:block" />
      </div>
    </section>
  );
}
