"use client";

import { Fragment, useState } from "react";
import { Play, X } from "lucide-react";
import type { LectureVideoCardProps } from "@/lib/a2ui/schemas";
import { triggerHaptic } from "@/lib/ios/haptics";
import {
  ACCENT_CLASS,
  buttonClass,
  Chip,
  cn,
  safeHref,
  SafeLink,
  WidgetCard,
  WidgetHeading,
  type WidgetActionHandler,
} from "./shared";

type Props = LectureVideoCardProps & { onAction?: WidgetActionHandler };

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{6,20}$/;

export function partLabel(chunkNo: number | null, chunkCount: number | null): string | null {
  if (chunkNo === null) return null;
  if (chunkCount === null) return `Part ${chunkNo}`;
  return `Part ${chunkNo} of ${chunkCount}`;
}

/** Parses YouTube timestamp values (`123`, `123s`, `1m30s`, `1h2m3s`) into positive whole seconds. */
export function parseTimestampValue(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  if (/^\d+s?$/.test(trimmed)) {
    const seconds = Number.parseInt(trimmed, 10);
    return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
  }

  const hms = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(trimmed);
  if (!hms || (!hms[1] && !hms[2] && !hms[3])) return null;
  const hours = hms[1] ? Number.parseInt(hms[1], 10) : 0;
  const minutes = hms[2] ? Number.parseInt(hms[2], 10) : 0;
  const seconds = hms[3] ? Number.parseInt(hms[3], 10) : 0;
  const total = hours * 3600 + minutes * 60 + seconds;
  return total > 0 ? total : null;
}

