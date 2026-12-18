// One class on the Lessons home as an accessible disclosure: a heading button
// (aria-expanded / aria-controls) that shows or hides the class's lessons.

import { useId } from "react";
import { ChevronDown } from "lucide-react";
import { classDescription, lessonsDone } from "@/copy/lessons";
import { cn } from "@/lib/cn";
import { LessonRow } from "./LessonRow";
import type { ClassItem } from "./lessonsModel";

export interface ClassSectionProps {
  item: ClassItem;
  open: boolean;
  onToggle: () => void;
}

export function ClassSection({ item, open, onToggle }: ClassSectionProps) {
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const descriptionId = `${baseId}-description`;
  const countId = `${baseId}-count`;
  const panelId = `${baseId}-panel`;
  const description = classDescription(item.trackId);
  const describedBy = description ? `${descriptionId} ${countId}` : countId;

  return (
    <section
      data-testid="class-section"
      data-track-id={item.trackId}
      className="overflow-hidden rounded-2xl border border-[var(--rule)] bg-[var(--paper)]"
    >
      <h3 className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-labelledby={titleId}
          aria-describedby={describedBy}
          onClick={onToggle}
          className="flex w-full items-start gap-3 px-4 py-4 text-left transition-colors duration-150 hover:bg-[var(--fill-soft)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--blue)] motion-reduce:transition-none sm:px-5"
        >
          <span className="min-w-0 flex-1 space-y-1">
            <span
              id={titleId}
              data-course-content
              className="block text-[18px] font-semibold text-[var(--ink)]"
            >
              {item.title}
            </span>
            {description ? (
              <span id={descriptionId} className="block text-[15px] text-[var(--ink-2)]">
                {description}
              </span>
            ) : null}
            <span id={countId} className="block text-[14px] text-[var(--muted)]">
              {lessonsDone(item.doneCount, item.totalCount)}
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "mt-1 h-5 w-5 shrink-0 text-[var(--muted)] transition-transform duration-150 motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        </button>
      </h3>
      {open ? (
        <div id={panelId} className="border-t border-[var(--rule)]">
          {item.groups.map((group) => (
            <div key={group.key}>
              {group.title !== null ? (
                <h4
                  data-course-content
                  className="bg-[var(--pane)] px-4 py-2 text-[14px] font-semibold text-[var(--ink-2)] sm:px-5"
                >
                  {group.title}
                </h4>
              ) : null}
              <ul className="m-0 list-none p-0">
                {group.lessons.map((lesson) => (
                  <LessonRow key={lesson.lesson.session.session_id} item={lesson} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
