"use client";

// Signed-in 50px Liquid Glass header bar: brand mark left, pill nav links with icons
// (Lessons, Progress, Value — plus active History pill on /history), and round account slot right.

import "./learner-header.css";
import Link from "next/link";
import { useMemo, type ReactNode } from "react";
import { BarChart3, BookOpen, Calculator, History } from "lucide-react";
import type { AuthMenuItem } from "@/components/auth/AccountMenuItem";
import { AuthOrThemeSlot } from "@/components/auth/AuthOrThemeSlot";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { ACCOUNT_MENU, BRAND, NAV } from "@/copy/glass/strings";
import { cn } from "@/lib/cn";
import {
  HISTORY_HREF,
  JOURNEY_HREF,
  PROGRESS_HREF,
  VALUE_HREF,
} from "@/lib/curriculum/courseCatalog";

export type LearnerSection = "lessons" | "progress" | "value" | "history";

export interface LearnerHeaderProps {
  /** The signed-in page currently shown. */
  current?: LearnerSection | null;
  /** Where signing in again should bring the learner back to. Defaults from `current`. */
  returnTo?: string;
  /** Optional contextual items rendered inside the signed-in account popover. */
  extraMenuItems?: AuthMenuItem[];
  /** Optional contextual content rendered inside the signed-in account popover. */
  extraMenuContent?: ReactNode;
  className?: string;
}

/** Matches the 32px sibling controls; ::after lifts the hit box to 44px. */
const THEME_BUTTON_CLASS = "h-8 w-8 after:-inset-[6px]";

const PRIMARY_NAV_ITEMS = [
  { id: "lessons", href: JOURNEY_HREF, label: NAV.lessons, icon: BookOpen },
  { id: "progress", href: PROGRESS_HREF, label: NAV.progress, icon: BarChart3 },
  { id: "value", href: VALUE_HREF, label: "Value", icon: Calculator },
] as const;

const HISTORY_NAV_ITEM = {
  id: "history",
  href: HISTORY_HREF,
  label: ACCOUNT_MENU.history,
  icon: History,
} as const;

function defaultReturnToFor(current?: LearnerSection | null): string {
  switch (current) {
    case "progress":
      return PROGRESS_HREF;
    case "value":
      return VALUE_HREF;
    case "history":
      return HISTORY_HREF;
    default:
      return JOURNEY_HREF;
  }
}

export function LearnerHeader({
  current = null,
  returnTo,
  extraMenuItems,
  extraMenuContent,
  className,
}: LearnerHeaderProps) {
  const { enabled, user } = useDiversifiedAuth();
  const resolvedReturnTo = returnTo ?? defaultReturnToFor(current);

  const defaultMenuItems = useMemo<AuthMenuItem[]>(
    () => [
      {
        id: "history",
        label: ACCOUNT_MENU.history,
        href: HISTORY_HREF,
        icon: <History className="h-3.5 w-3.5" aria-hidden="true" />,
        active: current === "history",
      },
    ],
    [current],
  );

  // Only surface the default History shortcut inside the signed-in popover so signed-out
  // views don't render an extra overflow menu button.
  const resolvedMenuItems = extraMenuItems ?? (enabled && user ? defaultMenuItems : undefined);
  const navItems =
    current === "history" ? [...PRIMARY_NAV_ITEMS, HISTORY_NAV_ITEM] : PRIMARY_NAV_ITEMS;

  return (
    <header className={cn("lg-glass-bar sticky top-0 z-30 w-full", className)}>
      <div className="mx-auto flex h-[50px] w-full max-w-[1240px] items-center justify-between gap-1 px-2 min-[380px]:gap-2.5 min-[380px]:px-2.5 sm:px-6">
        <Link
          href="/"
          aria-label={BRAND.homeLabel}
          className="inline-flex min-h-[44px] shrink-0 items-center rounded-full py-0.5 max-[360px]:[&_span.font-display]:text-[14px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] sm:px-1"
        >
          <DiversifiedLogo compact />
        </Link>

        <div className="flex shrink-0 items-center gap-1 min-[380px]:gap-2">
          <nav aria-label={NAV.mainLabel} className="flex shrink-0 items-center gap-0.5 min-[380px]:gap-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = current === item.id;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "learner-nav-pill inline-flex h-8 items-center justify-center gap-1.5 text-[12.5px] font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] sm:px-3 sm:text-[13px] md:gap-0",
                    active
                      ? "lg-glass-pill lg-glass-tint px-2 text-[var(--ink)] min-[380px]:px-2.5"
                      : navItems.length > 3
                        ? "lg-btn-ghost min-w-[34px] px-1 text-[var(--ink-2)] hover:text-[var(--ink)] min-[460px]:min-w-0 min-[460px]:px-2"
                        : "lg-btn-ghost min-w-[34px] px-1.5 text-[var(--ink-2)] hover:text-[var(--ink)] min-[336px]:min-w-[44px] min-[380px]:px-2 min-[460px]:min-w-0",
                  )}
                >
                  <Icon
                    aria-hidden="true"
                    className={cn("size-3.5 shrink-0 md:hidden", active && "text-[var(--blue)]")}
                  />
                  <span className={active ? undefined : "sr-only min-[460px]:not-sr-only"}>
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </nav>

          <AuthOrThemeSlot
            variant="studio"
            themeButtonClassName={THEME_BUTTON_CLASS}
            returnTo={resolvedReturnTo}
            extraMenuItems={resolvedMenuItems}
            extraMenuContent={extraMenuContent}
          />
        </div>
      </div>
    </header>
  );
}
