import Link from "next/link";
import type { CSSProperties } from "react";
import { ChevronRight } from "lucide-react";
import { StudioPillLink, VisionPill } from "@/components/brand/BrandMark";
import { cn } from "@/components/workspace/cn";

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
  /** Eyebrow label inside VisionPill. */
  eyebrow: string;
  /** Optional eyebrow link target. */
  eyebrowHref?: string;
  /** Display heading first line. */
  title: string;
  /** Optional second line rendered with calm muted contrast. */
  titleAccent?: string;
  /** Concise plain-English editorial lead copy. */
  lead: string;
  /** Optional plain-English summary facts along the bottom hairline. */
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
        {/* Top Breadcrumb + Single Calm Eyebrow */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav
            aria-label="Breadcrumb"
            className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--muted)]"
          >
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center transition-colors [@media(hover:hover)]:hover:text-[var(--ink)] sm:min-h-0"
            >
              Home
            </Link>
            <ChevronRight className="h-3.5 w-3.5 text-[var(--faint)]" aria-hidden="true" />
            <span className="font-medium text-[var(--ink)]">{crumb}</span>
          </nav>

          <VisionPill href={eyebrowHref}>{eyebrow}</VisionPill>
        </div>

        {/* 12-Col Editorial Headline + Pitch Row */}
        <div className="mt-8 grid grid-cols-1 gap-y-6 min-[1024px]:grid-cols-12 min-[1024px]:items-end min-[1024px]:gap-x-8">
          <div className="min-w-0 min-[1024px]:col-span-7">
            <h1
              className="rex-stagger-in font-display text-[clamp(2rem,7.2vw,4.5rem)] font-semibold leading-[0.98] tracking-[-0.038em] text-[var(--ink)]"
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
              className="rex-stagger-in text-[16.5px] leading-[1.55] tracking-[-0.01em] text-[var(--ink-2)] min-[761px]:text-[18px]"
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

        {/* Optional Key Learner Facts Strip — clean typographic hairline columns */}
        {stats && stats.length > 0 ? (
          <dl
            className="rex-stagger-in mt-9 grid grid-cols-2 gap-y-6 border-t border-[var(--rule)] pt-6 sm:grid-cols-4 sm:gap-y-0 sm:divide-x sm:divide-[var(--rule)]"
            style={staggerStyle(3)}
          >
            {stats.map((stat, idx) => (
              <div
                key={stat.label}
                className={cn(
                  "flex flex-col gap-1",
                  idx >= 2 && "border-t border-[var(--rule)] pt-5 sm:border-t-0 sm:pt-0",
                  idx % 2 === 1 ? "border-l border-[var(--rule)] pl-4 sm:border-l-0" : "pr-4",
                  idx === 0 ? "sm:pl-0 sm:pr-6" : "sm:px-6",
                  idx === stats.length - 1 && "sm:pr-0",
                )}
              >
                <dt className="text-[12px] font-medium text-[var(--muted)]">{stat.label}</dt>
                <dd className="font-display text-[26px] font-semibold leading-[1.12] tracking-[-0.028em] text-[var(--ink)] tabular-nums sm:text-[28px]">
                  {stat.value}
                </dd>
                {stat.detail ? (
                  <dd className="mt-0.5 text-[12.5px] leading-[1.45] text-[var(--muted)]">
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
