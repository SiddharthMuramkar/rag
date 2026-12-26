import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { StudioPillLink, VisionPill } from "@/components/brand/BrandMark";
import { cn } from "@/lib/cn";

export interface PageHeroStat {
  label: string;
  value: string;
  detail?: string;
}

export interface PageHeroAction {
  label: string;
  href: string;
  showBars?: boolean;
  icon?: ReactNode;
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
  /** Optional plain-English summary facts along the bottom strip. */
  stats?: readonly PageHeroStat[];
  /** Visual presentation of stats: clean hairline columns (default) or unified Liquid Glass rail. */
  statsVariant?: "hairline" | "glass";
  /** Optional ambient radial glow behind the hero surface. */
  ambientGlow?: boolean;
  /** Smaller headline (~44px) for dense utility pages such as the curriculum. */
  compact?: boolean;
  /** Primary pill CTA. */
  primaryAction?: PageHeroAction;
  /** Secondary quiet pill CTA. */
  secondaryAction?: PageHeroAction;
  /** Optional quiet ghost link beside the pill CTAs. */
  tertiaryAction?: PageHeroAction;
}

type StaggerStyle = CSSProperties & {
  "--stagger-index": number;
};

function staggerStyle(index: number): StaggerStyle {
  return { "--stagger-index": index };
}

function isInternalHref(href: string): boolean {
  return href.startsWith("/") && !href.startsWith("//");
}

function ActionLink({
  href,
  className,
  children,
}: {
  href: string;
  className: string;
  children: ReactNode;
}) {
  return isInternalHref(href) ? (
    <Link href={href} className={className}>
      {children}
    </Link>
  ) : (
    <a href={href} className={className}>
      {children}
    </a>
  );
}

