"use client";

// The seven courses as plain sections. The one they're in is open and the others are folded, until they say otherwise.

import { ChevronRight } from "lucide-react";
import { memo, useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { COURSE_QUESTIONS } from "@/copy/courses";
import { LAB_TITLES, LESSONS } from "@/copy/lessons";
import { COURSE_CATALOG, courseBySlug, type CourseCatalogEntry } from "@/lib/curriculum/courseCatalog";
import { lessonHref, plainTitle } from "@/lib/links";
import { labHref, PRACTICE_LABS } from "@/lib/curriculum/practiceLabs";
import { LessonRow } from "./LessonRow";
import type { ListInfo } from "./listInfo";

function Fold({ id, open, onFound, children }: { id: string; open: boolean; onFound: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || open) return;
    // React only knows hidden as on or off. This value lets the browser's own search find a lesson in a folded course.
    el.setAttribute("hidden", "until-found");
    el.addEventListener("beforematch", onFound);
    return () => el.removeEventListener("beforematch", onFound);
  }, [open, onFound]);
  return <div ref={box} id={id} hidden={!open}>{children}</div>;
}

interface CourseProps {
  course: CourseCatalogEntry;
  open: boolean;
  setOpen: (slug: string, open: boolean) => void;
  info: ListInfo;
}

function Course({ course, open, setOpen, info }: CourseProps) {
  const id = useId();
  const onFound = useCallback(() => setOpen(course.slug, true), [course.slug, setOpen]);
  return (
    <section className="course" data-course={course.slug} aria-labelledby={`${id}t`}>
      <h3>
        <button type="button" className="course-head" aria-expanded={open} aria-controls={id} onClick={() => setOpen(course.slug, !open)}>
          <ChevronRight size={19} aria-hidden="true" />
          <b id={`${id}t`} data-course-content="">{course.title}</b>
          <em>{LESSONS.count(info.doneCount(course.lessons.map((l) => l.id)), course.lessonCount)}</em>
          <span data-course-content="">{COURSE_QUESTIONS[course.slug]}</span>
        </button>
      </h3>
      <Fold id={id} open={open} onFound={onFound}>
        <ul className="course-lessons">
          {course.lessons.map((l) => {
            const lab = PRACTICE_LABS.find((x) => x.after === l.id);
            return [
              <li key={l.id}><LessonRow id={l.id} title={l.name} line={plainTitle(l.title)} href={lessonHref(l.id)} info={info} /></li>,
              lab ? <li key={lab.id}><LessonRow id={lab.id} title={LAB_TITLES[lab.id]} href={labHref(lab.id)} tag={LESSONS.practice} info={info} /></li> : null,
            ];
          })}
        </ul>
      </Fold>
    </section>
  );
}

const nothingToWatch = () => () => undefined;
/** /learn?course=valuation opens that course, for links from other pages and old addresses. */
const askedFor = (): string | null => courseBySlug(new URLSearchParams(window.location.search).get("course") ?? "")?.slug ?? null;

export const CourseList = memo(function CourseList({ info }: { info: ListInfo }) {
  const asked = useSyncExternalStore(nothingToWatch, askedFor, () => null);
  const current = COURSE_CATALOG.find((c) => c.lessons.some((l) => l.id === info.hereId));
  const start = asked ?? current?.slug ?? COURSE_CATALOG[0].slug;
  // Once someone has opened or folded a course, the list stays the way they left it.
  const [chosen, setChosen] = useState<Readonly<Record<string, boolean>> | null>(null);
  const setOpen = useCallback((slug: string, open: boolean) => setChosen((c) => ({ ...(c ?? { [start]: true }), [slug]: open })), [start]);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (asked) list.current?.querySelector(`[data-course="${asked}"]`)?.scrollIntoView({ block: "start" });
  }, [asked]);
  return (
    <div ref={list}>
      {COURSE_CATALOG.map((c) => <Course key={c.slug} course={c} open={chosen ? (chosen[c.slug] ?? false) : c.slug === start} setOpen={setOpen} info={info} />)}
    </div>
  );
});
