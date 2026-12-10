"use client";

import { Moon, Sun } from "lucide-react";
import { cn } from "@/components/workspace/cn";
import { useTheme } from "./theme";

/** Rex circular 36×36 tactile theme switch. Flips html.dark + data-theme and stores choice safely. */
export function ThemeToggle({ className }: { className?: string }) {
  const [theme, setTheme] = useTheme();
  const dark = theme === "dark";

  return (
    <button
      type="button"
      aria-label="Dark mode"
      aria-pressed={dark}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className={cn(
        "group relative inline-flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-full border border-transparent bg-[var(--fill-soft,color-mix(in_srgb,var(--ink)_5%,transparent))] text-[var(--ink-2)] transition-[background-color,border-color,color,scale,transform] duration-[240ms] ease-[cubic-bezier(0.32,0.72,0,1)] hover:border-[var(--rule)] hover:bg-[var(--fill-soft-hover,color-mix(in_srgb,var(--ink)_9%,transparent))] hover:text-[var(--ink)] active:scale-[0.94] motion-reduce:transition-none motion-reduce:active:scale-100",
        className,
      )}
    >
      <span className="relative h-[17px] w-[17px]" aria-hidden="true">
        <Sun
          className={cn(
            "pointer-events-none absolute inset-0 h-[17px] w-[17px] transition-[transform,opacity] duration-[320ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none motion-reduce:transform-none",
            dark
              ? "opacity-100 [transform:rotate(0deg)_scale(1)]"
              : "opacity-0 [transform:rotate(-45deg)_scale(0.75)]",
          )}
          strokeWidth={1.65}
          aria-hidden="true"
        />
        <Moon
          className={cn(
            "pointer-events-none absolute inset-0 h-[17px] w-[17px] transition-[transform,opacity] duration-[320ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none motion-reduce:transform-none",
            dark
              ? "opacity-0 [transform:rotate(45deg)_scale(0.75)]"
              : "opacity-100 [transform:rotate(0deg)_scale(1)]",
          )}
          strokeWidth={1.65}
          aria-hidden="true"
        />
      </span>
    </button>
  );
}
