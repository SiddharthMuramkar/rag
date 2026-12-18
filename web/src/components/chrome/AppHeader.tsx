"use client";

// The one quiet glass header: a single 52px sticky row.
//   public -> logo (home) + "Sign in" (or the avatar menu when someone is signed in)
//   app    -> logo (lessons) + Lessons / Progress + avatar menu
//   lesson -> "‹ Lessons" + lesson title (ellipsis) + step slot + avatar menu
// Never shows the learner's name or email, dev links, or a theme toggle.

import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { BRAND, NAV } from "@/copy/strings";
import { cn } from "@/lib/cn";
import { AccountMenu } from "./AccountMenu";

export type AppHeaderActive = "lessons" | "progress";

export type AppHeaderProps =
  | { variant: "public"; hideSignIn?: boolean }
  | { variant: "app"; active?: AppHeaderActive | null }
  | { variant: "lesson"; lessonTitle: string; stepSlot?: ReactNode; backHref?: string };

export const SIGN_IN_HREF = "/login?returnTo=%2Flearn";

const BAR_CLASS = "lg-glass-bar sticky top-0 z-40 h-[52px] w-full";
const ROW_CLASS = "mx-auto flex h-full max-w-[1200px] items-center gap-2 px-4 sm:gap-3 sm:px-6";
const PILL_LINK_CLASS =
  "inline-flex h-9 items-center rounded-full px-3 text-[14px] font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]";

function SignInLink() {
  return (
    /* Native <a>: a Next.js Link prefetch must never start the sign-in flow early. */
    <a
      href={SIGN_IN_HREF}
      className="lg-btn-glass h-9 px-4 text-[14px] font-medium text-[var(--ink)]"
    >
      {NAV.signIn}
    </a>
  );
}

/**
 * Right-hand account control. Signed in -> avatar menu. Sign-in switched off
 * (offline preview) -> avatar menu without "Sign out" on app pages, "Sign in"
 * on public pages. Still checking -> a quiet placeholder of the same size.
 */
function AccountSlot({ publicPage, hideSignIn = false }: { publicPage: boolean; hideSignIn?: boolean }) {
  const { enabled, loading, user, signOutAction } = useDiversifiedAuth();
  if (user) return <AccountMenu user={user} signOutAction={signOutAction} />;
  if (hideSignIn) return null;
  if (enabled && loading) {
    return (
      <span
        aria-hidden="true"
        data-testid="account-placeholder"
        className="inline-block h-9 w-9 shrink-0 animate-pulse rounded-full bg-[var(--fill-soft)] motion-reduce:animate-none"
      />
    );
  }
  if (enabled || publicPage) return <SignInLink />;
  return <AccountMenu user={null} />;
}

function LogoLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      aria-label={BRAND.homeLabel}
      className="inline-flex h-9 shrink-0 items-center rounded-[10px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
    >
      <DiversifiedLogo compact />
    </Link>
  );
}

function NavLink({ href, label, current }: { href: string; label: string; current: boolean }) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={cn(
        PILL_LINK_CLASS,
        current
          ? "bg-[var(--fill-soft)] text-[var(--ink)]"
          : "text-[var(--ink-2)] hover:text-[var(--ink)]",
      )}
    >
      {label}
    </Link>
  );
}

export function AppHeader(props: AppHeaderProps) {
  if (props.variant === "lesson") {
    return (
      <header className={BAR_CLASS} data-variant="lesson">
        <div className={ROW_CLASS}>
          <Link
            href={props.backHref ?? "/learn"}
            className={cn(PILL_LINK_CLASS, "-ml-2 shrink-0 gap-0.5 pl-1.5 text-[var(--ink-2)] hover:text-[var(--ink)]")}
          >
            <ChevronLeft className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
            <span>{NAV.backToLessons}</span>
          </Link>
          <span
            data-course-content=""
            title={props.lessonTitle}
            className="min-w-0 flex-1 truncate text-[14.5px] font-semibold tracking-[-0.01em] text-[var(--ink)]"
          >
            {props.lessonTitle}
          </span>
          {props.stepSlot ? <div className="shrink-0">{props.stepSlot}</div> : null}
          <AccountSlot publicPage={false} />
        </div>
      </header>
    );
  }

  if (props.variant === "app") {
    const active = props.active ?? null;
    return (
      <header className={BAR_CLASS} data-variant="app">
        <div className={ROW_CLASS}>
          <LogoLink href="/learn" />
          <nav aria-label={NAV.mainLabel} className="ml-auto flex items-center gap-1">
            <NavLink href="/learn" label={NAV.lessons} current={active === "lessons"} />
            <NavLink href="/progress" label={NAV.progress} current={active === "progress"} />
          </nav>
          <AccountSlot publicPage={false} />
        </div>
      </header>
    );
  }

  return (
    <header className={BAR_CLASS} data-variant="public">
      <div className={ROW_CLASS}>
        <LogoLink href="/" />
        <div className="ml-auto flex items-center">
          <AccountSlot publicPage hideSignIn={props.hideSignIn} />
        </div>
      </div>
    </header>
  );
}
