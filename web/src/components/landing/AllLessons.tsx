// Every course and every lesson on one page, for people who want to see it all before they start.
// Plain HTML that opens and closes by itself: nothing here needs a script.

import "./lessons.css";
import { Plus } from "lucide-react";
import { COURSE_QUESTIONS } from "@/copy/courses";
import { COURSES_PAGE, lessonCount } from "@/copy/landing";
import type { CourseOutlineLesson } from "@/generated/courseOutline";
import { COURSE_CATALOG, COURSE_STATS } from "@/lib/curriculum/courseCatalog";
import { lessonHref, lessonSlug, plainTitle } from "@/lib/links";
import { type StepOutline } from "@/lib/lessons";
import { StartButton } from "./StartButton";

type Outline = Readonly<Record<string, readonly StepOutline[]>>;

/** One lesson. Its step titles say what it teaches better than a description would. One that isn't written yet is only a name. */
function Lesson({ lesson, steps }: { lesson: CourseOutlineLesson; steps: readonly StepOutline[] | undefined }) {
  const { name } = lesson;
  if (!steps) return <li className="all-row" data-course-content="">{name}</li>;
  return (
    <li>
      <details>
        <summary className="all-row"><span data-course-content="">{name}<small>{plainTitle(lesson.title)}</small></span><Plus size={18} aria-hidden="true" /></summary>
        <ol data-course-content="">{steps.map((s) => <li key={s.title}>{s.title}</li>)}</ol>
        <a href={lessonHref(lesson.id)}>{COURSES_PAGE.open}<span className="sr-only" data-course-content="">: {name}</span></a>
      </details>
    </li>
  );
}

export function AllLessons({ outline }: { outline: Outline }) {
  return (
    <main id="main-content" tabIndex={-1} className="all outline-none">
      <div className="all-top">
        <div>
          <h1 className="pl-title">{COURSES_PAGE.title(COURSE_STATS.lessons)}</h1>
          <p className="pl-text">{COURSES_PAGE.lead}</p>
          <StartButton />
        </div>
        <nav aria-label={COURSES_PAGE.jump}>
          {COURSE_CATALOG.map((c) => <a key={c.slug} href={`#${c.slug}`}>{c.title}</a>)}
        </nav>
      </div>
      {COURSE_CATALOG.map((c) => (
        <section key={c.slug} id={c.slug} aria-labelledby={`${c.slug}-title`}>
          <div className="all-course">
            <h2 id={`${c.slug}-title`} data-course-content="">{COURSE_QUESTIONS[c.slug]}</h2>
            <p>{c.title}, {lessonCount(c.lessonCount)}</p>
          </div>
          <ol className="all-list">
            {c.lessons.map((l) => <Lesson key={l.id} lesson={l} steps={outline[lessonSlug(l.id)]} />)}
          </ol>
        </section>
      ))}
    </main>
  );
}
