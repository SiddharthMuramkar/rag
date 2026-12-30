"use client";

// WAI-ARIA tablist for the unified Notebook hub (/notebook).
// Keyboard: ArrowLeft/ArrowRight (wrapping), Home, End.
// Below 460px uses concise visible labels (Widgets / Formulas / Review) with full canonical aria-labels.
// Zero numeric counters or badges on tab buttons.

import { useCallback, useRef, useSyncExternalStore, type KeyboardEvent } from "react";
import { NOTEBOOK } from "@/copy/notebook";
import { cn } from "@/lib/cn";
import type { NotebookTabId } from "@/lib/links";

const COMPACT_TABS_QUERY = "(max-width: 459px)";

function subscribeCompactTabs(onStoreChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia(COMPACT_TABS_QUERY);
  mq.addEventListener("change", onStoreChange);
  return () => mq.removeEventListener("change", onStoreChange);
}

function getCompactTabsSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(COMPACT_TABS_QUERY).matches;
}

function getCompactTabsServerSnapshot(): boolean {
  return false;
}

export const NOTEBOOK_TAB_IDS: readonly NotebookTabId[] = [
  "widgets",
  "formulas",
  "review",
] as const;

export function notebookTabElementId(tab: NotebookTabId): string {
  return `notebook-tab-${tab}`;
}

export function notebookPanelElementId(tab: NotebookTabId): string {
  return `notebook-panel-${tab}`;
}

export interface NotebookTabsProps {
  activeTab: NotebookTabId;
  onSelect: (tab: NotebookTabId) => void;
  className?: string;
}

export function NotebookTabs({ activeTab, onSelect, className }: NotebookTabsProps) {
  const buttonRefs = useRef<Partial<Record<NotebookTabId, HTMLButtonElement | null>>>({});
  const isCompact = useSyncExternalStore(
    subscribeCompactTabs,
    getCompactTabsSnapshot,
    getCompactTabsServerSnapshot,
  );

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
      let nextIndex: number | null = null;
      if (event.key === "ArrowRight") {
        nextIndex = (index + 1) % NOTEBOOK_TAB_IDS.length;
      } else if (event.key === "ArrowLeft") {
        nextIndex = (index - 1 + NOTEBOOK_TAB_IDS.length) % NOTEBOOK_TAB_IDS.length;
      } else if (event.key === "Home") {
        nextIndex = 0;
      } else if (event.key === "End") {
        nextIndex = NOTEBOOK_TAB_IDS.length - 1;
      }
      if (nextIndex === null) return;

      event.preventDefault();
      const nextTab = NOTEBOOK_TAB_IDS[nextIndex];
      onSelect(nextTab);
      buttonRefs.current[nextTab]?.focus();
    },
    [onSelect],
  );

  return (
    <div
      role="tablist"
      aria-label={NOTEBOOK.tabsLabel}
      className={cn("flex w-full items-stretch border-b lg-glass-divider", className)}
    >
      {NOTEBOOK_TAB_IDS.map((tab, index) => {
        const copy = NOTEBOOK.tabs[tab];
        const selected = activeTab === tab;
        return (
          <button
            key={tab}
            ref={(el) => {
              buttonRefs.current[tab] = el;
            }}
            id={notebookTabElementId(tab)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={notebookPanelElementId(tab)}
            aria-label={isCompact ? undefined : copy.label}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(tab)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              "flex min-h-[44px] flex-auto cursor-pointer items-center justify-center border-b-2 px-2.5 text-[14px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--blue)] sm:flex-1 sm:px-4",
              selected
                ? "border-[var(--blue)] text-[var(--ink)]"
                : "border-transparent text-[var(--ink-2)] hover:text-[var(--ink)]",
            )}
          >
            <span className="max-[459px]:hidden">{copy.label}</span>
            <span className="min-[460px]:hidden">{copy.compactLabel}</span>
          </button>
        );
      })}
    </div>
  );
}
