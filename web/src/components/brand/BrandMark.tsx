import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/components/workspace/cn";

/**
 * Diversified three-bar geometric mark: blue (100%), orange (79%, animates to 100%
 * inside .group / button / link hover), pink (100%).
 */
export function DiversifiedBarsIcon({
  size = 17,
  animate = true,
  className,
}: {
  size?: number;
  animate?: boolean;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <rect x="0" y="0.5" width="18" height="4.4" rx="1.2" fill="var(--logo-blue)" />
      <rect
        x="0"
        y="6.8"
        width="18"
        height="4.4"
        rx="1.2"
        fill="var(--logo-orange)"
        className={animate ? "diversified-bars-mid" : undefined}
      />
      <rect x="0" y="13.1" width="18" height="4.4" rx="1.2" fill="var(--logo-pink)" />
    </svg>
  );
}

/**
 * Diversified logo lockup: three-bar symbol + Inter Tight wordmark ("Diversified" 650 --ink,
 * optional suffix 550 --muted). Responsive scale for compact header and phones.
 */
export function DiversifiedLogo({
  suffix,
  compact = false,
  className,
}: {
  suffix?: string;
  compact?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "group inline-flex select-none items-center leading-none",
        compact ? "gap-2" : "gap-2.5 max-[420px]:gap-2",
        className,
      )}
    >
      <DiversifiedBarsIcon
        size={compact ? 15 : 17}
        className={compact ? undefined : "max-[420px]:h-[14px] max-[420px]:w-[14px]"}
      />
      <span
        className={cn(
          "font-display tracking-[-0.04em]",
          compact
            ? "text-[19px]"
            : "text-[25px] max-[420px]:text-[20px] max-[380px]:text-[18px]",
        )}
      >
        <span className="font-[650] text-[var(--ink)]">Diversified</span>
        {suffix ? (
          <span className="ml-1 font-[550] text-[var(--muted)]">{suffix}</span>
        ) : null}
      </span>
    </span>
  );
}

/**
 * Rounded-square Swiss studio device mark (inspired by the spec's 60px inline hardware glyph).
 * Depicts Diversified's 2-pane workspace: left tutor thread + right A2UI interactive stage.
 */
export function StudioDeviceIcon({
  size = 56,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={cn("inline-block shrink-0 align-middle", className)}
    >
      {/* Outer hardware bezel */}
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="14"
        className="fill-[var(--paper)] stroke-[var(--line)] dark:fill-[#1d1f24]"
        strokeWidth="1.5"
      />
      {/* Recessed dark screen */}
      <rect x="8" y="8" width="48" height="36" rx="8" fill="#16171b" />
      {/* Left pane (tutor lines) */}
      <rect x="13" y="14" width="14" height="4" rx="2" fill="var(--logo-blue)" />
      <rect x="13" y="21" width="11" height="3" rx="1.5" fill="#525663" />
      <rect x="13" y="27" width="13" height="3" rx="1.5" fill="#3a3d47" />
      <rect x="13" y="34" width="14" height="4" rx="2" fill="var(--logo-pink)" />
      {/* Split divider */}
      <rect x="31" y="12" width="1.5" height="28" rx="0.75" fill="#2d303a" />
      {/* Right pane (live A2UI widget bars) */}
      <rect x="36" y="14" width="15" height="4" rx="2" fill="var(--logo-orange)" />
      <rect x="36" y="22" width="15" height="16" rx="3" fill="#24262f" />
      <rect x="39" y="30" width="3" height="5" rx="1" fill="var(--logo-blue)" />
      <rect x="43.5" y="26" width="3" height="9" rx="1" fill="var(--logo-orange)" />
      <rect x="48" y="28" width="3" height="7" rx="1" fill="var(--logo-pink)" />
      {/* Tactile vent dots at bottom */}
      <circle cx="24" cy="52" r="2" className="fill-[#d4d4da] dark:fill-[#3a3c43]" />
      <circle cx="32" cy="52" r="2" className="fill-[#d4d4da] dark:fill-[#3a3c43]" />
      <circle cx="40" cy="52" r="2" className="fill-[#d4d4da] dark:fill-[#3a3c43]" />
    </svg>
  );
}

/**
 * Large geometric brand emblem for the hot-pink closing band.
 */
export function ClosingBrandMark({ className }: { className?: string }) {
  return (
    <svg
      width="154"
      height="136"
      viewBox="0 0 154 136"
      fill="none"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      {/* Left blue bar + right orange bar */}
      <rect x="4" y="14" width="62" height="16" rx="4" fill="var(--logo-blue)" />
      <rect x="88" y="14" width="62" height="16" rx="4" fill="var(--logo-orange)" />
      {/* Bold white geometric arc representing compounding growth / diversification */}
      <path
        d="M16 64C16 97.137 42.863 124 77 124C111.137 124 138 97.137 138 64"
        stroke="#ffffff"
        strokeWidth="16"
        strokeLinecap="round"
      />
    </svg>
  );
}

export type SwissButtonVariant = "primary-lg" | "primary-sm" | "quiet-lg" | "quiet-sm";

export function swissButtonClass(variant: SwissButtonVariant, className?: string): string {
  const base =
    "group inline-flex items-center justify-center gap-2.5 rounded-[8px] font-semibold leading-none tracking-[-0.006em] transition-colors duration-[140ms] ease-out disabled:cursor-not-allowed disabled:opacity-40";
  const styles: Record<SwissButtonVariant, string> = {
    "primary-lg":
      "h-[54px] bg-[var(--fill)] pl-[22px] pr-[24px] text-[16.5px] text-[var(--on-fill)] hover:bg-[var(--fill-hover)] active:bg-[var(--fill-active)]",
    "primary-sm":
      "h-[38px] bg-[var(--fill)] px-4 text-[14.5px] text-[var(--on-fill)] hover:bg-[var(--fill-hover)] active:bg-[var(--fill-active)]",
    "quiet-lg":
      "h-[54px] border border-[var(--line)] bg-[var(--paper)] pl-[22px] pr-[24px] text-[16.5px] text-[var(--ink)] hover:border-[var(--ink)]",
    "quiet-sm":
      "h-[38px] border border-[var(--line)] bg-[var(--paper)] px-3.5 text-[14.5px] text-[var(--ink)] hover:border-[var(--ink)]",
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
      {showBars ? <DiversifiedBarsIcon size={17} /> : null}
      <span>{children}</span>
    </Link>
  );
}
