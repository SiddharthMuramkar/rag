"use client";

import { BookOpen, FileSpreadsheet, FileText, Presentation, Quote, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { SourceKind } from "@/generated/domain";
import {
  collectCitedSources,
  normalizeSourceRefs,
  sanitizeClientText,
  type CitedSourceItem,
  type SourceEntry,
} from "@/lib/citations";
import { cn } from "@/lib/cn";

export {
  collectCitedSources,
  normalizeSourceRefs,
  sanitizeClientText,
  type CitedSourceItem,
  type SourceEntry,
};

export const EVIDENCE_DRAWER_ID = "evidence-drawer";

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
const MAX_PREVIEW_EXCERPT_CHARS = 240;

const SOURCE_KIND_META: Record<
  SourceKind,
  { label: string; badgeClass: string; Icon: typeof BookOpen }
> = {
  lecture: {
    label: "Lecture",
    badgeClass:
      "border-[var(--blue)]/30 bg-[var(--blue-wash)] text-[var(--blue-deep)]",
    Icon: Quote,
  },
  slide: {
    label: "Slide",
    badgeClass:
      "border-[var(--fin-growth-border)] bg-[var(--fin-growth-bg)] text-[var(--fin-growth-ink)]",
    Icon: Presentation,
  },
  sheet: {
    label: "Sheet",
    badgeClass:
      "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]",
    Icon: FileSpreadsheet,
  },
  post: {
    label: "Post",
    badgeClass:
      "border-[var(--fin-structure-border)] bg-[var(--fin-structure-bg)] text-[var(--fin-structure-ink)]",
    Icon: FileText,
  },
  lab_guide: {
    label: "Guide",
    badgeClass:
      "border-[var(--fin-structure-border)] bg-[var(--fin-structure-bg)] text-[var(--fin-structure-ink)]",
    Icon: BookOpen,
  },
};

function previewExcerpt(text: string): string {
  if (text.length <= MAX_PREVIEW_EXCERPT_CHARS) return text;
  const slice = text.slice(0, MAX_PREVIEW_EXCERPT_CHARS - 1);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace >= 120 ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[,;:\-\s]+$/, "")}…`;
}

function SourcesList({
  items,
  focusedSourceKey,
}: {
  items: readonly CitedSourceItem[];
  focusedSourceKey: string | null;
}) {
  const [showAll, setShowAll] = useState(false);
  const [expandedExcerpts, setExpandedExcerpts] = useState<Record<string, boolean>>({});

  const focusedItem = useMemo(
    () => (focusedSourceKey ? items.find((item) => item.key === focusedSourceKey) ?? null : null),
    [focusedSourceKey, items],
  );
  const isScoped = focusedItem !== null && !showAll;
  const visibleItems = isScoped ? [focusedItem] : items;

  if (visibleItems.length === 0) {
    return (
      <div className="lg-glass-tile rounded-[14px] p-4 forced-colors:border-[CanvasText]">
        <p className="text-[14px] leading-relaxed text-[var(--muted)]">
          No sources for this lesson yet. Course notes and lecture slides backing each explanation
          appear here automatically.
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <ul className="flex min-w-0 flex-col gap-2.5">
        {visibleItems.map((source) => {
          const meta = SOURCE_KIND_META[source.sourceKind] ?? SOURCE_KIND_META.lecture;
          const KindIcon = meta.Icon;
          const excerpt = source.excerpt;
          const canExpand = excerpt !== null && excerpt.length > MAX_PREVIEW_EXCERPT_CHARS;
          const isExpanded = Boolean(expandedExcerpts[source.key]);
          const shownExcerpt =
            excerpt !== null
              ? isExpanded || !canExpand
                ? excerpt
                : previewExcerpt(excerpt)
              : null;

          return (
            <li
              key={source.key}
              className="lg-glass-tile flex min-w-0 flex-col gap-2 rounded-[14px] p-3.5 forced-colors:border-[CanvasText]"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold forced-colors:border-[CanvasText]",
                    meta.badgeClass,
                  )}
                >
                  <KindIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{meta.label}</span>
                </span>
              </div>
              <p
                data-course-content=""
                className="break-words text-[14px] font-semibold leading-snug text-[var(--ink)]"
              >
                {source.title}
              </p>
              {source.locator ? (
                <p
                  data-course-content=""
                  className="break-words text-[12.5px] leading-relaxed text-[var(--muted)]"
                >
                  {source.locator}
                </p>
              ) : null}
              {shownExcerpt ? (
                <div className="mt-0.5 flex flex-col gap-1.5">
                  <blockquote
                    data-course-content=""
                    className="border-l-2 border-[var(--line-strong)] pl-3 text-[13px] leading-[1.55] text-[var(--ink-2)]"
                  >
                    {shownExcerpt}
                  </blockquote>
                  {canExpand ? (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedExcerpts((prev) => ({
                          ...prev,
                          [source.key]: !prev[source.key],
                        }))
                      }
                      className="inline-flex min-h-[44px] w-fit cursor-pointer items-center text-[12.5px] font-medium text-[var(--blue-deep)] underline-offset-4 hover:underline forced-colors:text-[LinkText]"
                    >
                      {isExpanded ? "Show less" : "Show full quote"}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      {isScoped && items.length > 1 ? (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="lg-btn-glass inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-full px-4 py-2 text-[13.5px] font-medium text-[var(--ink)] forced-colors:border forced-colors:border-[ButtonText] motion-reduce:transition-none"
        >
          Show all lesson sources ({items.length})
        </button>
      ) : null}
    </div>
  );
}

export interface SourcesSheetProps {
  open: boolean;
  sources: readonly SourceEntry[];
  /** Optional deterministic source key to scope the sheet to a single clicked turn source. */
  focusedSourceKey?: string | null;
  onClose: () => void;
}

/**
 * Floating Liquid Glass sheet (right drawer on desktop, bottom sheet below 640px) listing
 * Prof. Damodaran's lectures, slides, exhibits, and guides cited in the current lesson.
 */
export function SourcesSheet({
  open,
  sources,
  focusedSourceKey = null,
  onClose,
}: SourcesSheetProps) {
  const sheetRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  const items = useMemo(() => normalizeSourceRefs(sources), [sources]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const root = sheetRef.current;
      if (!root) return;
      const focusable = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      const inside = root.contains(active);
      if (event.shiftKey && (active === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      const previous = previousFocusRef.current;
      previousFocusRef.current = null;
      if (previous?.isConnected) {
        previous.focus();
      }
    };
  }, [open]);

  return (
    <>
      {open ? (
        <div
          aria-hidden="true"
          data-testid="sources-backdrop"
          onClick={onClose}
          className="fixed inset-0 z-40 overscroll-contain bg-black/22 backdrop-blur-[4px] transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none dark:bg-black/38"
        />
      ) : null}

      <aside
        id={EVIDENCE_DRAWER_ID}
        ref={sheetRef}
        role="dialog"
        aria-modal={open ? "true" : undefined}
        hidden={!open}
        aria-label="Lesson sources"
        className={cn(
          open
            ? "lg-glass-sheet fixed inset-y-2 right-2 z-50 flex w-[min(440px,calc(100vw-16px))] max-w-full flex-col overflow-hidden rounded-[20px] text-[var(--ink)] forced-colors:border forced-colors:border-[CanvasText] motion-reduce:transition-none starting:translate-x-4 starting:opacity-0 max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:w-full max-sm:max-h-[75dvh] max-sm:rounded-b-none max-sm:rounded-t-[20px] max-sm:starting:translate-x-0 max-sm:starting:translate-y-4"
            : "hidden",
        )}
      >
        {open ? (
          <>
            <div
              aria-hidden="true"
              data-testid="sources-grab-bar"
              className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-[var(--line-strong)] sm:hidden"
            />
            <div className="lg-glass-divider flex shrink-0 items-start justify-between gap-3 border-b px-5 py-4 forced-colors:border-[CanvasText]">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 shrink-0 text-[var(--blue)]" aria-hidden="true" />
                  <h2 className="font-display text-[18px] font-semibold leading-tight tracking-[-0.02em] text-[var(--ink)]">
                    Lesson Sources
                  </h2>
                </div>
                <p className="mt-1 text-[13px] leading-snug text-[var(--muted)]">
                  Notes and slides from Prof. Damodaran&apos;s course
                </p>
              </div>

              <button
                ref={closeButtonRef}
                type="button"
                aria-label="Close sources"
                onClick={onClose}
                className="lg-btn-icon h-8 w-8 shrink-0 after:absolute after:-inset-2 after:content-[''] forced-colors:border forced-colors:border-[ButtonText]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="studio-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
              <SourcesList
                key={focusedSourceKey ?? "__all__"}
                items={items}
                focusedSourceKey={focusedSourceKey}
              />
            </div>
          </>
        ) : null}
      </aside>
    </>
  );
}
