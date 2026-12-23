"use client";

// One box that finds a lesson in any course as you type, and what it found.

import { Search, X } from "lucide-react";
import { memo, useEffect, useId, useRef, useState } from "react";
import { LESSONS } from "@/copy/lessons";
import { COURSE_CATALOG } from "@/lib/curriculum/courseCatalog";
import { lessonHref } from "@/lib/links";
import { findLessons, type Outline } from "@/lib/findLessons";
import { loadOutline } from "@/lib/lessons";
import { LessonRow } from "./LessonRow";
import { LESSON_TITLES, type ListInfo } from "./listInfo";

const COURSE_OF = new Map(COURSE_CATALOG.flatMap((c) => c.lessons.map((l) => [l.id, c.shortTitle])));

export function FindLesson({ typed, onType }: { typed: string; onType: (text: string) => void }) {
  const id = useId();
  const box = useRef<HTMLInputElement>(null);
  const clear = () => {
    onType("");
    box.current?.focus();
  };
  return (
    <div className="find" role="search">
      <Search size={19} aria-hidden="true" />
      <label className="sr-only" htmlFor={id}>{LESSONS.find}</label>
      <input
        ref={box} id={id} type="search" enterKeyHint="search" autoComplete="off" spellCheck={false} placeholder={LESSONS.find} value={typed} maxLength={120}
        onChange={(e) => onType(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && typed) { e.preventDefault(); clear(); } }}
      />
      {typed ? <button type="button" aria-label={LESSONS.clear} onClick={clear}><X size={18} aria-hidden="true" /></button> : null}
    </div>
  );
}

export const FoundLessons = memo(function FoundLessons({ typed, info }: { typed: string; info: ListInfo }) {
  // Titles can be searched at once. The step titles are one more small file, fetched the first time someone searches.
  const [outline, setOutline] = useState<Outline | null>(null);
  useEffect(() => {
    let live = true;
    loadOutline().then((o) => { if (live) setOutline(o); }, () => undefined);
    return () => { live = false; };
  }, []);
  const { found, near, words } = findLessons(typed, outline);
  return (
    <div className="found">
      <p className="found-say" role="status">{found.length === 0 ? LESSONS.none(typed.trim()) : near ? LESSONS.near : LESSONS.found(found.length)}</p>
      {found.length === 0 ? <p className="found-help">{LESSONS.noneHelp}</p> : null}
      <ul>
        {found.map(({ id, line }) => <li key={id}><LessonRow id={id} title={LESSON_TITLES.get(id) ?? ""} href={lessonHref(id)} tag={COURSE_OF.get(id)} line={line} words={words} info={info} /></li>)}
      </ul>
    </div>
  );
});
