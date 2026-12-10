import { Search } from "lucide-react";
import type { SourceCitationCardProps } from "@/lib/a2ui/schemas";
import {
  buttonClass,
  Chip,
  finColor,
  SafeLink,
  SOURCE_KIND_ACCENT,
  SourceKindBadge,
  WidgetCard,
  type WidgetActionHandler,
} from "./shared";

type Props = SourceCitationCardProps & { onAction?: WidgetActionHandler };

export function pageRangeLabel(pageStart: number | null, pageEnd: number | null): string | null {
  if (pageStart === null) return null;
  if (pageEnd === null || pageEnd === pageStart) return `p. ${pageStart}`;
  return `pp. ${pageStart}–${pageEnd}`;
}

export function SourceCitationCard({
  chunkId,
  sourceKind,
  moduleLabel,
  docType,
  title,
  heading,
  session,
  sourceUrl,
  pageStart,
  pageEnd,
  videoId,
  duration,
  excerptPreview,
  usedByAnswer,
  onAction,
}: Props) {
  const pages = pageRangeLabel(pageStart, pageEnd);
  return (
    <WidgetCard
      name="SourceCitationCard"
      accent={SOURCE_KIND_ACCENT[sourceKind]}
      className="flex flex-col gap-3 hover:border-[var(--ink)]"
    >
      <div className="flex flex-wrap items-center gap-2">
        <SourceKindBadge kind={sourceKind} />
        {usedByAnswer ? (
          <Chip tone="highlight" className="font-medium" data-used="true">
            Used by answer
          </Chip>
        ) : null}
        <span className="font-mono text-[11px] text-[var(--muted)]">{moduleLabel}</span>
      </div>

      <div className="min-w-0">
        <h3 className="break-words font-display text-[18px] font-semibold leading-snug tracking-[-0.015em] text-[var(--ink)]">
          {title || "Untitled source"}
        </h3>
        {heading ? (
          <p className="mt-0.5 break-words text-[13.5px] text-[var(--muted)]">{heading}</p>
        ) : null}
      </div>

      <dl className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11.5px] text-[var(--muted)]">
        {docType ? (
          <div className="flex gap-1.5">
            <dt>Type</dt>
            <dd className="text-[var(--ink)]">{docType}</dd>
          </div>
        ) : null}
        {session ? (
          <div className="flex gap-1.5">
            <dt>Session</dt>
            <dd className="text-[var(--ink)]">{session}</dd>
          </div>
        ) : null}
        {pages ? (
          <div className="flex gap-1.5">
            <dt>Pages</dt>
            <dd className="tabular-nums text-[var(--ink)]">{pages}</dd>
          </div>
        ) : null}
        {duration ? (
          <div className="flex gap-1.5">
            <dt>Duration</dt>
            <dd className="tabular-nums text-[var(--ink)]">{duration}</dd>
          </div>
        ) : null}
        {videoId ? (
          <div className="flex gap-1.5">
            <dt>Video</dt>
            <dd className="text-[var(--ink)]">{videoId}</dd>
          </div>
        ) : null}
      </dl>

      {excerptPreview ? (
        <p
          className="line-clamp-4 break-words rounded-r-[6px] border border-l-[3px] border-[var(--rule)] bg-[var(--wash)]/70 px-3 py-2 text-[13.5px] leading-relaxed text-[var(--ink-2)]"
          style={{ borderLeftColor: finColor(SOURCE_KIND_ACCENT[sourceKind]) }}
        >
          {excerptPreview}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          {sourceUrl ? <SafeLink href={sourceUrl}>Open source</SafeLink> : null}
          <span
            className="max-w-full truncate font-mono text-[11px] text-[var(--muted)]"
            title="Chunk id"
          >
            {chunkId}
          </span>
        </div>
        <button
          type="button"
          className={buttonClass("secondary", "h-8 py-1 text-[12.5px]")}
          onClick={() => onAction?.("inspect_chunk", { chunkId })}
        >
          <Search aria-hidden className="size-3.5" />
          Inspect
        </button>
      </div>
    </WidgetCard>
  );
}
