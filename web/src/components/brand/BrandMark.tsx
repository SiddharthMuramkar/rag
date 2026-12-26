import Link from "next/link";
import { useId, type ReactNode } from "react";
import { DiversifiedAppMark, DiversifiedBarsIcon, joinClasses, swissButtonClass, type SwissButtonVariant } from "./Logo";

export { DiversifiedAppMark, DiversifiedBarsIcon, DiversifiedLogo, swissButtonClass, type SwissButtonVariant } from "./Logo";

function ChevronRightIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

function ArrowRightIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

export type ClosingBrandMarkSurface = "glass" | "obsidian";

/**
 * Rex dark-glass obsidian device mark depicting Diversified's 2-pane workspace:
 * left tutor thread + right interactive stage with vertical Diversified bars.
 */
export function StudioDeviceIcon({
  size = 56,
  className,
}: {
  size?: number;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const bezelId = `workspace-device-bezel-${uid}`;
  const coralRoseId = `workspace-device-coral-rose-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      data-orientation="vertical"
      className={joinClasses("rex-app-mark-shadow inline-block shrink-0 align-middle", className)}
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
      <rect x="12" y="13" width="13" height="3.5" rx="1.75" fill="var(--rex-vision-blue, #8ab0ff)" />
      <rect x="12" y="19.5" width="11" height="2.5" rx="1.25" fill="#484f58" />
      <rect x="12" y="24.5" width="13.5" height="2.5" rx="1.25" fill="#30363d" />
      <rect x="12" y="29.5" width="9.5" height="2.5" rx="1.25" fill="#30363d" />
      <rect x="12" y="35.5" width="13" height="4" rx="2" fill="#3dd68c" />
      <rect x="29.5" y="11" width="1" height="31" rx="0.5" fill="rgba(255,255,255,0.1)" />
      <rect x="34" y="13" width="18" height="3.5" rx="1.75" fill="var(--rex-coral, #ff8b5d)" />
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
      <rect x="37.2" y="27.5" width="3.2" height="9" rx="1.2" fill="var(--rex-vision-blue, #8ab0ff)" />
      <rect x="41.4" y="23.5" width="3.2" height="13" rx="1.2" fill="var(--rex-vision-violet, #b080f6)" />
      <rect x="45.6" y="25.5" width="3.2" height="11" rx="1.2" fill={`url(#${coralRoseId})`} />
      <circle cx="24" cy="53" r="1.75" fill="rgba(236,236,234,0.22)" />
      <circle cx="32" cy="53" r="1.75" fill="rgba(236,236,234,0.42)" />
      <circle cx="40" cy="53" r="1.75" fill="rgba(236,236,234,0.22)" />
    </svg>
  );
}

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
      className={joinClasses("group shrink-0", className)}
    >
      <div className="relative flex h-[104px] w-[104px] items-center justify-center">
        <div
          aria-hidden="true"
          className={joinClasses(
            "pointer-events-none absolute -inset-3 rounded-[32px] blur-2xl transition-opacity duration-[320ms] ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:opacity-100 motion-reduce:transition-none",
            surface === "glass" ? "opacity-40" : "opacity-50",
          )}
          style={{
            background:
              "radial-gradient(circle at 28% 24%, rgba(138, 176, 255, 0.34), transparent 58%), radial-gradient(circle at 52% 46%, rgba(176, 128, 246, 0.28), transparent 60%), radial-gradient(circle at 76% 78%, rgba(255, 139, 93, 0.24), rgba(224, 112, 180, 0.22) 48%, transparent 72%)",
          }}
        />
        <div
          className={joinClasses(
            "relative flex h-[96px] w-[96px] items-center justify-center rounded-[26px] p-[8px]",
            surface === "glass"
              ? "lg-glass"
              : "border border-white/[0.14] bg-[linear-gradient(180deg,rgba(25,27,24,0.88),rgba(11,13,10,0.94))] shadow-[0_28px_60px_-20px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-md",
          )}
        >
          <DiversifiedAppMark size={80} />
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
  const pillClass = joinClasses(
    "rex-vision-pill group max-w-full min-h-[26px] max-[899px]:min-h-11",
    href
      ? "relative cursor-pointer pr-2.5 after:content-[''] after:absolute after:-inset-y-2.5 after:inset-x-0"
      : undefined,
    className,
  );

  const inner = (
    <>
      <span aria-hidden="true" className="rex-vision-dot" />
      <span className="min-w-0 text-left">{children}</span>
      {href ? (
        <ChevronRightIcon className="h-3 w-3 shrink-0 text-[var(--muted)] transition-transform duration-150 ease-[var(--ease-spring)] group-hover:translate-x-0.5 group-hover:text-[var(--ink)] motion-reduce:transition-none motion-reduce:group-hover:translate-x-0" />
      ) : null}
    </>
  );

  if (!href) {
    // Not interactive, so no pill: a quiet dot + muted eyebrow, no glass capsule.
    return (
      <span
        className={joinClasses(
          "inline-flex max-w-full items-center gap-1.5 align-middle text-[12px] font-medium leading-snug text-[var(--muted)]",
          className,
        )}
      >
        <span aria-hidden="true" className="rex-vision-dot" />
        <span className="min-w-0 text-left">{children}</span>
      </span>
    );
  }

  if (href.startsWith("/") && !href.startsWith("//")) {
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
 * Unified macOS Tahoe Liquid Glass pill CTA link:
 * - "primary": Obsidian/Ivory specular glass pill (.lg-btn-ink) with calm trailing arrow nudge.
 * - "secondary": Frosted translucent Liquid Glass pill (.lg-btn-glass).
 */
export function StudioPillLink({
  href,
  variant = "primary",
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
  const isInternal = href.startsWith("/") && !href.startsWith("//");

  if (variant === "secondary") {
    const secondaryClass = joinClasses(
      "lg-btn-glass group h-[40px] gap-2 px-5 text-[14px] after:absolute after:-inset-y-[2px] after:inset-x-0 after:content-[''] font-medium leading-none tracking-[-0.014em] text-[var(--ink-2)] whitespace-nowrap hover:text-[var(--ink)] max-[400px]:h-auto max-[400px]:min-h-[44px] max-[400px]:whitespace-normal max-[400px]:px-5 max-[400px]:py-2.5 max-[400px]:text-center",
      className,
    );

    const secondaryInner = (
      <>
        {showBars ? <DiversifiedBarsIcon size={15} /> : null}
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

  const primaryClass = joinClasses(
    "lg-btn-ink group h-[40px] gap-2 px-5 text-[14px] after:absolute after:-inset-y-[2px] after:inset-x-0 after:content-[''] font-medium leading-none tracking-[-0.015em] whitespace-nowrap max-[400px]:h-auto max-[400px]:min-h-[44px] max-[400px]:whitespace-normal max-[400px]:px-5 max-[400px]:py-2.5 max-[400px]:text-center",
    className,
  );

  const primaryInner = (
    <>
      {showBars ? <DiversifiedBarsIcon size={15} /> : null}
      <span>{children}</span>
      <ArrowRightIcon className="h-4 w-4 shrink-0 transition-transform duration-200 ease-[var(--ease-spring)] group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0" />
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
