"use client";

import { BookOpen, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { cn } from "@/components/workspace/cn";
import { findChunkElement } from "@/components/workspace/chunkLookup";
import { RagSurface } from "@/lib/a2ui/catalog";
import { SOURCES_SURFACE_ID } from "@/lib/a2ui/schemas";
import type { RagChat, Turn } from "@/lib/a2ui/useRagChat";

export const EVIDENCE_DRAWER_ID = "evidence-drawer";

const COURSE_MATERIAL_SUFFIX = /\s*Answer only from the course material\.?\s*$/i;
const STEP_PREFIX_PATTERN = /^(?:Review\s+)?Step\s+\d+\s+of\s+\d+\s*:\s*/i;

function cleanSourceHeading(question: string): string {
  const withoutBoilerplate = question.replace(COURSE_MATERIAL_SUFFIX, "").trim();
  const normalized = withoutBoilerplate.replace(STEP_PREFIX_PATTERN, "").trim();
  return normalized || withoutBoilerplate || question.trim();
}

type Props = {
  open: boolean;
  /** Turns that have a sources event, oldest first. */
  turns: readonly Turn[];
  /** Currently focused turn id, shown first when present. */
  activeTurnId?: string | null;
  inspect: RagChat["inspect"];
  onClose: () => void;
};

/**
 * Quiet slide-over Liquid Glass sheet for Prof. Damodaran's course notes and slides.
 * Stays mounted with `id="evidence-drawer"` so `aria-controls` and `inspect_chunk`
 * scroll/flash highlights resolve immediately when opened from a citation click.
 */
export function SourcesSheet({
  open,
  turns,
  activeTurnId = null,
  inspect,
  onClose,
}: Props) {
  const sheetRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Manage Escape dismissal and restore opener focus when closing.
  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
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

  // Scroll and flash the cited chunk whenever an inline citation is clicked.
  useEffect(() => {
    if (!open || !inspect) return;
    const root = sheetRef.current;
    if (!root) return;
    const target = findChunkElement(root, inspect.chunkId);
    if (!target) return;
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView?.({ block: "center", behavior: reduced ? "auto" : "smooth" });
    const card = target.closest<HTMLElement>("[data-widget]") ?? target;
    card.classList.remove("animate-chunk-flash");
    void card.offsetWidth;
    card.classList.add("animate-chunk-flash");
  }, [open, inspect]);

  // Show the focused turn's sources first, followed by other turns newest-first.
  const orderedTurns = [...turns].reverse();
  if (activeTurnId) {
    const activeIndex = orderedTurns.findIndex((turn) => turn.id === activeTurnId);
    if (activeIndex > 0) {
      const [active] = orderedTurns.splice(activeIndex, 1);
      if (active) orderedTurns.unshift(active);
    }
  }

  return (
    <>
      {open ? (
        <div
          aria-hidden="true"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-black/22 backdrop-blur-[4px] transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none dark:bg-[var(--glass-scrim)]"
        />
      ) : null}

      <aside
        id={EVIDENCE_DRAWER_ID}
        ref={sheetRef}
        hidden={!open}
        aria-label="Lesson sources"
        className={cn(
          open
            ? "lg-glass-sheet fixed inset-y-2 right-2 z-50 flex w-[min(440px,calc(100vw-16px))] max-w-full flex-col overflow-hidden rounded-[20px] text-[var(--ink)] starting:translate-x-4 starting:opacity-0"
            : "hidden",
        )}
      >
        <div className="lg-glass-divider flex shrink-0 items-start justify-between gap-3 border-b px-5 py-4">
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
            className="lg-btn-icon h-8 w-8 shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="studio-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {orderedTurns.length === 0 ? (
            <div className="lg-glass-tile rounded-[14px] p-4">
              <p className="text-[14px] leading-relaxed text-[var(--muted)]">
                No sources for this lesson yet. Course notes and lecture slides backing each
                explanation appear here automatically.
              </p>
            </div>
          ) : (
            <div className="flex min-w-0 flex-col gap-5">
              {orderedTurns.map((turn, index) => {
                const heading = cleanSourceHeading(turn.question);
                return (
                  <section
                    key={turn.id}
                    aria-label={`Sources for ${heading}`}
                    className={cn(
                      "flex min-w-0 flex-col gap-3",
                      index > 0 && "lg-glass-divider border-t pt-5",
                    )}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="line-clamp-2 break-words text-[14.5px] font-semibold leading-snug text-[var(--ink)]">
                        {heading}
                      </h3>
                      {turn.sources ? (
                        <span className="shrink-0 text-[12px] tabular-nums text-[var(--muted)]">
                          {turn.sources.chunks.length}{" "}
                          {turn.sources.chunks.length === 1 ? "note" : "notes"}
                        </span>
                      ) : null}
                    </div>
                    <RagSurface processor={turn.processor} surfaceId={SOURCES_SURFACE_ID} />
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
