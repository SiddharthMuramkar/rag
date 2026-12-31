"use client";

// What someone did before the course was rewritten. Read-only Liquid Glass page shell around HistoryView.

import Link from "next/link";
import { ArrowLeft, History } from "lucide-react";
import { HistoryView } from "@/app/history/HistoryView";
import type { AuthMenuItem } from "@/components/auth/AccountMenuItem";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { LearnerHeader } from "@/components/chrome/LearnerHeader";
import { ACCOUNT_MENU, NAV } from "@/copy/glass/strings";
import { HISTORY } from "@/copy/history";
import { HISTORY_HREF, NOTEBOOK_REVIEW_HREF } from "@/lib/curriculum/courseCatalog";

const HISTORY_MENU_ITEMS: AuthMenuItem[] = [
  {
    id: "history",
    label: ACCOUNT_MENU.history,
    href: HISTORY_HREF,
    icon: <History className="h-3.5 w-3.5" aria-hidden="true" />,
    active: true,
  },
];

export function HistoryPage() {
  const { enabled, user } = useDiversifiedAuth();
  const signedIn = enabled && user !== null;

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <LearnerHeader
        current={null}
        returnTo={HISTORY_HREF}
        extraMenuItems={signedIn ? HISTORY_MENU_ITEMS : undefined}
        className="learner-head"
      />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[960px] flex-1 space-y-4 px-4 pb-14 pt-6 outline-none sm:px-6 sm:pt-8"
      >
        <Link
          href={NOTEBOOK_REVIEW_HREF}
          className="inline-flex min-h-[44px] items-center gap-1.5 text-[13.5px] font-medium text-[var(--ink-2)] no-underline hover:text-[var(--ink)]"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          <span>{NAV.notebook}</span>
        </Link>

        <section className="lg-glass-card relative overflow-hidden rounded-[18px] px-4 py-5 sm:px-5 sm:py-6">
          <h1 className="relative font-display text-[clamp(1.4rem,2.6vw,1.75rem)] font-semibold leading-[1.15] tracking-[-0.02em] text-[var(--ink)]">
            {HISTORY.title}
          </h1>
        </section>

        <HistoryView />
      </main>
    </div>
  );
}
