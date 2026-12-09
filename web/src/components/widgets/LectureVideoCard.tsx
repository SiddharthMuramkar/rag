import { Video } from "lucide-react";
import type { LectureVideoCardProps } from "@/lib/a2ui/schemas";
import { Chip, SafeLink, WidgetCard, type WidgetActionHandler } from "./shared";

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
    <WidgetCard name="LectureVideoCard" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone="accent" className="font-medium uppercase tracking-wide">
          <Video aria-hidden className="size-3" />
          Lecture
        </Chip>
        <span className="text-xs text-muted-foreground">{moduleLabel}</span>
      </div>

      <div className="min-w-0">
        <h3 className="break-words font-serif text-lg leading-snug text-foreground">
          {title || "Untitled lecture"}
        </h3>
        <p className="mt-0.5 flex flex-wrap gap-x-2 text-sm text-muted-foreground">
          {channel ? <span>{channel}</span> : null}
          {channel && duration ? <span aria-hidden>·</span> : null}
          {duration ? <span className="font-mono tabular-nums">{duration}</span> : null}
        </p>
      </div>

      {part ? (
        <p className="font-mono text-xs tabular-nums text-foreground" data-testid="lecture-part">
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

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        {sourceUrl ? <SafeLink href={sourceUrl}>Watch lecture</SafeLink> : <span className="text-sm text-muted-foreground">No video link</span>}
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          {videoId ? <span className="font-mono">{videoId}</span> : null}
          <span className="max-w-full truncate font-mono" title="Chunk id">
            {chunkId}
          </span>
        </div>
      </div>
    </WidgetCard>
  );
}
