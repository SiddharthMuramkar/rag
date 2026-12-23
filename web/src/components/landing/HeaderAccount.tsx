"use client";

// The right-hand corner of a public page: a light switch and a way in for visitors, their own menu for learners.
// Words and addresses come in as props, so the browser never downloads the course list to draw a header.

import { Moon, Sun } from "lucide-react";
import { lazy, Suspense } from "react";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { useTheme } from "@/components/theme/theme";
import type { MenuLinks } from "./LearnerMenu";

// Most people here are not signed in, so the menu is only fetched for those who are.
const LearnerMenu = lazy(() => import("./LearnerMenu"));

function LightSwitch({ label }: { label: string }) {
  const [theme, setTheme] = useTheme();
  const dark = theme === "dark";
  return (
    <button type="button" className="site-light" aria-label={label} aria-pressed={dark} onClick={() => setTheme(dark ? "light" : "dark")}>
      <Moon size={18} aria-hidden="true" /><Sun size={18} aria-hidden="true" />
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
  if (user) return <Suspense fallback={<span className="site-avatar" />}><LearnerMenu links={menu} /></Suspense>;
  return (
    <>
      <LightSwitch label={darkMode} />
      {/* A plain link, because a Next.js Link would fetch the sign-in page before anyone asked for it. */}
      {enabled && signIn ? <a href={signIn.href} className="site-link">{signIn.label}</a> : null}
    </>
  );
}
