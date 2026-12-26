// The logo and the button styles on their own, with no next/link: the error page needs both, and Next.js sends the error
// page's code with every route.

import { useId } from "react";

export function joinClasses(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/**
 * Diversified vertical three-column geometric mark in the Rex vision palette:
 * sky-cobalt (#8ab0ff), violet (#b080f6, rests at 72% height via .diversified-bar-mid-v
 * and springs smoothly upward to 100% on parent hover/focus), and coral->rose gradient
 * (#ff8b5d -> #e070b4). Uses useId() so SVG gradient IDs never collide across marks.
 */
export function DiversifiedBarsIcon({
  size = 18,
  animate = true,
  className,
}: {
  size?: number;
  animate?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const coralRoseId = `diversified-bar-coral-rose-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      data-orientation="vertical"
      aria-hidden="true"
      className={joinClasses("shrink-0", className)}
    >
      <defs>
        <linearGradient id={coralRoseId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--rex-coral, #ff8b5d)" />
          <stop offset="100%" stopColor="var(--rex-vision-rose, #e070b4)" />
        </linearGradient>
      </defs>
      <rect
        x="1.5"
        y="4.5"
        width="4"
        height="12.5"
        rx="1.6"
        fill="var(--rex-vision-blue, #8ab0ff)"
      />
      <rect
        x="7"
        y="1"
        width="4"
        height="16"
        rx="1.6"
        fill="var(--rex-vision-violet, #b080f6)"
        className={animate ? "diversified-bar-mid-v" : undefined}
      />
      <rect
        x="12.5"
        y="2.5"
        width="4"
        height="14.5"
        rx="1.6"
        fill={`url(#${coralRoseId})`}
      />
    </svg>
  );
}

/**
 * Rex-inspired rounded-square dark obsidian app icon tile housing the 3 luminous
 * vertical Diversified columns with top iridescent ambient glow and crisp glass rim.
 */
export function DiversifiedAppMark({
  size = 64,
  animate = true,
  className,
}: {
  size?: number;
  animate?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const clipId = `diversified-app-clip-${uid}`;
  const bgId = `diversified-app-bg-${uid}`;
  const topGlowId = `diversified-app-glow-${uid}`;
  const sheenId = `diversified-app-sheen-${uid}`;
  const coralRoseId = `diversified-app-coral-rose-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      data-brand-mark="vertical-app-mark"
      data-orientation="vertical"
      className={joinClasses("rex-app-mark-shadow shrink-0", className)}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="1" y="1" width="62" height="62" rx="16" />
        </clipPath>
        <linearGradient id={bgId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#151814" />
          <stop offset="56%" stopColor="#10120f" />
          <stop offset="100%" stopColor="#0b0d0a" />
        </linearGradient>
        <radialGradient id={topGlowId} cx="50%" cy="6%" r="72%">
          <stop offset="0%" stopColor="#8ab0ff" stopOpacity="0.24" />
          <stop offset="44%" stopColor="#b080f6" stopOpacity="0.12" />
          <stop offset="76%" stopColor="#e070b4" stopOpacity="0.04" />
          <stop offset="100%" stopColor="#0b0d0a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={sheenId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.09" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={coralRoseId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--rex-coral, #ff8b5d)" />
          <stop offset="100%" stopColor="var(--rex-vision-rose, #e070b4)" />
        </linearGradient>
      </defs>

      {/* Dark obsidian rounded-square tile */}
      <rect x="1" y="1" width="62" height="62" rx="16" fill={`url(#${bgId})`} />

      <g clipPath={`url(#${clipId})`}>
        {/* Soft top iridescent ambient glow + specular sheen */}
        <rect x="1" y="1" width="62" height="62" fill={`url(#${topGlowId})`} />
        <rect x="1" y="1" width="62" height="28" fill={`url(#${sheenId})`} />

        {/* 3 luminous vertical Diversified columns centered cleanly inside */}
        <rect
          x="14.5"
          y="22"
          width="9"
          height="28"
          rx="3.6"
          fill="var(--rex-vision-blue, #8ab0ff)"
        />
        <rect
          x="27.5"
          y="14"
          width="9"
          height="36"
          rx="3.6"
          fill="var(--rex-vision-violet, #b080f6)"
          className={animate ? "diversified-bar-mid-v" : undefined}
        />
        <rect
          x="40.5"
          y="17.5"
          width="9"
          height="32.5"
          rx="3.6"
          fill={`url(#${coralRoseId})`}
        />
      </g>

      {/* Crisp inner glass rim */}
      <rect
        x="1.5"
        y="1.5"
        width="61"
        height="61"
        rx="15.5"
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="1"
      />
    </svg>
  );
}

/**
 * Diversified logo lockup: supports compact horizontal header lockup (vertical bars + wordmark)
 * and stacked vertical lockup (obsidian app mark above wordmark) for hero, closing, footer, and 404.
 */
export function DiversifiedLogo({
  suffix,
  compact = false,
  orientation = "horizontal",
  className,
}: {
  suffix?: string;
  compact?: boolean;
  orientation?: "horizontal" | "vertical";
  className?: string;
}) {
  if (orientation === "vertical") {
    return (
      <span
        translate="no"
        data-orientation="vertical"
        className={joinClasses(
          "group inline-flex select-none flex-col items-start gap-2.5 leading-none",
          className,
        )}
      >
        <DiversifiedAppMark size={compact ? 36 : 44} />
        <span
          className={joinClasses(
            "font-display font-medium tracking-[-0.035em]",
            compact ? "text-[16px]" : "text-[18px]",
          )}
        >
          <span className="text-[var(--ink)]">Diversified</span>
          {suffix ? (
            <span className="ml-1.5 font-normal text-[var(--muted)]">{suffix}</span>
          ) : null}
        </span>
      </span>
    );
  }

  return (
    <span
      translate="no"
      data-orientation="horizontal"
      className={joinClasses(
        "group inline-flex min-h-[28px] select-none items-center leading-none",
        compact ? "gap-2" : "gap-2.5",
        className,
      )}
    >
      <DiversifiedBarsIcon size={compact ? 15 : 16} />
      <span
        className={joinClasses(
          "font-display font-medium tracking-[-0.035em]",
          compact ? "text-[16px]" : "text-[18px] max-[420px]:text-[17px]",
        )}
      >
        <span className="text-[var(--ink)]">Diversified</span>
        {suffix ? (
          <span className="ml-1.5 font-normal text-[var(--muted)]">{suffix}</span>
        ) : null}
      </span>
    </span>
  );
}

export type SwissButtonVariant = "primary-lg" | "primary-sm" | "quiet-lg" | "quiet-sm";

export function swissButtonClass(variant: SwissButtonVariant, className?: string): string {
  const base =
    "group whitespace-nowrap font-medium leading-none tracking-[-0.014em] motion-reduce:transition-none";
  const styles: Record<SwissButtonVariant, string> = {
    "primary-lg": "lg-btn-ink h-[40px] gap-2 px-5 text-[14px] after:absolute after:-inset-y-[2px] after:inset-x-0 after:content-['']",
    "primary-sm": "lg-btn-ink h-[32px] gap-2 px-3.5 text-[13px] after:absolute after:-inset-y-[6px] after:inset-x-0 after:content-['']",
    "quiet-lg":
      "lg-btn-glass h-[40px] gap-2 px-5 text-[14px] after:absolute after:-inset-y-[2px] after:inset-x-0 after:content-[''] text-[var(--ink-2)] hover:text-[var(--ink)]",
    "quiet-sm":
      "lg-btn-glass h-[32px] gap-2 px-3.5 text-[13px] after:absolute after:-inset-y-[6px] after:inset-x-0 after:content-[''] text-[var(--ink-2)] hover:text-[var(--ink)]",
  };
  return joinClasses(base, styles[variant], className);
}
