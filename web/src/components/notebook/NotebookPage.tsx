"use client";

// Unified minimalist Notebook hub (/notebook):
// Centered max-w-[760px] single column, calm header, 3 WAI-ARIA tabs synced with
// ?tab=widgets|formulas|review&open={id}&section=done, zero KPI cards or progress bars.

import { useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LearnerHeader } from "@/components/chrome/LearnerHeader";
import { useProgressData } from "@/components/progress/useProgressData";
import { NOTEBOOK } from "@/copy/notebook";
import { NOTEBOOK_HREF, notebookHref, type NotebookTabId } from "@/lib/links";
import { FormulaVaultTab } from "./FormulaVaultTab";
import {
  notebookPanelElementId,
  notebookTabElementId,
  NotebookTabs,
} from "./NotebookTabs";
import { SavedWidgetsTab } from "./SavedWidgetsTab";
import { WorthAnotherLookTab } from "./WorthAnotherLookTab";

function parseTab(raw: string | null): NotebookTabId {
  if (raw === "formulas" || raw === "review") return raw;
  return "widgets";
}

export function NotebookPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { progress, contact, outline, extras, retry, refresh } = useProgressData();

  const activeTab = parseTab(searchParams?.get("tab") ?? null);
  const openWidgetId =
    activeTab === "widgets" ? (searchParams?.get("open")?.trim() || null) : null;
  const openDoneSection =
    activeTab === "review" && searchParams?.get("section") === "done";

  const currentHref = notebookHref({
    tab: activeTab,
    open: openWidgetId ?? undefined,
    section: openDoneSection ? "done" : undefined,
  });

  const handleSelectTab = useCallback(
    (nextTab: NotebookTabId) => {
      router.replace(notebookHref({ tab: nextTab }), { scroll: false });
    },
    [router],
  );

  const handleOpenWidget = useCallback(
    (savedWidgetId: string | null) => {
      router.replace(
        notebookHref({
          tab: "widgets",
          open: savedWidgetId ?? undefined,
        }),
        { scroll: false },
      );
    },
    [router],
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <LearnerHeader current="notebook" returnTo={currentHref || NOTEBOOK_HREF} />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[760px] flex-1 space-y-6 px-4 pb-16 pt-6 outline-none sm:px-6 sm:pt-8"
      >
        <header className="space-y-1">
          <h1 className="font-display text-[clamp(1.5rem,2.8vw,1.9rem)] font-semibold leading-[1.15] tracking-[-0.022em] text-[var(--ink)]">
            {NOTEBOOK.title}
          </h1>
          <p className="text-[14.5px] leading-snug text-[var(--ink-2)]">
            {NOTEBOOK.subtitle}
          </p>
        </header>

        <NotebookTabs activeTab={activeTab} onSelect={handleSelectTab} />

        <div
          role="tabpanel"
          id={notebookPanelElementId(activeTab)}
          aria-labelledby={notebookTabElementId(activeTab)}
          tabIndex={0}
          className="rounded-[14px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--blue)]"
        >
          {activeTab === "widgets" ? (
            <SavedWidgetsTab openId={openWidgetId} onOpenId={handleOpenWidget} />
          ) : activeTab === "formulas" ? (
            <FormulaVaultTab onRecallCompleted={refresh} />
          ) : (
            <WorthAnotherLookTab
              progress={progress}
              contact={contact}
              outline={outline}
              extras={extras}
              retry={retry}
              refresh={refresh}
              openDoneSection={openDoneSection}
            />
          )}
        </div>
      </main>
    </div>
  );
}
