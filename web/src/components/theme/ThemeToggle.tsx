"use client";

import "./theme-toggle.css";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "./theme";

/** The light and dark switch, for a page that doesn't show the account menu. That menu has one of its own. */
export function ThemeToggle() {
  const [theme, setTheme] = useTheme();
  const dark = theme === "dark";
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label="Dark mode"
      aria-pressed={dark}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      <Moon size={17} strokeWidth={1.65} aria-hidden="true" />
      <Sun size={17} strokeWidth={1.65} aria-hidden="true" />
    </button>
  );
}
