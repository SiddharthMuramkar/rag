"use client";

import { cn } from "@/components/workspace/cn";
import type { AutopilotMode, CursorState } from "./useHeroAutopilot";

type AutopilotCursorProps = {
  mode: AutopilotMode;
  cursor: CursorState;
};

/**
 * Virtual macOS/Linear-style autopilot pointer rendered inside the relative `.rex-glass-window`.
 * Completely unmounted whenever the human takes control, pauses the tour, or reduced motion is active.
 */
export function AutopilotCursor({ mode, cursor }: AutopilotCursorProps) {
  if (mode !== "playing" || !cursor.visible) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      data-testid="autopilot-cursor"
      className={cn(
        "pointer-events-none absolute top-0 left-0 z-30 hidden select-none will-change-transform transition-transform motion-reduce:transition-none sm:block",
        cursor.dragging
          ? "duration-[90ms] ease-linear"
          : "duration-[550ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
      )}
      style={{
        transform: `translate3d(${cursor.x}px, ${cursor.y}px, 0)`,
      }}
    >
      {/* Click ripple ring anchored to pointer tip */}
      {cursor.clicking ? (
        <span
          key={cursor.clickSeq}
          className="rex-cursor-ripple absolute top-[2px] left-[2px] h-7 w-7 rounded-full border-2 border-[#8ab0ff] bg-[#8ab0ff]/20"
        />
      ) : null}

      {/* Crisp macOS / Linear pure-SVG pointer */}
      <svg
        width="22"
        height="24"
        viewBox="0 0 22 24"
        fill="none"
        className="drop-shadow-[0_4px_10px_rgba(0,0,0,0.65)] transition-transform duration-150 motion-reduce:transition-none"
        style={{
          transform: cursor.clicking ? "scale(0.88)" : "scale(1)",
        }}
      >
        <path
          d="M3.2 2.2L18.4 11.4L11.5 12.8L8.4 19.6L3.2 2.2Z"
          fill="#0d1117"
          stroke="#e6edf3"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      </svg>

      {/* Dark glass action caption pill */}
      {cursor.caption ? (
        <div
          data-testid="autopilot-cursor-caption"
          data-flipped={cursor.flipCaption ? "true" : "false"}
          className={cn(
            "mt-1 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/20 bg-[#0d1117]/95 px-2.5 py-1 font-mono text-[11px] font-medium tracking-[0.01em] text-[#e6edf3] shadow-[0_8px_24px_rgba(0,0,0,0.65)] backdrop-blur-md",
            cursor.flipCaption ? "-ml-2 -translate-x-full" : "ml-4",
          )}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-[#8ab0ff]" />
          <span>{cursor.caption}</span>
        </div>
      ) : null}
    </div>
  );
}
