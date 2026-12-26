"use client";

import { BookOpen, FileSpreadsheet, FileText, Presentation, Video, X } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import type { ClassroomTurn } from "@/generated/classroom";
import type { SourceKind, SourceRef } from "@/generated/domain";
import { cn } from "@/lib/cn";

export const EVIDENCE_DRAWER_ID = "evidence-drawer";

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface CitedSourceItem {
  key: string;
  sourceKind: SourceKind;
  title: string;
  locator: string;
}

export type SourceEntry = CitedSourceItem | SourceRef;

const SOURCE_KIND_META: Record<
  SourceKind,
  { label: string; badgeClass: string; Icon: typeof BookOpen }
> = {
  lecture: {
    label: "Lecture",
    badgeClass:
      "border-[var(--blue)]/30 bg-[var(--blue-wash)] text-[var(--blue-deep)]",
    Icon: Video,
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

function isRawSourceRef(entry: SourceEntry): entry is SourceRef {
  return "source_kind" in entry;
}

/**
 * Deduplicates and normalizes raw or pre-normalized source entries, stripping
 * internal identifiers before anything reaches the DOM.
 */
export function normalizeSourceRefs(entries: readonly SourceEntry[]): CitedSourceItem[] {
  const seen = new Set<string>();
  const items: CitedSourceItem[] = [];

  for (const entry of entries) {
    if (!entry) continue;
    const sourceKind = isRawSourceRef(entry) ? entry.source_kind : entry.sourceKind;
    const title = entry.title?.trim() ?? "";
    const locator = entry.locator?.trim() ?? "";
    if (!title && !locator) continue;

    const rawKey = isRawSourceRef(entry) ? entry.chunk_id?.trim() : "";
    const dedupeKey = rawKey || `${sourceKind}::${title}::${locator}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    items.push({
      key: `${sourceKind}-${items.length}-${title}-${locator}`,
      sourceKind,
      title: title || "Course note",
      locator,
    });
  }

  return items;
}

/**
 * Collects and deduplicates cited course sources across lesson turns,
 * newest turn first, stripping internal identifiers before rendering.
 */
export function collectCitedSources(
  turns: readonly Pick<ClassroomTurn, "sources">[],
): CitedSourceItem[] {
  const ordered: SourceRef[] = [];

  for (let i = turns.length - 1; i >= 0; i -= 1) {
    const turn = turns[i];
    if (!turn?.sources) continue;
    for (const ref of turn.sources) {
      ordered.push(ref);
    }
  }

  return normalizeSourceRefs(ordered);
}

export interface SourcesSheetProps {
  open: boolean;
  sources: readonly SourceEntry[];
  onClose: () => void;
}

/**
 * Right-side floating Liquid Glass sheet listing Prof. Damodaran's course notes,
 * lecture slides, spreadsheets, and posts cited in the current lesson.
 */
export function SourcesSheet({ open, sources, onClose }: SourcesSheetProps) {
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
          className="fixed inset-0 z-40 bg-black/22 backdrop-blur-[4px] transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none dark:bg-black/38"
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
            ? "lg-glass-sheet fixed inset-y-2 right-2 z-50 flex w-[min(440px,calc(100vw-16px))] max-w-full flex-col overflow-hidden rounded-[20px] text-[var(--ink)] forced-colors:border forced-colors:border-[CanvasText] starting:translate-x-4 starting:opacity-0"
            : "hidden",
        )}
      >
        {open ? (
          <>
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

            <div className="studio-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {items.length === 0 ? (
                <div className="lg-glass-tile rounded-[14px] p-4 forced-colors:border-[CanvasText]">
                  <p className="text-[14px] leading-relaxed text-[var(--muted)]">
                    No sources for this lesson yet. Course notes and lecture slides backing each
                    explanation appear here automatically.
                  </p>
                </div>
              ) : (
                <ul className="flex min-w-0 flex-col gap-2.5">
                  {items.map((source) => {
                    const meta = SOURCE_KIND_META[source.sourceKind] ?? SOURCE_KIND_META.lecture;
                    const KindIcon = meta.Icon;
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
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        ) : null}
      </aside>
    </>
  );
}
