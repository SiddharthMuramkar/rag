import { useSyncExternalStore } from "react";
import { THEME_COLOR_DARK, THEME_COLOR_LIGHT, THEME_STORAGE_KEY } from "./themeScript";

export type Theme = "light" | "dark";

// The html element's dark class and data-theme attribute are the source of truth.
// Listeners are notified after each change so every useTheme() subscriber re-reads it.
const listeners = new Set<() => void>();

function domTheme(): Theme {
  if (typeof document === "undefined") return "light";
  const root = document.documentElement;
  return root.classList.contains("dark") || root.dataset.theme === "dark"
    ? "dark"
    : "light";
}

function syncThemeColor(theme: Theme): void {
  if (typeof document === "undefined") return;
  const color = theme === "dark" ? THEME_COLOR_DARK : THEME_COLOR_LIGHT;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head?.appendChild(meta);
  }
  meta.setAttribute("content", color);
}

function syncColorScheme(theme: Theme): void {
  if (typeof document === "undefined") return;
  document.documentElement.style.colorScheme = theme;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "color-scheme";
    document.head?.appendChild(meta);
  }
  meta.setAttribute("content", theme);
}

function setDomTheme(theme: Theme): void {
  if (typeof document === "undefined") return;
  const isDark = theme === "dark";
  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.dataset.theme = isDark ? "dark" : "light";
  syncColorScheme(theme);
  syncThemeColor(theme);
}

function notifyListeners(): void {
  for (const listener of Array.from(listeners)) listener();
}

function readStoredTheme(): Theme | null {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return raw === "dark" || raw === "light" ? raw : null;
  } catch {
    return null;
  }
}

function writeStoredTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage is unavailable. The class still changes for this page view (D11).
  }
}

function osPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return false;
  }
}

export function applyTheme(theme: Theme): void {
  setDomTheme(theme);
  writeStoredTheme(theme);
  notifyListeners();
}

function handleStorageEvent(event: StorageEvent): void {
  if (event.key !== null && event.key !== THEME_STORAGE_KEY) return;
  const next: Theme =
    event.newValue === "dark"
      ? "dark"
      : event.newValue === "light"
        ? "light"
        : osPrefersDark()
          ? "dark"
          : "light";
  setDomTheme(next);
  notifyListeners();
}

function handleMediaChange(event: MediaQueryListEvent): void {
  // Respect an explicit user override in localStorage; only track OS changes when unset.
  if (readStoredTheme() !== null) return;
  setDomTheme(event.matches ? "dark" : "light");
  notifyListeners();
}

let detachExternalListeners: (() => void) | null = null;

function ensureExternalListeners(): void {
  if (detachExternalListeners || typeof window === "undefined") return;
  window.addEventListener("storage", handleStorageEvent);

  let mql: MediaQueryList | null = null;
  if (typeof window.matchMedia === "function") {
    try {
      mql = window.matchMedia("(prefers-color-scheme: dark)");
      mql.addEventListener?.("change", handleMediaChange);
    } catch {
      mql = null;
    }
  }

  detachExternalListeners = () => {
    window.removeEventListener("storage", handleStorageEvent);
    mql?.removeEventListener?.("change", handleMediaChange);
    detachExternalListeners = null;
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  ensureExternalListeners();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      detachExternalListeners?.();
    }
  };
}

/** Current theme plus a setter. Server render and first hydration use "light". */
export function useTheme(): [Theme, (theme: Theme) => void] {
  const theme = useSyncExternalStore(subscribe, domTheme, (): Theme => "light");
  return [theme, applyTheme];
}
