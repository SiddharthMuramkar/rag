import { Fragment } from "react";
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
      className="flex flex-col gap-3"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex items-start gap-2">
          <Video aria-hidden className={cn("mt-1 size-4 shrink-0", ACCENT_CLASS.growth.text)} />
          <h3 className="min-w-0 break-words font-display text-[18px] font-semibold leading-snug tracking-[-0.015em] text-[var(--ink)]">
            {title || "Untitled lecture"}
          </h3>
        </div>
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

      {courses.length > 0 ? (
        <ul aria-label="Courses" className="flex flex-wrap gap-1.5">
          {courses.map((course, index) => (
            <li key={`${course}-${index}`}>
              <Chip>{course}</Chip>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--rule)] pt-2.5">
        {sourceUrl ? (
          <SafeLink href={sourceUrl}>Watch lecture</SafeLink>
        ) : (
          <span className="text-[13px] text-[var(--muted)]">No video link</span>
        )}
      </div>
    </WidgetCard>
  );
}
