import { Video } from "lucide-react";
import type { LectureVideoCardProps } from "@/lib/a2ui/schemas";
import { ACCENT_CLASS, Chip, cn, SafeLink, WidgetCard, type WidgetActionHandler } from "./shared";

type Props = LectureVideoCardProps & { onAction?: WidgetActionHandler };

export function partLabel(chunkNo: number | null, chunkCount: number | null): string | null {
  if (chunkNo === null) return null;
  if (chunkCount === null) return `Part ${chunkNo}`;
  return `Part ${chunkNo} of ${chunkCount}`;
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
  const part = partLabel(chunkNo, chunkCount);
  return (
    <WidgetCard
      name="LectureVideoCard"
      accent="growth"
      className="flex flex-col gap-3 hover:border-[var(--ink)]"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Chip className={cn("font-medium uppercase tracking-[0.06em]", ACCENT_CLASS.growth.pill)}>
          <Video aria-hidden className="size-3" />
          Lecture
        </Chip>
        <span className="font-mono text-[11px] text-[var(--muted)]">{moduleLabel}</span>
      </div>

      <div className="min-w-0">
        <h3 className="break-words font-display text-[18px] font-semibold leading-snug tracking-[-0.015em] text-[var(--ink)]">
          {title || "Untitled lecture"}
        </h3>
        <p className="mt-1 flex flex-wrap gap-x-2 text-[13.5px] text-[var(--muted)]">
          {channel ? <span>{channel}</span> : null}
          {channel && duration ? <span aria-hidden>·</span> : null}
          {duration ? <span className="font-mono tabular-nums">{duration}</span> : null}
        </p>
      </div>

      {part ? (
        <p
          className={cn(
            "w-fit rounded-[5px] border px-2 py-0.5 font-mono text-[11px] tabular-nums",
            ACCENT_CLASS.growth.pill,
          )}
          data-testid="lecture-part"
        >
          {part}
        </p>
      ) : null}

      {courses.length > 0 ? (
        <ul aria-label="Courses" className="flex flex-wrap gap-1.5">
          {courses.map((course, index) => (
            <li key={`${course}-${index}`}>
              <Chip>{course}</Chip>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-3">
        {sourceUrl ? (
          <SafeLink href={sourceUrl}>Watch lecture</SafeLink>
        ) : (
          <span className="text-[13px] text-[var(--muted)]">No video link</span>
        )}
        <div className="flex min-w-0 items-center gap-2 font-mono text-[11px] text-[var(--muted)]">
          {videoId ? <span>{videoId}</span> : null}
          <span className="max-w-full truncate" title="Chunk id">
            {chunkId}
          </span>
        </div>
      </div>
    </WidgetCard>
  );
}
