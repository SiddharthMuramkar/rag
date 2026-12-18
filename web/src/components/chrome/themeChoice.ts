// Three-way appearance choice (Light / Dark / Auto) on top of theme.ts.
// "auto" means no saved choice: the page follows the device setting, exactly
// like THEME_INIT_SCRIPT and theme.ts's OS listener already do when storage is empty.

import { applyTheme, type Theme } from "@/components/theme/theme";
import { THEME_STORAGE_KEY } from "@/components/theme/themeScript";

export type ThemeChoice = Theme | "auto";

export const THEME_CHOICES: readonly ThemeChoice[] = ["light", "dark", "auto"];

/** The saved choice, or "auto" when nothing (valid) is saved or storage is blocked. */
export function readThemeChoice(): ThemeChoice {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return raw === "dark" || raw === "light" ? raw : "auto";
  } catch {
    return "auto";
  }
}

function deviceTheme(): Theme {
  try {
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
  } catch {
    // matchMedia is unavailable; fall back to light.
  }
  return "light";
}

export function applyThemeChoice(choice: ThemeChoice): void {
  if (choice !== "auto") {
    applyTheme(choice);
    return;
  }
  applyTheme(deviceTheme());
  try {
    window.localStorage.removeItem(THEME_STORAGE_KEY);
  } catch {
    // Storage is unavailable. The device theme still applies for this page view.
  }
}
