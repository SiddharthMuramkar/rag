import Link from "next/link";
import { useId, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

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

export type ClosingBrandMarkSurface = "glass" | "obsidian";

/**
 * Large sculptural DiversifiedAppMark composition for closing bands, framed with
 * a subtle iridescent outer halo and either a theme-adaptive frosted Liquid Glass
 * plinth (`surface="glass"`, default) or a deep obsidian plinth (`surface="obsidian"`).
 */
export function ClosingBrandMark({
  className,
  surface = "glass",
}: {
  className?: string;
  surface?: ClosingBrandMarkSurface;
}) {
  return (
    <div
      aria-hidden="true"
      data-brand-mark="closing-app-mark"
      data-orientation="vertical"
      data-surface={surface}
      className={cn("group shrink-0", className)}
    >
      <div className="relative flex h-[144px] w-[144px] items-center justify-center">
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute -inset-4 rounded-[44px] blur-2xl transition-opacity duration-[320ms] ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:opacity-100 motion-reduce:transition-none",
            surface === "glass" ? "opacity-65" : "opacity-75",
          )}
          style={{
            background:
              "radial-gradient(circle at 28% 24%, rgba(138, 176, 255, 0.34), transparent 58%), radial-gradient(circle at 52% 46%, rgba(176, 128, 246, 0.28), transparent 60%), radial-gradient(circle at 76% 78%, rgba(255, 139, 93, 0.24), rgba(224, 112, 180, 0.22) 48%, transparent 72%)",
          }}
        />
        <div
          className={cn(
            "relative flex h-[136px] w-[136px] items-center justify-center rounded-[38px] p-[10px]",
            surface === "glass"
              ? "lg-glass"
              : "border border-white/[0.14] bg-[linear-gradient(180deg,rgba(25,27,24,0.88),rgba(11,13,10,0.94))] shadow-[0_28px_60px_-20px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-md",
          )}
        >
          <DiversifiedAppMark size={116} />
        </div>
      </div>
    </div>
  );
}

/**
 * Inline pill chip with 7px iridescent gradient dot (geometry & hover states owned by rex-fusion.css).
 * Renders as Next.js <Link> for internal `/` routes, <a> for `#`/external URLs, or <span>.
 * Includes a subtle trailing chevron when interactive (`href` set) and wraps cleanly on <420px viewports.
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
    "rex-vision-pill group max-w-full min-h-[26px]",
    href ? "cursor-pointer pr-2.5" : undefined,
    className,
  );

  const inner = (
    <>
      <span aria-hidden="true" className="rex-vision-dot" />
      <span className="min-w-0 text-left">{children}</span>
      {href ? (
        <ChevronRight
          className="h-3 w-3 shrink-0 text-[var(--muted)] transition-transform duration-150 ease-[var(--ease-spring)] group-hover:translate-x-0.5 group-hover:text-[var(--ink)] motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
          strokeWidth={2.2}
          aria-hidden="true"
        />
      ) : null}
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