export function PageHeroBand({
  crumb,
  eyebrow,
  eyebrowHref,
  title,
  titleAccent,
  lead,
  stats,
  statsVariant = "hairline",
  ambientGlow = false,
  compact = false,
  primaryAction,
  secondaryAction,
  tertiaryAction,
}: PageHeroBandProps) {
  return (
    <section
      aria-label={`${crumb} overview`}
      className={cn(
        "rex-pane px-[var(--pane-inset)] py-[clamp(1.5rem,2.6vw,2.25rem)]",
        ambientGlow && "relative overflow-hidden",
      )}
    >
      {ambientGlow ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full opacity-45 blur-3xl"
          style={{
            background:
              "radial-gradient(circle, color-mix(in srgb, var(--blue) 22%, transparent) 0%, color-mix(in srgb, var(--fin-growth) 14%, transparent) 55%, transparent 75%)",
          }}
        />
      ) : null}

      <div className={cn("mx-auto w-full max-w-[1240px]", ambientGlow && "relative")}>
        {/* Top Breadcrumb + Single Calm Eyebrow */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav
            aria-label="Breadcrumb"
            className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--muted)]"
          >
            <Link
              href="/"
              className="relative z-10 -my-3 inline-flex min-h-[44px] min-w-[44px] items-center transition-colors hover:text-[var(--ink)]"
            >
              Home
            </Link>
            <ChevronRight className="h-3.5 w-3.5 text-[var(--faint)]" aria-hidden="true" />
            <span className="font-medium text-[var(--ink)]">{crumb}</span>
          </nav>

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
        </div>

        {/* 12-Col Editorial Headline + Pitch Row */}
        <div className="mt-5 grid grid-cols-1 gap-y-4 min-[1024px]:grid-cols-12 min-[1024px]:items-start min-[1024px]:gap-x-10">
          <div className={cn("min-w-0", compact ? "min-[1024px]:col-span-5" : "min-[1024px]:col-span-7")}>
            <h1
              className={cn(
                "rex-stagger-in font-display font-semibold tracking-[-0.034em] text-[var(--ink)] [text-wrap:balance]",
                compact
                  ? "text-[clamp(2rem,3.1vw,2.75rem)]"
                  : "text-[clamp(2.125rem,3.8vw,3.5rem)]",
                // After the size: tailwind-merge drops an earlier leading-* when a text-[size] follows.
                "leading-[1.1]",
              )}
              style={staggerStyle(0)}
            >
              <span className="block">{title}</span>
              {titleAccent ? (
                <span className="mt-1 block leading-[1.1] text-[var(--muted)]">{titleAccent}</span>
              ) : null}
            </h1>
          </div>

          <div className={cn("flex flex-col items-start", compact ? "min-[1024px]:col-span-7" : "min-[1024px]:col-span-5")}>
            <p
              className="rex-stagger-in max-w-[52ch] text-[15.5px] leading-[1.55] tracking-[-0.006em] [text-wrap:balance] text-[var(--ink-2)] min-[761px]:text-[16px]"
              style={staggerStyle(1)}
            >
              {lead}
            </p>

            {primaryAction || secondaryAction || tertiaryAction ? (
              <div className="rex-cta-group rex-stagger-in mt-4" style={staggerStyle(2)}>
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
                  secondaryAction.icon ? (
                    <ActionLink
                      href={secondaryAction.href}
                      className="lg-btn-glass h-[44px] gap-2 px-5 text-[14.5px] font-medium tracking-[-0.006em]"
                    >
                      {secondaryAction.icon}
                      <span>{secondaryAction.label}</span>
                    </ActionLink>
                  ) : (
                    <StudioPillLink href={secondaryAction.href} variant="secondary">
                      {secondaryAction.label}
                    </StudioPillLink>
                  )
                ) : null}
                {tertiaryAction ? (
                  <ActionLink
                    href={tertiaryAction.href}
                    className="lg-btn-ghost relative h-[40px] px-3.5 text-[14px] font-medium max-[639px]:basis-full max-[639px]:justify-start max-[639px]:px-0 after:content-[''] after:absolute after:-inset-y-1 after:inset-x-0"
                  >
                    {tertiaryAction.label}
                  </ActionLink>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {/* Optional Key Learner Facts Strip — hairline columns or unified Liquid Glass rail */}
        {stats && stats.length > 0 ? (
          statsVariant === "glass" ? (
            <dl
              className="lg-glass-card rex-stagger-in mt-5 grid grid-cols-2 overflow-hidden rounded-[16px] sm:grid-cols-4 sm:divide-x sm:divide-[var(--glass-divider-color)]"
              style={staggerStyle(3)}
            >
              {stats.map((stat, idx) => (
                <div
                  key={stat.label}
                  className={cn(
                    "flex flex-col gap-1 px-4 py-2.5 sm:px-5 sm:py-3",
                    idx >= 2 && "border-t border-[var(--glass-divider-color)] sm:border-t-0",
                    idx % 2 === 1 && "border-l border-[var(--glass-divider-color)] sm:border-l-0",
                  )}
                >
                  <dt className="text-[12px] font-medium text-[var(--muted)]">{stat.label}</dt>
                  <dd className="font-display text-[19px] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--ink)] tabular-nums sm:text-[20px]">
                    {stat.value}
                  </dd>
                  {stat.detail ? (
                    <dd className="text-[12.5px] leading-[1.4] text-[var(--muted)]">
                      {stat.detail}
                    </dd>
                  ) : null}
                </div>
              ))}
            </dl>
          ) : (
            <dl
              className="rex-stagger-in mt-6 grid grid-cols-2 gap-y-5 border-t border-[var(--rule)] pt-5 sm:grid-cols-4 sm:gap-y-0 sm:divide-x sm:divide-[var(--rule)]"
              style={staggerStyle(3)}
            >
              {stats.map((stat, idx) => (
                <div
                  key={stat.label}
                  className={cn(
                    "flex flex-col gap-1",
                    idx % 2 === 1 ? "border-l border-[var(--rule)] pl-4 sm:border-l-0" : "pr-4",
                    idx === 0 ? "sm:pl-0 sm:pr-6" : "sm:px-6",
                    idx === stats.length - 1 && "sm:pr-0",
                  )}
                >
                  <dt className="text-[12px] font-medium text-[var(--muted)]">{stat.label}</dt>
                  <dd className="font-display text-[22px] font-semibold leading-[1.12] tracking-[-0.028em] text-[var(--ink)] tabular-nums sm:text-[24px]">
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
          )
        ) : null}
      </div>
    </section>
  );
}
