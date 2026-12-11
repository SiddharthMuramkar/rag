import { useId, useState, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, NotebookText } from "lucide-react";
import { BFF_ASSET_PREFIX, type SlideDeckViewerProps, type SlideFrame } from "@/lib/a2ui/schemas";
import {
  ACCENT_CLASS,
  buttonClass,
  Chip,
  cn,
  SafeLink,
  WidgetCard,
  safeHref,
  sectionLabelClass,
  type WidgetActionHandler,
} from "./shared";

type Props = SlideDeckViewerProps & { onAction?: WidgetActionHandler };

/** The slides the viewer pages through: the deck the backend sent (two or more slides), else the card's own slide. */
function deckOf({ slides, imagePath, assetUrl, page, imageDescription }: SlideDeckViewerProps): SlideFrame[] {
  if (slides && slides.length > 1) return slides;
  return [{ imagePath, assetUrl, page, caption: imageDescription }];
}

function pageText(page: number | null): string {
  return page === null ? "—" : String(page);
}

/** Only slide images from our own BFF prefix render. Any other URL shows the placeholder, with no request. */
function servable(url: string): boolean {
  return url.startsWith(BFF_ASSET_PREFIX);
}

export function SlideDeckViewer(props: Props) {
  const { chunkId, moduleLabel, sourceId, imageDescription, sourceUrl } = props;
  const deck = deckOf(props);
  const many = deck.length > 1;
  // The position remembers its deck, so a new deck starts at its first slide without an effect.
  const deckKey = deck.map((slide) => slide.assetUrl).join("\n");
  const [position, setPosition] = useState({ deckKey, index: 0 });
  // Remember which URLs failed. A new URL does not match, so an error resets on its own.
  const [failedUrls, setFailedUrls] = useState<readonly string[]>([]);
  const [notesOpen, setNotesOpen] = useState(false);
  const notesId = useId();

  const index = position.deckKey === deckKey ? Math.min(position.index, deck.length - 1) : 0;
  const active = deck[index];
  const isFailed = (url: string) => !servable(url) || failedUrls.includes(url);
  const failed = isFailed(active.assetUrl);
  const notes = active.caption || (index === 0 ? imageDescription : "");
  const pageLabel = pageText(active.page);

  const show = (next: number) =>
    setPosition({ deckKey, index: Math.max(0, Math.min(deck.length - 1, next)) });
  const markFailed = (url: string) =>
    setFailedUrls((urls) => (urls.includes(url) ? urls : [...urls, url]));

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (!many) return;
    let next: number;
    switch (event.key) {
      case "ArrowLeft":
        next = index - 1;
        break;
      case "ArrowRight":
        next = index + 1;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = deck.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    show(next);
  }

  return (
    <WidgetCard name="SlideDeckViewer" accent="equity" className="flex flex-col gap-3 p-3.5 pt-4">
      <section
        aria-roledescription="carousel"
        aria-label={`Slides from ${moduleLabel}`}
        onKeyDown={onKeyDown}
        className="flex flex-col gap-3"
      >
        <div role="group" aria-roledescription="slide" aria-label={`${index + 1} of ${deck.length}`}>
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
                    <dd className="break-all font-mono text-[11.5px] text-[var(--ink)]">{sourceId}</dd>
                  </>
                ) : null}
              </dl>
              {notes ? (
                <div className="flex flex-col gap-1">
                  <span className={sectionLabelClass()}>Image description</span>
                  <p className="text-[13.5px] leading-relaxed text-[var(--ink-2)]">{notes}</p>
                </div>
              ) : null}
              {safeHref(sourceUrl) !== undefined ? (
                <SafeLink href={sourceUrl}>Open PDF</SafeLink>
              ) : (
                <span className="text-[13px] text-[var(--muted)]">No PDF link for this slide.</span>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-center overflow-hidden rounded-[6px] border border-[var(--rule)] bg-[var(--wash)]">
              {/* Slide PNGs come from our own BFF (servable, checked above), so alt and lazy loading are set by hand. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={active.assetUrl}
                alt={`Slide ${pageLabel} from ${moduleLabel}`}
                loading="lazy"
                decoding="async"
                onError={() => markFailed(active.assetUrl)}
                className="max-h-[min(70vh,520px)] w-full object-contain"
              />
            </div>
          )}
        </div>

        {many ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                aria-label="Previous slide"
                disabled={index === 0}
                onClick={() => show(index - 1)}
                className={buttonClass("secondary", "h-8 px-2 py-1 text-[13px]")}
              >
                <ChevronLeft aria-hidden className="size-4" />
              </button>
              <p
                data-testid="slide-counter"
                aria-live="polite"
                className="font-mono text-[12px] tabular-nums text-[var(--ink-2)]"
              >
                Slide {index + 1} of {deck.length}
              </p>
              <button
                type="button"
                aria-label="Next slide"
                disabled={index === deck.length - 1}
                onClick={() => show(index + 1)}
                className={buttonClass("secondary", "h-8 px-2 py-1 text-[13px]")}
              >
                <ChevronRight aria-hidden className="size-4" />
              </button>
            </div>
            <ol
              aria-label="Slides in this deck"
              data-testid="slide-thumbnails"
              className="flex gap-2 overflow-x-auto pb-1"
            >
              {deck.map((slide, slideIndex) => {
                const current = slideIndex === index;
                return (
                  <li key={`${slideIndex}:${slide.assetUrl}`} className="shrink-0">
                    <button
                      type="button"
                      aria-label={`Show slide ${slideIndex + 1}, page ${pageText(slide.page)}`}
                      aria-current={current ? "true" : undefined}
                      onClick={() => show(slideIndex)}
                      className={cn(
                        "flex h-14 w-20 items-center justify-center overflow-hidden rounded-[6px] border bg-[var(--wash)] transition-colors duration-[160ms] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fin-equity)]",
                        current
                          ? "border-[var(--fin-equity)] ring-2 ring-[var(--fin-equity-border)]"
                          : "border-[var(--rule)] hover:border-[var(--line)]",
                      )}
                    >
                      {isFailed(slide.assetUrl) ? (
                        <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
                          p. {pageText(slide.page)}
                        </span>
                      ) : (
                        // The button's label names the slide, so the thumbnail itself is decorative.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={slide.assetUrl}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          onError={() => markFailed(slide.assetUrl)}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : null}

        {!failed && notes ? (
          <div className="flex flex-col gap-2">
            <button
              type="button"
              aria-expanded={notesOpen}
              aria-controls={notesId}
              onClick={() => setNotesOpen((open) => !open)}
              className={buttonClass("secondary", "h-8 self-start py-1 text-[13px]")}
            >
              <NotebookText aria-hidden className="size-3.5" />
              {notesOpen ? "Hide slide notes" : "Show slide notes"}
            </button>
            <div id={notesId} hidden={!notesOpen} data-testid="slide-notes">
              <p className="rounded-[6px] bg-[var(--wash)] p-3 text-[13.5px] leading-relaxed text-[var(--ink-2)]">
                {notes}
              </p>
            </div>
          </div>
        ) : null}
      </section>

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
