"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type TouchEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  NotebookText,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { BFF_ASSET_PREFIX, type SlideDeckViewerProps, type SlideFrame } from "@/lib/a2ui/schemas";
import { triggerHaptic } from "@/lib/ios/haptics";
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
import { useOverflowFocus } from "./useOverflowFocus";

type Props = SlideDeckViewerProps & { onAction?: WidgetActionHandler };

const SWIPE_THRESHOLD_PX = 40;
const SWIPE_RATIO = 1.2;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const DOUBLE_TAP_ZOOM = 2.2;
const DOUBLE_TAP_WINDOW_MS = 300;
const TAP_SLOP_PX = 16;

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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function touchDistance(
  a: { clientX: number; clientY: number },
  b: { clientX: number; clientY: number },
): number {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function SlideDeckViewer(props: Props) {
  const { chunkId, moduleLabel, imageDescription, sourceUrl } = props;
  const deck = deckOf(props);
  const many = deck.length > 1;
  // The position remembers its deck, so a new deck starts at its first slide without an effect.
  const deckKey = deck.map((slide) => slide.assetUrl).join("\n");
  const [position, setPosition] = useState({ deckKey, index: 0 });
  // Remember which URLs failed. A new URL does not match, so an error resets on its own.
  const [failedUrls, setFailedUrls] = useState<readonly string[]>([]);
  const [notesOpen, setNotesOpen] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxNotesOpen, setLightboxNotesOpen] = useState(false);
  const [viewport, setViewport] = useState({ scale: MIN_ZOOM, x: 0, y: 0 });
  const { scale } = viewport;

  const notesId = useId();
  const lightboxNotesId = useId();
  const {
    ref: thumbsRef,
    canScrollLeft: thumbsCanScrollLeft,
    canScrollRight: thumbsCanScrollRight,
  } = useOverflowFocus<HTMLOListElement>();

  const thumbButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const hasMountedRef = useRef(false);
  const canvasTouchRef = useRef<{ startX: number; startY: number } | null>(null);
  const suppressClickRef = useRef(false);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const lightboxCloseRef = useRef<HTMLButtonElement | null>(null);
  const lightboxStageRef = useRef<HTMLDivElement | null>(null);
  const lightboxGestureRef = useRef<
    | { mode: "pinch"; startDistance: number; startScale: number }
    | { mode: "pan"; startX: number; startY: number; originX: number; originY: number }
    | { mode: "swipe"; startX: number; startY: number }
    | null
  >(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

  const index = position.deckKey === deckKey ? Math.min(position.index, deck.length - 1) : 0;
  const active = deck[index];
  const isFailed = (url: string) => !servable(url) || failedUrls.includes(url);
  const failed = isFailed(active.assetUrl);
  const notes = active.caption || (index === 0 ? imageDescription : "");
  const pageLabel = pageText(active.page);
  const hasPdfLink = safeHref(sourceUrl) !== undefined;

  const resetZoom = () => {
    setViewport({ scale: MIN_ZOOM, x: 0, y: 0 });
  };

  const show = (next: number) => {
    const clamped = Math.max(0, Math.min(deck.length - 1, next));
    if (clamped !== index) {
      triggerHaptic("selection");
      setViewport({ scale: MIN_ZOOM, x: 0, y: 0 });
    }
    setPosition({ deckKey, index: clamped });
  };

  const markFailed = (url: string) =>
    setFailedUrls((urls) => (urls.includes(url) ? urls : [...urls, url]));

  const openLightbox = (trigger?: HTMLButtonElement | null) => {
    if (failed) return;
    if (trigger) openerRef.current = trigger;
    resetZoom();
    setLightboxNotesOpen(false);
    setLightboxOpen(true);
    triggerHaptic("selection");
  };

  const closeLightbox = () => {
    setLightboxOpen(false);
    setLightboxNotesOpen(false);
    setViewport({ scale: MIN_ZOOM, x: 0, y: 0 });
    triggerHaptic("selection");
    openerRef.current?.focus();
  };

  const toggleDoubleTapZoom = () => {
    setViewport((current) =>
      current.scale > 1.05
        ? { scale: MIN_ZOOM, x: 0, y: 0 }
        : { scale: DOUBLE_TAP_ZOOM, x: 0, y: 0 },
    );
    triggerHaptic("selection");
  };

  const stepZoom = (delta: number) => {
    setViewport((current) => {
      const next = clamp(Math.round((current.scale + delta) * 10) / 10, MIN_ZOOM, MAX_ZOOM);
      return next <= 1.02 ? { scale: MIN_ZOOM, x: 0, y: 0 } : { ...current, scale: next };
    });
    triggerHaptic("selection");
  };

  // Auto-scroll active thumbnail to center when switching slides (skip initial mount).
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    if (!many) return;
    const activeThumb = thumbButtonRefs.current[index];
    if (activeThumb && typeof activeThumb.scrollIntoView === "function") {
      activeThumb.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "nearest",
        inline: "center",
      });
    }
  }, [index, many]);

  // Keyboard shortcuts while fullscreen portal lightbox is open.
  useEffect(() => {
    if (!lightboxOpen) return;
    lightboxCloseRef.current?.focus();
    const navigateTo = (next: number) => {
      const clamped = Math.max(0, Math.min(deck.length - 1, next));
      if (clamped !== index) {
        triggerHaptic("selection");
        setViewport({ scale: MIN_ZOOM, x: 0, y: 0 });
      }
      setPosition({ deckKey, index: clamped });
    };
    const onDocumentKeyDown = (event: globalThis.KeyboardEvent) => {
      switch (event.key) {
        case "Escape":
          event.preventDefault();
          setLightboxOpen(false);
          setLightboxNotesOpen(false);
          setViewport({ scale: MIN_ZOOM, x: 0, y: 0 });
          triggerHaptic("selection");
          openerRef.current?.focus();
          return;
        case "ArrowLeft":
          if (many) {
            event.preventDefault();
            navigateTo(index - 1);
          }
          return;
        case "ArrowRight":
          if (many) {
            event.preventDefault();
            navigateTo(index + 1);
          }
          return;
        case "Home":
          if (many) {
            event.preventDefault();
            navigateTo(0);
          }
          return;
        case "End":
          if (many) {
            event.preventDefault();
            navigateTo(deck.length - 1);
          }
          return;
        case "+":
        case "=":
          event.preventDefault();
          setViewport((current) => {
            const next = clamp(Math.round((current.scale + 0.5) * 10) / 10, MIN_ZOOM, MAX_ZOOM);
            return { ...current, scale: next };
          });
          triggerHaptic("selection");
          return;
        case "-":
          event.preventDefault();
          setViewport((current) => {
            const next = clamp(Math.round((current.scale - 0.5) * 10) / 10, MIN_ZOOM, MAX_ZOOM);
            return next <= 1.02 ? { scale: MIN_ZOOM, x: 0, y: 0 } : { ...current, scale: next };
          });
          triggerHaptic("selection");
          return;
        case "0":
          event.preventDefault();
          setViewport({ scale: MIN_ZOOM, x: 0, y: 0 });
          return;
        default:
          return;
      }
    };
    document.addEventListener("keydown", onDocumentKeyDown);
    return () => document.removeEventListener("keydown", onDocumentKeyDown);
  }, [deck.length, deckKey, index, lightboxOpen, many]);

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

  function onCanvasTouchStart(event: TouchEvent<HTMLDivElement>) {
    if (!many || event.touches.length !== 1) {
      canvasTouchRef.current = null;
      return;
    }
    const touch = event.touches[0];
    canvasTouchRef.current = { startX: touch.clientX, startY: touch.clientY };
  }

  function onCanvasTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const start = canvasTouchRef.current;
    canvasTouchRef.current = null;
    if (!start || !many) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.startX;
    const dy = touch.clientY - start.startY;
    if (Math.abs(dx) > SWIPE_THRESHOLD_PX && Math.abs(dx) > SWIPE_RATIO * Math.abs(dy)) {
      suppressClickRef.current = true;
      show(dx < 0 ? index + 1 : index - 1);
    }
  }

  function onCanvasTouchCancel() {
    canvasTouchRef.current = null;
  }

  function clampPanOffset(nextX: number, nextY: number, currentScale: number) {
    const rect = lightboxStageRef.current?.getBoundingClientRect();
    const maxX = rect && rect.width > 0 ? (rect.width * (currentScale - 1)) / 2 : 300;
    const maxY = rect && rect.height > 0 ? (rect.height * (currentScale - 1)) / 2 : 300;
    return {
      x: clamp(nextX, -maxX, maxX),
      y: clamp(nextY, -maxY, maxY),
    };
  }

  function onLightboxTouchStart(event: TouchEvent<HTMLDivElement>) {
    if (event.touches.length === 2) {
      const dist = touchDistance(event.touches[0], event.touches[1]);
      if (dist > 0) {
        lightboxGestureRef.current = { mode: "pinch", startDistance: dist, startScale: scale };
      }
      return;
    }
    if (event.touches.length === 1) {
      const touch = event.touches[0];
      if (viewport.scale > 1.02) {
        lightboxGestureRef.current = {
          mode: "pan",
          startX: touch.clientX,
          startY: touch.clientY,
          originX: viewport.x,
          originY: viewport.y,
        };
      } else {
        lightboxGestureRef.current = {
          mode: "swipe",
          startX: touch.clientX,
          startY: touch.clientY,
        };
      }
    }
  }

  function onLightboxTouchMove(event: TouchEvent<HTMLDivElement>) {
    const gesture = lightboxGestureRef.current;
    if (!gesture) return;
    if (gesture.mode === "pinch" && event.touches.length === 2) {
      const dist = touchDistance(event.touches[0], event.touches[1]);
      if (gesture.startDistance > 0 && dist > 0) {
        const nextScale = clamp(gesture.startScale * (dist / gesture.startDistance), MIN_ZOOM, MAX_ZOOM);
        setViewport((current) =>
          nextScale <= 1.02 ? { scale: MIN_ZOOM, x: 0, y: 0 } : { ...current, scale: nextScale },
        );
      }
      return;
    }
    if (gesture.mode === "pan" && event.touches.length === 1) {
      const touch = event.touches[0];
      const dx = touch.clientX - gesture.startX;
      const dy = touch.clientY - gesture.startY;
      const clamped = clampPanOffset(gesture.originX + dx, gesture.originY + dy, viewport.scale);
      setViewport((current) => ({ ...current, x: clamped.x, y: clamped.y }));
    }
  }

  function onLightboxTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const gesture = lightboxGestureRef.current;
    if (event.touches.length === 0) {
      lightboxGestureRef.current = null;
    }
    if (!gesture || gesture.mode === "pinch") return;

    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - gesture.startX;
    const dy = touch.clientY - gesture.startY;

    // Check double-tap when finger stayed within tap slop
    if (Math.abs(dx) < TAP_SLOP_PX && Math.abs(dy) < TAP_SLOP_PX) {
      const now = Date.now();
      const prev = lastTapRef.current;
      if (
        prev &&
        now - prev.time <= DOUBLE_TAP_WINDOW_MS &&
        Math.hypot(touch.clientX - prev.x, touch.clientY - prev.y) < TAP_SLOP_PX * 2
      ) {
        lastTapRef.current = null;
        toggleDoubleTapZoom();
      } else {
        lastTapRef.current = { time: now, x: touch.clientX, y: touch.clientY };
      }
      return;
    }

    if (
      gesture.mode === "swipe" &&
      many &&
      Math.abs(dx) > SWIPE_THRESHOLD_PX &&
      Math.abs(dx) > SWIPE_RATIO * Math.abs(dy)
    ) {
      show(dx < 0 ? index + 1 : index - 1);
    }
  }

  return (
    <WidgetCard name="SlideDeckViewer" accent="equity" chunkId={chunkId} className="gap-3">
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
              className="flex min-h-40 flex-col gap-3 rounded-[12px] border border-dashed border-[var(--line)] bg-[var(--wash)] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Chip className={cn("font-medium uppercase tracking-[0.06em]", ACCENT_CLASS.equity.pill)}>
                  Slide image unavailable
                </Chip>
                <span className="font-mono text-[12px] tabular-nums text-[var(--muted)]">
                  {moduleLabel} · Page <span className="text-[var(--ink)]">{pageLabel}</span>
                </span>
              </div>
              {notes ? (
                <div className="flex flex-col gap-1">
                  <span className={sectionLabelClass()}>Slide notes</span>
                  <p className="text-[13.5px] leading-relaxed text-[var(--ink-2)]">{notes}</p>
                </div>
              ) : null}
              {hasPdfLink ? (
                <SafeLink href={sourceUrl} className="inline-flex min-h-[44px] @md:min-h-8 items-center">
                  Open PDF
                </SafeLink>
              ) : (
                <span className="text-[13px] text-[var(--muted)]">No PDF link for this slide.</span>
              )}
            </div>
          ) : (
            <div
              data-slide-canvas=""
              onTouchStart={onCanvasTouchStart}
              onTouchEnd={onCanvasTouchEnd}
              onTouchCancel={onCanvasTouchCancel}
              className="touch-pan-y overflow-hidden rounded-[12px] border border-[var(--rule)] bg-[var(--wash)]"
            >
              <button
                type="button"
                aria-label={`Expand slide ${pageLabel} fullscreen`}
                onClick={(event) => {
                  if (suppressClickRef.current) {
                    suppressClickRef.current = false;
                    return;
                  }
                  openLightbox(event.currentTarget);
                }}
                className="flex w-full cursor-zoom-in items-center justify-center bg-[var(--wash)]"
              >
                {/* Slide PNGs come from our own BFF (servable, checked above), so alt and lazy loading are set by hand. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={active.assetUrl}
                  alt={`Slide ${pageLabel} from ${moduleLabel}`}
                  loading="lazy"
                  decoding="async"
                  onError={() => markFailed(active.assetUrl)}
                  className="max-h-[min(60dvh,520px)] w-full object-contain"
                />
              </button>
            </div>
          )}
        </div>

        {/* Unified Liquid Glass HUD bar: navigation, counter, fullscreen, PDF & notes toggle */}
        {many || !failed ? (
          <div className="lg-glass-bar flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-[var(--rule)] px-2.5 py-1.5 @md:rounded-full">
            <div className="flex flex-wrap items-center gap-2">
              {many ? (
                <div className="lg-glass-segment inline-flex items-center gap-1 rounded-full p-0.5">
                  <button
                    type="button"
                    aria-label="Previous slide"
                    disabled={index === 0}
                    onClick={() => show(index - 1)}
                    className="lg-btn-icon min-h-[44px] min-w-[44px] @md:min-h-8 @md:min-w-8"
                  >
                    <ChevronLeft aria-hidden className="size-4" />
                  </button>
                  <p
                    data-testid="slide-counter"
                    aria-live="polite"
                    className="px-2 font-mono text-[12px] font-medium tabular-nums text-[var(--ink)]"
                  >
                    Slide {index + 1} of {deck.length}
                  </p>
                  <button
                    type="button"
                    aria-label="Next slide"
                    disabled={index === deck.length - 1}
                    onClick={() => show(index + 1)}
                    className="lg-btn-icon min-h-[44px] min-w-[44px] @md:min-h-8 @md:min-w-8"
                  >
                    <ChevronRight aria-hidden className="size-4" />
                  </button>
                </div>
              ) : null}
              {!failed ? (
                <span className="px-1.5 font-mono text-[11px] text-[var(--muted)]">
                  {moduleLabel} · p. <span className="tabular-nums text-[var(--ink)]">{pageLabel}</span>
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {!failed && hasPdfLink ? (
                <SafeLink
                  href={sourceUrl}
                  className={buttonClass(
                    "ghost",
                    "min-h-[44px] @md:min-h-8 h-auto px-2.5 py-1.5 @md:py-1 text-[12px] text-[var(--ink)] [@media(hover:hover)]:hover:text-[var(--ink)] [@media(hover:hover)]:hover:no-underline",
                  )}
                >
                  Open PDF
                </SafeLink>
              ) : null}
              {!failed && notes ? (
                <button
                  type="button"
                  aria-expanded={notesOpen}
                  aria-controls={notesId}
                  onClick={() => {
                    triggerHaptic("selection");
                    setNotesOpen((open) => !open);
                  }}
                  className={buttonClass(
                    notesOpen ? "secondary" : "ghost",
                    "min-h-[44px] @md:min-h-8 h-auto px-3 py-1.5 @md:px-2.5 @md:py-1 text-[12px]",
                  )}
                >
                  <NotebookText aria-hidden className="size-3.5" />
                  {notesOpen ? "Hide slide notes" : "Show slide notes"}
                </button>
              ) : null}
              {!failed ? (
                <button
                  type="button"
                  aria-label="Open slide fullscreen"
                  onClick={(event) => openLightbox(event.currentTarget)}
                  className="lg-btn-icon min-h-[44px] min-w-[44px] @md:min-h-8 @md:min-w-8"
                >
                  <Maximize2 aria-hidden className="size-4" />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {!failed && notes ? (
          <div id={notesId} hidden={!notesOpen} data-testid="slide-notes">
            <p className="fin-metric-tile p-3 text-[13.5px] leading-relaxed text-[var(--ink-2)]">
              {notes}
            </p>
          </div>
        ) : null}

        {many ? (
          <div className="relative min-w-0 max-w-full">
            <ol
              ref={thumbsRef}
              aria-label="Slides in this deck"
              data-testid="slide-thumbnails"
              className="no-scrollbar flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain pb-1"
            >
              {deck.map((slide, slideIndex) => {
                const current = slideIndex === index;
                return (
                  <li key={`${slideIndex}:${slide.assetUrl}`} className="shrink-0 snap-center">
                    <button
                      ref={(node) => {
                        thumbButtonRefs.current[slideIndex] = node;
                      }}
                      type="button"
                      aria-label={`Show slide ${slideIndex + 1}, page ${pageText(slide.page)}`}
                      aria-current={current ? "true" : undefined}
                      onClick={() => show(slideIndex)}
                      className={cn(
                        "flex h-14 w-20 items-center justify-center overflow-hidden rounded-[8px] border bg-[var(--wash)] transition-all duration-[160ms] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fin-equity)]",
                        current
                          ? "border-[var(--fin-equity)] ring-2 ring-[var(--fin-equity-border)]"
                          : "border-[var(--rule)] [@media(hover:hover)]:hover:border-[var(--line-strong)]",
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
            {thumbsCanScrollLeft ? (
              <span
                aria-hidden
                data-scroll-fade="left"
                className="pointer-events-none absolute inset-y-0 left-0 w-10"
                style={{ background: "linear-gradient(to left, transparent, var(--paper))" }}
              />
            ) : null}
            {thumbsCanScrollRight ? (
              <span
                aria-hidden
                data-scroll-fade="right"
                className="pointer-events-none absolute inset-y-0 right-0 w-10"
                style={{ background: "linear-gradient(to right, transparent, var(--paper))" }}
              />
            ) : null}
          </div>
        ) : null}
      </section>

      {lightboxOpen && !failed && typeof document !== "undefined"
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Fullscreen slide ${pageLabel} from ${moduleLabel}`}
              data-testid="slide-lightbox"
              className="fixed inset-0 z-50 flex h-[var(--vvh,100dvh)] w-full flex-col bg-[var(--paper)] text-[var(--ink)]"
            >
              {/* Safe-area top bar */}
              <div
                className="flex items-center justify-between gap-2 border-b border-[var(--rule)] bg-[var(--paper)] py-2"
                style={{
                  paddingTop: "max(0.75rem, var(--safe-top, 0px))",
                  paddingLeft: "max(0.75rem, var(--safe-left, 0px))",
                  paddingRight: "max(0.75rem, var(--safe-right, 0px))",
                }}
              >
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  {many ? (
                    <span
                      data-testid="lightbox-slide-counter"
                      className="font-mono text-[12.5px] font-medium tabular-nums text-[var(--ink)]"
                    >
                      Slide {index + 1} of {deck.length}
                    </span>
                  ) : null}
                  <span className="truncate font-mono text-[12px] text-[var(--muted)]">
                    {moduleLabel} · p. <span className="tabular-nums text-[var(--ink)]">{pageLabel}</span>
                  </span>
                  {scale > 1.02 ? (
                    <span
                      data-testid="lightbox-zoom-level"
                      className="rounded-full border border-[var(--line)] bg-[var(--wash)] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[var(--ink)]"
                    >
                      {Math.round(scale * 100)}%
                    </span>
                  ) : null}
                </div>
                <button
                  ref={lightboxCloseRef}
                  type="button"
                  aria-label="Close fullscreen slide"
                  onClick={closeLightbox}
                  className="lg-btn-icon min-h-[44px] min-w-[44px] shrink-0"
                >
                  <X aria-hidden className="size-5" />
                </button>
              </div>

              {/* Pinch-zoom / pan / double-tap / swipe stage */}
              <div
                ref={lightboxStageRef}
                data-testid="slide-lightbox-stage"
                onTouchStart={onLightboxTouchStart}
                onTouchMove={onLightboxTouchMove}
                onTouchEnd={onLightboxTouchEnd}
                onDoubleClick={toggleDoubleTapZoom}
                className="relative flex flex-1 touch-none items-center justify-center overflow-hidden bg-[var(--wash)] p-3"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={active.assetUrl}
                  alt={`Slide ${pageLabel} from ${moduleLabel}`}
                  draggable={false}
                  style={{
                    transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.scale})`,
                  }}
                  className="max-h-full max-w-full select-none object-contain transition-transform duration-75 will-change-transform"
                />
              </div>

              {/* Collapsible notes drawer */}
              {notes && lightboxNotesOpen ? (
                <div
                  id={lightboxNotesId}
                  data-testid="lightbox-slide-notes"
                  className="max-h-[30dvh] overflow-y-auto overscroll-contain border-t border-[var(--rule)] bg-[var(--paper)] px-4 py-3"
                >
                  <p className={cn(sectionLabelClass(), "mb-1")}>Slide notes</p>
                  <p className="text-[13.5px] leading-relaxed text-[var(--ink-2)]">{notes}</p>
                </div>
              ) : null}

              {/* Safe-area bottom controls */}
              <div
                className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] bg-[var(--paper)] py-2"
                style={{
                  paddingBottom: "max(0.75rem, var(--safe-bottom, 0px))",
                  paddingLeft: "max(0.75rem, var(--safe-left, 0px))",
                  paddingRight: "max(0.75rem, var(--safe-right, 0px))",
                }}
              >
                <div className="flex items-center gap-1.5">
                  {many ? (
                    <>
                      <button
                        type="button"
                        aria-label="Previous slide in fullscreen"
                        disabled={index === 0}
                        onClick={() => show(index - 1)}
                        className="lg-btn-icon min-h-[44px] min-w-[44px]"
                      >
                        <ChevronLeft aria-hidden className="size-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Next slide in fullscreen"
                        disabled={index === deck.length - 1}
                        onClick={() => show(index + 1)}
                        className="lg-btn-icon min-h-[44px] min-w-[44px]"
                      >
                        <ChevronRight aria-hidden className="size-4" />
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    aria-label="Zoom out"
                    disabled={scale <= MIN_ZOOM}
                    onClick={() => stepZoom(-0.5)}
                    className="lg-btn-icon min-h-[44px] min-w-[44px]"
                  >
                    <ZoomOut aria-hidden className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Zoom in"
                    disabled={scale >= MAX_ZOOM}
                    onClick={() => stepZoom(0.5)}
                    className="lg-btn-icon min-h-[44px] min-w-[44px]"
                  >
                    <ZoomIn aria-hidden className="size-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {hasPdfLink ? (
                    <SafeLink
                      href={sourceUrl}
                      className={buttonClass(
                        "ghost",
                        "min-h-[44px] h-auto px-3 py-2 text-[12.5px] text-[var(--ink)] [@media(hover:hover)]:hover:text-[var(--ink)] [@media(hover:hover)]:hover:no-underline",
                      )}
                    >
                      Open PDF
                    </SafeLink>
                  ) : null}
                  {notes ? (
                    <button
                      type="button"
                      aria-expanded={lightboxNotesOpen}
                      aria-controls={lightboxNotesId}
                      onClick={() => {
                        triggerHaptic("selection");
                        setLightboxNotesOpen((open) => !open);
                      }}
                      className={buttonClass(
                        lightboxNotesOpen ? "secondary" : "ghost",
                        "min-h-[44px] h-auto px-3 py-2 text-[12.5px]",
                      )}
                    >
                      <NotebookText aria-hidden className="size-4" />
                      {lightboxNotesOpen ? "Hide notes" : "Slide notes"}
                    </button>
                  ) : null}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </WidgetCard>
  );
}
