"use client";

import { useEffect, useRef } from "react";
import { RagSurface } from "@/lib/a2ui/catalog";
import { SOURCES_SURFACE_ID } from "@/lib/a2ui/schemas";
import type { RagChat, Turn } from "@/lib/a2ui/useRagChat";
import { cn } from "./cn";
import { findChunkElement } from "./chunkLookup";

export const EVIDENCE_DRAWER_ID = "evidence-drawer";

type Props = {
  open: boolean;
  /** Turns that have a sources event, oldest first. */
  turns: Turn[];
  inspect: RagChat["inspect"];
  onClose: () => void;
};

/**
 * Grounded evidence drawer. A right pane on desktop and a bottom sheet on phones. It
 * hosts the sources-surface of every turn, newest first. An inspect event scrolls to the
 * matching chunk. The drawer is open when the parent says so, so the element is visible.
 */
export function EvidenceDrawer({ open, turns, inspect, onClose }: Props) {
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!inspect) return;
    const root = rootRef.current;
    if (!root) return;
    const target = findChunkElement(root, inspect.chunkId);
    target?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [inspect]);

  const newestFirst = [...turns].reverse();

  return (
    <aside
      id={EVIDENCE_DRAWER_ID}
      ref={rootRef}
      hidden={!open}
      aria-label="Grounded evidence"
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      className={cn(
        "min-w-0 border-border bg-surface",
        "fixed inset-x-0 bottom-0 z-40 max-h-[70dvh] overflow-y-auto rounded-t-2xl border-t shadow-xl",
        "lg:sticky lg:top-20 lg:z-auto lg:max-h-[calc(100dvh-6rem)] lg:rounded-none lg:border-l lg:border-t-0 lg:shadow-none",
      )}
    >
      <div className="flex min-w-0 flex-col gap-5 p-4 lg:p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-brass">Evidence</p>
            <h2 className="font-serif text-lg font-semibold text-foreground">Grounded sources</h2>
          </div>
          <button
            type="button"
            aria-label="Close evidence drawer"
            onClick={onClose}
            className="inline-flex h-8 items-center rounded-full border border-border px-3 text-sm text-foreground transition-colors hover:border-accent hover:text-accent"
          >
            Close
          </button>
        </div>

        {newestFirst.length === 0 ? (
          <p className="text-sm leading-relaxed text-muted-foreground">
            No sources yet. Ask a question and the slides, lectures and excerpts behind the answer
            appear here.
          </p>
        ) : (
          newestFirst.map((turn) => (
            <section
              key={turn.id}
              aria-label={`Sources for ${turn.question}`}
              className="flex min-w-0 flex-col gap-3 border-t border-border pt-4 first:border-t-0 first:pt-0"
            >
              <h3 className="line-clamp-2 break-words font-serif text-base font-medium text-foreground">
                {turn.question}
              </h3>
              <RagSurface processor={turn.processor} surfaceId={SOURCES_SURFACE_ID} />
            </section>
          ))
        )}
      </div>
    </aside>
  );
}
