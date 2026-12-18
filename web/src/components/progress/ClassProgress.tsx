// One plain bar per class: "Class 3", its title, and "4 of 12 lessons done".

import { useId } from "react";
import { classLabel, lessonsDone, PROGRESS_COPY } from "@/copy/progress";
import type { ClassBar } from "./progressModel";

function ClassRow({ bar }: { bar: ClassBar }) {
  const titleId = useId();
  const doneText = lessonsDone(bar.done, bar.total);
  return (
    <li className="space-y-2 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p id={titleId} className="text-[17px] font-semibold text-[var(--ink)]">
          {`${classLabel(bar.number)} · `}
          <span data-course-content="">{bar.title}</span>
        </p>
        <p className="text-[15px] text-[var(--ink-2)]">{doneText}</p>
      </div>
      <div
        role="progressbar"
        aria-labelledby={titleId}
        aria-valuemin={0}
        aria-valuemax={bar.total}
        aria-valuenow={bar.done}
        aria-valuetext={doneText}
        className="lg-glass-progress-track h-2.5 w-full"
      >
        <div
          className="lg-glass-progress-fill motion-reduce:transition-none"
          style={{ width: `${bar.percent}%` }}
        />
      </div>
    </li>
  );
}

export function ClassProgress({ bars }: { bars: readonly ClassBar[] }) {
  return (
    <section aria-labelledby="progress-classes" className="space-y-4">
      <h2 id="progress-classes" className="font-display text-[22px] font-semibold text-[var(--ink)]">
        {PROGRESS_COPY.classesHeading}
      </h2>
      <ul className="divide-y divide-[var(--glass-divider-color)]">
        {bars.map((bar) => (
          <ClassRow key={bar.key} bar={bar} />
        ))}
      </ul>
    </section>
  );
}
