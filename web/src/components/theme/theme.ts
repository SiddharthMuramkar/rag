import { useSyncExternalStore } from "react";
import { THEME_STORAGE_KEY } from "./themeScript";

export type Theme = "light" | "dark";

// The html element's dark class is the source of truth. Listeners are notified
// after each change so every useTheme() subscriber re-reads it.
const listeners = new Set<() => void>();

function domTheme(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

function writeStoredTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage is unavailable. The class still changes for this page view (D11).
  }
}

export function applyTheme(theme: Theme): void {
  if (typeof document !== "undefined") {
    const isDark = theme === "dark";
    document.documentElement.classList.toggle("dark", isDark);
    if (isDark) {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
  }
  writeStoredTheme(theme);
  for (const listener of Array.from(listeners)) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Current theme plus a setter. Server render and first hydration use "light". */
export function useTheme(): [Theme, (theme: Theme) => void] {
  const theme = useSyncExternalStore(subscribe, domTheme, (): Theme => "light");
  return [theme, applyTheme];
}
