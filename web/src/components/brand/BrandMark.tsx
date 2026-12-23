import { useId } from "react";
import { clsx } from "clsx";

/** The three bars, in the same colours and heights as the browser icon (app/icon.svg). */
function Bars({ size }: { size: number }) {
  // A page can show more than one mark, so each gradient needs an id of its own.
  const gradient = `bar-${useId().replace(/:/g, "")}`;
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ff8b5d" />
          <stop offset="100%" stopColor="#e070b4" />
        </linearGradient>
      </defs>
      <rect x="1.5" y="4.5" width="4" height="12.5" rx="1.6" fill="#8ab0ff" />
      <rect x="7" y="1" width="4" height="16" rx="1.6" fill="#b080f6" />
      <rect x="12.5" y="2.5" width="4" height="14.5" rx="1.6" fill={`url(#${gradient})`} />
    </svg>
  );
}

/** The mark and the name, for headers. */
export function DiversifiedLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span translate="no" className={clsx("inline-flex min-h-[28px] select-none items-center leading-none", compact ? "gap-2" : "gap-2.5")}>
      <Bars size={compact ? 16 : 18} />
      <span className={clsx("font-medium tracking-[-0.077em] text-[var(--ink)]", compact ? "text-[18.5px]" : "text-[21px]")}>
        Diversified
      </span>
    </span>
  );
}
