"use client";

// The professor himself, at the exact moment he explains this idea.

import { ExternalLink, Image as Picture, Play } from "lucide-react";
import type { StepClip } from "@/generated/lesson-steps";
import { PLAYER } from "@/copy/player";

const length = (c: StepClip): string => `${Math.floor((c.end - c.start) / 60)}:${String((c.end - c.start) % 60).padStart(2, "0")}`;

export function ClipButton({ clip, onOpen }: { clip: StepClip; onOpen: () => void }) {
  return (
    <button type="button" className="pl-clip" onClick={onOpen}>
      <span aria-hidden="true"><Play size={14} fill="currentColor" /></span>
      <span>{PLAYER.clip}</span>
      <em>{length(clip)}</em>
    </button>
  );
}

export function ClipFrame({ clip, onClose }: { clip: StepClip; onClose: () => void }) {
  const query = new URLSearchParams({ start: String(clip.start), end: String(clip.end), autoplay: "1", rel: "0", playsinline: "1" });
  return (
    <div className="pl-video">
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${clip.video_id}?${query}`}
        title={clip.title}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
      />
      <div>
        <button type="button" onClick={onClose}><Picture size={17} aria-hidden="true" />{PLAYER.clipBack}</button>
        <a href={`https://www.youtube.com/watch?v=${clip.video_id}&t=${clip.start}s`} target="_blank" rel="noreferrer">{PLAYER.clipElsewhere}<ExternalLink size={15} aria-hidden="true" /></a>
      </div>
    </div>
  );
}
