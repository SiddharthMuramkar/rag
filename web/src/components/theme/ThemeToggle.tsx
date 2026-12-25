"use client";

import "./theme-toggle.css";
import { useEffect, useState } from "react";
import { useTheme } from "./theme";

function SunIcon({ className }: { className?: string }) {
  return (
    <svg
      width={17}
      height={17}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </svg>
  );
}

function MoonIcon({ className }: { className?: string }) {
  return (
    <svg
      width={17}
      height={17}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" />
    </svg>
  );
}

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

  return (
    <button
      type="button"
      aria-label="Dark mode"
      aria-pressed={dark}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      data-ready={transitionsReady ? "true" : undefined}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className={["lg-btn-icon theme-toggle group", className].filter(Boolean).join(" ")}
    >
      <span className="theme-toggle-icon" aria-hidden="true">
        <SunIcon className="theme-toggle-sun" />
        <MoonIcon className="theme-toggle-moon" />
      </span>
    </button>
  );
}
