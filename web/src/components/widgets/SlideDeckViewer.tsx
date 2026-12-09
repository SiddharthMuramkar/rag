import { useState } from "react";
import { BFF_ASSET_PREFIX, type SlideDeckViewerProps } from "@/lib/a2ui/schemas";
import {
  Chip,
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
    <WidgetCard name="SlideDeckViewer" className="flex flex-col gap-3 p-3">
      {failed ? (
        <div
          data-testid="slide-placeholder"
          className="flex min-h-40 flex-col gap-3 rounded-md border border-dashed border-border bg-surface-muted p-4"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone="accent" className="font-medium uppercase tracking-wide">
              Slide image unavailable
            </Chip>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Chunk</dt>
            <dd className="break-all font-mono text-xs text-foreground">{chunkId}</dd>
            <dt className="text-muted-foreground">Page</dt>
            <dd className="font-mono tabular-nums text-foreground">{pageLabel}</dd>
            {sourceId ? (
              <>
                <dt className="text-muted-foreground">Source</dt>
                <dd className="break-all font-mono text-xs text-foreground">{sourceId}</dd>
              </>
            ) : null}
          </dl>
          {imageDescription ? (
            <div className="flex flex-col gap-1">
              <span className={sectionLabelClass()}>Image description</span>
              <p className="text-sm leading-relaxed text-foreground">{imageDescription}</p>
            </div>
          ) : null}
          {safeHref(sourceUrl) !== undefined ? (
            <SafeLink href={sourceUrl}>Open PDF</SafeLink>
          ) : (
            <span className="text-sm text-muted-foreground">No PDF link for this slide.</span>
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
          className="w-full rounded-md border border-border bg-background object-contain"
        />
      )}

      {!failed ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            {moduleLabel} · p. <span className="font-mono tabular-nums">{pageLabel}</span>
          </span>
          <span className="font-mono">{chunkId}</span>
        </div>
      ) : null}
    </WidgetCard>
  );
}
