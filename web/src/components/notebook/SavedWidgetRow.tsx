"use client";

// Single-column Saved Widget summary row in Notebook Tab 1 list mode.

import { NOTEBOOK } from "@/copy/notebook";
import { LESSON_TITLE_MAP } from "@/components/progress/progressModel";
import type { SavedWidgetSummary } from "@/generated/saved-widgets";

export interface SavedWidgetRowProps {
  item: SavedWidgetSummary;
  onOpen: (savedWidgetId: string) => void;
}

function cleanTakeaway(raw: string): string {
  return raw.replaceAll("**", "").trim();
}

export function SavedWidgetRow({ item, onOpen }: SavedWidgetRowProps) {
  const sourceLabel =
    item.source_kind === "breakdown_widget"
      ? NOTEBOOK.widgets.sourceKindBreakdown
      : NOTEBOOK.widgets.sourceKindLesson;
  const lessonTitle = LESSON_TITLE_MAP.get(item.lesson_id) ?? null;
  const takeaway = cleanTakeaway(item.computed_outputs.takeaway);

  return (
    <li
      data-testid="saved-widget-row"
      className="lg-glass-card flex flex-col gap-3 rounded-[16px] p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5"
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-[12.5px] text-[var(--muted)]">
          <span>{sourceLabel}</span>
          {lessonTitle ? (
            <>
              <span aria-hidden="true"> · </span>
              <span data-course-content="">{lessonTitle}</span>
            </>
          ) : null}
        </p>

        <h2
          data-course-content=""
          className="font-display text-[17px] font-semibold leading-snug text-[var(--ink)]"
        >
          {item.title}
        </h2>

        {takeaway ? (
          <p
            data-course-content=""
            className="text-[14px] leading-relaxed text-[var(--ink-2)]"
          >
            {takeaway}
          </p>
        ) : null}

        {item.note ? (
          <p
            data-course-content=""
            className="border-l-2 border-[var(--glass-border)] pl-3 text-[13.5px] leading-snug text-[var(--muted)]"
          >
            {item.note}
          </p>
        ) : null}
      </div>

      <button
        type="button"
        onClick={() => onOpen(item.saved_widget_id)}
        className="lg-btn-glass inline-flex min-h-[44px] shrink-0 items-center self-start px-4 text-[14px] font-medium text-[var(--ink)] sm:self-center"
      >
        {NOTEBOOK.widgets.openWidget}
      </button>
    </li>
  );
}
