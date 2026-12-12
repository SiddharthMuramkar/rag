"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/components/workspace/cn";
import { useTheme } from "./theme";

/** Circular Liquid Glass theme orb. Flips html.dark + data-theme + theme-color safely. */
export function ThemeToggle({ className }: { className?: string }) {
  const [theme, setTheme] = useTheme();
  const [transitionsReady, setTransitionsReady] = useState(false);
  const dark = theme === "dark";

  // Enable Sun/Moon spring rotation only after first hydrated paint so dark-mode loads never flash-spin.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (typeof window.requestAnimationFrame === "function") {
      const frame = window.requestAnimationFrame(() => setTransitionsReady(true));
      return () => window.cancelAnimationFrame(frame);
    }
    const timer = window.setTimeout(() => setTransitionsReady(true), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const iconMotionClass = transitionsReady
    ? "transition-[transform,opacity,color] duration-[320ms] ease-[var(--ease-spring)] motion-reduce:transition-none motion-reduce:transform-none"
    : "transition-none";

  return (
    <button
      type="button"
      aria-label="Dark mode"
      aria-pressed={dark}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className={cn(
        "lg-btn-icon group relative h-[36px] w-[36px] shrink-0 after:absolute after:-inset-1 after:content-['']",
        className,
      )}
    >
      <span className="relative h-[17px] w-[17px]" aria-hidden="true">
        <Sun
          className={cn(
            "pointer-events-none absolute inset-0 h-[17px] w-[17px] [@media(hover:hover)]:group-hover:text-[var(--fin-debt)]",
            iconMotionClass,
            dark
              ? "opacity-100 [transform:rotate(0deg)_scale(1)]"
              : "opacity-0 [transform:rotate(-45deg)_scale(0.75)]",
          )}
          strokeWidth={1.65}
          aria-hidden="true"
        />
        <Moon
          className={cn(
            "pointer-events-none absolute inset-0 h-[17px] w-[17px] [@media(hover:hover)]:group-hover:text-[var(--blue)]",
            iconMotionClass,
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
