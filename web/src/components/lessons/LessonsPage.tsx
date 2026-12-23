"use client";

// Where a learner lands after signing in: carry on with one tap, or find another lesson.

import "@/components/look/look.css";
import "./lessons.css";
import Link from "next/link";
import { useDeferredValue, useId, useRef, useState } from "react";
import { LearnerHeader } from "@/components/chrome/LearnerHeader";
import { LESSONS } from "@/copy/lessons";
import { LESSONS_HREF, VALUE_HREF } from "@/lib/links";
import { CarryOn } from "./CarryOn";
import { CourseList } from "./CourseList";
import { FindLesson, FoundLessons } from "./FindLesson";
import { useListInfo, type ListInfo } from "./listInfo";
import { LostContact } from "./LostContact";
import { useProgress } from "./useProgress";

function OpenAllSwitch({ openAll }: Pick<ListInfo, "openAll">) {
  const id = useId();
  const on = openAll.on ?? false;
  return (
    <div className="open-all">
      <button type="button" role="switch" aria-checked={on} aria-describedby={id} disabled={openAll.on === null} onClick={openAll.toggle}>{LESSONS.openAll}<i aria-hidden="true" /></button>
      <p id={id}>{on ? LESSONS.openAllOn : LESSONS.openAllOff}</p>
      {openAll.error ? <p role="alert">{openAll.error}</p> : null}
    </div>
  );
}

function FurtherAlong() {
  const id = useId();
  return (
    <section className="further" aria-labelledby={id}>
      <h2 id={id}>{LESSONS.further}</h2>
      <p><Link href={VALUE_HREF}>{LESSONS.value}</Link>{LESSONS.valueText}</p>
    </section>
  );
}

export function LessonsPage() {
  const view = useProgress();
  const info = useListInfo(view);
  const [typed, setTyped] = useState("");
  // The box keeps up with the typing. The results can be a long list, so they follow when they're ready.
  const searched = useDeferredValue(typed);
  const finding = searched.trim() !== "";
  const all = useRef<HTMLElement>(null);
  const id = useId();
  const onType = (text: string) => {
    // Results need room, and on a phone the keyboard takes half the screen, so the list comes up to the top first.
    const top = all.current?.getBoundingClientRect().top ?? 0;
    if (!typed.trim() && (top < 0 || top > window.innerHeight * 0.3)) all.current?.scrollIntoView({ block: "start" });
    setTyped(text);
  };
  return (
    <div className="pl lessons">
      <LearnerHeader current="lessons" returnTo={LESSONS_HREF} />
      <main id="main-content" tabIndex={-1} className="lessons-main">
        <h1 className="sr-only">{LESSONS.heading}</h1>
        <CarryOn {...view} />
        <section ref={all} className="all" aria-labelledby={id} data-finding={finding}>
          <div className="all-side">
            <h2 id={id}>{LESSONS.all}</h2>
            <FindLesson typed={typed} onType={onType} />
            <OpenAllSwitch openAll={info.openAll} />
          </div>
          <div className="all-list">
            {finding ? <FoundLessons typed={searched} info={info} /> : <><CourseList info={info} /><FurtherAlong /></>}
          </div>
        </section>
      </main>
      <LostContact {...view} />
    </div>
  );
}
