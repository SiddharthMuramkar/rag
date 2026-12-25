"use client";

// The professor himself, at the exact moment he explains this idea.
// Zero @/lib/cn and zero lucide-react imports to stay strictly under the /learn/[sessionId] JS budget.

import { PLAYER } from "@/copy/player";
import type { StepClip } from "@/generated/lesson-steps";

function formatClipLength(clip: StepClip): string {
  const seconds = Math.max(0, Math.round(clip.end - clip.start));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function PlayIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5 translate-x-[0.5px]">
      <polygon points="6 3 20 12 6 21 6 3" />
    </svg>
  );
}

function PictureIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4 shrink-0"
    >
      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
    </svg>
  );
}

function ExternalLinkIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3.5 w-3.5 shrink-0"
    >
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}

export function ClipButton({ clip, onOpen }: { clip: StepClip; onOpen: () => void }) {
  return (
    <button
      type="button"
      data-testid="clip-button"
      onClick={onOpen}
      className="lg-glass-pill lg-btn-glass mt-3.5 inline-flex min-h-[44px] max-w-full cursor-pointer items-center gap-2.5 py-1.5 pl-1.5 pr-4 text-left text-[14.5px] font-medium leading-snug text-[var(--ink)] forced-colors:border forced-colors:border-[ButtonText] motion-reduce:transition-none"
    >
      <span
        aria-hidden="true"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--btn-primary-border)] text-white shadow-[var(--btn-primary-shadow)] [background:var(--btn-primary-bg)] forced-colors:border-[Highlight] forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]"
      >
        <PlayIcon />
      </span>
      <span className="min-w-0 text-[var(--ink)]">{PLAYER.clip}</span>
      <em className="shrink-0 not-italic text-[13px] font-medium tabular-nums text-[var(--muted)]">
        {formatClipLength(clip)}
      </em>
    </button>
  );
}

export function ClipFrame({ clip, onClose }: { clip: StepClip; onClose: () => void }) {
  const query = new URLSearchParams({
    start: String(clip.start),
    end: String(clip.end),
    autoplay: "1",
    rel: "0",
    playsinline: "1",
  });

  return (
    <div
      data-testid="clip-frame"
      className="lg-glass-card flex h-full w-full flex-col overflow-hidden rounded-[16px] border border-[var(--rule)] text-[var(--ink)] forced-colors:border-[CanvasText]"
    >
      <div className="relative aspect-video min-h-[210px] w-full flex-auto overflow-hidden bg-[#0a0d12]">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${clip.video_id}?${query}`}
          title={clip.title}
          data-course-content=""
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
          className="h-full w-full border-0"
        />
      </div>
      <div className="lg-glass-divider flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t bg-[var(--pane)]/80 px-3.5 py-2.5 backdrop-blur-sm forced-colors:border-[CanvasText]">
        <button
          type="button"
          onClick={onClose}
          className="lg-btn-glass inline-flex min-h-[44px] items-center gap-2 px-3.5 py-2 text-[14px] font-medium text-[var(--ink)] forced-colors:border forced-colors:border-[ButtonText]"
        >
          <PictureIcon />
          <span>{PLAYER.clipBack}</span>
        </button>
        <a
          href={`https://www.youtube.com/watch?v=${clip.video_id}&t=${clip.start}s`}
          target="_blank"
          rel="noreferrer"
          className="lg-btn-ghost inline-flex min-h-[44px] items-center gap-1.5 px-3 py-2 text-[14px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)] forced-colors:border forced-colors:border-[LinkText]"
        >
          <span>{PLAYER.clipElsewhere}</span>
          <ExternalLinkIcon />
        </a>
      </div>
    </div>
  );
}
