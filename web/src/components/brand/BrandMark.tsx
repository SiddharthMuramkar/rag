import Link from "next/link";
import { useId, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/components/workspace/cn";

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
      className={cn("shrink-0", className)}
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
      className={cn("rex-app-mark-shadow shrink-0", className)}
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
        data-orientation="vertical"
        className={cn(
          "group inline-flex select-none flex-col items-start gap-2.5 leading-none",
          className,
        )}
      >
        <DiversifiedAppMark size={compact ? 44 : 56} />
        <span
          className={cn(
            "font-display font-medium tracking-[-0.035em]",
            compact ? "text-[18.5px]" : "text-[21px]",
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
      data-orientation="horizontal"
      className={cn(
        "group inline-flex select-none items-center leading-none",
        compact ? "gap-2" : "gap-2.5",
        className,
      )}
    >
      <DiversifiedBarsIcon size={compact ? 16 : 18} />
      <span
        className={cn(
          "font-display font-medium tracking-[-0.035em]",
          compact ? "text-[18.5px]" : "text-[21px] max-[420px]:text-[19px]",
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

/**
 * Rex dark-glass obsidian studio device mark depicting Diversified's 2-pane workspace:
 * left RAG tutor thread + right A2UI interactive stage with vertical Diversified bars.
 */
export function StudioDeviceIcon({
  size = 56,
  className,
}: {
  size?: number;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const bezelId = `studio-device-bezel-${uid}`;
  const coralRoseId = `studio-device-coral-rose-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      data-orientation="vertical"
      className={cn("rex-app-mark-shadow inline-block shrink-0 align-middle", className)}
    >
      <defs>
        <linearGradient id={bezelId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1e201c" />
          <stop offset="100%" stopColor="#141613" />
        </linearGradient>
        <linearGradient id={coralRoseId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--rex-coral, #ff8b5d)" />
          <stop offset="100%" stopColor="var(--rex-vision-rose, #e070b4)" />
        </linearGradient>
      </defs>

      {/* Obsidian hardware bezel */}
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="15"
        fill={`url(#${bezelId})`}
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="1.25"
      />

      {/* Recessed Rex dark-glass screen */}
      <rect
        x="7"
        y="7"
        width="50"
        height="39"
        rx="9"
        fill="#0d1117"
        stroke="rgba(255,255,255,0.08)"
        strokeWidth="0.75"
      />

      {/* Left pane (grounded tutor thread) */}
      <rect
        x="12"
        y="13"
        width="13"
        height="3.5"
        rx="1.75"
        fill="var(--rex-vision-blue, #8ab0ff)"
      />
      <rect x="12" y="19.5" width="11" height="2.5" rx="1.25" fill="#484f58" />
      <rect x="12" y="24.5" width="13.5" height="2.5" rx="1.25" fill="#30363d" />
      <rect x="12" y="29.5" width="9.5" height="2.5" rx="1.25" fill="#30363d" />
      <rect x="12" y="35.5" width="13" height="4" rx="2" fill="#3dd68c" />

      {/* Split-pane hairline divider */}
      <rect x="29.5" y="11" width="1" height="31" rx="0.5" fill="rgba(255,255,255,0.1)" />

      {/* Right pane (live A2UI interactive stage with vertical Diversified bars) */}
      <rect
        x="34"
        y="13"
        width="18"
        height="3.5"
        rx="1.75"
        fill="var(--rex-coral, #ff8b5d)"
      />
      <rect
        x="34"
        y="20"
        width="18"
        height="19.5"
        rx="4"
        fill="#161b22"
        stroke="rgba(255,255,255,0.08)"
        strokeWidth="0.75"
      />
      <rect
        x="37.2"
        y="27.5"
        width="3.2"
        height="9"
        rx="1.2"
        fill="var(--rex-vision-blue, #8ab0ff)"
      />
      <rect
        x="41.4"
        y="23.5"
        width="3.2"
        height="13"
        rx="1.2"
        fill="var(--rex-vision-violet, #b080f6)"
      />
      <rect
        x="45.6"
        y="25.5"
        width="3.2"
        height="11"
        rx="1.2"
        fill={`url(#${coralRoseId})`}
      />

      {/* Quiet tactile obsidian bezel indicators */}
      <circle cx="24" cy="53" r="1.75" fill="rgba(236,236,234,0.22)" />
      <circle cx="32" cy="53" r="1.75" fill="rgba(236,236,234,0.42)" />
      <circle cx="40" cy="53" r="1.75" fill="rgba(236,236,234,0.22)" />
    </svg>
  );
}

/**
 * Large sculptural dark-glass DiversifiedAppMark composition for closing bands,
 * framed with a subtle Rex iridescent outer halo and obsidian plinth.
 */
export function ClosingBrandMark({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      data-brand-mark="closing-app-mark"
      data-orientation="vertical"
      className={cn("group shrink-0", className)}
    >
      <div className="relative flex h-[152px] w-[152px] items-center justify-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-4 rounded-[40px] opacity-75 blur-2xl transition-opacity duration-[320ms] ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:opacity-100 motion-reduce:transition-none"
          style={{
            background:
              "radial-gradient(circle at 28% 24%, rgba(138, 176, 255, 0.34), transparent 58%), radial-gradient(circle at 52% 46%, rgba(176, 128, 246, 0.28), transparent 60%), radial-gradient(circle at 76% 78%, rgba(255, 139, 93, 0.24), rgba(224, 112, 180, 0.22) 48%, transparent 72%)",
          }}
        />
        <div className="relative flex h-[144px] w-[144px] items-center justify-center rounded-[34px] border border-white/[0.14] bg-[linear-gradient(180deg,rgba(25,27,24,0.88),rgba(11,13,10,0.94))] p-3 shadow-[0_28px_60px_-20px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-md">
          <DiversifiedAppMark size={116} />
        </div>
      </div>
    </div>
  );
}

/**
 * Rex §5.15 inline pill chip with 7px iridescent gradient dot.
 * Renders as Next.js <Link> for internal `/` routes, <a> for `#`/external URLs, or <span>.
 */
export function VisionPill({
  children,
  href,
  className,
}: {
  children: ReactNode;
  href?: string;
  className?: string;
}) {
  const pillClass = cn(
    "rex-vision-pill inline-flex items-center gap-[5px] whitespace-nowrap rounded-full border border-[color-mix(in_srgb,var(--ink)_18%,transparent)] pl-[6px] pr-[8px] align-[1px] text-[12px] font-normal leading-none tracking-[-0.005em] text-[var(--ink)] transition-[border-color,background-color] duration-[150ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
    href
      ? "h-[24px] min-h-[24px] cursor-pointer hover:border-[color-mix(in_srgb,var(--ink)_45%,transparent)] hover:bg-[color-mix(in_srgb,var(--ink)_4%,transparent)] focus-visible:border-[color-mix(in_srgb,var(--ink)_45%,transparent)] focus-visible:bg-[color-mix(in_srgb,var(--ink)_4%,transparent)]"
      : "h-[22px]",
    className,
  );

  const inner = (
    <>
      <span
        aria-hidden="true"
        className="rex-vision-dot h-[7px] w-[7px] shrink-0 rounded-full bg-[linear-gradient(135deg,#8ab0ff,#b080f6_50%,#e070b4)]"
      />
      <span>{children}</span>
    </>
  );

  if (!href) {
    return <span className={pillClass}>{inner}</span>;
  }

  if (href.startsWith("/")) {
    return (
      <Link href={href} className={pillClass}>
        {inner}
      </Link>
    );
  }

  return (
    <a href={href} className={pillClass}>
      {inner}
    </a>
  );
}

export type StudioPillVariant = "primary" | "secondary";

/**
 * Rex §5.2 pill CTA link:
 * - "primary": expanding 999px pill (.rex-cta-primary / .rex-cta-primary-mirror) with
 *   animated circular arrow disc and smooth spring label shift.
 * - "secondary": soft 5% -> 9% translucent ink pill (.rex-cta-secondary).
 */
export function StudioPillLink({
  href,
  variant = "primary",
  mirror = false,
  showBars = false,
  children,
  className,
}: {
  href: string;
  variant?: StudioPillVariant;
  mirror?: boolean;
  showBars?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const isInternal = href.startsWith("/");

  if (variant === "secondary") {
    const secondaryClass = cn(
      "rex-cta-secondary group inline-flex h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[var(--fill-soft,color-mix(in_srgb,var(--ink)_5%,transparent))] px-[24px] text-[15.5px] font-normal leading-none tracking-[-0.015em] text-[var(--ink-2)] transition-[background-color,color,transform] duration-[320ms] ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-[var(--fill-soft-hover,color-mix(in_srgb,var(--ink)_9%,transparent))] hover:text-[var(--ink)] focus-visible:bg-[var(--fill-soft-hover,color-mix(in_srgb,var(--ink)_9%,transparent))] focus-visible:text-[var(--ink)] motion-reduce:transition-none motion-reduce:transform-none",
      className,
    );

    const secondaryInner = (
      <>
        {showBars ? <DiversifiedBarsIcon size={16} /> : null}
        <span>{children}</span>
      </>
    );

    return isInternal ? (
      <Link href={href} className={secondaryClass}>
        {secondaryInner}
      </Link>
    ) : (
      <a href={href} className={secondaryClass}>
        {secondaryInner}
      </a>
    );
  }

  const primaryClass = cn(
    "group relative z-0 inline-flex h-[46px] items-center overflow-visible whitespace-nowrap rounded-full text-[15.5px] font-medium leading-none tracking-[-0.02em] text-[var(--on-fill)]",
    mirror
      ? "rex-cta-primary-mirror pl-[22px] pr-[48px] before:pointer-events-none before:absolute before:inset-y-0 before:-left-[14px] before:right-0 before:-z-10 before:rounded-full before:bg-[var(--fill)] before:content-[''] before:[clip-path:inset(0_0_0_14px_round_999px)] before:transition-[clip-path,background-color] before:duration-[320ms] before:ease-[cubic-bezier(0.32,0.72,0,1)] hover:before:[clip-path:inset(0_round_999px)] focus-visible:before:[clip-path:inset(0_round_999px)] motion-reduce:before:transition-none motion-reduce:hover:before:[clip-path:inset(0_0_0_14px_round_999px)] motion-reduce:focus-visible:before:[clip-path:inset(0_0_0_14px_round_999px)]"
      : "rex-cta-primary pl-[48px] pr-[22px] before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:-right-[14px] before:-z-10 before:rounded-full before:bg-[var(--fill)] before:content-[''] before:[clip-path:inset(0_14px_0_0_round_999px)] before:transition-[clip-path,background-color] before:duration-[320ms] before:ease-[cubic-bezier(0.32,0.72,0,1)] hover:before:[clip-path:inset(0_round_999px)] focus-visible:before:[clip-path:inset(0_round_999px)] motion-reduce:before:transition-none motion-reduce:hover:before:[clip-path:inset(0_14px_0_0_round_999px)] motion-reduce:focus-visible:before:[clip-path:inset(0_14px_0_0_round_999px)]",
    className,
  );

  const primaryInner = (
    <>
      <span
        aria-hidden="true"
        className={cn(
          "rex-cta-glyph pointer-events-none absolute inset-y-0 my-auto inline-flex h-[34px] w-[34px] items-center justify-center rounded-full",
          mirror ? "right-[6px]" : "left-[6px]",
        )}
      >
        <span className="rex-cta-disc pointer-events-none absolute inset-0 rounded-full bg-[var(--on-fill)] opacity-0 [transform:scale(0.5)] transition-[transform,opacity] duration-[320ms] ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:opacity-100 group-hover:[transform:scale(1)] group-focus-visible:opacity-100 group-focus-visible:[transform:scale(1)] motion-reduce:transition-none motion-reduce:transform-none motion-reduce:group-hover:transform-none motion-reduce:group-focus-visible:transform-none" />
        <ArrowRight
          className="rex-cta-arrow relative z-10 h-[16px] w-[16px] text-[var(--on-fill)] transition-[color,transform] duration-[320ms] ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:text-[var(--fill)] group-hover:[transform:translateX(1px)] group-focus-visible:text-[var(--fill)] group-focus-visible:[transform:translateX(1px)] motion-reduce:transition-none motion-reduce:group-hover:transform-none motion-reduce:group-focus-visible:transform-none"
          strokeWidth={2}
        />
      </span>
      <span
        className={cn(
          "rex-cta-label inline-flex items-center gap-2 transition-transform duration-[320ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none motion-reduce:group-hover:transform-none motion-reduce:group-focus-visible:transform-none",
          mirror
            ? "group-hover:[transform:translateX(-10px)] group-focus-visible:[transform:translateX(-10px)]"
            : "group-hover:[transform:translateX(10px)] group-focus-visible:[transform:translateX(10px)]",
        )}
      >
        {showBars ? <DiversifiedBarsIcon size={16} /> : null}
        <span>{children}</span>
      </span>
    </>
  );

  return isInternal ? (
    <Link href={href} className={primaryClass}>
      {primaryInner}
    </Link>
  ) : (
    <a href={href} className={primaryClass}>
      {primaryInner}
    </a>
  );
}

export type SwissButtonVariant = "primary-lg" | "primary-sm" | "quiet-lg" | "quiet-sm";

export function swissButtonClass(variant: SwissButtonVariant, className?: string): string {
  const base =
    "group inline-flex items-center justify-center gap-2.5 whitespace-nowrap rounded-full font-medium leading-none tracking-[-0.014em] transition-[background-color,color,border-color,opacity,transform] duration-[220ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none disabled:cursor-not-allowed disabled:border-transparent disabled:bg-[var(--track)] disabled:text-[var(--muted)] disabled:hover:border-transparent disabled:hover:bg-[var(--track)] disabled:hover:text-[var(--muted)]";
  const styles: Record<SwissButtonVariant, string> = {
    "primary-lg":
      "h-[48px] bg-[var(--fill)] px-[24px] text-[15.5px] text-[var(--on-fill)] hover:bg-[var(--fill-hover,color-mix(in_srgb,var(--fill)_86%,transparent))] active:bg-[var(--fill-active,color-mix(in_srgb,var(--fill)_78%,transparent))]",
    "primary-sm":
      "h-[36px] bg-[var(--fill)] px-[16px] text-[14px] text-[var(--on-fill)] hover:bg-[var(--fill-hover,color-mix(in_srgb,var(--fill)_86%,transparent))] active:bg-[var(--fill-active,color-mix(in_srgb,var(--fill)_78%,transparent))]",
    "quiet-lg":
      "h-[48px] border border-transparent bg-[var(--fill-soft,color-mix(in_srgb,var(--ink)_5%,transparent))] px-[24px] text-[15.5px] font-normal text-[var(--ink-2)] hover:border-[var(--rule)] hover:bg-[var(--fill-soft-hover,color-mix(in_srgb,var(--ink)_9%,transparent))] hover:text-[var(--ink)]",
    "quiet-sm":
      "h-[36px] border border-transparent bg-[var(--fill-soft,color-mix(in_srgb,var(--ink)_5%,transparent))] px-[16px] text-[14px] font-normal text-[var(--ink-2)] hover:border-[var(--rule)] hover:bg-[var(--fill-soft-hover,color-mix(in_srgb,var(--ink)_9%,transparent))] hover:text-[var(--ink)]",
  };
  return cn(base, styles[variant], className);
}

export function SwissLinkButton({
  href,
  variant = "primary-lg",
  showBars = false,
  children,
  className,
}: {
  href: string;
  variant?: SwissButtonVariant;
  showBars?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link href={href} className={swissButtonClass(variant, className)}>
      {showBars ? <DiversifiedBarsIcon size={variant.endsWith("-sm") ? 15 : 17} /> : null}
      <span>{children}</span>
    </Link>
  );
}
