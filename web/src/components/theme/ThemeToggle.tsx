"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "./theme";

/** Swiss 38×38 icon switch. Flips html.dark + data-theme and stores choice safely. */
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
      className={`inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[8px] bg-transparent text-[var(--ink-2)] transition-colors duration-[140ms] hover:bg-[var(--wash)] hover:text-[var(--ink)] ${className ?? ""}`}
    >
      {dark ? (
        <Sun className="h-[18px] w-[18px]" strokeWidth={1.65} aria-hidden="true" />
      ) : (
        <Moon className="h-[18px] w-[18px]" strokeWidth={1.65} aria-hidden="true" />
      )}
    </button>
  );
}
