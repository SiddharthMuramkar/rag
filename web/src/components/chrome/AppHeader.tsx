"use client";

// Thin compatibility wrapper adapting LearnerHeader (and SiteHeader for variant="public")
// so ported pages importing AppHeader with `active` or `current` work seamlessly.

import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { AuthOrThemeSlot } from "@/components/auth/AuthOrThemeSlot";
import {
  LearnerHeader,
  type LearnerHeaderProps,
  type LearnerSection,
} from "@/components/chrome/LearnerHeader";
import { SiteHeader, type SiteHeaderNav } from "@/components/landing/SiteHeader";
import { NAV } from "@/copy/glass/strings";
import { cn } from "@/lib/cn";
import { JOURNEY_HREF } from "@/lib/curriculum/courseCatalog";

export type AppHeaderActive = LearnerSection;
export type PublicHeaderActive = "home" | "lessons" | "courses" | "curriculum" | "how-it-works";

export type AppHeaderAppProps = Omit<LearnerHeaderProps, "current"> & {
  variant?: "app";
  active?: AppHeaderActive | null;
  current?: AppHeaderActive | null;
};

export type AppHeaderPublicProps = {
  variant: "public";
  active?: PublicHeaderActive | null;
  hideSignIn?: boolean;
};

export type AppHeaderLessonProps = {
  variant: "lesson";
  lessonTitle: string;
  stepSlot?: ReactNode;
  backHref?: string;
  className?: string;
};

export type AppHeaderProps =
  | AppHeaderAppProps
  | AppHeaderPublicProps
  | AppHeaderLessonProps;

export const SIGN_IN_HREF = "/login?returnTo=%2Flearn";

function mapPublicActive(
  active: PublicHeaderActive | null | undefined,
  hideSignIn?: boolean,
): SiteHeaderNav | undefined {
  if (hideSignIn) return "login";
  if (active === "courses" || active === "curriculum" || active === "lessons") {
    return "courses";
  }
  if (active === "how-it-works") return "how-it-works";
  if (active === "home") return "home";
  return undefined;
}

export function AppHeader(props: AppHeaderProps) {
  if (props.variant === "public") {
    return <SiteHeader at={mapPublicActive(props.active, props.hideSignIn)} />;
  }

  if (props.variant === "lesson") {
    const backHref = props.backHref ?? JOURNEY_HREF;
    return (
      <header
        data-variant="lesson"
        className={cn("lg-glass-bar sticky top-0 z-40 h-[50px] w-full", props.className)}
      >
        <div className="mx-auto flex h-full max-w-[1240px] items-center gap-2 px-3 sm:gap-3 sm:px-6">
          <Link
            href={backHref}
            className="learner-nav-pill lg-btn-ghost -ml-2 inline-flex h-8 shrink-0 items-center gap-0.5 rounded-full pl-1.5 pr-3 text-[13px] font-medium whitespace-nowrap text-[var(--ink-2)] hover:text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
          >
            <ChevronLeft className="h-[15px] w-[15px]" strokeWidth={2} aria-hidden="true" />
            <span>{NAV.backToLessons}</span>
          </Link>
          <span
            data-course-content=""
            title={props.lessonTitle}
            className="min-w-0 flex-1 truncate text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--ink)]"
          >
            {props.lessonTitle}
          </span>
          {props.stepSlot ? <div className="shrink-0">{props.stepSlot}</div> : null}
          <AuthOrThemeSlot
            variant="studio"
            returnTo={backHref}
            themeButtonClassName="h-8 w-8 after:-inset-[6px]"
          />
        </div>
      </header>
    );
  }

  const { active, current, returnTo, extraMenuItems, extraMenuContent, className } = props;
  return (
    <LearnerHeader
      current={current ?? active ?? null}
      returnTo={returnTo}
      extraMenuItems={extraMenuItems}
      extraMenuContent={extraMenuContent}
      className={className}
    />
  );
}
