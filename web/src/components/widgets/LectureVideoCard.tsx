import { Fragment } from "react";
import { Play } from "lucide-react";
import type { LectureVideoCardProps } from "@/lib/a2ui/schemas";
import {
  ACCENT_CLASS,
  buttonClass,
  Chip,
  cn,
  SafeLink,
  WidgetCard,
  WidgetHeading,
  type WidgetActionHandler,
} from "./shared";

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
      className="gap-3"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span
          aria-hidden
          className={cn(
            "fin-score-medallion mt-0.5 size-10 shrink-0 border",
            ACCENT_CLASS.growth.soft,
          )}
        >
          <Play aria-hidden className={cn("ml-0.5 size-4", ACCENT_CLASS.growth.text)} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <WidgetHeading title={title || "Untitled lecture"} compact />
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

      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--rule)] pt-2.5">
        {sourceUrl ? (
          <SafeLink
            href={sourceUrl}
            className={buttonClass(
              "secondary",
              "h-8 py-1 text-[12.5px] text-[var(--ink)] hover:text-[var(--ink)] hover:no-underline",
            )}
          >
            Watch lecture
          </SafeLink>
        ) : (
          <span className="text-[13px] text-[var(--muted)]">No video link</span>
        )}
      </div>
    </WidgetCard>
  );
}