/** Extracts `t=` or `start=` timestamp seconds from a lecture URL (query string or `#t=` hash). */
export function parseYouTubeTimestamp(sourceUrl: string): number | null {
  const safe = safeHref(sourceUrl);
  if (!safe) return null;
  try {
    const parsed = new URL(safe, "https://example.invalid");
    const fromQuery = parsed.searchParams.get("t") ?? parsed.searchParams.get("start");
    const querySeconds = parseTimestampValue(fromQuery);
    if (querySeconds !== null) return querySeconds;
    if (parsed.hash) {
      const hashMatch = /(?:^#|[?&])(?:t|start)=([^&]+)/i.exec(parsed.hash);
      if (hashMatch) return parseTimestampValue(hashMatch[1]);
    }
    return null;
  } catch {
    return null;
  }
}

/** Formats seconds into `M:SS` or `H:MM:SS` for the poster badge. */
export function formatTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const paddedSecs = String(secs).padStart(2, "0");
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${paddedSecs}`;
  }
  return `${minutes}:${paddedSecs}`;
}

/** Resolves a validated YouTube video ID from `videoId` prop or verified YouTube `sourceUrl`. */
export function resolveYouTubeVideoId(videoId: string, sourceUrl: string): string | null {
  const trimmed = videoId.trim();
  if (VIDEO_ID_PATTERN.test(trimmed)) return trimmed;

  const safe = safeHref(sourceUrl);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    let candidate: string | null = null;
    if (host === "youtu.be") {
      candidate = parsed.pathname.split("/").filter(Boolean)[0] ?? null;
    } else if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      candidate =
        parsed.searchParams.get("v") ??
        (/^\/(?:embed|shorts|live)\/([^/?#]+)/.exec(parsed.pathname)?.[1] ?? null);
    }
    return candidate && VIDEO_ID_PATTERN.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

/** Privacy-enhanced inline YouTube embed URL with iOS `playsinline=1` support. */
export function buildYouTubeEmbedUrl(videoId: string, startSeconds: number | null): string {
  const params = new URLSearchParams({
    playsinline: "1",
    rel: "0",
    modestbranding: "1",
  });
  if (startSeconds !== null && startSeconds > 0) {
    params.set("start", String(startSeconds));
  }
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}

export function LectureVideoCard({
  chunkId,
  videoId,
  title,
  sourceUrl,
  duration,
  channel,
  moduleLabel,
  chunkNo,
  chunkCount,
  courses,
}: Props) {
  const [playing, setPlaying] = useState(false);

  const resolvedVideoId = resolveYouTubeVideoId(videoId, sourceUrl);
  const startSeconds = parseYouTubeTimestamp(sourceUrl);
  const embedUrl = resolvedVideoId ? buildYouTubeEmbedUrl(resolvedVideoId, startSeconds) : null;
  const hasSourceUrl = safeHref(sourceUrl) !== undefined;
  const displayTitle = title || "Untitled lecture";

  const part = partLabel(chunkNo, chunkCount);
  const metaItems: Array<{ key: string; node: React.ReactNode }> = [];
  if (moduleLabel.trim()) metaItems.push({ key: "module", node: <span>{moduleLabel.trim()}</span> });
  if (channel.trim()) metaItems.push({ key: "channel", node: <span>{channel.trim()}</span> });
  if (duration.trim()) {
    metaItems.push({
      key: "duration",
      node: <span className="font-mono tabular-nums">{duration.trim()}</span>,
    });
  }
  if (part) {
    metaItems.push({
      key: "part",
      node: (
        <span
          data-testid="lecture-part"
          className={cn("font-mono font-medium tabular-nums", ACCENT_CLASS.growth.text)}
        >
          {part}
        </span>
      ),
    });
  }

  return (
    <WidgetCard
      name="LectureVideoCard"
      accent="growth"
      chunkId={chunkId}
      className="gap-3"
    >
      {embedUrl ? (
        playing ? (
          <div
            data-testid="lecture-player"
            className="aspect-video w-full overflow-hidden rounded-[12px] border border-[var(--line)] bg-[var(--wash)]"
          >
            <iframe
              src={embedUrl}
              title={displayTitle}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="h-full w-full border-0"
            />
          </div>
        ) : (
          <button
            type="button"
            data-testid="lecture-poster"
            aria-label={`Play ${displayTitle}`}
            onClick={() => {
              triggerHaptic("impact_light");
              setPlaying(true);
            }}
            className={cn(
              "group relative flex aspect-video w-full flex-col items-center justify-center gap-3 overflow-hidden rounded-[12px] border p-4 text-center transition-colors duration-[160ms]",
              ACCENT_CLASS.growth.soft,
            )}
          >
            <span
              aria-hidden
              className="flex size-14 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-fin-growth-border bg-[var(--paper)] transition-transform duration-[160ms] group-active:scale-95"
            >
              <Play aria-hidden className={cn("ml-0.5 size-6", ACCENT_CLASS.growth.text)} />
            </span>
            <span className="flex flex-wrap items-center justify-center gap-2">
              <span className="text-[13.5px] font-semibold text-[var(--ink)]">
                Play lecture inline
              </span>
              {startSeconds !== null ? (
                <span className="rounded-full border border-fin-growth-border bg-[var(--paper)] px-2.5 py-0.5 font-mono text-[11.5px] font-medium tabular-nums text-fin-growth-ink">
                  Starts at {formatTimestamp(startSeconds)}
                </span>
              ) : null}
              {duration.trim() ? (
                <span className="rounded-full border border-[var(--line)] bg-[var(--paper)] px-2.5 py-0.5 font-mono text-[11.5px] tabular-nums text-[var(--muted)]">
                  {duration.trim()}
                </span>
              ) : null}
            </span>
          </button>
        )
      ) : null}

      <div className="flex min-w-0 items-start gap-3">
        {!embedUrl ? (
          <span
            aria-hidden
            className={cn(
              "fin-score-medallion mt-0.5 size-10 shrink-0 border",
              ACCENT_CLASS.growth.soft,
            )}
          >
            <Play aria-hidden className={cn("ml-0.5 size-4", ACCENT_CLASS.growth.text)} />
          </span>
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <WidgetHeading title={displayTitle} compact />
          {metaItems.length > 0 ? (
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] text-[var(--muted)]">
              {metaItems.map((item, index) => (
                <Fragment key={item.key}>
                  {index > 0 ? <span aria-hidden>·</span> : null}
                  {item.node}
                </Fragment>
              ))}
            </p>
          ) : null}
        </div>
      </div>

      {courses.length > 0 ? (
        <ul aria-label="Courses" className="flex flex-wrap gap-1.5">
          {courses.map((course, index) => (
            <li key={`${course}-${index}`}>
              <Chip>{course}</Chip>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-2.5">
        {hasSourceUrl ? (
          <SafeLink
            href={sourceUrl}
            className={buttonClass(
              "secondary",
              "min-h-[44px] @md:min-h-8 h-auto py-2 @md:py-1 text-[12.5px] text-[var(--ink)] [@media(hover:hover)]:hover:text-[var(--ink)] [@media(hover:hover)]:hover:no-underline",
            )}
          >
            Open in YouTube
          </SafeLink>
        ) : (
          <span className="text-[13px] text-[var(--muted)]">No video link</span>
        )}
        {playing ? (
          <button
            type="button"
            onClick={() => {
              triggerHaptic("selection");
              setPlaying(false);
            }}
            className={buttonClass(
              "ghost",
              "min-h-[44px] @md:min-h-8 h-auto py-2 @md:py-1 text-[12.5px]",
            )}
          >
            <X aria-hidden className="size-3.5" />
            Close player
          </button>
        ) : null}
      </div>
    </WidgetCard>
  );
}
