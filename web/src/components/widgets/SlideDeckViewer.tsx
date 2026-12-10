import { useState } from "react";
import { BFF_ASSET_PREFIX, type SlideDeckViewerProps } from "@/lib/a2ui/schemas";
import {
  ACCENT_CLASS,
  Chip,
  cn,
  SafeLink,
  WidgetCard,
  safeHref,
  sectionLabelClass,
  type WidgetActionHandler,
} from "./shared";

type Props = SlideDeckViewerProps & { onAction?: WidgetActionHandler };

export function SlideDeckViewer({
  chunkId,
  assetUrl,
  page,
  moduleLabel,
  sourceId,
  imageDescription,
  sourceUrl,
}: Props) {
  // Remember which URL failed. A new assetUrl does not match, so the error resets on its own.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  // Only slide images from our own BFF prefix render. Any other URL shows the placeholder, no request.
  const failed = !assetUrl.startsWith(BFF_ASSET_PREFIX) || failedUrl === assetUrl;
  const pageLabel = page === null ? "—" : String(page);

  return (
    <WidgetCard name="SlideDeckViewer" accent="equity" className="flex flex-col gap-3 p-3.5 pt-4">
      {failed ? (
        <div
          data-testid="slide-placeholder"
          className="flex min-h-40 flex-col gap-3 rounded-[8px] border border-dashed border-[var(--line)] bg-[var(--wash)] p-4"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Chip className={cn("font-medium uppercase tracking-[0.06em]", ACCENT_CLASS.equity.pill)}>
              Slide image unavailable
            </Chip>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
            <dt className="font-mono text-[11.5px] text-[var(--muted)]">Chunk</dt>
            <dd className="break-all font-mono text-[11.5px] text-[var(--ink)]">{chunkId}</dd>
            <dt className="font-mono text-[11.5px] text-[var(--muted)]">Page</dt>
            <dd className="font-mono tabular-nums text-[var(--ink)]">{pageLabel}</dd>
            {sourceId ? (
              <>
                <dt className="font-mono text-[11.5px] text-[var(--muted)]">Source</dt>
                <dd className="break-all font-mono text-[11.5px] text-[var(--ink)]">
                  {sourceId}
                </dd>
              </>
            ) : null}
          </dl>
          {imageDescription ? (
            <div className="flex flex-col gap-1">
              <span className={sectionLabelClass()}>Image description</span>
              <p className="text-[13.5px] leading-relaxed text-[var(--ink-2)]">
                {imageDescription}
              </p>
            </div>
          ) : null}
          {safeHref(sourceUrl) !== undefined ? (
            <SafeLink href={sourceUrl}>Open PDF</SafeLink>
          ) : (
            <span className="text-[13px] text-[var(--muted)]">No PDF link for this slide.</span>
          )}
        </div>
      ) : (
        // Slide PNGs come from our own BFF (BFF_ASSET_PREFIX, checked above), so alt and lazy loading are set by hand.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={assetUrl}
          alt={`Slide ${pageLabel} from ${moduleLabel}`}
          loading="lazy"
          onError={() => setFailedUrl(assetUrl)}
          className="w-full rounded-[6px] border border-[var(--rule)] bg-[var(--wash)] object-contain"
        />
      )}

      {!failed ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-2.5 font-mono text-[11px] text-[var(--muted)]">
          <span>
            {moduleLabel} · p. <span className="tabular-nums text-[var(--ink)]">{pageLabel}</span>
          </span>
          <span title="Chunk id">{chunkId}</span>
        </div>
      ) : null}
    </WidgetCard>
  );
}
