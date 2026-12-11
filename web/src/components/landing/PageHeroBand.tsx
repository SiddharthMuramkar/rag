import Link from "next/link";
import type { CSSProperties } from "react";
import { ChevronRight } from "lucide-react";
import { StudioPillLink, VisionPill } from "@/components/brand/BrandMark";

export interface PageHeroStat {
  label: string;
  value: string;
  detail?: string;
}

export interface PageHeroAction {
  label: string;
  href: string;
  showBars?: boolean;
}

export interface PageHeroBandProps {
  /** Breadcrumb label shown next to Home. */
  crumb: string;
  /** Eyebrow badge inside VisionPill. */
  eyebrow: string;
  /** Optional eyebrow link target. */
  eyebrowHref?: string;
  /** Secondary mono badge beside the eyebrow. */
  metaBadge?: string;
  /** Display heading lines or string. */
  title: string;
  /** Optional second line rendered with muted contrast or accent. */
  titleAccent?: string;
  /** Concise editorial lead copy. */
  lead: string;
  /** Optional key metrics strip along the bottom hairline. */
  stats?: readonly PageHeroStat[];
  /** Primary pill CTA. */
  primaryAction?: PageHeroAction;
  /** Secondary quiet pill CTA. */
  secondaryAction?: PageHeroAction;
}

type StaggerStyle = CSSProperties & {
  "--stagger-index": number;
};

function staggerStyle(index: number): StaggerStyle {
  return { "--stagger-index": index };
}

export function PageHeroBand({
  crumb,
  eyebrow,
  eyebrowHref,
  metaBadge,
  title,
  titleAccent,
  lead,
  stats,
  primaryAction,
  secondaryAction,
}: PageHeroBandProps) {
  return (
    <section
      aria-label={`${crumb} overview`}
      className="rex-pane px-[var(--pane-inset)] py-[clamp(2.25rem,4.5vw,4rem)]"
    >
      <div className="mx-auto w-full max-w-[1240px]">
        {/* Top Breadcrumb + Eyebrow Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav
            aria-label="Breadcrumb"
            className="inline-flex items-center gap-1.5 font-mono text-[12px] text-[var(--muted)]"
          >
            <Link href="/" className="transition-colors hover:text-[var(--ink)]">
              Home
            </Link>
            <ChevronRight className="h-3.5 w-3.5 text-[var(--faint)]" aria-hidden="true" />
            <span className="font-medium text-[var(--ink)]">{crumb}</span>
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            <VisionPill href={eyebrowHref}>{eyebrow}</VisionPill>
            {metaBadge ? (
              <span className="inline-flex h-[24px] items-center rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-2.5 font-mono text-[11px] leading-none tracking-[0.02em] text-[var(--muted)]">
                {metaBadge}
              </span>
            ) : null}
          </div>
        </div>

        {/* 12-Col Editorial Headline + Pitch Row */}
        <div className="mt-8 grid grid-cols-1 gap-y-6 min-[1024px]:grid-cols-12 min-[1024px]:items-end min-[1024px]:gap-x-8">
          <div className="min-w-0 min-[1024px]:col-span-7">
            <h1
              className="rex-stagger-in font-display text-[clamp(2.5rem,5.2vw,4.5rem)] font-semibold leading-[0.98] tracking-[-0.038em] text-[var(--ink)]"
              style={staggerStyle(0)}
            >
              <span className="block">{title}</span>
              {titleAccent ? (
                <span className="mt-1 block text-[var(--muted)]">{titleAccent}</span>
              ) : null}
            </h1>
          </div>

          <div className="flex flex-col items-start min-[1024px]:col-span-5">
            <p
              className="rex-stagger-in text-[16.5px] leading-[1.52] tracking-[-0.01em] text-[var(--ink-2)] min-[761px]:text-[18px]"
              style={staggerStyle(1)}
            >
              {lead}
            </p>

            {primaryAction || secondaryAction ? (
              <div className="rex-cta-group rex-stagger-in mt-6" style={staggerStyle(2)}>
                {primaryAction ? (
                  <StudioPillLink
                    href={primaryAction.href}
                    variant="primary"
                    showBars={primaryAction.showBars}
                  >
                    {primaryAction.label}
                  </StudioPillLink>
                ) : null}
                {secondaryAction ? (
                  <StudioPillLink href={secondaryAction.href} variant="secondary">
                    {secondaryAction.label}
                  </StudioPillLink>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {/* Optional Key Metrics Strip */}
        {stats && stats.length > 0 ? (
          <dl
            className="rex-stagger-in mt-8 grid grid-cols-2 gap-4 border-t border-[var(--rule)] pt-6 sm:grid-cols-4"
            style={staggerStyle(3)}
          >
            {stats.map((stat) => (
              <div
                key={stat.label}
                className="flex flex-col gap-1 rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] px-4 py-3"
              >
                <dt className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                  {stat.label}
                </dt>
                <dd className="font-display text-[24px] font-semibold leading-[1.1] tracking-[-0.025em] text-[var(--ink)] tabular-nums">
                  {stat.value}
                </dd>
                {stat.detail ? (
                  <dd className="text-[12.5px] leading-[1.35] text-[var(--muted)]">
                    {stat.detail}
                  </dd>
                ) : null}
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </section>
  );
}
