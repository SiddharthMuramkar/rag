"use client";

// One Liquid Glass search box that finds a lesson in any course as you type, and glass result cards for what it found.

import { Search, X } from "lucide-react";
import { memo, useEffect, useId, useRef, useState } from "react";
import { LESSONS } from "@/copy/lessons";
import { cn } from "@/lib/cn";
import { COURSE_CATALOG } from "@/lib/curriculum/courseCatalog";
import { findLessons, type Outline } from "@/lib/findLessons";
import { loadOutline } from "@/lib/lessons";
import { lessonHref } from "@/lib/links";
import { LessonRow } from "./LessonRow";
import { LESSON_TITLES, type ListInfo } from "./listInfo";

const COURSE_OF = new Map(COURSE_CATALOG.flatMap((c) => c.lessons.map((l) => [l.id, c.shortTitle])));

export interface FindLessonProps {
  typed: string;
  onType: (text: string) => void;
  className?: string;
}

export function FindLesson({ typed, onType, className }: FindLessonProps) {
  const id = useId();
  const box = useRef<HTMLInputElement>(null);
  const clear = () => {
    onType("");
    box.current?.focus();
  };
  return (
    <div
      role="search"
      className={cn(
        "lg-glass-input relative mt-4 flex min-h-[48px] w-full items-center gap-2.5 rounded-full pl-4",
        typed ? "pr-1.5" : "pr-4",
        className,
      )}
    >
      <Search
        aria-hidden="true"
        className="pointer-events-none size-[18px] shrink-0 text-[var(--muted)]"
      />
      <label className="sr-only" htmlFor={id}>
        {LESSONS.find}
      </label>
      <input
        ref={box}
        id={id}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        placeholder={LESSONS.find}
        value={typed}
        maxLength={120}
        onChange={(e) => onType(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && typed) {
            e.preventDefault();
            clear();
          }
        }}
        className="h-[46px] min-w-0 flex-1 appearance-none bg-transparent text-[16px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none sm:text-[15px] [&::-webkit-search-cancel-button]:hidden"
      />
      {typed ? (
        <button
          type="button"
          aria-label={LESSONS.clear}
          onClick={clear}
          className="lg-btn-ghost flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:text-[var(--ink)]"
        >
          <X aria-hidden="true" className="size-[17px]" />
        </button>
      ) : null}
    </div>
  );
}

export interface FoundLessonsProps {
  typed: string;
  info: ListInfo;
  className?: string;
}

export const FoundLessons = memo(function FoundLessons({
  typed,
  info,
  className,
}: FoundLessonsProps) {
  // Titles can be searched at once. The step titles are one more small file, fetched the first time someone searches.
  const [outline, setOutline] = useState<Outline | null>(null);
  useEffect(() => {
    let live = true;
    loadOutline().then(
      (o) => {
        if (live) setOutline(o);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  const { found, near, words } = findLessons(typed, outline);
  return (
    <div className={cn("found lg-glass-card rounded-[20px] p-4 sm:p-5", className)}>
      <p
        className="found-say lg-glass-divider border-b pb-3 text-[14px] font-medium tracking-[-0.01em] text-[var(--ink-2)]"
        role="status"
      >
        {found.length === 0
          ? LESSONS.none(typed.trim())
          : near
            ? LESSONS.near
            : LESSONS.found(found.length)}
      </p>
      {found.length === 0 ? (
        <p className="found-help pt-3.5 text-[14.5px] leading-relaxed text-[var(--muted)]">
          {LESSONS.noneHelp}
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {found.map(({ id, line }) => (
            <li
              key={id}
              className="lg-glass-tile overflow-hidden rounded-[14px] px-3"
            >
              <LessonRow
                id={id}
                title={LESSON_TITLES.get(id) ?? ""}
                href={lessonHref(id)}
                tag={COURSE_OF.get(id)}
                line={line}
                words={words}
                info={info}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});
