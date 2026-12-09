import { Search } from "lucide-react";
import type { SourceCitationCardProps } from "@/lib/a2ui/schemas";
import {
  buttonClass,
  Chip,
  SafeLink,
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
    <WidgetCard name="SourceCitationCard" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <SourceKindBadge kind={sourceKind} />
        {usedByAnswer ? (
          <Chip tone="highlight" className="font-medium" data-used="true">
            Used by answer
          </Chip>
        ) : null}
        <span className="text-xs text-muted-foreground">{moduleLabel}</span>
      </div>

      <div className="min-w-0">
        <h3 className="break-words font-serif text-lg leading-snug text-foreground">
          {title || "Untitled source"}
        </h3>
        {heading ? (
          <p className="mt-0.5 break-words text-sm text-muted-foreground">{heading}</p>
        ) : null}
      </div>

      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {docType ? (
          <div className="flex gap-1">
            <dt>Type</dt>
            <dd className="text-foreground">{docType}</dd>
          </div>
        ) : null}
        {session ? (
          <div className="flex gap-1">
            <dt>Session</dt>
            <dd className="text-foreground">{session}</dd>
          </div>
        ) : null}
        {pages ? (
          <div className="flex gap-1">
            <dt>Pages</dt>
            <dd className="font-mono tabular-nums text-foreground">{pages}</dd>
          </div>
        ) : null}
        {duration ? (
          <div className="flex gap-1">
            <dt>Duration</dt>
            <dd className="font-mono tabular-nums text-foreground">{duration}</dd>
          </div>
        ) : null}
        {videoId ? (
          <div className="flex gap-1">
            <dt>Video</dt>
            <dd className="font-mono text-foreground">{videoId}</dd>
          </div>
        ) : null}
      </dl>

      {excerptPreview ? (
        <p className="line-clamp-4 break-words text-sm leading-relaxed text-foreground">
          {excerptPreview}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          {sourceUrl ? <SafeLink href={sourceUrl}>Open source</SafeLink> : null}
          <span className="max-w-full truncate font-mono text-xs text-muted-foreground" title="Chunk id">
            {chunkId}
          </span>
        </div>
        <button
          type="button"
          className={buttonClass("secondary", "h-8 py-1")}
          onClick={() => onAction?.("inspect_chunk", { chunkId })}
        >
          <Search aria-hidden className="size-3.5" />
          Inspect
        </button>
      </div>
    </WidgetCard>
  );
}
