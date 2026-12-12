"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Search } from "lucide-react";
import type { SourceCitationCardProps } from "@/lib/a2ui/schemas";
import { triggerHaptic } from "@/lib/ios/haptics";
import {
  buttonClass,
  cn,
  safeHref,
  SafeLink,
  SOURCE_KIND_ACCENT,
  SourceKindBadge,
  WidgetCard,
  WidgetHeading,
  type WidgetActionHandler,
} from "./shared";

type Props = SourceCitationCardProps & {
  onAction?: WidgetActionHandler;
  /** Suppresses the self-referential Inspect button when already rendered inside the Sources drawer. */
  inDrawer?: boolean;
};

/** Fallback truncation threshold when layout measurement is unavailable (SSR / unmocked jsdom). */
const EXCERPT_FALLBACK_CHAR_LIMIT = 170;
const CLAMP_TOLERANCE_PX = 1;

export function pageRangeLabel(pageStart: number | null, pageEnd: number | null): string | null {
  if (pageStart === null) return null;
  if (pageEnd === null || pageEnd === pageStart) return `p. ${pageStart}`;
  return `pp. ${pageStart}–${pageEnd}`;
}

function sessionLabel(session: string): string | null {
  const trimmed = session.trim();
  if (!trimmed) return null;
  return /^session\b/i.test(trimmed)
    ? trimmed.replace(/^session\s*/i, "Session ")
    : `Session ${trimmed}`;
}

export function SourceCitationCard({
  chunkId,
  sourceKind,
  moduleLabel,
  title,
  heading,
  session,
  sourceUrl,
  pageStart,
  pageEnd,
  duration,
  excerptPreview,
  onAction,
  inDrawer = false,
}: Props) {
  const [detectedInDrawer, setDetectedInDrawer] = useState(false);
  const [expandedState, setExpandedState] = useState<{ text: string; open: boolean }>({
    text: excerptPreview,
    open: false,
  });
  const expanded = expandedState.text === excerptPreview ? expandedState.open : false;
  const [excerptNode, setExcerptNode] = useState<HTMLParagraphElement | null>(null);
  const [measuredState, setMeasuredState] = useState<{ text: string; overflows: boolean | null }>({
    text: excerptPreview,
    overflows: null,
  });

  const anchorRef = useCallback((node: HTMLDivElement | null) => {
    if (node) setDetectedInDrawer(node.closest("#evidence-drawer") !== null);
  }, []);

  const measureExcerpt = useCallback(
    (node: HTMLParagraphElement) => {
      if (node.clientHeight > 0) {
        const overflows = node.scrollHeight > node.clientHeight + CLAMP_TOLERANCE_PX;
        setMeasuredState((previous) =>
          previous.text === excerptPreview && previous.overflows === overflows
            ? previous
            : { text: excerptPreview, overflows },
        );
      } else {
        setMeasuredState((previous) =>
          previous.text === excerptPreview && previous.overflows === null
            ? previous
            : { text: excerptPreview, overflows: null },
        );
      }
    },
    [excerptPreview],
  );

  const excerptRef = useCallback(
    (node: HTMLParagraphElement | null) => {
      setExcerptNode(node);
      if (node && !expanded) measureExcerpt(node);
    },
    [expanded, measureExcerpt],
  );

  useEffect(() => {
    if (!excerptNode || expanded) return;
    const remeasure = () => measureExcerpt(excerptNode);
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", remeasure);
      return () => window.removeEventListener("resize", remeasure);
    }
    const observer = new ResizeObserver(remeasure);
    observer.observe(excerptNode);
    return () => observer.disconnect();
  }, [excerptNode, expanded, measureExcerpt]);

  const insideDrawer = inDrawer || detectedInDrawer;

  const pages = pageRangeLabel(pageStart, pageEnd);
  const metaParts = [
    moduleLabel.trim() || null,
    sessionLabel(session),
    pages,
    duration.trim() || null,
  ].filter((part): part is string => part !== null);
  const hasSourceLink = safeHref(sourceUrl) !== undefined;
  const showInspect = !insideDrawer && onAction !== undefined;
  const accent = SOURCE_KIND_ACCENT[sourceKind];

  const measuredOverflow = measuredState.text === excerptPreview ? measuredState.overflows : null;
  const isLongExcerpt =
    expanded ||
    (measuredOverflow !== null
      ? measuredOverflow
      : excerptPreview.trim().length > EXCERPT_FALLBACK_CHAR_LIMIT);

  return (
    <WidgetCard
      name="SourceCitationCard"
      accent={accent}
      chunkId={chunkId}
      className="gap-3"
      heading={
        <div ref={anchorRef} className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <SourceKindBadge kind={sourceKind} />
            {metaParts.length > 0 ? (
              <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12.5px] text-[var(--muted)]">
                {metaParts.map((part, index) => (
                  <Fragment key={`${part}-${index}`}>
                    {index > 0 ? <span aria-hidden>·</span> : null}
                    <span className="tabular-nums">{part}</span>
                  </Fragment>
                ))}
              </p>
            ) : null}
          </div>
          <WidgetHeading
            title={title || "Untitled source"}
            subtitle={heading || undefined}
            compact
          />
        </div>
      }
    >
      {excerptPreview ? (
        <div className="fin-metric-tile flex min-w-0 flex-col gap-1.5 px-3.5 py-2.5">
          <p
            ref={excerptRef}
            className={cn(
              "break-words text-[13.5px] leading-relaxed text-[var(--ink-2)]",
              !expanded && "line-clamp-4",
            )}
          >
            {excerptPreview}
          </p>
          {isLongExcerpt ? (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => {
                triggerHaptic("selection");
                setExpandedState({ text: excerptPreview, open: !expanded });
              }}
              className={buttonClass(
                "ghost",
                "min-h-[44px] @md:min-h-8 h-auto w-fit px-2.5 py-1.5 @md:px-2 @md:py-1 text-[12px]",
              )}
            >
              {expanded ? (
                <>
                  <ChevronUp aria-hidden className="size-3.5" />
                  Show less
                </>
              ) : (
                <>
                  <ChevronDown aria-hidden className="size-3.5" />
                  Show full excerpt
                </>
              )}
            </button>
          ) : null}
        </div>
      ) : null}

      {hasSourceLink || showInspect ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-2.5">
          <div>
            {hasSourceLink ? (
              <SafeLink
                href={sourceUrl}
                className={buttonClass(
                  "secondary",
                  "min-h-[44px] @md:min-h-8 h-auto py-2 @md:py-1 text-[12.5px] text-[var(--ink)] [@media(hover:hover)]:hover:text-[var(--ink)] [@media(hover:hover)]:hover:no-underline",
                )}
              >
                Open source
              </SafeLink>
            ) : null}
          </div>
          {showInspect ? (
            <button
              type="button"
              className={buttonClass("secondary", "min-h-[44px] @md:min-h-8 h-auto py-2 @md:py-1 text-[12.5px]")}
              onClick={() => {
                triggerHaptic("selection");
                onAction("inspect_chunk", { chunkId });
              }}
            >
              <Search aria-hidden className="size-3.5" />
              Inspect
            </button>
          ) : null}
        </div>
      ) : null}
    </WidgetCard>
  );
}
