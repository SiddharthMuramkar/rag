"use client";

// The right-hand corner of a public page: a Liquid Glass theme orb and frosted Sign in pill for visitors,
// and the lazy-loaded Liquid Glass account menu for signed-in learners.
// Words and addresses come in as props so the public header never downloads the course list.

import "@/components/auth/account.css";
import { lazy, Suspense } from "react";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { useTheme } from "@/components/theme/theme";
import type { MenuLinks } from "./LearnerMenu";

// Most visitors on public pages are signed out, so only fetch the menu chunk for signed-in learners.
const LearnerMenu = lazy(() => import("./LearnerMenu"));

function MoonIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );
}

function SunIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}

function LightSwitch({ label }: { label: string }) {
  const [theme, setTheme] = useTheme();
  const dark = theme === "dark";
  return (
    <button
      type="button"
      className="lg-btn-icon account-light-orb shrink-0"
      aria-label={label}
      aria-pressed={dark}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      <MoonIcon className="h-[17px] w-[17px]" />
      <SunIcon className="h-[17px] w-[17px]" />
    </button>
  );
}

interface HeaderAccountProps {
  darkMode: string;
  /** Left out on the sign-in page, which needs no link to itself. */
  signIn: { label: string; href: string } | null;
  menu: MenuLinks;
}

export function HeaderAccount({ darkMode, signIn, menu }: HeaderAccountProps) {
  const { enabled, user } = useDiversifiedAuth();
  if (user) {
    return (
      <Suspense
        fallback={
          <span
            aria-hidden="true"
            data-testid="account-placeholder"
            className="site-avatar inline-block h-[30px] w-[30px] shrink-0 animate-pulse rounded-full bg-[var(--fill-soft)] motion-reduce:animate-none"
          />
        }
      >
        <LearnerMenu links={menu} />
      </Suspense>
    );
  }
  return (
    <>
      <LightSwitch label={darkMode} />
      {/* Plain anchor: a Next.js Link prefetch would start auth navigation before anyone asked for it. */}
      {enabled && signIn ? (
        <a
          href={signIn.href}
          className="account-in account-tap-pill lg-btn-glass h-9 gap-1.5 px-3.5 text-[13.5px] font-medium whitespace-nowrap text-[var(--ink-2)] hover:text-[var(--ink)]"
        >
          {signIn.label}
        </a>
      ) : null}
    </>
  );
}
