import { Fragment, useCallback, useState } from "react";
import { Search } from "lucide-react";
import type { SourceCitationCardProps } from "@/lib/a2ui/schemas";
import {
  buttonClass,
  finColor,
  safeHref,
  SafeLink,
  SOURCE_KIND_ACCENT,
  SourceKindBadge,
  WidgetCard,
  type WidgetActionHandler,
} from "./shared";

type Props = SourceCitationCardProps & {
  onAction?: WidgetActionHandler;
  /** Suppresses the self-referential Inspect button when already rendered inside the Sources drawer. */
  inDrawer?: boolean;
};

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
  const anchorRef = useCallback((node: HTMLDivElement | null) => {
    if (node) setDetectedInDrawer(node.closest("#evidence-drawer") !== null);
  }, []);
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

  return (
    <WidgetCard
      name="SourceCitationCard"
      accent={SOURCE_KIND_ACCENT[sourceKind]}
      chunkId={chunkId}
      className="flex flex-col gap-3"
    >
      <div ref={anchorRef} className="flex flex-wrap items-center gap-x-2 gap-y-1">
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

      <div className="min-w-0">
        <h3 className="break-words font-display text-[17px] font-semibold leading-snug tracking-[-0.015em] text-[var(--ink)]">
          {title || "Untitled source"}
        </h3>
        {heading ? (
          <p className="mt-0.5 break-words text-[13.5px] text-[var(--muted)]">{heading}</p>
        ) : null}
      </div>

      {excerptPreview ? (
        <p
          className="line-clamp-4 break-words rounded-r-[8px] border border-l-[3px] border-[var(--rule)] bg-[var(--wash)]/70 px-3 py-2 text-[13.5px] leading-relaxed text-[var(--ink-2)]"
          style={{ borderLeftColor: finColor(SOURCE_KIND_ACCENT[sourceKind]) }}
        >
          {excerptPreview}
        </p>
      ) : null}

      {hasSourceLink || showInspect ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-2.5">
          <div>{hasSourceLink ? <SafeLink href={sourceUrl}>Open source</SafeLink> : null}</div>
          {showInspect ? (
            <button
              type="button"
              className={buttonClass("secondary", "h-8 py-1 text-[12.5px]")}
              onClick={() => onAction("inspect_chunk", { chunkId })}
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
